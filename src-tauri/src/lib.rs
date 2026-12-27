pub mod commands;
pub mod config;
pub mod discord;
pub mod firewall;
pub mod lyrics;
pub mod mobile_remote;

use commands::AppState;
use config::{AcustikaConfig, ConfigStore};
use discord::DiscordRpcState;
use mobile_remote::MobileRemoteState;
use std::sync::Arc;
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tokio::sync::Notify;

const BRIDGE_SCRIPT: &str = include_str!("../generated/acustika-bridge.iife.js");

fn is_valid_google_suffix(suffix: &str) -> bool {
    const SECOND_LEVEL: &[&str] = &["com", "co", "org", "net", "edu", "gov", "ac", "ne", "or"];
    if suffix.is_empty() {
        return false;
    }
    let parts: Vec<&str> = suffix.split('.').collect();
    match parts.as_slice() {
        [a] => *a == "com" || (a.len() == 2 && a.bytes().all(|b| b.is_ascii_lowercase())),
        [a, b] => {
            SECOND_LEVEL.contains(a) && b.len() == 2 && b.bytes().all(|c| c.is_ascii_lowercase())
        }
        _ => false,
    }
}

fn is_valid_subdomain_prefix(prefix: &str) -> bool {
    !prefix.is_empty()
        && !prefix.starts_with('.')
        && !prefix.ends_with('.')
        && prefix
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-' || b == b'.')
}

fn is_google_domain(lower: &str) -> bool {
    if let Some(suffix) = lower.strip_prefix("google.") {
        return is_valid_google_suffix(suffix);
    }
    if let Some((sub, suffix)) = lower.split_once(".google.") {
        return is_valid_subdomain_prefix(sub) && is_valid_google_suffix(suffix);
    }
    false
}

fn is_exact_or_subdomain(lower: &str, domain: &str) -> bool {
    lower == domain
        || lower
            .strip_suffix(domain)
            .is_some_and(|prefix| prefix.ends_with('.'))
}

pub(crate) fn is_allowed_webview_host(host: &str) -> bool {
    let lower = host.to_ascii_lowercase();
    is_google_domain(&lower)
        || is_exact_or_subdomain(&lower, "youtube.com")
        || is_exact_or_subdomain(&lower, "ytimg.com")
        || is_exact_or_subdomain(&lower, "ggpht.com")
        || is_exact_or_subdomain(&lower, "gstatic.com")
        || is_exact_or_subdomain(&lower, "googleusercontent.com")
        || is_exact_or_subdomain(&lower, "googleapis.com")
        || is_exact_or_subdomain(&lower, "googlevideo.com")
        || is_exact_or_subdomain(&lower, "withgoogle.com")
        || is_exact_or_subdomain(&lower, "goog")
        || lower == "g.co"
}

#[cfg(target_os = "windows")]
fn open_url_in_system_browser(url: &str) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    let _ = std::process::Command::new("rundll32.exe")
        .args(["url.dll,FileProtocolHandler", url])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn();
}

#[cfg(not(target_os = "windows"))]
fn open_url_in_system_browser(url: &str) {
    let _ = std::process::Command::new("xdg-open").arg(url).spawn();
}

/// Returns `true` when navigation may remain inside the desktop webview;
/// external HTTP(S) destinations are delegated to the system browser.
fn allow_or_open_external(target: &url::Url) -> bool {
    let scheme = target.scheme();
    if scheme == "http" || scheme == "https" {
        if target.host_str().is_some_and(is_allowed_webview_host) {
            return true;
        }
        open_url_in_system_browser(target.as_str());
        return false;
    }
    true
}

fn eval_main_window(app: &tauri::AppHandle, js: &str) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.eval(js);
    }
}

fn toggle_main_window(app: &tauri::AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        if win.is_visible().unwrap_or(true) {
            let _ = win.hide();
        } else {
            let _ = win.show();
            let _ = win.unminimize();
            let _ = win.set_focus();
        }
    }
}

