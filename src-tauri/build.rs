fn main() {
    let manifest = tauri_build::AppManifest::new().commands(&[
        "get_config",
        "save_config",
        "set_fullscreen",
        "set_always_on_top",
        "set_zoom",
        "set_launch_on_startup",
        "fetch_lyrics",
        "mobile_get_status",
        "mobile_authorize_firewall",
        "mobile_regenerate_pin",
        "mobile_set_preferred_host",
        "mobile_set_require_pin",
        "mobile_revoke_device",
        "mobile_push_snapshot",
        "mobile_rpc_response",
    ]);

    let attributes = tauri_build::Attributes::new().app_manifest(manifest);
    tauri_build::try_build(attributes).expect("failed to run tauri-build");
}
