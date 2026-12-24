use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsQuery {
    pub provider: String,
    pub video_id: String,
    pub title: String,
    pub artist: String,
    pub album: Option<String>,
    pub duration_sec: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsFetchResult {
    pub status: String,
    pub synced_lyrics: Option<String>,
    pub plain_lyrics: Option<String>,
    pub source_label: String,
}

fn build_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(8))
        .user_agent("Acustika/1.0 (+https://github.com/0117DIEGO0117/acustika)")
        .build()
        .map_err(|e| e.to_string())
}

fn clean_title(raw: &str) -> String {
    let mut s = raw.trim().to_string();
    for marker in [
        "(Official Video)",
        "(Official Music Video)",
        "(Official Audio)",
        "(Lyrics)",
        "(Letra)",
        "[Official Video]",
        "[Official Audio]",
        "(Video Oficial)",
    ] {
        if let Some(pos) = s.to_lowercase().find(&marker.to_lowercase()) {
            s.replace_range(pos..pos + marker.len(), "");
        }
    }
    s.trim().to_string()
}

pub async fn fetch_lyrics(query: LyricsQuery) -> Result<LyricsFetchResult, String> {
    match query.provider.as_str() {
        "LRCLib" => fetch_lrclib(&query).await,
        "YTMusic" => fetch_ytmusic(&query).await,
        "LyricsGenius" => fetch_genius(&query).await,
        other => Err(format!("Proveedor desconocido: {other}")),
    }
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct LrcLibTrack {
    track_name: Option<String>,
    artist_name: Option<String>,
    duration: Option<f64>,
    synced_lyrics: Option<String>,
    plain_lyrics: Option<String>,
}

fn pick_best_lrclib(items: Vec<LrcLibTrack>, query: &LyricsQuery) -> Option<LrcLibTrack> {
    let target_dur = query.duration_sec.unwrap_or(0.0);
    items.into_iter().max_by_key(|item| {
        let has_synced = item
            .synced_lyrics
            .as_deref()
            .is_some_and(|s| !s.trim().is_empty());
        let has_plain = item
            .plain_lyrics
            .as_deref()
            .is_some_and(|s| !s.trim().is_empty());
        if !has_synced && !has_plain {
            return i64::MIN;
        }
        let mut score: i64 = if has_synced { 1000 } else { 200 };
        if let Some(dur) = item.duration {
            if target_dur > 0.0 {
                let diff = (dur - target_dur).abs();
                score -= (diff * 10.0) as i64;
            }
        }
        if let Some(tn) = item.track_name.as_deref() {
            if tn.eq_ignore_ascii_case(query.title.trim()) {
                score += 150;
            }
        }
        if let Some(an) = item.artist_name.as_deref() {
            if an.to_lowercase().contains(&query.artist.to_lowercase())
                || query.artist.to_lowercase().contains(&an.to_lowercase())
            {
                score += 100;
            }
        }
        score
    })
}

async fn fetch_lrclib(query: &LyricsQuery) -> Result<LyricsFetchResult, String> {
    let client = build_client()?;
    let title = clean_title(&query.title);
    let artist = query.artist.trim();

    let mut params = vec![
        ("artist_name", artist.to_string()),
        ("track_name", title.clone()),
    ];
    if let Some(album) = query.album.as_deref().filter(|s| !s.trim().is_empty()) {
        params.push(("album_name", album.trim().to_string()));
    }
    if let Some(dur) = query.duration_sec.filter(|&d| d > 0.0) {
        params.push(("duration", format!("{}", dur.round() as u64)));
    }

    if let Ok(resp) = client
        .get("https://lrclib.net/api/get")
        .query(&params)
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(track) = resp.json::<LrcLibTrack>().await {
                let has_any = track
                    .synced_lyrics
                    .as_deref()
                    .is_some_and(|s| !s.trim().is_empty())
                    || track
                        .plain_lyrics
                        .as_deref()
                        .is_some_and(|s| !s.trim().is_empty());
                if has_any {
                    return Ok(LyricsFetchResult {
                        status: "success".into(),
                        synced_lyrics: track.synced_lyrics,
                        plain_lyrics: track.plain_lyrics,
                        source_label: "LRCLib".into(),
                    });
                }
            }
        }
    }

    if let Ok(resp) = client
        .get("https://lrclib.net/api/search")
        .query(&[("artist_name", artist), ("track_name", title.as_str())])
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(list) = resp.json::<Vec<LrcLibTrack>>().await {
                if let Some(best) = pick_best_lrclib(list, query) {
                    return Ok(LyricsFetchResult {
                        status: "success".into(),
                        synced_lyrics: best.synced_lyrics,
                        plain_lyrics: best.plain_lyrics,
                        source_label: "LRCLib".into(),
                    });
                }
            }
        }
    }

    let combined = format!("{title} {artist}").trim().to_string();
    let resp = client
        .get("https://lrclib.net/api/search")
        .query(&[("q", combined.as_str())])
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if resp.status().is_success() {
        let list = resp.json::<Vec<LrcLibTrack>>().await.unwrap_or_default();
        if let Some(best) = pick_best_lrclib(list, query) {
            return Ok(LyricsFetchResult {
                status: "success".into(),
                synced_lyrics: best.synced_lyrics,
                plain_lyrics: best.plain_lyrics,
                source_label: "LRCLib".into(),
            });
        }
    }

    Ok(LyricsFetchResult {
        status: "not_found".into(),
        synced_lyrics: None,
        plain_lyrics: None,
        source_label: "LRCLib".into(),
    })
}