fn resolve_start_url(cfg: &AcustikaConfig) -> url::Url {
    let raw = match cfg.start_page.as_str() {
        "explore" => "https://music.youtube.com/explore",
        "library" => "https://music.youtube.com/library",
        "liked" => "https://music.youtube.com/playlist?list=LM",
        "last" if !cfg.last_url.trim().is_empty() => cfg.last_url.trim(),
        _ => "https://music.youtube.com/",
    };
    if let Ok(parsed) = raw.parse::<url::Url>() {
        if parsed
            .host_str()
            .is_some_and(|h| h.eq_ignore_ascii_case("music.youtube.com"))
        {
            return parsed;
        }
    }
    "https://music.youtube.com".parse().expect("valid YTM URL")
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let config_store = Arc::new(ConfigStore::load());
    let initial_cfg = tauri::async_runtime::block_on(config_store.get());
    let mobile_state = MobileRemoteState::new(Arc::clone(&config_store));
    let discord_state = Arc::new(DiscordRpcState::default());

    let state = AppState {
        config: Arc::clone(&config_store),
        mobile: Arc::clone(&mobile_state),
        discord: Arc::clone(&discord_state),
    };

    let mobile_for_setup = Arc::clone(&mobile_state);
    let config_for_events = Arc::clone(&config_store);

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(win) = app.get_webview_window("main") {
                let _ = win.show();
                let _ = win.unminimize();
                let _ = win.set_focus();
            }
        }))
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            commands::get_config,
            commands::save_config,
            commands::set_fullscreen,
            commands::set_always_on_top,
            commands::set_zoom,
            commands::set_launch_on_startup,
            commands::fetch_lyrics,
            commands::mobile_get_status,
            commands::mobile_authorize_firewall,
            commands::mobile_regenerate_pin,
            commands::mobile_set_preferred_host,
            commands::mobile_set_require_pin,
            commands::mobile_revoke_device,
            commands::mobile_push_snapshot,
            commands::mobile_rpc_response,
        ])
        .setup(move |app| {
            let handle = app.handle().clone();
            mobile_for_setup.attach_app(handle.clone());

            let yt_url = resolve_start_url(&initial_cfg);

            let nav_handle = app.handle().clone();
            let mut win_builder =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::External(yt_url))
                    .title("Acustika")
                    .inner_size(initial_cfg.window.width, initial_cfg.window.height)
                    .min_inner_size(760.0, 480.0)
                    .initialization_script(BRIDGE_SCRIPT)
                    .on_navigation(allow_or_open_external)
                    .on_new_window(move |target, _features| {
                        if !allow_or_open_external(&target) {
                            return tauri::webview::NewWindowResponse::Deny;
                        }
                        if target
                            .host_str()
                            .is_some_and(|h| h.eq_ignore_ascii_case("music.youtube.com"))
                        {
                            if let Some(main_win) = nav_handle.get_webview_window("main") {
                                let _ = main_win.navigate(target);
                            }
                            return tauri::webview::NewWindowResponse::Deny;
                        }
                        tauri::webview::NewWindowResponse::Allow
                    });

            if let (Some(x), Some(y)) = (initial_cfg.window.x, initial_cfg.window.y) {
                win_builder = win_builder.position(f64::from(x), f64::from(y));
            }
            if initial_cfg.window.maximized {
                win_builder = win_builder.maximized(true);
            }
            if initial_cfg.always_on_top {
                win_builder = win_builder.always_on_top(true);
            }

            let main_window = win_builder.build()?;
            let _ = main_window.remove_menu();
            if (initial_cfg.zoom_factor - 1.0).abs() > 0.01 {
                let _ = main_window.set_zoom(initial_cfg.zoom_factor.clamp(0.5, 2.0));
            }

            // Debounced window bounds persistence
            let bounds_notify = Arc::new(Notify::new());
            let bounds_cfg = Arc::clone(&config_for_events);
            let bounds_win = main_window.clone();
            let bounds_rx = Arc::clone(&bounds_notify);
            tauri::async_runtime::spawn(async move {
                loop {
                    bounds_rx.notified().await;
                    tokio::time::sleep(std::time::Duration::from_millis(500)).await;
                    let max = bounds_win.is_maximized().unwrap_or(false);
                    let scale = bounds_win.scale_factor().unwrap_or(1.0);
                    let size = bounds_win.inner_size().ok().map(|s| {
                        let ls: LogicalSize<f64> = s.to_logical(scale);
                        (ls.width, ls.height)
                    });
                    let pos = bounds_win.outer_position().ok().map(|p| {
                        let lp: LogicalPosition<i32> = p.to_logical(scale);
                        (lp.x, lp.y)
                    });
                    let _ = bounds_cfg
                        .update(|cfg| {
                            cfg.window.maximized = max;
                            if !max {
                                if let Some((w, h)) = size {
                                    if w >= 600.0 && h >= 400.0 {
                                        cfg.window.width = w;
                                        cfg.window.height = h;
                                    }
                                }
                                if let Some((x, y)) = pos {
                                    cfg.window.x = Some(x);
                                    cfg.window.y = Some(y);
                                }
                            }
                        })
                        .await;
                }
            });

            let close_cfg = Arc::clone(&config_for_events);
            let win_ref = main_window.clone();
            main_window.on_window_event(move |event| match event {
                WindowEvent::CloseRequested { api, .. } => {
                    let cfg = tauri::async_runtime::block_on(close_cfg.get());
                    if cfg.tray {
                        api.prevent_close();
                        let _ = win_ref.hide();
                    }
                }
                WindowEvent::Resized(_) | WindowEvent::Moved(_) => {
                    bounds_notify.notify_one();
                }
                _ => {}
            });

            // Build system tray localized to configured language
            let is_es = initial_cfg.language == "es";
            let show_item = MenuItemBuilder::with_id(
                "show",
                if is_es {
                    "Mostrar / Ocultar"
                } else {
                    "Show / Hide"
                },
            )
            .build(app)?;
            let play_item = MenuItemBuilder::with_id(
                "play_pause",
                if is_es {
                    "Reproducir / Pausar"
                } else {
                    "Play / Pause"
                },
            )
            .build(app)?;
            let prev_item =
                MenuItemBuilder::with_id("previous", if is_es { "Anterior" } else { "Previous" })
                    .build(app)?;
            let next_item =
                MenuItemBuilder::with_id("next", if is_es { "Siguiente" } else { "Next" })
                    .build(app)?;
            let immersive_item = MenuItemBuilder::with_id(
                "immersive",
                if is_es {
                    "Modo Inmersivo (Shift+F)"
                } else {
                    "Immersive Mode (Shift+F)"
                },
            )
            .build(app)?;
            let stage_item = MenuItemBuilder::with_id(
                "stage",
                if is_es {
                    "Vista Liquid Stage (Shift+L)"
                } else {
                    "Liquid Stage (Shift+L)"
                },
            )
            .build(app)?;
            let mobile_item = MenuItemBuilder::with_id(
                "mobile",
                if is_es {
                    "Control Móvil (QR)"
                } else {
                    "Mobile Remote (QR)"
                },
            )
            .build(app)?;
            let settings_item = MenuItemBuilder::with_id(
                "settings",
                if is_es {
                    "Configuración Acustika"
                } else {
                    "Acustika Settings"
                },
            )
            .build(app)?;
            let quit_item = MenuItemBuilder::with_id("quit", if is_es { "Salir" } else { "Quit" })
                .build(app)?;

            let tray_menu = MenuBuilder::new(app)
                .items(&[
                    &show_item,
                    &play_item,
                    &prev_item,
                    &next_item,
                    &stage_item,
                    &immersive_item,
                    &mobile_item,
                    &settings_item,
                    &quit_item,
                ])
                .build()?;

            let mut tray_builder = TrayIconBuilder::with_id("acustika-tray")
                .tooltip("Acustika")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => toggle_main_window(app),
                    "play_pause" => {
                        eval_main_window(app, "window.__acustikaPlayerCmd?.('toggle-play');")
                    }
                    "previous" => {
                        eval_main_window(app, "window.__acustikaPlayerCmd?.('previous');")
                    }
                    "next" => eval_main_window(app, "window.__acustikaPlayerCmd?.('next');"),
                    "stage" => eval_main_window(app, "window.__acustikaOpenStage?.();"),
                    "immersive" => {
                        eval_main_window(app, "window.__acustikaPlayerCmd?.('immersive-toggle');")
                    }
                    "mobile" => eval_main_window(app, "window.__acustikaOpenMobileModal?.();"),
                    "settings" => eval_main_window(app, "window.__acustikaOpenSettings?.();"),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_main_window(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app)?;

            // Start Axum Mobile Remote & local API servers
            let st_srv = Arc::clone(&mobile_for_setup);
            tauri::async_runtime::spawn(async move {
                mobile_remote::start_servers(st_srv).await;
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error running Acustika");
}

#[cfg(test)]
mod tests {
    use super::is_allowed_webview_host;

    #[test]
    fn allows_youtube_and_regional_google_auth_hosts() {
        assert!(is_allowed_webview_host("music.youtube.com"));
        assert!(is_allowed_webview_host("youtube.com"));
        assert!(is_allowed_webview_host("www.youtube.com"));
        assert!(is_allowed_webview_host("accounts.youtube.com"));
        assert!(is_allowed_webview_host("accounts.google.com"));
        assert!(is_allowed_webview_host("accounts.google.com.co"));
        assert!(is_allowed_webview_host("www.google.es"));
        assert!(is_allowed_webview_host("gds.google.com"));
        assert!(is_allowed_webview_host("myaccount.google.com"));
        assert!(is_allowed_webview_host("google.com"));
        assert!(is_allowed_webview_host("accounts.goog"));
    }

    #[test]
    fn rejects_third_party_or_lookalike_hosts() {
        assert!(!is_allowed_webview_host("github.com"));
        assert!(!is_allowed_webview_host("evil-google.com"));
        assert!(!is_allowed_webview_host("google.com.evil.org"));
        assert!(!is_allowed_webview_host("accounts.google.evil.com"));
        assert!(!is_allowed_webview_host("notyoutube.com"));
    }
}
