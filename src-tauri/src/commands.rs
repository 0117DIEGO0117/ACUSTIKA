use crate::config::{AcustikaConfig, ConfigStore};
use crate::discord::{update_presence, DiscordRpcState, DiscordSongPayload};
use crate::firewall::{authorize_firewall, inspect_firewall};
use crate::lyrics::{fetch_lyrics as run_lyrics_fetch, LyricsFetchResult, LyricsQuery};
use crate::mobile_remote::{
    detect_default_route_ip, MobileRemoteState, MobileRemoteStatus, PlaybackSnapshot,
};
use serde_json::Value;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use tauri::{State, WebviewWindow};

pub struct AppState {
    pub config: Arc<ConfigStore>,
    pub mobile: Arc<MobileRemoteState>,
    pub discord: Arc<DiscordRpcState>,
}

#[tauri::command]
pub async fn get_config(state: State<'_, AppState>) -> Result<AcustikaConfig, String> {
    Ok(state.config.get().await)
}

#[tauri::command]
pub async fn save_config(
    state: State<'_, AppState>,
    config: AcustikaConfig,
) -> Result<AcustikaConfig, String> {
    let saved = state.config.replace(config).await?;
    let status = state.mobile.build_status().await;
    if let Ok(val) = serde_json::to_value(&status) {
        let js = format!("window.__acustikaStatusChanged?.({val});");
        let _ = state.mobile.eval_on_webview(&js);
    }
    Ok(saved)
}

#[tauri::command]
pub async fn set_fullscreen(window: WebviewWindow, enabled: bool) -> Result<(), String> {
    window.set_fullscreen(enabled).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_always_on_top(window: WebviewWindow, enabled: bool) -> Result<(), String> {
    window.set_always_on_top(enabled).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_zoom(window: WebviewWindow, factor: f64) -> Result<(), String> {
    let clamped = factor.clamp(0.5, 2.0);
    window.set_zoom(clamped).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn set_launch_on_startup(enabled: bool) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let reg_key = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
        if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            let quoted = format!("\"{}\"", exe.to_string_lossy());
            let status = std::process::Command::new("reg")
                .args([
                    "add", reg_key, "/v", "Acustika", "/t", "REG_SZ", "/d", &quoted, "/f",
                ])
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .map_err(|e| e.to_string())?;
            if !status.success() {
                return Err("No se pudo registrar el inicio automático".into());
            }
        } else {
            let _ = std::process::Command::new("reg")
                .args(["delete", reg_key, "/v", "Acustika", "/f"])
                .creation_flags(CREATE_NO_WINDOW)
                .status();
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = enabled;
    Ok(())
}

#[tauri::command]
pub async fn fetch_lyrics(query: LyricsQuery) -> Result<LyricsFetchResult, String> {
    run_lyrics_fetch(query).await
}

#[tauri::command]
pub async fn mobile_get_status(state: State<'_, AppState>) -> Result<MobileRemoteStatus, String> {
    let port = state.mobile.bound_port.load(Ordering::Relaxed);
    let exe_str = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    let (route_ip, fw) = tokio::join!(
        tokio::task::spawn_blocking(detect_default_route_ip),
        inspect_firewall(&exe_str, port),
    );
    if let Ok(ip) = route_ip {
        *state.mobile.default_route_ip.write().await = ip;
    }
    *state.mobile.firewall_status.write().await = Some(fw);
    Ok(state.mobile.build_status().await)
}

#[tauri::command]
pub async fn mobile_authorize_firewall(
    state: State<'_, AppState>,
) -> Result<MobileRemoteStatus, String> {
    let port = state.mobile.bound_port.load(Ordering::Relaxed);
    let exe_str = std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();

    let ip = tokio::task::spawn_blocking(detect_default_route_ip)
        .await
        .unwrap_or_default();
    *state.mobile.default_route_ip.write().await = ip;

    let fw = authorize_firewall(&exe_str, port).await;
    *state.mobile.firewall_status.write().await = Some(fw);
    Ok(state.mobile.build_status().await)
}

#[tauri::command]
pub async fn mobile_regenerate_pin(
    state: State<'_, AppState>,
) -> Result<MobileRemoteStatus, String> {
    state.mobile.regenerate_pin();
    Ok(state.mobile.build_status().await)
}

#[tauri::command]
pub async fn mobile_set_preferred_host(
    state: State<'_, AppState>,
    host: String,
) -> Result<MobileRemoteStatus, String> {
    state
        .config
        .update(|c| {
            c.mobile_remote.preferred_host = host;
        })
        .await?;
    Ok(state.mobile.build_status().await)
}

#[tauri::command]
pub async fn mobile_set_require_pin(
    state: State<'_, AppState>,
    require_pin: bool,
) -> Result<MobileRemoteStatus, String> {
    state
        .config
        .update(|c| {
            c.mobile_remote.require_pin = require_pin;
        })
        .await?;
    Ok(state.mobile.build_status().await)
}

#[tauri::command]
pub async fn mobile_revoke_device(
    state: State<'_, AppState>,
    device_id: String,
) -> Result<MobileRemoteStatus, String> {
    state
        .config
        .update(|c| {
            c.mobile_remote
                .authorized_devices
                .retain(|d| d.id != device_id);
        })
        .await?;
    Ok(state.mobile.build_status().await)
}

#[tauri::command]
pub async fn mobile_push_snapshot(
    state: State<'_, AppState>,
    snapshot: PlaybackSnapshot,
) -> Result<(), String> {
    {
        let mut guard = state.mobile.snapshot.write().await;
        *guard = snapshot.clone();
    }
    state.mobile.broadcast_snapshot().await;

    let cfg = state.config.get().await;
    let discord_arc = Arc::clone(&state.discord);
    let enabled = cfg.discord.enabled;
    let client_id = cfg.discord.client_id;
    let show_buttons = cfg.discord.show_buttons;

    tokio::task::spawn_blocking(move || {
        update_presence(
            &discord_arc,
            enabled,
            &client_id,
            &DiscordSongPayload {
                title: snapshot.title,
                artist: snapshot.artist,
                album: snapshot.album,
                video_id: snapshot.video_id,
                image_src: snapshot.image_src,
                duration_sec: snapshot.duration,
                elapsed_sec: snapshot.position,
                is_playing: snapshot.is_playing,
            },
            show_buttons,
        );
    });

    Ok(())
}

#[tauri::command]
pub async fn mobile_rpc_response(
    state: State<'_, AppState>,
    req_id: String,
    ok: bool,
    data: Option<Value>,
    error: Option<String>,
) -> Result<(), String> {
    state.mobile.resolve_rpc(&req_id, ok, data, error);
    Ok(())
}