fn extract_runs_text(node: &Value) -> String {
    if let Some(s) = node.get("simpleText").and_then(|v| v.as_str()) {
        return s.to_string();
    }
    node.get("runs")
        .and_then(|r| r.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| item.get("text").and_then(|t| t.as_str()))
                .collect::<Vec<_>>()
                .join("")
        })
        .unwrap_or_default()
}

fn find_lyrics_browse_id(val: &Value) -> Option<String> {
    match val {
        Value::Object(map) => {
            if let Some(tab) = map.get("tabRenderer") {
                if let Some(ep) = tab.get("endpoint").and_then(|e| e.get("browseEndpoint")) {
                    let page_type = ep
                        .pointer("/browseEndpointContextSupportedConfigs/browseEndpointContextMusicConfig/pageType")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    if page_type == "MUSIC_PAGE_TYPE_TRACK_LYRICS" {
                        if let Some(bid) = ep.get("browseId").and_then(|v| v.as_str()) {
                            return Some(bid.to_string());
                        }
                    }
                }
            }
            for child in map.values() {
                if let Some(found) = find_lyrics_browse_id(child) {
                    return Some(found);
                }
            }
            None
        }
        Value::Array(arr) => arr.iter().find_map(find_lyrics_browse_id),
        _ => None,
    }
}

fn ms_to_lrc(ms: u64) -> String {
    let mins = ms / 60_000;
    let secs = (ms % 60_000) / 1000;
    let centis = (ms % 1000) / 10;
    format!("[{mins:02}:{secs:02}.{centis:02}]")
}

fn find_timed_lyrics(val: &Value) -> Option<String> {
    match val {
        Value::Object(map) => {
            if let Some(timed) = map.get("timedLyricsData").and_then(|v| v.as_array()) {
                let mut lines = Vec::new();
                for entry in timed {
                    let text = entry
                        .get("lyricLine")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim();
                    let start_ms = entry
                        .pointer("/cueRange/startTimeMilliseconds")
                        .and_then(|v| v.as_str())
                        .and_then(|s| s.parse::<u64>().ok());
                    if let Some(ms) = start_ms {
                        lines.push(format!("{}{text}", ms_to_lrc(ms)));
                    }
                }
                if !lines.is_empty() {
                    return Some(lines.join("\n"));
                }
            }
            for child in map.values() {
                if let Some(found) = find_timed_lyrics(child) {
                    return Some(found);
                }
            }
            None
        }
        Value::Array(arr) => arr.iter().find_map(find_timed_lyrics),
        _ => None,
    }
}

