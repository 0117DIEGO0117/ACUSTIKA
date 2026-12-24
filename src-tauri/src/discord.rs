use serde_json::json;
use std::io::{Read, Write};
use std::sync::{Arc, Mutex};

#[derive(Debug, Clone, Default)]
pub struct DiscordSongPayload {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub video_id: String,
    pub image_src: String,
    pub duration_sec: f64,
    pub elapsed_sec: f64,
    pub is_playing: bool,
}

/// Connection state for the optional Discord Rich Presence named-pipe client.
#[derive(Default)]
pub struct DiscordRpcState {
    connected_client_id: Mutex<String>,
    pipe: Mutex<Option<std::fs::File>>,
}

#[cfg(target_os = "windows")]
fn open_discord_pipe() -> Option<std::fs::File> {
    use std::fs::OpenOptions;
    for idx in 0..=9 {
        let path = format!(r"\\.\pipe\discord-ipc-{idx}");
        if let Ok(file) = OpenOptions::new().read(true).write(true).open(&path) {
            return Some(file);
        }
    }
    None
}

#[cfg(not(target_os = "windows"))]
fn open_discord_pipe() -> Option<std::fs::File> {
    None
}

fn write_frame(file: &mut std::fs::File, opcode: u32, payload: &serde_json::Value) -> bool {
    let body = payload.to_string().into_bytes();
    let len = body.len() as u32;
    let mut packet = Vec::with_capacity(8 + body.len());
    packet.extend_from_slice(&opcode.to_le_bytes());
    packet.extend_from_slice(&len.to_le_bytes());
    packet.extend_from_slice(&body);

    if file.write_all(&packet).is_err() {
        return false;
    }
    let _ = file.flush();
    true
}

fn read_frame_discard(file: &mut std::fs::File) -> bool {
    let mut header = [0u8; 8];
    if file.read_exact(&mut header).is_err() {
        return false;
    }
    let len = u32::from_le_bytes([header[4], header[5], header[6], header[7]]) as usize;
    if len > 65_536 {
        return false;
    }
    let mut buf = vec![0u8; len];
    file.read_exact(&mut buf).is_ok()
}

/// Pushes the active track state to Discord Desktop over its local IPC pipe.
pub fn update_presence(
    state: &Arc<DiscordRpcState>,
    enabled: bool,
    client_id: &str,
    song: &DiscordSongPayload,
    show_buttons: bool,
) {
    let trimmed_id = client_id.trim();
    if !enabled || trimmed_id.is_empty() || song.title.trim().is_empty() {
        let mut guard = state.pipe.lock().unwrap_or_else(|e| e.into_inner());
        *guard = None;
        return;
    }

    let mut id_guard = state
        .connected_client_id
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    let mut pipe_guard = state.pipe.lock().unwrap_or_else(|e| e.into_inner());

    if *id_guard != trimmed_id {
        *pipe_guard = None;
        *id_guard = trimmed_id.to_string();
    }

    if pipe_guard.is_none() {
        if let Some(mut f) = open_discord_pipe() {
            let handshake = json!({ "v": 1, "client_id": trimmed_id });
            if write_frame(&mut f, 0, &handshake) && read_frame_discard(&mut f) {
                *pipe_guard = Some(f);
            }
        }
    }

    let Some(file) = pipe_guard.as_mut() else {
        return;
    };

    let now_unix = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);

    let mut activity = json!({
        "type": 2,
        "details": if song.title.chars().count() < 2 { format!("{} ", song.title) } else { song.title.clone() },
        "state": if song.artist.trim().is_empty() { "Acustika".to_string() } else { song.artist.clone() },
    });

    if !song.image_src.trim().is_empty() {
        activity["assets"] = json!({
            "large_image": song.image_src,
            "large_text": if song.album.trim().is_empty() { "Acustika" } else { song.album.as_str() }
        });
    }

    if song.is_playing && song.duration_sec > 0.0 && now_unix > 0 {
        let start = now_unix - song.elapsed_sec.max(0.0) as i64;
        let end = start + song.duration_sec as i64;
        activity["timestamps"] = json!({ "start": start, "end": end });
    }

    if show_buttons && !song.video_id.trim().is_empty() {
        activity["buttons"] = json!([
            {
                "label": "Escuchar en YouTube Music",
                "url": format!("https://music.youtube.com/watch?v={}", song.video_id)
            }
        ]);
    }

    let payload = json!({
        "cmd": "SET_ACTIVITY",
        "args": {
            "pid": std::process::id(),
            "activity": activity
        },
        "nonce": format!("{now_unix}-{}", song.video_id)
    });

    if !write_frame(file, 1, &payload) {
        *pipe_guard = None;
    }
}
