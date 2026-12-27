import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { DEFAULT_ACUSTIKA_CONFIG } from '../config/defaults';
import { tauriInvoke } from '../core/tauriIpc';
import { t } from '../i18n';
import type { AcustikaConfig, ImmersiveConfig, SongInfo, YtMusicPlayerApi } from '../types';
import { DEFAULT_PALETTE, extractSongPalette, type SongPalette } from '../utils/palette';
import { romanizeLine } from '../utils/romanize';
import imCss from './immersiveMode.css?inline';
import { mobileModalOpen } from './mobileRemoteModal';
import { settingsOpen } from './settingsModal';
import {
  fetchAllLyrics,
  fetchLyricsForProvider,
  LYRICS_PROVIDERS,
  type LyricsProvider,
  lyricsStore,
  setLyricsStore,
} from './lyricsStore';

export const [immersiveOpen, setImmersiveOpenState] = createSignal(false);

function fmtSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function SegmentedGroup<T extends string>(props: {
  label: string;
  options: ReadonlyArray<readonly [T, string]>;
  value: T;
  onSelect: (val: T) => void;
}) {
  return (
    <div class="sim-control-group">
      <span class="sim-control-label">{props.label}</span>
      <div class="sim-segmented">
        <For each={props.options}>
          {([val, label]) => (
            <button
              class="sim-seg-btn"
              classList={{ active: props.value === val }}
              on:click={() => props.onSelect(val)}
              type="button"
            >
              {label}
            </button>
          )}
        </For>
      </div>
    </div>
  );
}

function SwitchRow(props: {
  label: string;
  description?: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
}) {
  return (
    <button class="sim-toggle-row" on:click={() => props.onToggle(!props.checked)} type="button">
      <div class="sim-toggle-text">
        <span>{props.label}</span>
        <Show when={props.description}>
          <small class="sim-toggle-desc">{props.description}</small>
        </Show>
      </div>
      <span class="sim-switch" classList={{ on: props.checked }}>
        <span class="sim-switch-knob" />
      </span>
    </button>
  );
}

