export interface WindowBoundsConfig {
  width: number;
  height: number;
  x?: number | null;
  y?: number | null;
  maximized: boolean;
}

export interface AlbumColorThemeConfig {
  enabled: boolean;
  ratio: number;
  enableSeekbar: boolean;
}

export interface AmbientModeConfig {
  enabled: boolean;
  blur: number;
  opacity: number;
  size: number;
  fullscreen: boolean;
}

export interface TransparentPlayerConfig {
  enabled: boolean;
  opacity: number;
}

export interface VideoToggleConfig {
  enabled: boolean;
  hideVideo: boolean;
  mode: 'custom' | 'native' | 'disabled';
  align: 'left' | 'middle' | 'right';
}

export interface SyncedLyricsConfig {
  enabled: boolean;
  preciseTiming: boolean;
  showInexact: boolean;
  showTimeCodes: boolean;
  defaultText: string;
  lineEffect: 'fancy' | 'scale' | 'offset' | 'focus';
  romanization: boolean;
  preferredProvider?: string | null;
}

export interface ImmersiveConfig {
  enabled: boolean;
  layout: 'cover-left' | 'centered' | 'cover-right';
  coverShape: 'rounded' | 'square' | 'circle' | 'vinyl';
  coverSize: 'small' | 'medium' | 'large';
  coverGlow: boolean;
  showControls: boolean;
  lyricsAlign: 'left' | 'center' | 'right';
  lyricsTheme: 'glass-glow' | 'album-accent' | 'karaoke-pop' | 'minimal';
  lyricsSize: 'normal' | 'large' | 'xlarge';
  showRomanization: boolean;
  backgroundStyle: 'ambient-glow' | 'dynamic-gradient' | 'solid-tint' | 'pure-dark';
  bgDim: number;
  useOsFullscreen: boolean;
}

export interface AuthorizedDevice {
  id: string;
  name: string;
  addedAt: number;
  lastSeenAt: number;
}

export interface MobileRemoteConfig {
  enabled: boolean;
  port: number;
  requirePin: boolean;
  secret: string;
  preferredHost: string;
  authorizedDevices: AuthorizedDevice[];
}

export type StageStyle = 'classic' | 'stage' | 'cinematic';
export type StageMaterial = 'liquid-glass' | 'water' | 'fluid';
export type StageLayout = 'standard' | 'lyric-focus';
export type StageOtherSongs = 'shown' | 'dimmed';

export type MainWindowStyle =
  | 'liquid-glass'
  | 'crystal-transparent'
  | 'frosted-aurora'
  | 'classic';

export type VisualModeId =
  | 'normal'
  | 'immersive'
  | 'stage'
  | 'aurora3d'
  | 'book'
  | 'ipod'
  | 'sunset'
  | 'lockscreen';

export type AuroraPalette = 'aurora' | 'album' | 'mono';
export type BookTheme = 'lavender' | 'cream' | 'night';
export type BookStyle = 'matchcut' | 'editorial';
export type IpodShell = 'classic' | 'silver' | 'obsidian';
export type IpodScreen = 'lyrics' | 'now-playing';
export type SunsetPalette = 'flower-sunset' | 'midnight-sky' | 'neon-city' | 'album';
export type LockscreenFrame = 'phone' | 'fullscreen';
export type LockscreenStyle = 'notifications' | 'cover-lyrics';

export interface VisualizersConfig {
  audioReactive: boolean;
  auroraPalette: AuroraPalette;
  bookTheme: BookTheme;
  bookStyle: BookStyle;
  ipodShell: IpodShell;
  ipodScreen: IpodScreen;
  sunsetPalette: SunsetPalette;
  lockscreenFrame: LockscreenFrame;
  lockscreenStyle: LockscreenStyle;
}

export interface AudioEnergySnapshot {
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  beat: number;
  spectrum: number[];
}

export interface StageVisualsConfig {
  enabled: boolean;
  startOnLaunch: boolean;
  style: StageStyle;
  material: StageMaterial;
  layout: StageLayout;
  otherSongs: StageOtherSongs;
  theme: string;
  albumBackdrop: boolean;
  showClock: boolean;
  fluidIntensity: number;
}

export interface EqualizerConfig {
  enabled: boolean;
  preset: string;
  bands: [number, number, number, number, number];
}

export interface CrossfadeConfig {
  enabled: boolean;
  durationSec: number;
}

export interface LastSongConfig {
  videoId: string;
  position: number;
}

export interface DiscordConfig {
  enabled: boolean;
  clientId: string;
  showButtons: boolean;
}

export interface AcustikaConfig {
  language: string;
  mainStyle: MainWindowStyle;
  tray: boolean;
  alwaysOnTop: boolean;
  launchOnStartup: boolean;
  showTopMenuBar: boolean;
  startPage: 'default' | 'explore' | 'library' | 'liked' | 'last';
  lastUrl: string;
  lastSong: LastSongConfig;
  zoomFactor: number;
  resumeOnStart: boolean;
  removeUpgradeButton: boolean;
  likeButtons: 'default' | 'hide' | 'force';
  adblocker: boolean;
  qualityChanger: boolean;
  blurNavBar: boolean;
  amuseEnabled: boolean;
  audioCompressor: boolean;
  skipSilences: boolean;
  skipDisliked: boolean;
  disableAutoplay: boolean;
  notifications: boolean;
  showClock: boolean;
  audioOutputDevice: string;
  equalizer: EqualizerConfig;
  crossfade: CrossfadeConfig;
  window: WindowBoundsConfig;
  albumColorTheme: AlbumColorThemeConfig;
  ambientMode: AmbientModeConfig;
  transparentPlayer: TransparentPlayerConfig;
  videoToggle: VideoToggleConfig;
  syncedLyrics: SyncedLyricsConfig;
  immersive: ImmersiveConfig;
  stageVisuals: StageVisualsConfig;
  visualizers: VisualizersConfig;
  mobileRemote: MobileRemoteConfig;
  discord: DiscordConfig;
}