fn find_plain_lyrics(val: &Value) -> Option<String> {
    match val {
        Value::Object(map) => {
            if let Some(shelf) = map.get("musicDescriptionShelfRenderer") {
                let txt = extract_runs_text(shelf.get("description").unwrap_or(&Value::Null));
                if !txt.trim().is_empty() {
                    return Some(txt);
                }
            }
            for child in map.values() {
                if let Some(found) = find_plain_lyrics(child) {
                    return Some(found);
                }
            }
            None
        }
        Value::Array(arr) => arr.iter().find_map(find_plain_lyrics),
        _ => None,
    }
}

async fn fetch_ytmusic(query: &LyricsQuery) -> Result<LyricsFetchResult, String> {
    if query.video_id.trim().is_empty() {
        return Ok(LyricsFetchResult {
            status: "not_found".into(),
            synced_lyrics: None,
            plain_lyrics: None,
            source_label: "YouTube Music".into(),
        });
    }

    let client = build_client()?;
    let context = json!({
        "client": {
            "clientName": "WEB_REMIX",
            "clientVersion": "1.20250401.01.00",
            "hl": "es"
        }
    });

    let next_resp: Value = client
        .post("https://music.youtube.com/youtubei/v1/next?prettyPrint=false")
        .header("Origin", "https://music.youtube.com")
        .header("Referer", "https://music.youtube.com/")
        .json(&json!({
            "context": context,
            "videoId": query.video_id,
            "enablePersistentPlaylistPanel": true,
            "isAudioOnly": true
        }))
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let Some(browse_id) = find_lyrics_browse_id(&next_resp) else {
        return Ok(LyricsFetchResult {
            status: "not_found".into(),
            synced_lyrics: None,
            plain_lyrics: None,
            source_label: "YouTube Music".into(),
        });
    };

    let browse_body = json!({
        "context": context,
        "browseId": browse_id
    });

    let browse_json = match client
        .post("https://ytmbrowseproxy.zvz.be/browse?prettyPrint=false")
        .timeout(Duration::from_secs(6))
        .json(&browse_body)
        .send()
        .await
    {
        Ok(r) if r.status().is_success() => r.json::<Value>().await.ok(),
        _ => None,
    };

    let browse_val = match browse_json {
        Some(v) => v,
        None => client
            .post("https://music.youtube.com/youtubei/v1/browse?prettyPrint=false")
            .header("Origin", "https://music.youtube.com")
            .header("Referer", "https://music.youtube.com/")
            .json(&browse_body)
            .send()
            .await
            .map_err(|e| e.to_string())?
            .json()
            .await
            .map_err(|e| e.to_string())?,
    };

    if let Some(synced) = find_timed_lyrics(&browse_val) {
        return Ok(LyricsFetchResult {
            status: "success".into(),
            synced_lyrics: Some(synced),
            plain_lyrics: None,
            source_label: "YouTube Music".into(),
        });
    }

    if let Some(plain) = find_plain_lyrics(&browse_val) {
        return Ok(LyricsFetchResult {
            status: "success".into(),
            synced_lyrics: None,
            plain_lyrics: Some(plain),
            source_label: "YouTube Music".into(),
        });
    }

    Ok(LyricsFetchResult {
        status: "not_found".into(),
        synced_lyrics: None,
        plain_lyrics: None,
        source_label: "YouTube Music".into(),
    })
}

fn decode_basic_html_entities(s: &str) -> String {
    s.replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#x27;", "'")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&nbsp;", " ")
}

