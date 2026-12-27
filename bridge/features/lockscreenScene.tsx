import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { isEs, t } from '../i18n';
import type {
  AudioEnergySnapshot,
  LockscreenFrame,
  LockscreenStyle,
  SongInfo,
  YtMusicPlayerApi,
} from '../types';
import type { SongPalette } from '../utils/palette';

function fmtClock(now: Date): { time: string; date: string } {
  const h = now.getHours() % 12 || 12;
  const m = String(now.getMinutes()).padStart(2, '0');
  const rawDate = new Intl.DateTimeFormat(isEs() ? 'es-ES' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
    .format(now)
    .replace(/\./g, '')
    .replace(',', '');
  return { time: `${h}:${m}`, date: rawDate };
}

function fmtPos(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function LockscreenStageView(props: {
  song: () => SongInfo;
  palette: () => SongPalette;
  timeMs: () => number;
  playing: () => boolean;
  energy: () => AudioEnergySnapshot;
  currentPhrase: () => string;
  nextPhrase: () => string;
  contextLine: () => string;
  frame: () => LockscreenFrame;
  lyricsStyle: () => LockscreenStyle;
  flashlightOn: () => boolean;
  onToggleFlashlight: () => void;
  onToggleFrame: () => void;
  onToggleLyricsStyle: () => void;
  onCmd: (action: string) => void;
  getPlayerApi: () => YtMusicPlayerApi | null;
}) {
  const [tick, setTick] = createSignal(Date.now());
  const clock = createMemo(() => fmtClock(new Date(tick())));
  const [tilt, setTilt] = createSignal({ x: 0, y: 0 });
  const [islandExpanded, setIslandExpanded] = createSignal(false);

  const timer = window.setInterval(() => setTick(Date.now()), 1000);
  onCleanup(() => window.clearInterval(timer));

  const dur = () => props.song().songDuration || 0;
  const curSec = () => Math.max(0, props.timeMs() / 1000);
  const remSec = () => Math.max(0, dur() - curSec());
  const pct = () => (dur() > 0 ? Math.min(100, (curSec() / dur()) * 100) : 0);

  return (
    <div
      class={`ls-stage frame-${props.frame()}`}
      on:mousemove={(e: MouseEvent) => {
        if (props.frame() !== 'phone') {
          setTilt({ x: 0, y: 0 });
          return;
        }
        const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
        const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
        setTilt({ x: -ny * 6.5, y: nx * 8.5 });
      }}
    >
      <div
        class="ls-device"
        style={{
          '--ls-tilt-x': `${tilt().x}deg`,
          '--ls-tilt-y': `${tilt().y}deg`,
          '--ls-beat-scale': String(1 + props.energy().beat * 0.016),
          '--ls-accent': props.palette().accent || '#fbbf24',
          '--ls-glow': props.palette().bgGlow,
        }}
      >
        <div
          class="ls-screen"
          style={{
            '--ls-bass': String(props.energy().bass),
            '--ls-beat': String(props.energy().beat),
          }}
        >
          <Show when={props.song().imageSrc}>
            <img alt="" class="ls-wallpaper" src={props.song().imageSrc} />
          </Show>
          <div class="ls-screen-vignette" />

          {/* Interactive Dynamic Island */}
          <button
            class="ls-island"
            classList={{ expanded: islandExpanded() }}
            on:click={() => setIslandExpanded((v) => !v)}
            title={t('Toggle Dynamic Island', 'Alternar Dynamic Island')}
            type="button"
          >
            <Show when={props.song().imageSrc}>
              <img alt="" class="ls-island-thumb" src={props.song().imageSrc} />
            </Show>
            <Show when={islandExpanded()}>
              <span class="ls-island-title">{props.song().title || 'Acustika'}</span>
            </Show>
            <div class="ls-island-eq">
              <For each={[1, 4, 7, 10, 13]}>
                {(bandIdx) => {
                  const v = () => Math.max(0.18, props.energy().spectrum[bandIdx] ?? 0.2);
                  return <span style={{ height: `${Math.round(v() * 14)}px` }} />;
                }}
              </For>
            </div>
          </button>

          {/* Top iOS Status Bar & Clock Header */}
          <div>
            <div class="ls-statusbar">
              <span class="ls-carrier">Acustika</span>
              <div class="ls-status-icons">
                <svg fill="currentColor" height="11" viewBox="0 0 18 12" width="16">
                  <rect height="3" rx="0.8" width="2.5" x="1" y="9" />
                  <rect height="5.5" rx="0.8" width="2.5" x="5" y="6.5" />
                  <rect height="8" rx="0.8" width="2.5" x="9" y="4" />
                  <rect height="11" opacity="0.55" rx="0.8" width="2.5" x="13" y="1" />
                </svg>
                <span class="ls-battery">94</span>
              </div>
            </div>

            <div class="ls-clock-row">
              <span class="ls-time">{clock().time}</span>
              <span class="ls-date">{clock().date}</span>
            </div>
          </div>

          {/* Center Artwork + Live Kinetic Notification / Cover Lyric Experience */}
          <div
            class="ls-main-grid"
            classList={{ 'has-notif': props.lyricsStyle() === 'notifications' }}
          >
            <button
              class="ls-art-btn"
              classList={{ 'cover-lyrics': props.lyricsStyle() === 'cover-lyrics' }}
              on:click={props.onToggleLyricsStyle}
              title={t('Tap to switch iOS lyrics style', 'Toca para alternar estilo de letra iOS')}
              type="button"
            >
              <Show when={props.song().imageSrc}>
                <img alt="" class="ls-art-img" src={props.song().imageSrc} />
              </Show>
              <Show when={props.lyricsStyle() === 'cover-lyrics'}>
                <div class="ls-art-overlay-lyrics">
                  <Show when={props.currentPhrase()} keyed>
                    {(phrase) => <div class="ls-cover-phrase">{phrase}</div>}
                  </Show>
                  <Show when={props.contextLine()}>
                    <div class="ls-cover-sub">{props.contextLine()}</div>
                  </Show>
                </div>
              </Show>
            </button>

            <Show when={props.lyricsStyle() === 'notifications'}>
              <div class="ls-notif-stack">
                <Show when={props.currentPhrase() || props.contextLine()} keyed>
                  {(phrase) => (
                    <div class="ls-notif-card">
                      <div class="ls-notif-head">
                        <span>{t('♪ Live Lyrics', '♪ Letra en vivo')}</span>
                        <span>{t('Now', 'Ahora')}</span>
                      </div>
                      <div class="ls-notif-phrase">{phrase || '♪ ♪ ♪'}</div>
                    </div>
                  )}
                </Show>
                <Show when={props.nextPhrase()}>
                  <div class="ls-notif-card upcoming">
                    <div class="ls-notif-phrase">{props.nextPhrase()}</div>
                  </div>
                </Show>
              </div>
            </Show>
          </div>

          {/* Bottom iOS Media Widget + Flashlight & Frame Controls */}
          <div>
            <div class="ls-media-widget">
              <div class="ls-widget-top">
                <div class="ls-widget-meta">
                  <div class="ls-widget-title">{props.song().title || t('No playback', 'Sin reproducción')}</div>
                  <div class="ls-widget-artist">{props.song().artist || 'YouTube Music'}</div>
                </div>
                <div class="ls-widget-wave">
                  <For each={[0, 3, 6, 9, 12, 14]}>
                    {(b) => {
                      const val = () => Math.max(0.22, props.energy().spectrum[b] ?? 0.25);
                      return <span style={{ height: `${Math.round(val() * 17)}px` }} />;
                    }}
                  </For>
                </div>
              </div>

              <div class="ls-scrub-row">
                <span>{fmtPos(curSec())}</span>
                <div
                  class="ls-scrub-track"
                  on:click={(e: MouseEvent) => {
                    const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                    if (!rect.width || !dur()) return;
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    props.getPlayerApi()?.seekTo?.(ratio * dur(), true);
                  }}
                >
                  <div class="ls-scrub-fill" style={{ width: `${pct()}%` }} />
                </div>
                <span>-{fmtPos(remSec())}</span>
              </div>

              <div class="ls-transport">
                <span />
                <button
                  class="ls-ctl-btn"
                  on:click={() => props.onCmd('previous')}
                  title={t('Previous', 'Anterior')}
                  type="button"
                >
                  <svg fill="currentColor" height="18" viewBox="0 0 24 24" width="18">
                    <path d="M11 18V6l-8.5 6 8.5 6zm.5-6l8.5 6V6l-8.5 6z" />
                  </svg>
                </button>
                <button
                  class="ls-ctl-btn play"
                  on:click={() => props.onCmd('toggle-play')}
                  title={t('Play or pause', 'Reproducir o pausar')}
                  type="button"
                >
                  <Show
                    when={props.playing()}
                    fallback={
                      <svg fill="currentColor" height="24" viewBox="0 0 24 24" width="24">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    }
                  >
                    <svg fill="currentColor" height="24" viewBox="0 0 24 24" width="24">
                      <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                    </svg>
                  </Show>
                </button>
                <button
                  class="ls-ctl-btn"
                  on:click={() => props.onCmd('next')}
                  title={t('Next', 'Siguiente')}
                  type="button"
                >
                  <svg fill="currentColor" height="18" viewBox="0 0 24 24" width="18">
                    <path d="M4 18l8.5-6L4 6v12zm9-12v12l8.5-6L13 6z" />
                  </svg>
                </button>
                <button
                  class="ls-ctl-btn"
                  on:click={() => window.__acustikaOpenAudioEq?.()}
                  title={t('Equalizer & Audio (Alt+E)', 'Ecualizador y Audio (Alt+E)')}
                  type="button"
                >
                  <svg fill="currentColor" height="16" viewBox="0 0 24 24" width="16">
                    <path d="M6 18h12v2H6v-2zm6-14c-4.97 0-9 4.03-9 9 0 2.09.72 4.01 1.91 5.54l1.43-1.43A6.96 6.96 0 0 1 5 13c0-3.86 3.14-7 7-7s7 3.14 7 7c0 1.59-.54 3.05-1.44 4.22l1.43 1.43A8.95 8.95 0 0 0 21 13c0-4.97-4.03-9-9-9zm0 4a5 5 0 0 0-5 5c0 1.24.46 2.37 1.21 3.24l1.45-1.45A3 3 0 0 1 9 13a3 3 0 0 1 6 0c0 .66-.22 1.27-.58 1.77l1.44 1.44A4.98 4.98 0 0 0 17 13a5 5 0 0 0-5-5zm0 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4z" />
                  </svg>
                </button>
              </div>
            </div>

            <div class="ls-bottom-actions">
              <button
                class="ls-circle-btn"
                classList={{ lit: props.flashlightOn() }}
                on:click={props.onToggleFlashlight}
                title={t('Reactive studio flashlight', 'Linterna reactiva de estudio')}
                type="button"
              >
                <svg fill="currentColor" height="18" viewBox="0 0 24 24" width="18">
                  <path d="M9 2h6v4l-1.5 2.5V22h-3V8.5L9 6V2z" />
                </svg>
              </button>
              <button
                class="ls-circle-btn"
                on:click={props.onToggleFrame}
                title={t('Toggle iPhone 3D Frame / Fullscreen', 'Alternar Marco iPhone 3D / Pantalla Completa')}
                type="button"
              >
                <svg fill="currentColor" height="18" viewBox="0 0 24 24" width="18">
                  <path d="M4 7h4l2-2h4l2 2h4v12H4V7zm8 3a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z" />
                </svg>
              </button>
            </div>
            <div class="ls-home-indicator" />
          </div>
        </div>
      </div>
    </div>
  );
}