export interface SongInfo {
  title: string;
  artist: string;
  album?: string;
  videoId: string;
  imageSrc?: string;
  songDuration: number;
  elapsedSeconds?: number;
  isPaused?: boolean;
  musicVideoType?: string;
}

export interface LyricsFetchResult {
  status: 'success' | 'not_found' | 'error';
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
  sourceLabel: string;
}

export interface LrcWord {
  timeInMs: number;
  word: string;
}

export interface LrcLine {
  time: string;
  timeInMs: number;
  duration: number;
  text: string;
  words: LrcWord[];
}

export interface LanAddressOption {
  name: string;
  address: string;
  recommended: boolean;
}

export interface FirewallStatus {
  supported: boolean;
  ok: boolean;
  blockedByRule: boolean;
  blockAllInbound: boolean;
  activeProfiles: string[];
  exeAllowed: boolean;
  portAllowed: boolean;
  thirdPartyFirewalls?: string[];
  error?: string | null;
}

export interface QrSvgData {
  viewBox: string;
  size: number;
  pathData: string;
}

export interface MobileRemoteStatus {
  running: boolean;
  port: number;
  host: string;
  url: string;
  pairUrl: string;
  pairPin: string;
  requirePin: boolean;
  qr: QrSvgData;
  addresses: LanAddressOption[];
  authorizedDevices: AuthorizedDevice[];
  activeClients: number;
  firewall?: FirewallStatus | null;
}

export interface PlaybackSnapshot {
  title: string;
  artist: string;
  album: string;
  videoId: string;
  imageSrc: string;
  isPlaying: boolean;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeat: string;
  likeState: string | null;
  immersiveActive: boolean;
}

export type BrowseItemKind = 'song' | 'video' | 'album' | 'playlist' | 'artist';

export interface RemoteBrowseItem {
  title: string;
  subtitle: string;
  kind: BrowseItemKind;
  thumbnail: string;
  videoId?: string;
  playlistId?: string;
  browseId?: string;
  params?: string;
  duration?: string;
}

export interface RemoteBrowseSection {
  title: string;
  items: RemoteBrowseItem[];
}

export interface RemoteBrowseResult {
  title: string;
  subtitle?: string;
  thumbnail?: string;
  playPlaylistId?: string;
  playVideoId?: string;
  playParams?: string;
  sections: RemoteBrowseSection[];
}

export interface RemoteSearchChip {
  label: string;
  params: string;
}

export interface RemoteSearchResult {
  chips: RemoteSearchChip[];
  sections: RemoteBrowseSection[];
}

export interface RemoteQueueItem {
  index: number;
  videoId: string;
  title: string;
  artist: string;
  duration: string;
  thumbnail: string;
  selected: boolean;
}

export interface YtMusicPlayerApi extends HTMLElement {
  playVideo: () => void;
  pauseVideo: () => void;
  getPlayerState: () => number;
  getCurrentTime: () => number;
  getDuration: () => number;
  seekTo: (seconds: number, allowSeekAhead?: boolean) => void;
  getVolume: () => number;
  setVolume: (volume: number) => void;
  isMuted: () => boolean;
  mute: () => void;
  unMute: () => void;
  getPlaybackQuality: () => string;
  setPlaybackQuality: (q: string) => void;
  setPlaybackQualityRange?: (min: string, max?: string) => void;
  getAvailableQualityLevels: () => string[];
  getAvailableQualityLabels: () => string[];
  getPlayerResponse?: () => {
    videoDetails?: {
      videoId?: string;
      title?: string;
      author?: string;
      lengthSeconds?: string;
      musicVideoType?: string;
      thumbnail?: { thumbnails?: Array<{ url: string }> };
    };
  };
}

export interface TauriCoreBridge {
  invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

export interface TrustedPolicyBridge {
  createHTML: (input: string) => string;
  createScript: (input: string) => string;
  createScriptURL: (input: string) => string;
}

export interface TrustedTypesBridge {
  defaultPolicy?: TrustedPolicyBridge | null;
  createPolicy: (name: string, policy: TrustedPolicyBridge) => TrustedPolicyBridge;
}

export interface AcustikaRpcRequest {
  reqId: string;
  action: string;
  payload?: Record<string, unknown>;
}

declare global {
  interface Window {
    __acustikaBooted?: boolean;
    __acustikaPlayerCmd?: (action: string, payload?: Record<string, unknown>) => void;
    __acustikaRpcDispatch?: (req: AcustikaRpcRequest) => void;
    __acustikaStatusChanged?: (status: MobileRemoteStatus) => void;
    __acustikaOpenMobileModal?: () => void;
    __acustikaOpenSettings?: () => void;
    __acustikaOpenAudioEq?: () => void;
    __acustikaOpenStage?: () => void;
    __acustikaOpenVisualMenu?: (focusSearch?: boolean) => void;
    __acustikaSwitchVisualMode?: (mode: VisualModeId) => void;
    __TAURI__?: { core?: TauriCoreBridge };
    __TAURI_INTERNALS__?: TauriCoreBridge;
    trustedTypes?: TrustedTypesBridge;
    playerResponse?: Record<string, unknown>;
    ytInitialPlayerResponse?: Record<string, unknown>;
  }
}