fn strip_html_lyrics(html: &str) -> Option<String> {
    let mut blocks = Vec::new();
    let mut search_from = 0usize;
    let needle = "data-lyrics-container=\"true\"";

    while let Some(rel) = html[search_from..].find(needle) {
        let marker_pos = search_from + rel;
        let Some(tag_end_rel) = html[marker_pos..].find('>') else {
            break;
        };
        let content_start = marker_pos + tag_end_rel + 1;
        // Walk balanced nested <div> inside Lyrics__Container using byte prefixes
        // (ASCII tags cannot collide with UTF-8 multi-byte sequences)
        let bytes = html.as_bytes();
        let mut depth: i32 = 1;
        let mut i = content_start;
        while i < bytes.len() && depth > 0 {
            if bytes[i..].starts_with(b"<div")
                && matches!(bytes.get(i + 4), Some(b'>' | b' ' | b'\t' | b'\r' | b'\n'))
            {
                depth += 1;
                i += 4;
            } else if bytes[i..].starts_with(b"</div>") {
                depth -= 1;
                if depth == 0 {
                    break;
                }
                i += 6;
            } else {
                i += 1;
            }
        }
        let end = i.min(bytes.len());
        let Ok(slice) = std::str::from_utf8(&bytes[content_start..end]) else {
            break;
        };
        let mut normalized = slice
            .replace("<br/>", "\n")
            .replace("<br />", "\n")
            .replace("<br>", "\n")
            .replace("</p>", "\n");

        // Strip remaining tags
        let mut plain = String::with_capacity(normalized.len());
        let mut in_tag = false;
        for ch in normalized.drain(..) {
            if ch == '<' {
                in_tag = true;
            } else if ch == '>' {
                in_tag = false;
            } else if !in_tag {
                plain.push(ch);
            }
        }
        let cleaned = decode_basic_html_entities(&plain).trim().to_string();
        if !cleaned.is_empty() {
            blocks.push(cleaned);
        }
        search_from = if depth == 0 {
            i.saturating_add(6).min(html.len())
        } else {
            html.len()
        };
    }

    if blocks.is_empty() {
        None
    } else {
        Some(blocks.join("\n\n"))
    }
}

async fn fetch_genius(query: &LyricsQuery) -> Result<LyricsFetchResult, String> {
    let client = build_client()?;
    let title = clean_title(&query.title);
    let q = format!("{} {}", query.artist.trim(), title)
        .trim()
        .to_string();

    let search_json: Value = client
        .get("https://genius.com/api/search/song")
        .query(&[("q", q.as_str()), ("page", "1"), ("per_page", "5")])
        .send()
        .await
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;

    let song_url = search_json
        .pointer("/response/sections/0/hits/0/result/url")
        .and_then(|v| v.as_str())
        .map(str::to_string);

    let Some(url) = song_url else {
        return Ok(LyricsFetchResult {
            status: "not_found".into(),
            synced_lyrics: None,
            plain_lyrics: None,
            source_label: "LyricsGenius".into(),
        });
    };

    let page_html = client
        .get(url)
        .send()
        .await
        .map_err(|e| e.to_string())?
        .text()
        .await
        .map_err(|e| e.to_string())?;

    if let Some(plain) = strip_html_lyrics(&page_html) {
        return Ok(LyricsFetchResult {
            status: "success".into(),
            synced_lyrics: None,
            plain_lyrics: Some(plain),
            source_label: "LyricsGenius".into(),
        });
    }

    Ok(LyricsFetchResult {
        status: "not_found".into(),
        synced_lyrics: None,
        plain_lyrics: None,
        source_label: "LyricsGenius".into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cleans_video_suffixes() {
        assert_eq!(clean_title("Mi Canción (Official Video)"), "Mi Canción");
    }

    #[test]
    fn strips_genius_div_preserving_newlines() {
        let html = r#"<div data-lyrics-container="true">Primera linea<br/><span>Segunda</span><br>Tercera &amp; final</div>"#;
        let parsed = strip_html_lyrics(html).unwrap();
        assert_eq!(parsed, "Primera linea\nSegunda\nTercera & final");
    }

    #[test]
    fn strips_genius_div_with_multibyte_utf8() {
        let html =
            r#"<div data-lyrics-container="true">Canción güera <div>anidado</div> y ♪ café</div>"#;
        let parsed = strip_html_lyrics(html).unwrap();
        assert_eq!(parsed, "Canción güera anidado y ♪ café");
    }
}
