use crate::config::{AuthorizedDevice, ConfigStore};
use crate::firewall::{inspect_firewall, FirewallStatus};
use axum::body::Body;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{Query, State};
use axum::http::{header, Request, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{Html, IntoResponse, Response};
use axum::routing::{get, post};
use axum::{Json, Router};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use futures_util::{SinkExt, StreamExt};
use hmac::{Hmac, Mac};
use qrcode::{Color as QrColor, QrCode};
use rand::Rng;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::Sha256;
use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr, UdpSocket};
use std::sync::atomic::{AtomicU16, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};
use tokio::sync::{broadcast, oneshot, RwLock};
use tower_http::cors::CorsLayer;

type HmacSha256 = Hmac<Sha256>;

fn lock_unpoison<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

const MOBILE_APP_HTML: &str = include_str!("../web/mobile-app.html");
const ICON_256_PNG: &[u8] = include_bytes!("../icons/128x128@2x.png");
const ICON_512_PNG: &[u8] = include_bytes!("../icons/icon.png");

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct PlaybackSnapshot {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub video_id: String,
    pub image_src: String,
    pub is_playing: bool,
    pub position: f64,
    pub duration: f64,
    pub volume: f64,
    pub muted: bool,
    pub shuffle: bool,
    pub repeat: String,
    pub like_state: Option<String>,
    pub immersive_active: bool,
}