export function initImmersiveMode(
  getPlayerApi: () => YtMusicPlayerApi | null,
  getSong: () => SongInfo,
  getConfig: () => AcustikaConfig,
  updateConfig: (fn: (c: AcustikaConfig) => void) => void,
  getTimeMs: () => number,
  getPlaying: () => boolean,
  getLiked: () => boolean,
  onCmd: (action: string, payload?: Record<string, unknown>) => void,
  onOpenMobileQr: () => void,
  onOpenChanged?: (open: boolean) => void,
): { toggle: (force?: boolean) => Promise<void> } {
  if (!document.getElementById('acustika-immersive-css')) {
    const style = document.createElement('style');
    style.id = 'acustika-immersive-css';
    style.textContent = imCss;
    (document.head || document.documentElement).appendChild(style);
  }

  const [palette, setPalette] = createSignal<SongPalette>(DEFAULT_PALETTE);
  const [sidebarOpen, setSidebarOpen] = createSignal(false);
  const [actionsVisible, setActionsVisible] = createSignal(true);
  let lastPaletteImg = '';
  let hideTimer: number | null = null;
  let userScrolledUntil = 0;

  const setOpen = async (next?: boolean) => {
    const target = typeof next === 'boolean' ? next : !immersiveOpen();
    if (target === immersiveOpen()) return;
    setImmersiveOpenState(target);
    document.body.classList.toggle('acustika-immersive-active', target);
    onOpenChanged?.(target);
    if (target) {
      const s = getSong();
      if (s.videoId) fetchAllLyrics(s);
    } else {
      setSidebarOpen(false);
    }
    if (getConfig().immersive.useOsFullscreen) {
      try {
        await tauriInvoke('set_fullscreen', { enabled: target });
      } catch {
        // ignore fullscreen failure
      }
    }
  };

  window.addEventListener(
    'keydown',
    (e: KeyboardEvent) => {
      if (e.shiftKey && e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.altKey) {
        const tag = (document.activeElement?.tagName ?? '').toLowerCase();
        if (tag === 'input' || tag === 'textarea') return;
        e.preventDefault();
        e.stopImmediatePropagation();
        void setOpen();
      } else if (e.key === 'Escape' && immersiveOpen()) {
        if (settingsOpen() || mobileModalOpen()) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (sidebarOpen()) setSidebarOpen(false);
        else void setOpen(false);
      }
    },
    true,
  );

  let rootMount = document.querySelector<HTMLDivElement>('#acustika-immersive-root');
  if (!rootMount) {
    rootMount = document.createElement('div');
    rootMount.id = 'acustika-immersive-root';
    document.body.appendChild(rootMount);
  }

  const ImmersiveView = () => {
    const [scrollEl, setScrollEl] = createSignal<HTMLDivElement>();
    const im = () => getConfig().immersive;
    const s = () => getSong();
    const curLyrics = () => lyricsStore.entries[lyricsStore.provider];
    let lastVid = '';
    let lastScrollKey = '';
    let resumeScrollTimer: number | null = null;

    const activeIdx = createMemo(() => {
      const lines = curLyrics().data?.lines;
      if (!lines?.length || !immersiveOpen()) return -1;
      const nowMs = getTimeMs();
      let idx = -1;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].timeInMs <= nowMs + 120) idx = i;
        else break;
      }
      return idx;
    });

    const scrollToLine = (idx: number, instant = false) => {
      const el = scrollEl();
      if (!el || idx < 0 || Date.now() < userScrolledUntil) return;
      const run = () => {
        const curEl = scrollEl();
        if (!curEl || !curEl.isConnected || Date.now() < userScrolledUntil) return;
        const target = curEl.querySelectorAll<HTMLElement>('.sim-lyric-line')[idx];
        if (!target) return;
        const cRect = curEl.getBoundingClientRect();
        const tRect = target.getBoundingClientRect();
        if (cRect.height === 0) return;
        const offset =
          tRect.top - cRect.top + curEl.scrollTop - cRect.height / 2 + tRect.height / 2;
        curEl.scrollTo({ top: Math.max(0, offset), behavior: instant ? 'auto' : 'smooth' });
      };
      if (instant || el.getBoundingClientRect().height === 0) {
        requestAnimationFrame(run);
      } else {
        run();
      }
    };

    const handleManualScroll = () => {
      userScrolledUntil = Date.now() + 3500;
      if (resumeScrollTimer !== null) window.clearTimeout(resumeScrollTimer);
      resumeScrollTimer = window.setTimeout(() => {
        userScrolledUntil = 0;
        scrollToLine(activeIdx());
      }, 3600);
    };

    onCleanup(() => {
      if (resumeScrollTimer !== null) window.clearTimeout(resumeScrollTimer);
    });

    createEffect(() => {
      const img = s().imageSrc;
      if (img && img !== lastPaletteImg) {
        lastPaletteImg = img;
        void extractSongPalette(img).then(setPalette);
      }
    });

    createEffect(() => {
      const vid = s().videoId;
      if (!vid || vid === lastVid) return;
      lastVid = vid;
      lastScrollKey = '';
      userScrolledUntil = 0;
      const el = scrollEl();
      if (el) el.scrollTop = 0;
    });

    createEffect(() => {
      if (!immersiveOpen()) {
        lastScrollKey = '';
        return;
      }
      const el = scrollEl();
      const lines = curLyrics().data?.lines;
      const idx = activeIdx();
      if (!el || !lines?.length || idx < 0) return;

      const scopeKey = `${lyricsStore.videoId}:${lyricsStore.provider}:${lines.length}`;
      const isInitialInScope = scopeKey !== lastScrollKey;
      lastScrollKey = scopeKey;
      scrollToLine(idx, isInitialInScope);
    });

    const backdropCss = () => {
      const p = palette();
      switch (im().backgroundStyle) {
        case 'dynamic-gradient':
          return `linear-gradient(135deg, ${p.bgPrimary} 0%, ${p.bgSecondary} 100%)`;
        case 'solid-tint':
          return p.bgPrimary;
        case 'pure-dark':
          return '#07080d';
        default:
          return `radial-gradient(circle at 22% 24%, ${p.bgGlow}, transparent 58%), linear-gradient(155deg, ${p.bgPrimary}, ${p.bgSecondary})`;
      }
    };

    const setIm = (patch: Partial<ImmersiveConfig>) => {
      updateConfig((c) => {
        c.immersive = { ...c.immersive, ...patch };
      });
    };

    const resetStyle = () => {
      const def = DEFAULT_ACUSTIKA_CONFIG.immersive;
      setIm({
        layout: def.layout,
        coverShape: def.coverShape,
        coverSize: def.coverSize,
        coverGlow: def.coverGlow,
        showControls: def.showControls,
        lyricsAlign: def.lyricsAlign,
        lyricsTheme: def.lyricsTheme,
        lyricsSize: def.lyricsSize,
        showRomanization: def.showRomanization,
        backgroundStyle: def.backgroundStyle,
        bgDim: def.bgDim,
        useOsFullscreen: def.useOsFullscreen,
      });
    };

    const bumpToolbar = () => {
      setActionsVisible(true);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      hideTimer = window.setTimeout(() => setActionsVisible(false), 2600);
    };

    const providerStatus = (p: LyricsProvider) => {
      const e = lyricsStore.entries[p];
      if (e.state === 'fetching') return 'fetching';
      if (e.state === 'error') return 'error';
      if (e.data?.lines?.length) return 'synced';
      if (e.data?.plainText) return 'plain';
      return 'empty';
    };

    const plainLines = createMemo(() => {
      const raw = curLyrics().data?.plainText;
      if (!raw) return [];
      return raw.split('\n').filter((line) => line.trim().length > 0);
    });

    const progressPct = () => {
      const dur = s().songDuration || 0;
      if (!dur) return 0;
      return Math.min(100, Math.max(0, (getTimeMs() / 1000 / dur) * 100));
    };

    return (
      <Show when={immersiveOpen()}>
        <div
          class="sim-overlay"
          on:mousemove={bumpToolbar}
          style={{
            '--sim-dim': String(im().bgDim / 100),
            '--sim-accent': palette().accent,
            '--sim-accent-soft': palette().accentSoft,
            '--sim-glow': palette().bgGlow,
          }}
        >
          <div class="sim-backdrop" style={{ background: backdropCss() }}>
            <Show when={s().imageSrc && im().backgroundStyle === 'ambient-glow'}>
              <img class="sim-backdrop-art" src={s().imageSrc} alt="" />
            </Show>
            <div class="sim-backdrop-scrim" />
          </div>

          <div class="sim-actions" classList={{ visible: actionsVisible() || sidebarOpen() }}>
            <button class="sim-pill" on:click={onOpenMobileQr} type="button">
              {t('Mobile QR', 'Móvil QR')}
            </button>
            <button class="sim-pill" on:click={() => setSidebarOpen(!sidebarOpen())} type="button">
              {t('Customize', 'Personalizar')}
            </button>
            <button
              class="sim-pill"
              on:click={() => window.__acustikaOpenAudioEq?.()}
              title={t('Equalizer & Audio FX (Alt+E)', 'Ecualizador y Audio FX (Alt+E)')}
              type="button"
            >
              {t('Audio & EQ', 'Audio y EQ')}
            </button>
            <button
              class="sim-pill"
              on:click={() => window.__acustikaOpenVisualMenu?.(false)}
              title={t('Switch visualizer (Shift+V)', 'Cambiar visualización (Shift+V)')}
              type="button"
            >
              {t('Appearances', 'Apariencias')}
            </button>
            <button class="sim-pill" on:click={() => void setOpen(false)} type="button">
              {t('Exit', 'Salir')}
            </button>
          </div>

          <div class={`sim-stage layout-${im().layout}`} classList={{ shifted: sidebarOpen() }}>
            <div class="sim-cover-col" classList={{ 'compact-row': im().layout === 'centered' }}>
              <div
                class={`sim-art-shell shape-${im().coverShape} size-${im().coverSize}`}
                classList={{ 'has-glow': im().coverGlow }}
              >
                <img
                  class={`sim-art-img shape-${im().coverShape}`}
                  classList={{ spinning: getPlaying() }}
                  draggable={false}
                  src={s().imageSrc || ''}
                  alt={s().title || t('Cover', 'Portada')}
                />
                <Show when={im().coverShape === 'vinyl'}>
                  <div class="sim-vinyl-grooves" />
                  <div class="sim-vinyl-center" />
                </Show>
              </div>

              <div class="sim-meta">
                <div class="sim-title">{s().title || t('No playback', 'Sin reproducción')}</div>
                <div class="sim-artist">
                  {[s().artist, s().album].filter(Boolean).join(' · ') || 'Acustika'}
                </div>
              </div>

              <Show when={im().showControls}>
                <div class="sim-controls-box">
                  <div class="sim-progress-row">
                    <span class="sim-time-label">{fmtSec(getTimeMs() / 1000)}</span>
                    <div class="sim-slider-wrap">
                      <div class="sim-slider-fill" style={{ width: `${progressPct()}%` }} />
                      <input
                        class="sim-slider-input"
                        max={Math.max(1, Math.floor(s().songDuration || 1))}
                        min={0}
                        on:change={(e: Event) => {
                          const val = Number((e.currentTarget as HTMLInputElement).value);
                          getPlayerApi()?.seekTo?.(val, true);
                        }}
                        type="range"
                        value={Math.floor(getTimeMs() / 1000)}
                      />
                    </div>
                    <span class="sim-time-label">{fmtSec(s().songDuration || 0)}</span>
                  </div>
                  <div class="sim-btns">
                    <button
                      class="sim-icon-btn"
                      classList={{ active: getLiked() }}
                      on:click={() => onCmd('like')}
                      title={t('Like', 'Me gusta')}
                      type="button"
                    >
                      <svg
                        width="19"
                        height="19"
                        fill={getLiked() ? 'currentColor' : 'none'}
                        stroke="currentColor"
                        stroke-width="2"
                        viewBox="0 0 24 24"
                      >
                        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
                      </svg>
                    </button>
                    <button
                      class="sim-icon-btn"
                      on:click={() => onCmd('previous')}
                      title={t('Previous', 'Anterior')}
                      type="button"
                    >
                      <svg width="22" height="22" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
                      </svg>
                    </button>
                    <button
                      class="sim-play-btn"
                      on:click={() => onCmd('toggle-play')}
                      title={t('Play or pause', 'Reproducir o pausar')}
                      type="button"
                    >
                      <Show
                        when={getPlaying()}
                        fallback={
                          <svg width="22" height="22" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M8 5v14l11-7z" />
                          </svg>
                        }
                      >
                        <svg width="22" height="22" fill="currentColor" viewBox="0 0 24 24">
                          <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                        </svg>
                      </Show>
                    </button>
                    <button
                      class="sim-icon-btn"
                      on:click={() => onCmd('next')}
                      title={t('Next', 'Siguiente')}
                      type="button"
                    >
                      <svg width="22" height="22" fill="currentColor" viewBox="0 0 24 24">
                        <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
                      </svg>
                    </button>
                  </div>
                </div>
              </Show>
            </div>

            <div class="sim-lyrics-col">
              <div class="sim-provider-bar">
                <For each={LYRICS_PROVIDERS}>
                  {(p) => (
                    <button
                      class="sim-provider-pill"
                      classList={{ active: lyricsStore.provider === p }}
                      on:click={() => {
                        setLyricsStore('provider', p);
                        if (s().videoId) void fetchLyricsForProvider(p, s());
                      }}
                      type="button"
                    >
                      <span class={`sim-dot ${providerStatus(p)}`} />
                      <span>{p}</span>
                    </button>
                  )}
                </For>
              </div>

              <div
                class="sim-lyrics-scroll"
                on:touchmove={handleManualScroll}
                on:wheel={handleManualScroll}
                ref={setScrollEl}
              >
                <Show when={!s().videoId}>
                  <div class="acustika-sl-status">
                    {t('♪ Play a song to view its lyrics.', '♪ Reproduce una canción para ver su letra.')}
                  </div>
                </Show>
                <Show when={Boolean(s().videoId) && curLyrics().state === 'fetching'}>
                  <div class="acustika-sl-status">
                    {t(`Searching lyrics on ${lyricsStore.provider}...`, `Buscando letra en ${lyricsStore.provider}...`)}
                  </div>
                </Show>
                <Show when={Boolean(s().videoId) && curLyrics().state !== 'fetching'}>
                  <Show
                    fallback={
                      <Show
                        fallback={
                          <div class="acustika-sl-status">
                            {t(
                              `No lyrics available on ${lyricsStore.provider}.`,
                              `No hay letra disponible en ${lyricsStore.provider}.`,
                            )}
                          </div>
                        }
                        when={plainLines().length > 0}
                      >
                        <div class="acustika-sl-plain sim-lyrics-list">
                          <For each={plainLines()}>
                            {(text) => (
                              <div
                                class={`sim-plain-line size-${im().lyricsSize}`}
                                classList={{ header: /^\[.+\]$/.test(text.trim()) }}
                              >
                                {text}
                              </div>
                            )}
                          </For>
                        </div>
                      </Show>
                    }
                    when={curLyrics().data?.lines?.length ? curLyrics().data!.lines! : undefined}
                  >
                    {(lines) => (
                      <div class="sim-lyrics-list">
                        <For each={lines()}>
                          {(line, idx) => {
                            const cur = () => activeIdx();
                            const dist = () => Math.abs(idx() - cur());
                            const isCur = () => idx() === cur();
                            const isBreak = () => !line.text.trim();
                            const rom = () =>
                              im().showRomanization ? romanizeLine(line.text) : null;
                            return (
                              <button
                                class={`sim-lyric-line align-${im().lyricsAlign} size-${im().lyricsSize} theme-${im().lyricsTheme}`}
                                classList={{
                                  active: isCur(),
                                  'line-previous': idx() < cur(),
                                  'line-near': !isCur() && dist() <= 2,
                                  'line-far': dist() >= 4,
                                  'line-break': isBreak(),
                                }}
                                on:click={(e: MouseEvent) => {
                                  (e.currentTarget as HTMLButtonElement).blur();
                                  getPlayerApi()?.seekTo?.((line.timeInMs + 10) / 1000, true);
                                }}
                                type="button"
                              >
                                <span class="sim-lyric-main">
                                  <Show
                                    fallback={isBreak() ? '♪ ♪ ♪' : line.text}
                                    when={isCur() && line.words.length > 0}
                                  >
                                    <For each={line.words}>
                                      {(w, wIdx) => (
                                        <span
                                          class="sim-word"
                                          classList={{ lit: getTimeMs() >= w.timeInMs }}
                                        >
                                          {wIdx() < line.words.length - 1 ? `${w.word} ` : w.word}
                                        </span>
                                      )}
                                    </For>
                                  </Show>
                                </span>
                                <Show when={rom()}>
                                  {(r) => <span class="sim-rom">{r()}</span>}
                                </Show>
                              </button>
                            );
                          }}
                        </For>
                      </div>
                    )}
                  </Show>
                </Show>
              </div>
            </div>
          </div>

          <div
            class="sim-sidebar-backdrop"
            classList={{ visible: sidebarOpen() }}
            on:click={() => setSidebarOpen(false)}
          />
          <aside class="sim-sidebar" classList={{ open: sidebarOpen() }}>
            <div class="sim-sidebar-head">
              <div>
                <h2 class="sim-sidebar-title">{t('Customize view', 'Personalizar vista')}</h2>
                <p class="sim-sidebar-sub">{t('Live changes', 'Cambios en tiempo real')}</p>
              </div>
              <button
                class="sim-sidebar-close"
                on:click={() => setSidebarOpen(false)}
                title={t('Hide panel', 'Ocultar panel')}
                type="button"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
            </div>

            <div class="sim-sidebar-body">
              <section class="sim-section">
                <h3 class="sim-section-title">{t('Layout', 'Distribución')}</h3>
                <SegmentedGroup
                  label={t('Artwork & lyrics placement', 'Posición de foto y letra')}
                  onSelect={(layout) => setIm({ layout })}
                  options={[
                    ['cover-left', t('Left', 'Foto izq.')],
                    ['centered', t('Centered', 'En el medio')],
                    ['cover-right', t('Right', 'Foto der.')],
                  ]}
                  value={im().layout}
                />
              </section>

              <section class="sim-section">
                <h3 class="sim-section-title">{t('Artwork', 'Foto / Carátula')}</h3>
                <SegmentedGroup
                  label={t('Artwork shape', 'Estilo de carátula')}
                  onSelect={(coverShape) => setIm({ coverShape })}
                  options={[
                    ['rounded', t('Soft', 'Suave')],
                    ['square', t('Square', 'Cuadrada')],
                    ['circle', t('Circle', 'Círculo')],
                    ['vinyl', t('Vinyl', 'Vinilo')],
                  ]}
                  value={im().coverShape}
                />
                <SegmentedGroup
                  label={t('Artwork size', 'Tamaño de carátula')}
                  onSelect={(coverSize) => setIm({ coverSize })}
                  options={[
                    ['small', t('Small', 'Pequeña')],
                    ['medium', t('Medium', 'Mediana')],
                    ['large', t('Large', 'Grande')],
                  ]}
                  value={im().coverSize}
                />
                <SwitchRow
                  checked={im().coverGlow}
                  label={t('Cover shadow & glow', 'Sombra y brillo de portada')}
                  onToggle={(coverGlow) => setIm({ coverGlow })}
                />
                <SwitchRow
                  checked={im().showControls}
                  label={t('Show playback controls', 'Mostrar barra de reproducción')}
                  onToggle={(showControls) => setIm({ showControls })}
                />
              </section>

              <section class="sim-section">
                <h3 class="sim-section-title">{t('Lyrics Theme', 'Tema de letra')}</h3>
                <SegmentedGroup
                  label={t('Visual style', 'Estilo visual')}
                  onSelect={(lyricsTheme) => setIm({ lyricsTheme })}
                  options={[
                    ['glass-glow', 'Glass'],
                    ['album-accent', t('Album Color', 'Color álbum')],
                    ['karaoke-pop', 'Karaoke'],
                    ['minimal', 'Minimal'],
                  ]}
                  value={im().lyricsTheme}
                />
                <SegmentedGroup
                  label={t('Text alignment', 'Alineación del texto')}
                  onSelect={(lyricsAlign) => setIm({ lyricsAlign })}
                  options={[
                    ['left', t('Left', 'Izquierda')],
                    ['center', t('Center', 'Centro')],
                    ['right', t('Right', 'Derecha')],
                  ]}
                  value={im().lyricsAlign}
                />
                <SegmentedGroup
                  label={t('Lyrics size', 'Tamaño de la letra')}
                  onSelect={(lyricsSize) => setIm({ lyricsSize })}
                  options={[
                    ['normal', 'Normal'],
                    ['large', t('Large', 'Grande')],
                    ['xlarge', t('Huge', 'Gigante')],
                  ]}
                  value={im().lyricsSize}
                />
                <SwitchRow
                  checked={im().showRomanization}
                  label={t('Auto romanization', 'Romanización automática')}
                  onToggle={(showRomanization) => setIm({ showRomanization })}
                />
              </section>

              <section class="sim-section">
                <h3 class="sim-section-title">{t('Background & Display', 'Fondo y pantalla')}</h3>
                <SegmentedGroup
                  label={t('Song-reactive backdrop', 'Fondo acorde a la canción')}
                  onSelect={(backgroundStyle) => setIm({ backgroundStyle })}
                  options={[
                    ['ambient-glow', t('Ambient', 'Ambiente')],
                    ['dynamic-gradient', t('Gradient', 'Degradado')],
                    ['solid-tint', t('Solid tint', 'Tono sólido')],
                    ['pure-dark', t('Dark', 'Oscuro')],
                  ]}
                  value={im().backgroundStyle}
                />
                <div class="sim-control-group">
                  <div class="sim-range-header">
                    <span class="sim-control-label">{t('Background dim', 'Contraste del fondo')}</span>
                    <span class="sim-range-val">{im().bgDim}%</span>
                  </div>
                  <input
                    class="sim-range-input"
                    max={85}
                    min={10}
                    on:input={(e: Event) =>
                      setIm({ bgDim: Number((e.currentTarget as HTMLInputElement).value) })
                    }
                    type="range"
                    value={im().bgDim}
                  />
                </div>
                <SwitchRow
                  checked={im().useOsFullscreen}
                  description={t('Fill the entire display when entering Immersive', 'Ocupa todo el monitor al activar')}
                  label={t('System fullscreen', 'Pantalla completa del sistema')}
                  onToggle={(useOsFullscreen) => setIm({ useOsFullscreen })}
                />
              </section>
            </div>

            <div class="sim-sidebar-footer">
              <button class="sim-reset-btn" on:click={resetStyle} type="button">
                {t('Reset default style', 'Restablecer estilo predeterminado')}
              </button>
            </div>
          </aside>
        </div>
      </Show>
    );
  };

  render(() => <ImmersiveView />, rootMount);
  return { toggle: setOpen };
}
