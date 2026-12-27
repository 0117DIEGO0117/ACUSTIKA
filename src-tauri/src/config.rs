use rand::{distributions::Alphanumeric, Rng};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Arc;
use tokio::sync::RwLock;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct WindowBoundsConfig {
    pub width: f64,
    pub height: f64,
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub maximized: bool,
}

impl Default for WindowBoundsConfig {
    fn default() -> Self {
        Self {
            width: 1100.0,
            height: 550.0,
            x: None,
            y: None,
            maximized: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AlbumColorThemeConfig {
    pub enabled: bool,
    pub ratio: f64,
    pub enable_seekbar: bool,
}

impl Default for AlbumColorThemeConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            ratio: 0.5,
            enable_seekbar: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AmbientModeConfig {
    pub enabled: bool,
    pub blur: u32,
    pub opacity: f64,
    pub size: u32,
    pub fullscreen: bool,
}

impl Default for AmbientModeConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            blur: 100,
            opacity: 1.0,
            size: 100,
            fullscreen: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TransparentPlayerConfig {
    pub enabled: bool,
    pub opacity: f64,
}

impl Default for TransparentPlayerConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            opacity: 0.5,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct VideoToggleConfig {
    pub enabled: bool,
    pub hide_video: bool,
    pub mode: String,
    pub align: String,
}

impl Default for VideoToggleConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            hide_video: false,
            mode: "custom".to_string(),
            align: "left".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SyncedLyricsConfig {
    pub enabled: bool,
    pub precise_timing: bool,
    pub show_inexact: bool,
    pub show_time_codes: bool,
    pub default_text: String,
    pub line_effect: String,
    pub romanization: bool,
    pub preferred_provider: Option<String>,
}

impl Default for SyncedLyricsConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            precise_timing: true,
            show_inexact: true,
            show_time_codes: false,
            default_text: "♪".to_string(),
            line_effect: "fancy".to_string(),
            romanization: true,
            preferred_provider: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ImmersiveConfig {
    pub enabled: bool,
    pub layout: String,
    pub cover_shape: String,
    pub cover_size: String,
    pub cover_glow: bool,
    pub show_controls: bool,
    pub lyrics_align: String,
    pub lyrics_theme: String,
    pub lyrics_size: String,
    pub show_romanization: bool,
    pub background_style: String,
    pub bg_dim: u32,
    pub use_os_fullscreen: bool,
}

impl Default for ImmersiveConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            layout: "cover-left".to_string(),
            cover_shape: "vinyl".to_string(),
            cover_size: "medium".to_string(),
            cover_glow: true,
            show_controls: true,
            lyrics_align: "center".to_string(),
            lyrics_theme: "glass-glow".to_string(),
            lyrics_size: "large".to_string(),
            show_romanization: true,
            background_style: "ambient-glow".to_string(),
            bg_dim: 15,
            use_os_fullscreen: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AuthorizedDevice {
    pub id: String,
    pub name: String,
    pub added_at: i64,
    pub last_seen_at: i64,
}

impl Default for AuthorizedDevice {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: "Mobile device".to_string(),
            added_at: 0,
            last_seen_at: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MobileRemoteConfig {
    pub enabled: bool,
    pub port: u16,
    pub require_pin: bool,
    pub secret: String,
    pub preferred_host: String,
    pub authorized_devices: Vec<AuthorizedDevice>,
}

impl Default for MobileRemoteConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            port: 26540,
            require_pin: true,
            secret: String::new(),
            preferred_host: String::new(),
            authorized_devices: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DiscordConfig {
    pub enabled: bool,
    pub client_id: String,
    pub show_buttons: bool,
}

impl Default for DiscordConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            client_id: String::new(),
            show_buttons: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StageVisualsConfig {
    pub enabled: bool,
    pub start_on_launch: bool,
    pub style: String,
    pub material: String,
    pub layout: String,
    pub other_songs: String,
    pub theme: String,
    pub album_backdrop: bool,
    pub show_clock: bool,
    pub fluid_intensity: f64,
}

impl Default for StageVisualsConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            start_on_launch: false,
            style: "stage".to_string(),
            material: "liquid-glass".to_string(),
            layout: "lyric-focus".to_string(),
            other_songs: "dimmed".to_string(),
            theme: "auto".to_string(),
            album_backdrop: true,
            show_clock: true,
            fluid_intensity: 1.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EqualizerConfig {
    pub enabled: bool,
    pub preset: String,
    pub bands: [f64; 5],
}

impl Default for EqualizerConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            preset: "flat".to_string(),
            bands: [0.0; 5],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CrossfadeConfig {
    pub enabled: bool,
    pub duration_sec: f64,
}

impl Default for CrossfadeConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            duration_sec: 3.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct VisualizersConfig {
    pub audio_reactive: bool,
    pub aurora_palette: String,
    pub book_theme: String,
    pub book_style: String,
    pub ipod_shell: String,
    pub ipod_screen: String,
    pub sunset_palette: String,
    pub lockscreen_frame: String,
    pub lockscreen_style: String,
}

impl Default for VisualizersConfig {
    fn default() -> Self {
        Self {
            audio_reactive: true,
            aurora_palette: "aurora".to_string(),
            book_theme: "cream".to_string(),
            book_style: "matchcut".to_string(),
            ipod_shell: "classic".to_string(),
            ipod_screen: "lyrics".to_string(),
            sunset_palette: "flower-sunset".to_string(),
            lockscreen_frame: "phone".to_string(),
            lockscreen_style: "notifications".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct LastSongConfig {
    pub video_id: String,
    pub position: f64,
}

const CURRENT_SCHEMA_VERSION: u32 = 6;

fn zero_schema_version() -> u32 {
    0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AcustikaConfig {
    pub language: String,
    pub main_style: String,
    pub tray: bool,
    pub always_on_top: bool,
    pub launch_on_startup: bool,
    pub show_top_menu_bar: bool,
    pub start_page: String,
    pub last_url: String,
    pub last_song: LastSongConfig,
    pub zoom_factor: f64,
    pub resume_on_start: bool,
    pub remove_upgrade_button: bool,
    pub like_buttons: String,
    pub adblocker: bool,
    pub quality_changer: bool,
    pub blur_nav_bar: bool,
    pub amuse_enabled: bool,
    pub audio_compressor: bool,
    pub skip_silences: bool,
    pub skip_disliked: bool,
    pub disable_autoplay: bool,
    pub notifications: bool,
    pub show_clock: bool,
    pub audio_output_device: String,
    pub equalizer: EqualizerConfig,
    pub crossfade: CrossfadeConfig,
    pub window: WindowBoundsConfig,
    pub album_color_theme: AlbumColorThemeConfig,
    pub ambient_mode: AmbientModeConfig,
    pub transparent_player: TransparentPlayerConfig,
    pub video_toggle: VideoToggleConfig,
    pub synced_lyrics: SyncedLyricsConfig,
    pub immersive: ImmersiveConfig,
    #[serde(default = "zero_schema_version")]
    pub schema_version: u32,
    pub stage_visuals: StageVisualsConfig,
    pub visualizers: VisualizersConfig,
    pub mobile_remote: MobileRemoteConfig,
    pub discord: DiscordConfig,
}

impl Default for AcustikaConfig {
    fn default() -> Self {
        Self {
            language: "en".to_string(),
            main_style: "liquid-glass".to_string(),
            tray: false,
            always_on_top: false,
            launch_on_startup: false,
            show_top_menu_bar: false,
            start_page: "default".to_string(),
            last_url: String::new(),
            last_song: LastSongConfig::default(),
            zoom_factor: 1.0,
            resume_on_start: false,
            remove_upgrade_button: true,
            like_buttons: "hide".to_string(),
            adblocker: true,
            quality_changer: true,
            blur_nav_bar: true,
            amuse_enabled: true,
            audio_compressor: false,
            skip_silences: false,
            skip_disliked: false,
            disable_autoplay: false,
            notifications: false,
            show_clock: false,
            audio_output_device: String::new(),
            equalizer: EqualizerConfig::default(),
            crossfade: CrossfadeConfig::default(),
            window: WindowBoundsConfig::default(),
            album_color_theme: AlbumColorThemeConfig::default(),
            ambient_mode: AmbientModeConfig::default(),
            transparent_player: TransparentPlayerConfig::default(),
            video_toggle: VideoToggleConfig::default(),
            synced_lyrics: SyncedLyricsConfig::default(),
            immersive: ImmersiveConfig::default(),
            schema_version: CURRENT_SCHEMA_VERSION,
            stage_visuals: StageVisualsConfig::default(),
            visualizers: VisualizersConfig::default(),
            mobile_remote: MobileRemoteConfig::default(),
            discord: DiscordConfig::default(),
        }
    }
}

pub fn generate_random_secret(len: usize) -> String {
    rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(len)
        .map(char::from)
        .collect()
}

pub struct ConfigStore {
    path: PathBuf,
    inner: Arc<RwLock<AcustikaConfig>>,
}

fn migrate_legacy_preset(cfg: &mut AcustikaConfig) -> bool {
    if cfg.schema_version >= CURRENT_SCHEMA_VERSION {
        return false;
    }

    // Legacy configs carried an unused boolean with #[serde(default)] = true,
    // skipping migration from the old dark-opaque default (85% dim).
    if cfg.schema_version < 4
        && cfg.immersive.background_style == "pure-dark"
        && cfg.immersive.bg_dim == 85
    {
        cfg.immersive.background_style = "ambient-glow".to_string();
        cfg.immersive.bg_dim = 15;
        cfg.immersive.lyrics_size = "large".to_string();
        if cfg.immersive.lyrics_theme == "minimal" {
            cfg.immersive.lyrics_theme = "glass-glow".to_string();
        }
    }
    if cfg.schema_version < 5 && cfg.visualizers.book_theme == "lavender" {
        cfg.visualizers.book_theme = "cream".to_string();
        cfg.visualizers.book_style = "matchcut".to_string();
    }
    if cfg.schema_version < 6 && (cfg.language.trim().is_empty() || cfg.language == "es") {
        cfg.language = "en".to_string();
    }
    cfg.schema_version = CURRENT_SCHEMA_VERSION;
    true
}

impl ConfigStore {
    pub fn load() -> Self {
        let base_dir = dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("Acustika");
        let path = base_dir.join("config.json");

        let mut cfg = fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<AcustikaConfig>(&raw).ok())
            .unwrap_or_default();

        let mut needs_save = !path.exists();
        if migrate_legacy_preset(&mut cfg) {
            needs_save = true;
        }
        if cfg.mobile_remote.secret.trim().is_empty() {
            cfg.mobile_remote.secret = generate_random_secret(48);
            needs_save = true;
        }

        let store = Self {
            path,
            inner: Arc::new(RwLock::new(cfg)),
        };
        if needs_save {
            if let Ok(snapshot) = store.inner.try_read() {
                let _ = store.write_to_disk(&snapshot);
            }
        }
        store
    }

    pub async fn get(&self) -> AcustikaConfig {
        self.inner.read().await.clone()
    }

    pub async fn update<F>(&self, mutator: F) -> Result<AcustikaConfig, String>
    where
        F: FnOnce(&mut AcustikaConfig),
    {
        let mut guard = self.inner.write().await;
        mutator(&mut guard);
        if guard.mobile_remote.secret.trim().is_empty() {
            guard.mobile_remote.secret = generate_random_secret(48);
        }
        let cloned = guard.clone();
        self.write_to_disk(&cloned)?;
        Ok(cloned)
    }

    pub async fn replace(&self, mut next: AcustikaConfig) -> Result<AcustikaConfig, String> {
        let mut guard = self.inner.write().await;
        next.schema_version = next
            .schema_version
            .max(guard.schema_version)
            .max(CURRENT_SCHEMA_VERSION);
        if next.mobile_remote.secret.trim().is_empty() {
            next.mobile_remote.secret = if guard.mobile_remote.secret.is_empty() {
                generate_random_secret(48)
            } else {
                guard.mobile_remote.secret.clone()
            };
        }
        *guard = next.clone();
        self.write_to_disk(&guard)?;
        Ok(next)
    }

    fn write_to_disk(&self, cfg: &AcustikaConfig) -> Result<(), String> {
        if let Some(parent) = self.path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        let json = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
        fs::write(&self.path, json).map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_config_preserves_expected_preset() {
        let cfg = AcustikaConfig::default();
        assert_eq!(cfg.language, "en");
        assert_eq!(cfg.like_buttons, "hide");
        assert_eq!(cfg.immersive.layout, "cover-left");
        assert_eq!(cfg.immersive.cover_shape, "vinyl");
        assert_eq!(cfg.immersive.lyrics_theme, "glass-glow");
        assert_eq!(cfg.immersive.lyrics_size, "large");
        assert_eq!(cfg.immersive.background_style, "ambient-glow");
        assert_eq!(cfg.immersive.bg_dim, 15);
        assert_eq!(cfg.mobile_remote.port, 26540);
        assert!(cfg.mobile_remote.authorized_devices.is_empty());
    }

    #[test]
    fn partial_json_deserializes_with_defaults() {
        let parsed: AcustikaConfig = serde_json::from_str(r#"{"language":"es"}"#).unwrap();
        assert_eq!(parsed.language, "es");
        assert_eq!(parsed.main_style, "liquid-glass");
        assert!(parsed.album_color_theme.enabled);
        assert!(parsed.synced_lyrics.precise_timing);
        assert!(parsed.stage_visuals.enabled);
        assert!(parsed.visualizers.audio_reactive);
        assert_eq!(parsed.visualizers.aurora_palette, "aurora");
        assert_eq!(parsed.visualizers.book_theme, "cream");
        assert_eq!(parsed.visualizers.book_style, "matchcut");
        assert_eq!(parsed.visualizers.ipod_shell, "classic");
        assert_eq!(parsed.visualizers.ipod_screen, "lyrics");
        assert_eq!(parsed.visualizers.sunset_palette, "flower-sunset");
        assert_eq!(parsed.stage_visuals.material, "liquid-glass");
        assert_eq!(parsed.window.width, 1100.0);
        assert_eq!(parsed.schema_version, 0);
    }

    #[test]
    fn legacy_preset_migrates_only_unmigrated_pure_dark_default() {
        let mut legacy: AcustikaConfig = serde_json::from_str(
            r#"{"presetMigratedV3":true,"immersive":{"backgroundStyle":"pure-dark","bgDim":85,"lyricsSize":"extra-large","lyricsTheme":"minimal"}}"#,
        )
        .unwrap();
        assert!(migrate_legacy_preset(&mut legacy));
        assert_eq!(legacy.schema_version, CURRENT_SCHEMA_VERSION);
        assert_eq!(legacy.immersive.background_style, "ambient-glow");
        assert_eq!(legacy.immersive.bg_dim, 15);
        assert_eq!(legacy.immersive.lyrics_size, "large");
        assert_eq!(legacy.immersive.lyrics_theme, "glass-glow");
        assert!(!migrate_legacy_preset(&mut legacy));

        let mut custom: AcustikaConfig = serde_json::from_str(
            r#"{"immersive":{"backgroundStyle":"pure-dark","bgDim":40,"lyricsSize":"normal"}}"#,
        )
        .unwrap();
        assert!(migrate_legacy_preset(&mut custom));
        assert_eq!(custom.immersive.background_style, "pure-dark");
        assert_eq!(custom.immersive.bg_dim, 40);
        assert_eq!(custom.immersive.lyrics_size, "normal");
    }
}
