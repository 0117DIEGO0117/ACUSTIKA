import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { render } from 'solid-js/web';
import {
  browseYtmPage,
  getYtmQueueItems,
  isGoogleSignedIn,
  jumpYtmQueueItem,
  openGoogleAccountLogin,
  playYtmTarget,
  searchYtmCatalog,
} from '../core/playerBridge';
import { isEs, t } from '../i18n';
import type {
  AcustikaConfig,
  AudioEnergySnapshot,
  RemoteBrowseItem,
  RemoteQueueItem,
  SongInfo,
  StageLayout,
  StageMaterial,
  StageOtherSongs,
  StageStyle,
  YtMusicPlayerApi,
} from '../types';
import { DEFAULT_PALETTE, extractSongPalette, type SongPalette } from '../utils/palette';
import { romanizeLine } from '../utils/romanize';
import { fetchAllLyrics, LYRICS_PROVIDERS, lyricsStore } from './lyricsStore';
import { mobileModalOpen } from './mobileRemoteModal';
import { settingsOpen } from './settingsModal';
import {
  createStageBackdropController,
  resolveStageColors,
  STAGE_THEMES,
  type StageBackdropController,
} from './stageBackdrop';
import stageCss from './stageMode.css?inline';

export const [stageOpen, setStageOpenState] = createSignal(false);

interface StageCardModel {
  key: string;
  title: string;
  artist: string;
  thumbnail: string;
  queueIndex?: number;
  videoId?: string;
  playlistId?: string;
  params?: string;
}

const STYLE_OPTIONS: ReadonlyArray<{ id: StageStyle; name: string; readonly desc: string }> = [
  {
    id: 'classic',
    name: 'Classic',
    get desc() {
      return t('3D carousel & floating dock', 'Carrusel 3D y dock flotante');
    },
  },
  {
    id: 'stage',
    name: 'Stage',
    get desc() {
      return t('Clock, cards & focus lyrics', 'Reloj, tarjetas y letra focus');
    },
  },
  {
    id: 'cinematic',
    name: 'Cinematic',
    get desc() {
      return t('Clean stage & giant lyrics', 'Escenario limpio y letra gigante');
    },
  },
];