impl Default for PlaybackSnapshot {
    fn default() -> Self {
        Self {
            title: String::new(),
            artist: String::new(),
            album: String::new(),
            video_id: String::new(),
            image_src: String::new(),
            is_playing: false,
            position: 0.0,
            duration: 0.0,
            volume: 80.0,
            muted: false,
            shuffle: false,
            repeat: "NONE".to_string(),
            like_state: None,
            immersive_active: false,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanAddressOption {
    pub name: String,
    pub address: String,
    pub recommended: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QrSvgData {
    pub view_box: String,
    pub size: usize,
    pub path_data: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MobileRemoteStatus {
    pub running: bool,
    pub port: u16,
    pub host: String,
    pub url: String,
    pub pair_url: String,
    pub pair_pin: String,
    pub require_pin: bool,
    pub qr: QrSvgData,
    pub addresses: Vec<LanAddressOption>,
    pub authorized_devices: Vec<AuthorizedDevice>,
    pub active_clients: usize,
    pub firewall: Option<FirewallStatus>,
}

pub struct MobileRemoteState {
    pub config: Arc<ConfigStore>,
    pub snapshot: Arc<RwLock<PlaybackSnapshot>>,
    pub pair_pin: Mutex<String>,
    pub bound_port: AtomicU16,
    pub running: Mutex<bool>,
    pub active_clients: AtomicUsize,
    pub default_route_ip: RwLock<String>,
    pub firewall_status: RwLock<Option<FirewallStatus>>,
    pub broadcast_tx: broadcast::Sender<String>,
    pub pending_rpc: Mutex<HashMap<String, oneshot::Sender<Result<Value, String>>>>,
    app_handle: Mutex<Option<AppHandle>>,
}

impl MobileRemoteState {
    pub fn new(config: Arc<ConfigStore>) -> Arc<Self> {
        let (tx, _) = broadcast::channel(64);
        Arc::new(Self {
            config,
            snapshot: Arc::new(RwLock::new(PlaybackSnapshot::default())),
            pair_pin: Mutex::new(generate_pin()),
            bound_port: AtomicU16::new(26540),
            running: Mutex::new(false),
            active_clients: AtomicUsize::new(0),
            default_route_ip: RwLock::new(String::new()),
            firewall_status: RwLock::new(None),
            broadcast_tx: tx,
            pending_rpc: Mutex::new(HashMap::new()),
            app_handle: Mutex::new(None),
        })
    }

    pub fn attach_app(&self, app: AppHandle) {
        let mut guard = lock_unpoison(&self.app_handle);
        *guard = Some(app);
    }

    pub fn regenerate_pin(&self) -> String {
        let next = generate_pin();
        let mut guard = lock_unpoison(&self.pair_pin);
        *guard = next.clone();
        next
    }

    pub fn current_pin(&self) -> String {
        lock_unpoison(&self.pair_pin).clone()
    }

    pub async fn broadcast_snapshot(&self) {
        let snap = self.snapshot.read().await.clone();
        if let Ok(text) = serde_json::to_string(&json!({ "type": "STATE", "state": snap })) {
            let _ = self.broadcast_tx.send(text);
        }
    }

    pub fn eval_on_webview(&self, js: &str) -> Result<(), String> {
        let app = lock_unpoison(&self.app_handle)
            .clone()
            .ok_or_else(|| "La ventana principal no está lista".to_string())?;
        let win = app
            .get_webview_window("main")
            .ok_or_else(|| "Ventana principal cerrada".to_string())?;
        win.eval(js).map_err(|e| e.to_string())
    }

    pub async fn rpc(&self, action: &str, payload: Value) -> Result<Value, String> {
        let req_id = format!("{:08x}", rand::thread_rng().gen::<u32>());
        let (tx, rx) = oneshot::channel();
        {
            let mut map = lock_unpoison(&self.pending_rpc);
            map.insert(req_id.clone(), tx);
        }

        let rpc_call = json!({
            "reqId": req_id,
            "action": action,
            "payload": payload,
        });
        let js = format!("window.__acustikaRpcDispatch?.({rpc_call});");
        if let Err(err) = self.eval_on_webview(&js) {
            let mut map = lock_unpoison(&self.pending_rpc);
            map.remove(&req_id);
            return Err(err);
        }

        match tokio::time::timeout(Duration::from_secs(12), rx).await {
            Ok(Ok(res)) => res,
            Ok(Err(_)) => Err("Canal RPC cancelado".to_string()),
            Err(_) => {
                let mut map = lock_unpoison(&self.pending_rpc);
                map.remove(&req_id);
                Err(format!("Timeout esperando respuesta de {action}"))
            }
        }
    }

    pub fn resolve_rpc(&self, req_id: &str, ok: bool, data: Option<Value>, error: Option<String>) {
        let tx = {
            let mut map = lock_unpoison(&self.pending_rpc);
            map.remove(req_id)
        };
        if let Some(sender) = tx {
            if ok {
                let _ = sender.send(Ok(data.unwrap_or(Value::Null)));
            } else {
                let _ = sender.send(Err(error.unwrap_or_else(|| "Error del reproductor".into())));
            }
        }
    }

    pub async fn build_status(&self) -> MobileRemoteStatus {
        let cfg = self.config.get().await;
        let route_ip = self.default_route_ip.read().await.clone();
        let addresses = list_lan_addresses(&route_ip);

        let preferred = cfg.mobile_remote.preferred_host.trim();
        let host = if !preferred.is_empty() && addresses.iter().any(|a| a.address == preferred) {
            preferred.to_string()
        } else {
            addresses
                .first()
                .map(|a| a.address.clone())
                .unwrap_or_else(|| "127.0.0.1".to_string())
        };

        let port = self.bound_port.load(Ordering::Relaxed);
        let url = format!("http://{host}:{port}");
        let pin = self.current_pin();
        let pair_url = if cfg.mobile_remote.require_pin {
            format!("{url}/?pair={pin}")
        } else {
            url.clone()
        };
        let qr = build_qr_svg(&pair_url);
        let firewall = self.firewall_status.read().await.clone();

        MobileRemoteStatus {
            running: *lock_unpoison(&self.running),
            port,
            host,
            url,
            pair_url,
            pair_pin: pin,
            require_pin: cfg.mobile_remote.require_pin,
            qr,
            addresses,
            authorized_devices: cfg.mobile_remote.authorized_devices,
            active_clients: self.active_clients.load(Ordering::Relaxed),
            firewall,
        }
    }
}

pub fn generate_pin() -> String {
    format!("{:06}", rand::thread_rng().gen_range(100_000..1_000_000))
}

pub fn detect_default_route_ip() -> String {
    if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
        if sock.connect("1.1.1.1:53").is_ok() {
            if let Ok(addr) = sock.local_addr() {
                if let IpAddr::V4(v4) = addr.ip() {
                    if !v4.is_loopback() {
                        return v4.to_string();
                    }
                }
            }
        }
    }
    String::new()
}

fn is_virtual_adapter_name(name: &str) -> bool {
    let lower = name.to_lowercase();
    const PATTERNS: &[&str] = &[
        "virtual",
        "vbox",
        "vmware",
        "vethernet",
        "hyper-v",
        "wsl",
        "docker",
        "radmin",
        "hamachi",
        "zerotier",
        "tailscale",
        "wireguard",
        "openvpn",
        "tun",
        "tap",
        "proton",
        "nord",
        "mullvad",
        "cloudflare",
        "warp",
        "bluetooth",
        "npcap",
        "loopback",
        "local area connection*",
        "conexión de área local*",
        "conexion de area local*",
    ];
    PATTERNS.iter().any(|p| lower.contains(p))
}

pub fn score_interface(name: &str, addr: &str, default_route_ip: &str) -> i32 {
    let mut score = 0;
    let is_virtual = is_virtual_adapter_name(name);
    if is_virtual {
        score -= 120;
    }
    if addr.starts_with("192.168.56.") {
        score -= 90;
    }
    if addr.starts_with("169.254.") {
        score -= 150;
    }
    if !is_virtual && !default_route_ip.is_empty() && addr == default_route_ip {
        score += 80;
    }
    let lower = name.to_lowercase();
    if lower.contains("wi-fi")
        || lower.contains("wifi")
        || lower.contains("wlan")
        || lower.contains("wireless")
    {
        score += 50;
    } else if lower.contains("ethernet") {
        score += 30;
    }

    if addr.starts_with("192.168.") || addr.starts_with("10.") {
        score += 20;
    } else if is_rfc1918_172(addr) {
        score += 15;
    } else if addr.starts_with("100.") {
        score += 5;
    }
    score
}

fn is_rfc1918_172(addr: &str) -> bool {
    let mut parts = addr.split('.');
    if parts.next() != Some("172") {
        return false;
    }
    if let Some(second) = parts.next().and_then(|s| s.parse::<u8>().ok()) {
        return (16..=31).contains(&second);
    }
    false
}

pub fn list_lan_addresses(default_route_ip: &str) -> Vec<LanAddressOption> {
    let Ok(ifaces) = if_addrs::get_if_addrs() else {
        return Vec::new();
    };
    let mut scored: Vec<(i32, LanAddressOption)> = Vec::new();
    for iface in ifaces {
        if iface.is_loopback() {
            continue;
        }
        if let IpAddr::V4(v4) = iface.ip() {
            let addr = v4.to_string();
            let s = score_interface(&iface.name, &addr, default_route_ip);
            scored.push((
                s,
                LanAddressOption {
                    name: iface.name,
                    address: addr,
                    recommended: false,
                },
            ));
        }
    }
    scored.sort_by_key(|a| std::cmp::Reverse(a.0));
    let mut out: Vec<LanAddressOption> = scored.into_iter().map(|(_, item)| item).collect();
    if let Some(first) = out.first_mut() {
        first.recommended = true;
    }
    out
}

pub fn build_qr_svg(content: &str) -> QrSvgData {
    let quiet = 4usize;
    let Ok(code) = QrCode::new(content.as_bytes()) else {
        return QrSvgData {
            view_box: "0 0 29 29".to_string(),
            size: 29,
            path_data: String::new(),
        };
    };
    let width = code.width();
    let total = width + quiet * 2;
    let mut path_data = String::new();
    for y in 0..width {
        for x in 0..width {
            if code[(x, y)] == QrColor::Dark {
                let px = x + quiet;
                let py = y + quiet;
                path_data.push_str(&format!("M{px} {py}h1v1h-1z"));
            }
        }
    }
    QrSvgData {
        view_box: format!("0 0 {total} {total}"),
        size: total,
        path_data,
    }
}

#[derive(Debug, Serialize, Deserialize)]
struct JwtClaims {
    id: String,
    iat: i64,
}

pub fn sign_jwt(device_id: &str, secret: &str) -> Result<String, String> {
    let header_b64 = URL_SAFE_NO_PAD.encode(br#"{"alg":"HS256","typ":"JWT"}"#);
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let claims = JwtClaims {
        id: device_id.to_string(),
        iat: now,
    };
    let payload_json = serde_json::to_vec(&claims).map_err(|e| e.to_string())?;
    let payload_b64 = URL_SAFE_NO_PAD.encode(payload_json);
    let signing_input = format!("{header_b64}.{payload_b64}");

    let mut mac =
        HmacSha256::new_from_slice(secret.as_bytes()).map_err(|e| format!("JWT key err: {e}"))?;
    mac.update(signing_input.as_bytes());
    let sig_b64 = URL_SAFE_NO_PAD.encode(mac.finalize().into_bytes());
    Ok(format!("{signing_input}.{sig_b64}"))
}

pub fn verify_jwt(token: &str, secret: &str) -> Option<String> {
    let parts: Vec<&str> = token.split('.').collect();
    if parts.len() != 3 {
        return None;
    }
    let signing_input = format!("{}.{}", parts[0], parts[1]);
    let sig_bytes = URL_SAFE_NO_PAD.decode(parts[2]).ok()?;
    let mut mac = HmacSha256::new_from_slice(secret.as_bytes()).ok()?;
    mac.update(signing_input.as_bytes());
    mac.verify_slice(&sig_bytes).ok()?;

    let payload_bytes = URL_SAFE_NO_PAD.decode(parts[1]).ok()?;
    let claims: JwtClaims = serde_json::from_slice(&payload_bytes).ok()?;
    if claims.id.is_empty() {
        None
    } else {
        Some(claims.id)
    }
}

async fn pna_middleware(req: Request<Body>, next: Next) -> Response {
    let mut res = next.run(req).await;
    res.headers_mut().insert(
        "Access-Control-Allow-Private-Network",
        header::HeaderValue::from_static("true"),
    );
    res
}

async fn auth_middleware(
    State(state): State<Arc<MobileRemoteState>>,
    req: Request<Body>,
    next: Next,
) -> Response {
    let path = req.uri().path();
    if matches!(
        path,
        "/pair" | "/pair-info" | "/api/pair" | "/api/pair-info"
    ) {
        return next.run(req).await;
    }
    let cfg = state.config.get().await;
    if !cfg.mobile_remote.require_pin {
        return next.run(req).await;
    }
    let token = req
        .headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("Bearer "))
        .map(str::trim)
        .unwrap_or("");

    let Some(device_id) = verify_jwt(token, &cfg.mobile_remote.secret) else {
        return (StatusCode::UNAUTHORIZED, "Unauthorized").into_response();
    };
    if !cfg
        .mobile_remote
        .authorized_devices
        .iter()
        .any(|d| d.id == device_id)
    {
        return (StatusCode::UNAUTHORIZED, "Unauthorized").into_response();
    }
    next.run(req).await
}

pub async fn start_servers(state: Arc<MobileRemoteState>) {
    let cfg = state.config.get().await;
    if cfg.mobile_remote.enabled {
        let preferred_port = cfg.mobile_remote.port;
        let mut bound_listener = None;
        let mut chosen_port = preferred_port;
        for offset in 0..12u16 {
            let candidate = preferred_port.saturating_add(offset);
            let addr = SocketAddr::from(([0, 0, 0, 0], candidate));
            if let Ok(listener) = tokio::net::TcpListener::bind(addr).await {
                bound_listener = Some(listener);
                chosen_port = candidate;
                break;
            }
        }

        if let Some(listener) = bound_listener {
            state.bound_port.store(chosen_port, Ordering::Relaxed);
            *lock_unpoison(&state.running) = true;

            let route_ip = detect_default_route_ip();
            *state.default_route_ip.write().await = route_ip;

            let st_fw = Arc::clone(&state);
            tauri::async_runtime::spawn(async move {
                if let Ok(exe) = std::env::current_exe() {
                    let fw = inspect_firewall(&exe.to_string_lossy(), chosen_port).await;
                    *st_fw.firewall_status.write().await = Some(fw);
                }
            });

            let public_api = Router::new()
                .route("/pair-info", get(api_pair_info))
                .route("/pair", post(api_pair));

            let protected_api = Router::new()
                .route("/me", get(api_me))
                .route("/state", get(api_state))
                .route("/control/{action}", post(api_control))
                .route("/search", post(api_search))
                .route("/browse", post(api_browse))
                .route("/play", post(api_play))
                .route("/queue", get(api_queue))
                .route("/queue/add", post(api_queue_add))
                .route("/queue/jump", post(api_queue_jump))
                .route("/queue/remove", post(api_queue_remove))
                .route("/queue/clear", post(api_queue_clear))
                .route("/lyrics", get(api_lyrics))
                .layer(middleware::from_fn_with_state(
                    Arc::clone(&state),
                    auth_middleware,
                ));

            let clean_api = public_api.merge(protected_api);

            let app = Router::new()
                .route("/", get(serve_index))
                .route("/manifest.webmanifest", get(serve_manifest))
                .route("/icon-192.png", get(serve_icon_256))
                .route("/apple-touch-icon.png", get(serve_icon_256))
                .route("/icon-512.png", get(serve_icon_512))
                .route("/ws", get(ws_handler))
                .nest("/api", clean_api)
                .layer(CorsLayer::permissive())
                .layer(middleware::from_fn(pna_middleware))
                .with_state(Arc::clone(&state));

            tauri::async_runtime::spawn(async move {
                let _ = axum::serve(listener, app).await;
            });
        }
    }

    if cfg.amuse_enabled {
        let st_amuse = Arc::clone(&state);
        tauri::async_runtime::spawn(async move {
            let addr = SocketAddr::from(([127, 0, 0, 1], 9863));
            if let Ok(listener) = tokio::net::TcpListener::bind(addr).await {
                let amuse_app = Router::new()
                    .route("/", get(|| async { "Acustika API" }))
                    .route("/query", get(amuse_query))
                    .route("/api", get(amuse_query))
                    .layer(CorsLayer::permissive())
                    .with_state(st_amuse);
                let _ = axum::serve(listener, amuse_app).await;
            }
        });
    }
}

async fn amuse_query(State(state): State<Arc<MobileRemoteState>>) -> impl IntoResponse {
    let s = state.snapshot.read().await.clone();
    let has_song = !s.title.is_empty() && !s.artist.is_empty();
    let url = if s.video_id.is_empty() {
        String::new()
    } else {
        format!("https://music.youtube.com/watch?v={}", s.video_id)
    };
    Json(json!({
        "player": {
            "hasSong": has_song,
            "isPaused": !s.is_playing,
            "seekbarCurrentPosition": s.position
        },
        "track": {
            "duration": s.duration,
            "title": s.title,
            "author": s.artist,
            "cover": s.image_src,
            "url": url,
            "id": s.video_id,
            "isAdvertisement": false
        }
    }))
}

async fn serve_index() -> impl IntoResponse {
    ([(header::CACHE_CONTROL, "no-store")], Html(MOBILE_APP_HTML))
}

async fn serve_manifest() -> impl IntoResponse {
    let manifest = json!({
        "name": "Acustika Remote",
        "short_name": "Acustika",
        "start_url": "/",
        "display": "standalone",
        "orientation": "portrait",
        "background_color": "#0a0b11",
        "theme_color": "#0a0b11",
        "icons": [
            { "src": "/icon-192.png", "sizes": "256x256", "type": "image/png" },
            { "src": "/icon-512.png", "sizes": "512x512", "type": "image/png" }
        ]
    });
    (
        [(
            header::CONTENT_TYPE,
            "application/manifest+json; charset=utf-8",
        )],
        manifest.to_string(),
    )
}

async fn serve_icon_256() -> impl IntoResponse {
    (
        [
            (header::CONTENT_TYPE, "image/png"),
            (header::CACHE_CONTROL, "public, max-age=86400"),
        ],
        ICON_256_PNG,
    )
}

async fn serve_icon_512() -> impl IntoResponse {
    (
        [
            (header::CONTENT_TYPE, "image/png"),
            (header::CACHE_CONTROL, "public, max-age=86400"),
        ],
        ICON_512_PNG,
    )
}

async fn api_pair_info(State(state): State<Arc<MobileRemoteState>>) -> impl IntoResponse {
    let cfg = state.config.get().await;
    Json(json!({ "requirePin": cfg.mobile_remote.require_pin }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PairRequest {
    pin: Option<String>,
    device_id: Option<String>,
    device_name: Option<String>,
}

async fn api_pair(
    State(state): State<Arc<MobileRemoteState>>,
    Json(body): Json<PairRequest>,
) -> Response {
    let cfg = state.config.get().await;
    if cfg.mobile_remote.require_pin
        && body.pin.as_deref().unwrap_or("").trim() != state.current_pin()
    {
        return (StatusCode::FORBIDDEN, "PIN incorrecto").into_response();
    }

    let device_id = body
        .device_id
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| format!("mob-{:08x}", rand::thread_rng().gen::<u32>()));

    let device_name: String = body
        .device_name
        .as_deref()
        .unwrap_or("Dispositivo móvil")
        .chars()
        .take(64)
        .collect();

    let now_ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);

    let secret = cfg.mobile_remote.secret.clone();
    let _ = state
        .config
        .update(|c| {
            c.mobile_remote
                .authorized_devices
                .retain(|d| d.id != device_id);
            c.mobile_remote.authorized_devices.push(AuthorizedDevice {
                id: device_id.clone(),
                name: device_name,
                added_at: now_ms,
                last_seen_at: now_ms,
            });
        })
        .await;

    let Ok(token) = sign_jwt(&device_id, &secret) else {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    };

    push_status_event(&state).await;
    Json(json!({ "token": token, "deviceId": device_id })).into_response()
}

async fn api_me() -> impl IntoResponse {
    Json(json!({ "ok": true }))
}

async fn api_state(State(state): State<Arc<MobileRemoteState>>) -> impl IntoResponse {
    if let Ok(ui_val) = state.rpc("snapshot", json!({})).await {
        let mut snap = state.snapshot.write().await;
        if let Some(obj) = ui_val.as_object() {
            if let Some(v) = obj.get("likeState") {
                snap.like_state = v.as_str().map(str::to_string);
            }
            if let Some(v) = obj.get("immersiveActive").and_then(|x| x.as_bool()) {
                snap.immersive_active = v;
            }
            if let Some(v) = obj.get("isPlaying").and_then(|x| x.as_bool()) {
                snap.is_playing = v;
            }
            if let Some(v) = obj.get("position").and_then(|x| x.as_f64()) {
                snap.position = v;
            }
            if let Some(v) = obj.get("duration").and_then(|x| x.as_f64()) {
                snap.duration = v;
            }
            if let Some(v) = obj.get("volume").and_then(|x| x.as_f64()) {
                snap.volume = v;
            }
            if let Some(v) = obj.get("muted").and_then(|x| x.as_bool()) {
                snap.muted = v;
            }
        }
    }
    let current = state.snapshot.read().await.clone();
    Json(current)
}

async fn api_control(
    State(state): State<Arc<MobileRemoteState>>,
    axum::extract::Path(action): axum::extract::Path<String>,
    body: Option<Json<Value>>,
) -> StatusCode {
    let payload = body.map(|b| b.0).unwrap_or_else(|| json!({}));
    if action == "seek" {
        if let Some(sec) = payload.get("seconds").and_then(|v| v.as_f64()) {
            state.snapshot.write().await.position = sec;
            state.broadcast_snapshot().await;
        }
    } else if action == "volume" {
        if let Some(vol) = payload.get("volume").and_then(|v| v.as_f64()) {
            state.snapshot.write().await.volume = vol.clamp(0.0, 100.0);
            state.broadcast_snapshot().await;
        }
    }

    let js = format!(
        "window.__acustikaPlayerCmd?.({}, {});",
        serde_json::to_string(&action).unwrap_or_else(|_| "\"\"".into()),
        payload
    );
    let _ = state.eval_on_webview(&js);
    StatusCode::NO_CONTENT
}

async fn api_search(
    State(state): State<Arc<MobileRemoteState>>,
    Json(body): Json<Value>,
) -> Response {
    match state.rpc("search", body).await {
        Ok(val) => Json(val).into_response(),
        Err(err) => (StatusCode::BAD_GATEWAY, err).into_response(),
    }
}

async fn api_browse(
    State(state): State<Arc<MobileRemoteState>>,
    Json(body): Json<Value>,
) -> Response {
    match state.rpc("browse", body).await {
        Ok(val) => Json(val).into_response(),
        Err(err) => (StatusCode::BAD_GATEWAY, err).into_response(),
    }
}

async fn api_play(
    State(state): State<Arc<MobileRemoteState>>,
    Json(body): Json<Value>,
) -> Response {
    match state.rpc("play", body).await {
        Ok(_) => StatusCode::NO_CONTENT.into_response(),
        Err(err) => (StatusCode::BAD_GATEWAY, err).into_response(),
    }
}

async fn api_queue(State(state): State<Arc<MobileRemoteState>>) -> Response {
    match state.rpc("queue-get", json!({})).await {
        Ok(val) => Json(val).into_response(),
        Err(err) => (StatusCode::BAD_GATEWAY, err).into_response(),
    }
}

async fn api_queue_add(
    State(state): State<Arc<MobileRemoteState>>,
    Json(body): Json<Value>,
) -> StatusCode {
    let _ = state.rpc("queue-add", body).await;
    StatusCode::NO_CONTENT
}

async fn api_queue_jump(
    State(state): State<Arc<MobileRemoteState>>,
    Json(body): Json<Value>,
) -> StatusCode {
    let _ = state.rpc("queue-jump", body).await;
    StatusCode::NO_CONTENT
}

async fn api_queue_remove(
    State(state): State<Arc<MobileRemoteState>>,
    Json(body): Json<Value>,
) -> StatusCode {
    let _ = state.rpc("queue-remove", body).await;
    StatusCode::NO_CONTENT
}

async fn api_queue_clear(State(state): State<Arc<MobileRemoteState>>) -> StatusCode {
    let _ = state.rpc("queue-clear", json!({})).await;
    StatusCode::NO_CONTENT
}

async fn api_lyrics(State(state): State<Arc<MobileRemoteState>>) -> Response {
    match state.rpc("lyrics", json!({})).await {
        Ok(val) => Json(val).into_response(),
        Err(err) => (StatusCode::BAD_GATEWAY, err).into_response(),
    }
}

#[derive(Deserialize)]
struct WsQuery {
    token: Option<String>,
}

async fn ws_handler(
    State(state): State<Arc<MobileRemoteState>>,
    Query(query): Query<WsQuery>,
    ws: WebSocketUpgrade,
) -> Response {
    let cfg = state.config.get().await;
    if cfg.mobile_remote.require_pin {
        let token = query.token.as_deref().unwrap_or("");
        let valid = verify_jwt(token, &cfg.mobile_remote.secret).is_some_and(|id| {
            cfg.mobile_remote
                .authorized_devices
                .iter()
                .any(|d| d.id == id)
        });
        if !valid {
            return (StatusCode::UNAUTHORIZED, "Unauthorized").into_response();
        }
    }

    ws.on_upgrade(move |socket| handle_ws(socket, state))
}

async fn handle_ws(socket: WebSocket, state: Arc<MobileRemoteState>) {
    let (mut sender, mut receiver) = socket.split();
    state.active_clients.fetch_add(1, Ordering::Relaxed);
    push_status_event(&state).await;

    let initial = {
        let snap = state.snapshot.read().await.clone();
        serde_json::to_string(&json!({ "type": "STATE", "state": snap })).ok()
    };
    if let Some(txt) = initial {
        let _ = sender.send(Message::Text(txt.into())).await;
    }

    let mut rx = state.broadcast_tx.subscribe();
    loop {
        tokio::select! {
            msg = rx.recv() => {
                match msg {
                    Ok(txt) => {
                        if sender.send(Message::Text(txt.into())).await.is_err() {
                            break;
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => continue,
                    Err(_) => break,
                }
            }
            incoming = receiver.next() => {
                match incoming {
                    Some(Ok(Message::Close(_))) | None => break,
                    Some(Ok(Message::Ping(p))) => {
                        if sender.send(Message::Pong(p)).await.is_err() {
                            break;
                        }
                    }
                    Some(Err(_)) => break,
                    _ => {}
                }
            }
        }
    }

    state.active_clients.fetch_sub(1, Ordering::Relaxed);
    push_status_event(&state).await;
}

pub async fn push_status_event(state: &Arc<MobileRemoteState>) {
    let status = state.build_status().await;
    if let Ok(val) = serde_json::to_value(&status) {
        let js = format!("window.__acustikaStatusChanged?.({val});");
        let _ = state.eval_on_webview(&js);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn jwt_sign_and_verify_roundtrip() {
        let token = sign_jwt("mob-1234", "super-secret-key").unwrap();
        assert_eq!(
            verify_jwt(&token, "super-secret-key").as_deref(),
            Some("mob-1234")
        );
        assert!(verify_jwt(&token, "wrong-secret").is_none());
    }

    #[test]
    fn qr_svg_builds_nonzero_path() {
        let qr = build_qr_svg("http://192.168.0.13:26540/?pair=123456");
        assert!(qr.size >= 29);
        assert!(qr.path_data.starts_with('M'));
    }

    #[test]
    fn adapter_scoring_prefers_default_wifi_over_virtualbox() {
        let wifi = score_interface("Wi-Fi", "192.168.0.13", "192.168.0.13");
        let vbox = score_interface("Ethernet 2", "192.168.56.1", "192.168.0.13");
        assert!(wifi > vbox);
    }
}