const MATERIAL_OPTIONS: ReadonlyArray<{ id: StageMaterial; readonly label: string }> = [
  { id: 'liquid-glass', label: 'Liquid Glass' },
  { id: 'water', label: 'Water' },
  {
    id: 'fluid',
    get label() {
      return t('Fluid', 'Fluido');
    },
  },
];

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function formatClockDate(now: Date): string {
  const formatted = now.toLocaleDateString(isEs() ? 'es-ES' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
  return formatted.replace(/[.,]/g, '').toUpperCase();
}

function formatClockTime(now: Date): string {
  const h = now.getHours();
  const h12 = h % 12 || 12;
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h12}:${m}`;
}

function collapseYtmPlayerPage(): void {
  const closeBtn = document.querySelector<HTMLElement>(
    'ytmusic-player-bar .toggle-player-page-button',
  );
  const app = document.querySelector('ytmusic-app');
  if (app?.hasAttribute('player-page-open') && closeBtn) {
    closeBtn.click();
  }
}

export function initStageMode(
  getPlayerApi: () => YtMusicPlayerApi | null,
  getSong: () => SongInfo,
  getConfig: () => AcustikaConfig,
  updateConfig: (fn: (c: AcustikaConfig) => void) => void,
  getTimeMs: () => number,
  getPlaying: () => boolean,
  onCmd: (action: string, payload?: Record<string, unknown>) => void,
  onOpenMobileQr: () => void,
  onOpenSettings: () => void,
  getAudioEnergy?: () => AudioEnergySnapshot,
  onOpenChanged?: (open: boolean) => void,
): {
  open: (force?: boolean, collapseYtmOnClose?: boolean) => void;
} {
  if (!document.getElementById('acustika-stage-css')) {
    const style = document.createElement('style');
    style.id = 'acustika-stage-css';
    style.textContent = stageCss;
    (document.head || document.documentElement).appendChild(style);
  }

  const [palette, setPalette] = createSignal<SongPalette>(DEFAULT_PALETTE);
  const [popoverOpen, setPopoverOpen] = createSignal(false);
  const [drawerMode, setDrawerMode] = createSignal<'none' | 'search' | 'queue'>('none');
  const [searchQuery, setSearchQuery] = createSignal('');
  const [searchLoading, setSearchLoading] = createSignal(false);
  const [searchItems, setSearchItems] = createSignal<RemoteBrowseItem[]>([]);
  const [queueItems, setQueueItems] = createSignal<RemoteQueueItem[]>([]);
  const [homePicks, setHomePicks] = createSignal<RemoteBrowseItem[]>([]);
  const [clockNow, setClockNow] = createSignal(new Date());
  const [activeLineIdx, setActiveLineIdx] = createSignal(0);

  let lastPaletteImg = '';
  let homeFetched = false;
  let backdropCtrl: StageBackdropController | null = null;
  let progressBarEl: HTMLDivElement | undefined;

  const toggle = (force?: boolean, collapseYtm = false) => {
    const target = typeof force === 'boolean' ? force : !stageOpen();
    if (target === stageOpen()) return;
    setStageOpenState(target);
    document.body.classList.toggle('acustika-stage-open', target);
    backdropCtrl?.setActive(target);
    onOpenChanged?.(target);

    if (target) {
      setPopoverOpen(false);
      setDrawerMode('none');
      refreshCatalogLists();
      const s = getSong();
      if (s.videoId) fetchAllLyrics(s);
    } else if (collapseYtm) {
      collapseYtmPlayerPage();
    }
  };

  const refreshCatalogLists = () => {
    setQueueItems(getYtmQueueItems());
    if (!homeFetched) {
      homeFetched = true;
      void browseYtmPage('FEmusic_home')
        .then((res) => {
          const picked = res.sections
            .flatMap((s) => s.items)
            .filter((item) => item.thumbnail && (item.videoId || item.playlistId))
            .slice(0, 8);
          setHomePicks(picked);
        })
        .catch(() => {
          homeFetched = false;
        });
    }
  };

  const runSearch = async () => {
    const q = searchQuery().trim();
    if (!q) return;
    setDrawerMode('search');
    setPopoverOpen(false);
    setSearchLoading(true);
    try {
      const res = await searchYtmCatalog(q);
      const items = res.sections.flatMap((s) => s.items).slice(0, 14);
      setSearchItems(items);
    } catch {
      setSearchItems([]);
    } finally {
      setSearchLoading(false);
    }
  };

  const clockTimer = window.setInterval(() => {
    if (stageOpen()) setClockNow(new Date());
  }, 15_000);

  const queueTimer = window.setInterval(() => {
    if (stageOpen()) setQueueItems(getYtmQueueItems());
  }, 2_000);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.shiftKey && e.key.toLowerCase() === 'l' && !e.ctrlKey && !e.altKey) {
      const tag = (document.activeElement?.tagName ?? '').toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      toggle(undefined, true);
    } else if (e.key === 'Escape' && stageOpen()) {
      if (settingsOpen() || mobileModalOpen()) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (popoverOpen()) setPopoverOpen(false);
      else if (drawerMode() !== 'none') setDrawerMode('none');
      else toggle(false, true);
    }
  };
  window.addEventListener('keydown', onKeyDown, true);

  onCleanup(() => {
    window.clearInterval(clockTimer);
    window.clearInterval(queueTimer);
    window.removeEventListener('keydown', onKeyDown, true);
    backdropCtrl?.destroy();
  });

  // Update palette cleanly whenever active artwork URL changes
  createEffect(() => {
    const img = getSong().imageSrc ?? '';
    if (!img || img === lastPaletteImg) return;
    lastPaletteImg = img;
    void extractSongPalette(img).then(setPalette);
  });

  const resolvedColors = createMemo(() => {
    const sv = getConfig().stageVisuals;
    return resolveStageColors(sv.theme, palette(), sv.albumBackdrop);
  });

  createEffect(() => {
    const sv = getConfig().stageVisuals;
    backdropCtrl?.setParams({
      material: sv.material,
      colors: resolvedColors(),
      isPlaying: getPlaying(),
      intensity: sv.fluidIntensity,
    });
  });

  const syncedLines = createMemo(() => {
    const store = lyricsStore;
    const active = store.entries[store.provider];
    const raw = active?.data?.lines?.length
      ? active.data.lines
      : LYRICS_PROVIDERS.map((p) => store.entries[p]?.data?.lines).find((l) => l?.length) ?? [];
    return raw.filter((line) => line.text.trim().length > 0);
  });

  createEffect(() => {
    const lines = syncedLines();
    if (!lines.length) {
      setActiveLineIdx(0);
      return;
    }
    const ms = getTimeMs();
    let idx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].timeInMs <= ms + 120) idx = i;
      else break;
    }
    setActiveLineIdx(idx);
  });

  const visibleLyrics = createMemo(() => {
    const lines = syncedLines();
    const cur = activeLineIdx();
    if (!lines.length) return [];
    const start = Math.max(0, cur - 2);
    const end = Math.min(lines.length, cur + 4);
    return lines.slice(start, end).map((line, offset) => ({
      line,
      index: start + offset,
      rel: start + offset - cur,
    }));
  });

  const carouselCards = createMemo((): StageCardModel[] => {
    const current = getSong();
    const queue = queueItems();
    const currentCard: StageCardModel = {
      key: `cur-${current.videoId || 'idle'}`,
      title: current.title || t('Choose a song', 'Elige una canción'),
      artist: current.artist || 'YouTube Music',
      thumbnail: current.imageSrc || homePicks()[0]?.thumbnail || '',
      videoId: current.videoId || undefined,
    };

    const list: StageCardModel[] = [];
    const selectedIdx = queue.findIndex((q) => q.selected);

    if (queue.length > 1) {
      const start = Math.max(0, selectedIdx - 2);
      const end = Math.min(queue.length, start + 5);
      for (let i = start; i < end; i++) {
        const item = queue[i];
        list.push({
          key: `q-${item.index}-${item.videoId}`,
          title: item.title,
          artist: item.artist,
          thumbnail: item.thumbnail || current.imageSrc || '',
          queueIndex: item.index,
          videoId: item.videoId,
        });
      }
    }

    if (!list.length) {
      list.push(currentCard);
    }

    for (const pick of homePicks()) {
      if (list.length >= 5) break;
      if (list.some((c) => c.videoId && c.videoId === pick.videoId)) continue;
      list.push({
        key: `home-${pick.videoId || pick.playlistId || pick.title}`,
        title: pick.title,
        artist: pick.subtitle || t('Recommended', 'Recomendado'),
        thumbnail: pick.thumbnail,
        videoId: pick.videoId,
        playlistId: pick.playlistId,
        params: pick.params,
      });
    }

    return list.slice(0, 5);
  });

  const heroCardIndex = createMemo(() => {
    const currentVid = getSong().videoId;
    const cards = carouselCards();
    const found = cards.findIndex((c) => currentVid && c.videoId === currentVid);
    return found >= 0 ? found : Math.min(Math.floor(cards.length / 2), cards.length - 1);
  });

  const isLyricFocusLayout = createMemo(() => {
    const sv = getConfig().stageVisuals;
    return sv.style === 'stage' && sv.layout === 'lyric-focus';
  });

  const cardStyleVars = (idx: number, heroIdx: number): Record<string, string | number> => {
    const sv = getConfig().stageVisuals;
    const rel = idx - heroIdx;

    if (sv.style === 'cinematic') {
      return rel === 0
        ? {
            '--card-x': '0px',
            '--card-y': '0px',
            '--card-s': 0.52,
            '--card-o': 0,
            '--card-blur': '8px',
            '--card-z': 1,
          }
        : { '--card-o': 0, '--card-z': 0, '--card-x': '0px', '--card-y': '0px', '--card-s': 0.5, '--card-blur': '8px' };
    }

    if (sv.style === 'stage' && sv.layout === 'lyric-focus') {
      if (rel === 0) {
        return {
          '--card-x': '-275px',
          '--card-y': '0px',
          '--card-s': 1.0,
          '--card-o': 1,
          '--card-blur': '0px',
          '--card-z': 10,
        };
      }
      const step = rel > 0 ? rel : Math.abs(rel) + 0.5;
      const dimmed = sv.otherSongs === 'dimmed';
      return {
        '--card-x': `${105 + step * 76}px`,
        '--card-y': `${(step - 1) * 5}px`,
        '--card-s': Math.max(0.76, 0.92 - step * 0.06),
        '--card-o': dimmed ? Math.max(0.18, 0.34 - step * 0.06) : Math.max(0.42, 0.68 - step * 0.08),
        '--card-blur': dimmed ? '6px' : '1.5px',
        '--card-z': Math.max(1, 7 - Math.round(step)),
      };
    }

    // Classic carousel fanned horizontally
    const absRel = Math.abs(rel);
    return {
      '--card-x': `${rel * 195}px`,
      '--card-y': `${absRel * 10}px`,
      '--card-s': Math.max(0.72, 1.04 - absRel * 0.14),
      '--card-o': Math.max(0.32, 1 - absRel * 0.24),
      '--card-blur': absRel >= 2 ? '2px' : '0px',
      '--card-z': 10 - absRel,
    };
  };

  let mount = document.querySelector<HTMLDivElement>('#acustika-stage-root');
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'acustika-stage-root';
    document.body.appendChild(mount);
  }

  render(
    () => (
      <Show when={stageOpen()}>
        <div
          class="st-shell"
          data-album-backdrop={String(getConfig().stageVisuals.albumBackdrop)}
          data-material={getConfig().stageVisuals.material}
          data-style={getConfig().stageVisuals.style}
          on:click={(e: MouseEvent) => {
            if (backdropCtrl && getConfig().stageVisuals.material === 'water') {
              backdropCtrl.spawnRipple(
                e.clientX / Math.max(1, window.innerWidth),
                e.clientY / Math.max(1, window.innerHeight),
              );
            }
          }}
          style={{
            '--stage-tint': `${Math.round(resolvedColors().mid[0])}, ${Math.round(resolvedColors().mid[1])}, ${Math.round(resolvedColors().mid[2])}`,
            '--stage-accent': resolvedColors().accent,
          }}
        >
          <canvas
            class="st-canvas"
            ref={(el) => {
              backdropCtrl?.destroy();
              backdropCtrl = createStageBackdropController(el, getAudioEnergy);
              backdropCtrl.setParams({
                material: getConfig().stageVisuals.material,
                colors: resolvedColors(),
                isPlaying: getPlaying(),
                intensity: getConfig().stageVisuals.fluidIntensity,
              });
              backdropCtrl.setActive(stageOpen());
            }}
          />
          <div
            class="st-album-veil"
            style={{
              'background-image': getSong().imageSrc ? `url("${getSong().imageSrc}")` : 'none',
            }}
          />
          <div class="st-water-caustics" />
          <div class="st-vignette" />

          {/* Top Floating Liquid Glass Pill */}
          <div class="st-top-wrap">
            <div class="st-top-pill st-glass-surface">
              <button
                class="st-icon-circle"
                classList={{ active: popoverOpen() }}
                on:click={(e: MouseEvent) => {
                  e.stopPropagation();
                  setDrawerMode('none');
                  setPopoverOpen((v) => !v);
                }}
                title={t('Liquid Glass styles & themes', 'Estilos y temas Liquid Glass')}
                type="button"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="5" />
                  <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-24 12 12)" />
                </svg>
              </button>

              <button
                class="st-icon-circle"
                on:click={() => onCmd('previous')}
                title={t('Previous track', 'Canción anterior')}
                type="button"
              >
                <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>

              <button
                class="st-icon-circle"
                on:click={() => onCmd('next')}
                title={t('Next track', 'Siguiente canción')}
                type="button"
              >
                <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" viewBox="0 0 24 24">
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </button>

              <form
                class="st-search-box"
                on:submit={(e: SubmitEvent) => {
                  e.preventDefault();
                  void runSearch();
                }}
              >
                <svg width="14" height="14" fill="none" stroke="rgba(255,255,255,0.65)" stroke-width="2" viewBox="0 0 24 24">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  class="st-search-input"
                  onInput={(e) => setSearchQuery(e.currentTarget.value)}
                  placeholder={t('Search YouTube Music...', 'Buscar en YouTube Music...')}
                  type="text"
                  value={searchQuery()}
                />
                <button class="st-search-go" title={t('Search', 'Buscar')} type="submit">
                  <svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.3" viewBox="0 0 24 24">
                    <path d="M5 12h14m-6-6 6 6-6 6" />
                  </svg>
                </button>
              </form>

              <button
                class="st-icon-flat"
                classList={{ active: popoverOpen() }}
                on:click={(e: MouseEvent) => {
                  e.stopPropagation();
                  setDrawerMode('none');
                  setPopoverOpen((v) => !v);
                }}
                title={t('Liquid Glass, Water & Themes', 'Liquid Glass, Water y Temas')}
                type="button"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path d="M12 2.5C8.5 7 6 10.2 6 13.8a6 6 0 0 0 12 0C18 10.2 15.5 7 12 2.5Z" />
                </svg>
              </button>

              <button
                class="st-icon-flat"
                classList={{ active: drawerMode() === 'queue' }}
                on:click={(e: MouseEvent) => {
                  e.stopPropagation();
                  setPopoverOpen(false);
                  setQueueItems(getYtmQueueItems());
                  setDrawerMode((m) => (m === 'queue' ? 'none' : 'queue'));
                }}
                title={t('Up next queue', 'Cola de reproducción')}
                type="button"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="16" r="3" />
                </svg>
              </button>

              <button
                class="st-icon-flat"
                on:click={() => onOpenMobileQr()}
                title={t('Mobile Remote (QR)', 'Control móvil (QR)')}
                type="button"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <rect height="16" rx="2.5" width="11" x="6.5" y="4" />
                  <path d="M11 17h2" />
                </svg>
              </button>

              <Show when={!isGoogleSignedIn()}>
                <button
                  class="st-signin-pill"
                  on:click={() => {
                    toggle(false, false);
                    openGoogleAccountLogin(false);
                  }}
                  title={t('Sign in with your Google account', 'Iniciar sesión con tu cuenta de Google')}
                  type="button"
                >
                  {t('Sign in', 'Acceder')}
                </button>
              </Show>

              <button
                class="st-icon-flat"
                on:click={() => window.__acustikaOpenAudioEq?.()}
                title={t('Equalizer & Audio FX (Alt+E)', 'Ecualizador y Audio FX (Alt+E)')}
                type="button"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
                </svg>
              </button>

              <button
                class="st-icon-flat"
                on:click={() => window.__acustikaOpenVisualMenu?.(false)}
                title={t('Appearances & Visualizers (Shift+V)', 'Apariencias y Visualizaciones (Shift+V)')}
                type="button"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path d="M12 3l8 4.5-8 4.5-8-4.5L12 3z" />
                  <path d="M4 12l8 4.5 8-4.5" />
                  <path d="M4 16.5L12 21l8-4.5" />
                </svg>
              </button>

              <button
                class="st-icon-flat"
                on:click={() => onOpenSettings()}
                title={t('Acustika Settings', 'Configuración Acustika')}
                type="button"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                </svg>
              </button>

              <button
                class="st-icon-flat"
                on:click={() => toggle(false, true)}
                title={t('Back to standard YouTube Music', 'Volver a YouTube Music estándar')}
                type="button"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path d="M18 6 6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Glass Popover: Style, Material, Layout & 14 Themes */}
            <Show when={popoverOpen()}>
              <div class="st-popover st-glass-surface" on:click={(e) => e.stopPropagation()}>
                <div>
                  <p class="st-pop-heading">{t('Player style', 'Estilo de reproductor')}</p>
                  <div class="st-style-list">
                    <For each={STYLE_OPTIONS}>
                      {(opt) => (
                        <button
                          class="st-style-card"
                          classList={{ selected: getConfig().stageVisuals.style === opt.id }}
                          on:click={() =>
                            updateConfig((c) => {
                              c.stageVisuals.style = opt.id;
                            })
                          }
                          type="button"
                        >
                          <span class="st-style-name">{opt.name}</span>
                          <span class="st-style-desc">{opt.desc}</span>
                        </button>
                      )}
                    </For>
                  </div>
                </div>

                <div>
                  <p class="st-pop-heading">{t('Visual material', 'Material visual')}</p>
                  <div class="st-seg-group">
                    <For each={MATERIAL_OPTIONS}>
                      {(mat) => (
                        <button
                          class="st-seg-btn"
                          classList={{ selected: getConfig().stageVisuals.material === mat.id }}
                          on:click={() =>
                            updateConfig((c) => {
                              c.stageVisuals.material = mat.id;
                            })
                          }
                          type="button"
                        >
                          {mat.label}
                        </button>
                      )}
                    </For>
                  </div>
                </div>

                <div>
                  <p class="st-pop-heading">{t('Layout', 'Distribución')}</p>
                  <div class="st-seg-group">
                    <For each={[['standard', 'Standard'], ['lyric-focus', 'Lyric Focus']] as Array<[StageLayout, string]>}>
                      {([id, label]) => (
                        <button
                          class="st-seg-btn"
                          classList={{ selected: getConfig().stageVisuals.layout === id }}
                          on:click={() =>
                            updateConfig((c) => {
                              c.stageVisuals.layout = id;
                            })
                          }
                          type="button"
                        >
                          {label}
                        </button>
                      )}
                    </For>
                  </div>
                </div>

                <div>
                  <p class="st-pop-heading">{t('Other songs', 'Otras canciones')}</p>
                  <div class="st-seg-group">
                    <For each={[['shown', () => t('Shown', 'Visibles')], ['dimmed', () => t('Dimmed', 'Difuminadas')]] as Array<[StageOtherSongs, () => string]>}>
                      {([id, label]) => (
                        <button
                          class="st-seg-btn"
                          classList={{ selected: getConfig().stageVisuals.otherSongs === id }}
                          on:click={() =>
                            updateConfig((c) => {
                              c.stageVisuals.otherSongs = id;
                            })
                          }
                          type="button"
                        >
                          {label()}
                        </button>
                      )}
                    </For>
                  </div>
                </div>

                <div>
                  <p class="st-pop-heading">{t('Color theme', 'Tema de color')}</p>
                  <div class="st-theme-grid">
                    <For each={STAGE_THEMES}>
                      {(theme) => (
                        <button
                          class="st-swatch-btn"
                          classList={{ selected: getConfig().stageVisuals.theme === theme.id }}
                          on:click={() =>
                            updateConfig((c) => {
                              c.stageVisuals.theme = theme.id;
                            })
                          }
                          type="button"
                        >
                          <span class="st-swatch-dot" style={{ background: theme.swatch }} />
                          <span class="st-swatch-lbl">{theme.label}</span>
                        </button>
                      )}
                    </For>
                  </div>
                </div>

                <label class="st-pop-check">
                  <span>{t('Enable in expanded player', 'Activar en reproductor principal')}</span>
                  <input
                    checked={getConfig().stageVisuals.enabled}
                    onChange={(e) => {
                      const next = e.currentTarget.checked;
                      updateConfig((c) => {
                        c.stageVisuals.enabled = next;
                      });
                      if (!next) toggle(false, false);
                    }}
                    type="checkbox"
                  />
                </label>

                <label class="st-pop-check">
                  <span>{t('Album art backdrop', 'Fondo con portada del álbum')}</span>
                  <input
                    checked={getConfig().stageVisuals.albumBackdrop}
                    onChange={(e) =>
                      updateConfig((c) => {
                        c.stageVisuals.albumBackdrop = e.currentTarget.checked;
                      })
                    }
                    type="checkbox"
                  />
                </label>

                <label class="st-pop-check">
                  <span>{t('On-screen wireframe clock', 'Reloj wireframe en pantalla')}</span>
                  <input
                    checked={getConfig().stageVisuals.showClock}
                    onChange={(e) =>
                      updateConfig((c) => {
                        c.stageVisuals.showClock = e.currentTarget.checked;
                      })
                    }
                    type="checkbox"
                  />
                </label>

                <label class="st-pop-check">
                  <span>
                    {t(
                      `Fluid speed (${getConfig().stageVisuals.fluidIntensity.toFixed(1)}x)`,
                      `Velocidad fluida (${getConfig().stageVisuals.fluidIntensity.toFixed(1)}x)`,
                    )}
                  </span>
                </label>
                <input
                  class="st-pop-range"
                  max="1.8"
                  min="0.4"
                  onInput={(e) =>
                    updateConfig((c) => {
                      c.stageVisuals.fluidIntensity = Number(e.currentTarget.value);
                    })
                  }
                  step="0.1"
                  type="range"
                  value={getConfig().stageVisuals.fluidIntensity}
                />
              </div>
            </Show>

            {/* Inline Search / Queue Drawer */}
            <Show when={drawerMode() !== 'none'}>
              <div class="st-drawer st-glass-surface" on:click={(e) => e.stopPropagation()}>
                <div class="st-drawer-head">
                  <span>
                    {drawerMode() === 'search'
                      ? t('YouTube Music Results', 'Resultados en YouTube Music')
                      : t('Up Next Queue', 'Cola de reproducción')}
                  </span>
                  <button class="st-icon-flat" on:click={() => setDrawerMode('none')} type="button">
                    ✕
                  </button>
                </div>

                <Show when={drawerMode() === 'search'}>
                  <Show when={searchLoading()}>
                    <div class="st-lyrics-empty">
                      {t('Searching YouTube Music...', 'Buscando en YouTube Music...')}
                    </div>
                  </Show>
                  <Show when={!searchLoading() && searchItems().length === 0}>
                    <div class="st-lyrics-empty">
                      {t('No results for that query', 'Sin resultados para esa búsqueda')}
                    </div>
                  </Show>
                  <For each={searchItems()}>
                    {(item) => (
                      <button
                        class="st-drawer-item"
                        on:click={() => {
                          playYtmTarget({
                            videoId: item.videoId,
                            playlistId: item.playlistId,
                            params: item.params,
                          });
                          setDrawerMode('none');
                        }}
                        type="button"
                      >
                        <img class="st-drawer-thumb" src={item.thumbnail} alt="" />
                        <div class="st-drawer-meta">
                          <div class="st-drawer-title">{item.title}</div>
                          <div class="st-drawer-sub">{item.subtitle}</div>
                        </div>
                      </button>
                    )}
                  </For>
                </Show>

                <Show when={drawerMode() === 'queue'}>
                  <Show when={queueItems().length === 0}>
                    <div class="st-lyrics-empty">
                      {t('No songs in queue yet', 'No hay canciones en cola todavía')}
                    </div>
                  </Show>
                  <For each={queueItems()}>
                    {(item) => (
                      <button
                        class="st-drawer-item"
                        classList={{ active: item.selected }}
                        on:click={() => {
                          jumpYtmQueueItem(item.index);
                          setDrawerMode('none');
                        }}
                        type="button"
                      >
                        <img class="st-drawer-thumb" src={item.thumbnail} alt="" />
                        <div class="st-drawer-meta">
                          <div class="st-drawer-title">{item.title}</div>
                          <div class="st-drawer-sub">
                            {item.artist} {item.duration ? `· ${item.duration}` : ''}
                          </div>
                        </div>
                      </button>
                    )}
                  </For>
                </Show>
              </div>
            </Show>
          </div>

          {/* Center Stage: Clock, Carousel & Kinetic Synced Lyrics */}
          <div
            class="st-center-stage"
            on:click={() => {
              setPopoverOpen(false);
              setDrawerMode('none');
            }}
          >
            <Show when={getConfig().stageVisuals.showClock}>
              <div class="st-clock-wrap">
                <div class="st-clock-date">{formatClockDate(clockNow())}</div>
                <div class="st-clock-time">{formatClockTime(clockNow())}</div>
              </div>
            </Show>

            <div class="st-arena">
              <div class="st-cards-layer">
                <For each={carouselCards()}>
                  {(card, idx) => {
                    const isHero = () => idx() === heroCardIndex();
                    return (
                      <div
                        class="st-album-card"
                        classList={{ 'is-hero': isHero() }}
                        on:click={(e: MouseEvent) => {
                          e.stopPropagation();
                          if (isHero()) {
                            onCmd('toggle-play');
                          } else if (typeof card.queueIndex === 'number') {
                            jumpYtmQueueItem(card.queueIndex);
                          } else if (card.videoId || card.playlistId) {
                            playYtmTarget({
                              videoId: card.videoId,
                              playlistId: card.playlistId,
                              params: card.params,
                            });
                          }
                        }}
                        style={cardStyleVars(idx(), heroCardIndex())}
                      >
                        <Show when={card.thumbnail}>
                          <img alt={card.title} src={card.thumbnail} />
                        </Show>
                        <div class="st-card-scrim" />
                        <div class="st-card-meta">
                          <div class="st-card-title">{card.title}</div>
                          <div class="st-card-artist">{card.artist}</div>
                        </div>
                        <Show when={isHero()}>
                          <div class="st-hero-halo" />
                        </Show>
                      </div>
                    );
                  }}
                </For>
              </div>

              <Show when={isLyricFocusLayout() || getConfig().stageVisuals.style === 'cinematic'}>
                <div class="st-lyrics-stage">
                  <Show
                    when={visibleLyrics().length > 0}
                    fallback={
                      <div class="st-lyrics-empty">
                        {lyricsStore.entries[lyricsStore.provider]?.state === 'fetching'
                          ? t('Searching synced lyrics...', 'Buscando letra sincronizada...')
                          : lyricsStore.entries[lyricsStore.provider]?.data?.plainText
                            ? lyricsStore.entries[lyricsStore.provider]?.data?.plainText
                            : getSong().title
                              ? t('No synced lyrics available', 'Sin letra sincronizada disponible')
                              : t('Play a song to view lyrics', 'Reproduce una canción para ver letras')}
                      </div>
                    }
                  >
                    <For each={visibleLyrics()}>
                      {(entry) => {
                        const isCur = () => entry.rel === 0;
                        const mod = entry.index % 3;
                        const activeStyle =
                          mod === 0 ? 'kin-shout' : mod === 1 ? 'kin-sans' : 'kin-serif';
                        const rom = () =>
                          getConfig().syncedLyrics.romanization
                            ? romanizeLine(entry.line.text)
                            : null;
                        return (
                          <button
                            class="st-kline"
                            classList={{
                              active: isCur(),
                              past: entry.rel < 0,
                              upcoming: entry.rel > 0,
                              'kin-shout': isCur() && activeStyle === 'kin-shout',
                              'kin-sans': isCur() && activeStyle === 'kin-sans',
                              'kin-serif': isCur() && activeStyle === 'kin-serif',
                            }}
                            on:click={(e: MouseEvent) => {
                              e.stopPropagation();
                              getPlayerApi()?.seekTo?.(entry.line.timeInMs / 1000, true);
                            }}
                            type="button"
                          >
                            {entry.line.text}
                            <Show when={isCur() && rom()}>
                              {(r) => <span class="st-kline-rom">{r()}</span>}
                            </Show>
                          </button>
                        );
                      }}
                    </For>
                  </Show>
                </div>
              </Show>
            </div>
          </div>

          {/* Bottom Floating Liquid Glass Dock */}
          <div class="st-bottom-dock st-glass-surface" on:click={(e) => e.stopPropagation()}>
            <div class="st-dock-transport">
              <button
                class="st-icon-flat"
                on:click={() => onCmd('previous')}
                title={t('Previous', 'Anterior')}
                type="button"
              >
                <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
                </svg>
              </button>

              <button
                class="st-icon-flat"
                on:click={() => onCmd('toggle-play')}
                title={getPlaying() ? t('Pause', 'Pausar') : t('Play', 'Reproducir')}
                type="button"
              >
                <Show
                  when={getPlaying()}
                  fallback={
                    <svg width="18" height="18" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  }
                >
                  <svg width="18" height="18" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                  </svg>
                </Show>
              </button>

              <button
                class="st-icon-flat"
                on:click={() => onCmd('next')}
                title={t('Next', 'Siguiente')}
                type="button"
              >
                <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M16 6h2v12h-2zM6 18l8.5-6L6 6z" />
                </svg>
              </button>
            </div>

            <div class="st-dock-track">
              <Show when={getSong().imageSrc}>
                <img class="st-dock-mini" src={getSong().imageSrc} alt="" />
              </Show>
              <div class="st-dock-info">
                <div class="st-dock-top">
                  <span class="st-dock-title">{getSong().title || t('No playback', 'Sin reproducción')}</span>
                  <span class="st-dock-times">
                    {formatTime(getTimeMs() / 1000)} / {formatTime(getSong().songDuration)}
                  </span>
                </div>
                <div class="st-dock-sub">{getSong().artist || 'YouTube Music'}</div>
                <div
                  class="st-progress-hit"
                  on:click={(e: MouseEvent) => {
                    if (!progressBarEl) return;
                    const rect = progressBarEl.getBoundingClientRect();
                    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const dur = getSong().songDuration || 0;
                    if (dur > 0) getPlayerApi()?.seekTo?.(ratio * dur, true);
                  }}
                  ref={progressBarEl}
                >
                  <div class="st-progress-rail">
                    <div
                      class="st-progress-fill"
                      style={{
                        width: `${Math.min(
                          100,
                          getSong().songDuration > 0
                            ? ((getTimeMs() / 1000) / getSong().songDuration) * 100
                            : 0,
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div class="st-dock-actions">
              <button
                class="st-icon-flat"
                classList={{ active: isLyricFocusLayout() }}
                on:click={() =>
                  updateConfig((c) => {
                    c.stageVisuals.style = 'stage';
                    c.stageVisuals.layout =
                      c.stageVisuals.layout === 'lyric-focus' ? 'standard' : 'lyric-focus';
                  })
                }
                title={t('Toggle Lyric Focus / Carousel', 'Alternar Lyric Focus / Carrusel')}
                type="button"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
              </button>

              <button
                class="st-icon-flat"
                classList={{ active: drawerMode() === 'queue' }}
                on:click={() => {
                  setPopoverOpen(false);
                  setQueueItems(getYtmQueueItems());
                  setDrawerMode((m) => (m === 'queue' ? 'none' : 'queue'));
                }}
                title={t('Up next queue', 'Cola de reproducción')}
                type="button"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                </svg>
              </button>

              <button
                class="st-icon-flat"
                on:click={() =>
                  updateConfig((c) => {
                    const order: StageMaterial[] = ['liquid-glass', 'water', 'fluid'];
                    const nextIdx = (order.indexOf(c.stageVisuals.material) + 1) % order.length;
                    c.stageVisuals.material = order[nextIdx];
                  })
                }
                title={t(
                  `Current material: ${getConfig().stageVisuals.material}`,
                  `Material actual: ${getConfig().stageVisuals.material}`,
                )}
                type="button"
              >
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path d="M12 2.5C8.5 7 6 10.2 6 13.8a6 6 0 0 0 12 0C18 10.2 15.5 7 12 2.5Z" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </Show>
    ),
    mount,
  );

  return { open: toggle };
}
