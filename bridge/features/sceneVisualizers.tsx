import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { t } from '../i18n';
import type {
  AcustikaConfig,
  AudioEnergySnapshot,
  AuroraPalette,
  BookTheme,
  IpodShell,
  SongInfo,
  SunsetPalette,
  VisualModeId,
  YtMusicPlayerApi,
} from '../types';
import { buildTimedPhrasesForLine } from '../utils/lrc';
import { DEFAULT_PALETTE, extractSongPalette, type SongPalette } from '../utils/palette';
import { fetchAllLyrics, lyricsStore } from './lyricsStore';
import lockscreenCss from './lockscreenScene.css?inline';
import { LockscreenStageView } from './lockscreenScene';
import {
  createWorldCanvasState,
  drawAuroraScene,
  drawIpodStudioBackdrop,
  drawLockscreenBackdrop,
  drawPaperTextureCanvas,
  drawWorldScenario,
  type NeonRing,
  type StarParticle,
} from './sceneCanvasRenderers';
import scenesCss from './sceneVisualizers.css?inline';

export type NewSceneMode = 'aurora3d' | 'book' | 'ipod' | 'sunset' | 'lockscreen';

function isNewSceneMode(m: VisualModeId): m is NewSceneMode {
  return m === 'aurora3d' || m === 'book' || m === 'ipod' || m === 'sunset' || m === 'lockscreen';
}

function fmtSec(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function getSyncedOrPlain() {
  const active = lyricsStore.entries[lyricsStore.provider];
  if (active?.data?.lines?.length) return active.data.lines;
  for (const k of ['YTMusic', 'LRCLib', 'LyricsGenius'] as const) {
    const l = lyricsStore.entries[k]?.data?.lines;
    if (l?.length) return l;
  }
  return [];
}

function getPlainFallbackLines(): string[] {
  const active = lyricsStore.entries[lyricsStore.provider];
  let raw = active?.data?.plainText;
  if (!raw) {
    for (const k of ['YTMusic', 'LRCLib', 'LyricsGenius'] as const) {
      if (lyricsStore.entries[k]?.data?.plainText) {
        raw = lyricsStore.entries[k].data!.plainText;
        break;
      }
    }
  }
  if (!raw) return [];
  return raw.split('\n').filter((x) => x.trim().length > 0);
}

function getScenarioLabel(id: SunsetPalette): string {
  switch (id) {
    case 'midnight-sky':
      return t('Night', 'Noche');
    case 'neon-city':
      return t('City', 'Ciudad');
    case 'album':
      return t('Album', 'Álbum');
    default:
      return t('Sunset', 'Atardecer');
  }
}

function getPaperLabel(id: BookTheme): string {
  switch (id) {
    case 'lavender':
      return t('Lavender', 'Lavanda');
    case 'night':
      return t('Night', 'Noche');
    default:
      return t('Cream Paper', 'Papel Crema');
  }
}

const CAM_WAYPOINTS: ReadonlyArray<[number, number, number, number]> = [
  [0, 0, -1.8, 1.5],
  [26, -12, 2.2, -1],
  [-28, 10, -2.6, 2],
  [18, 14, 1.6, -1.5],
  [-18, -14, 2.4, 1],
  [0, 8, -1.2, 0],
];

export function initSceneVisualizers(opts: {
  getMode: () => VisualModeId;
  getPlayerApi: () => YtMusicPlayerApi | null;
  getSong: () => SongInfo;
  getConfig: () => AcustikaConfig;
  updateConfig: (fn: (c: AcustikaConfig) => void) => void;
  getTimeMs: () => number;
  getPlaying: () => boolean;
  onCmd: (action: string, payload?: Record<string, unknown>) => void;
  getAudioEnergy: () => AudioEnergySnapshot;
  onOpenMenu: () => void;
  onCycleNext: () => void;
  onExit: () => void;
}): void {
  if (!document.getElementById('acustika-scenes-css')) {
    const style = document.createElement('style');
    style.id = 'acustika-scenes-css';
    style.textContent = `${scenesCss}\n${lockscreenCss}`;
    (document.head || document.documentElement).appendChild(style);
  }

  let mount = document.getElementById('acustika-scenes-root');
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'acustika-scenes-root';
    document.body.appendChild(mount);
  }

  const [palette, setPalette] = createSignal<SongPalette>(DEFAULT_PALETTE);
  const [hudVisible, setHudVisible] = createSignal(true);
  const [beatVisual, setBeatVisual] = createSignal<AudioEnergySnapshot>({
    bass: 0,
    mid: 0,
    treble: 0,
    energy: 0,
    beat: 0,
    spectrum: Array(16).fill(0),
  });

  let lastPaletteImg = '';
  let hudTimer: number | null = null;

  const bumpHud = () => {
    setHudVisible(true);
    if (hudTimer !== null) window.clearTimeout(hudTimer);
    hudTimer = window.setTimeout(() => setHudVisible(false), 2600);
  };

  createEffect(() => {
    const active = isNewSceneMode(opts.getMode());
    document.body.classList.toggle('acustika-scene-active', active);
    if (active) {
      bumpHud();
      const s = opts.getSong();
      if (s.videoId) fetchAllLyrics(s);
    }
  });

  createEffect(() => {
    const img = opts.getSong().imageSrc;
    if (img && img !== lastPaletteImg) {
      lastPaletteImg = img;
      void extractSongPalette(img).then(setPalette);
    }
  });

  const activeLines = createMemo(() => getSyncedOrPlain());

  const activeLineIndex = createMemo(() => {
    if (!isNewSceneMode(opts.getMode())) return -1;
    const lines = activeLines();
    if (!lines.length) return -1;
    const ms = opts.getTimeMs();
    let idx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].timeInMs <= ms + 120) idx = i;
      else break;
    }
    return idx;
  });

  const SceneHost = () => {
    let auroraCanvas: HTMLCanvasElement | undefined;
    let paperCanvas: HTMLCanvasElement | undefined;
    let ipodCanvas: HTMLCanvasElement | undefined;
    let sunsetCanvas: HTMLCanvasElement | undefined;
    let lockCanvas: HTMLCanvasElement | undefined;
    const [bookEl, setBookEl] = createSignal<HTMLDivElement>();
    const [ipodTilt, setIpodTilt] = createSignal({ x: 0, y: 0 });
    const [volToast, setVolToast] = createSignal<number | null>(null);
    const [wheelPulse, setWheelPulse] = createSignal(false);
    const [flashlightOn, setFlashlightOn] = createSignal(true);
    const [auroraDrift, setAuroraDrift] = createSignal({ x: 0, y: 0, z: 0, rot: 0, tilt: 0 });
    let volToastTimer: number | null = null;
    let wheelPulseTimer: number | null = null;
    let manualBookPauseUntil = 0;
    let lastBookKey = '';

    const stars: StarParticle[] = Array.from({ length: 72 }, () => ({
      x: Math.random(),
      y: Math.random(),
      z: Math.random(),
      speed: 0.16 + Math.random() * 0.32,
      size: 0.9 + Math.random() * 1.9,
    }));
    const ipodRings: NeonRing[] = [];
    const lastIpodBeat = { val: 0 };
    const worldState = createWorldCanvasState();

    let rafId = 0;
    let lastFrame = performance.now();
    let phase = 0;

    const tickVisualFrame = (now: number) => {
      const mode = opts.getMode();
      if (!isNewSceneMode(mode)) {
        rafId = 0;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.008, (now - lastFrame) / 1000));
      lastFrame = now;
      const energy = opts.getAudioEnergy();
      // Copy spectrum array reference so reactive consumers update cleanly at 60fps
      setBeatVisual({ ...energy, spectrum: [...energy.spectrum] });
      phase += dt * (opts.getPlaying() ? 1 + energy.bass * 0.75 : 0.35);

      if (mode === 'aurora3d' && auroraCanvas) {
        setAuroraDrift({
          x: Math.sin(phase * 1.15) * 16,
          y: Math.cos(phase * 0.88) * 10,
          z: Math.round(energy.bass * 52 + energy.beat * 36),
          rot: Math.sin(phase * 0.7) * 1.8,
          tilt: Math.cos(phase * 0.6) * 2.2,
        });
        drawAuroraScene(
          auroraCanvas,
          dt,
          phase,
          stars,
          energy,
          opts.getConfig().visualizers.auroraPalette,
          palette(),
        );
      } else if (mode === 'ipod' && ipodCanvas) {
        drawIpodStudioBackdrop(ipodCanvas, dt, phase, energy, palette(), ipodRings, lastIpodBeat);
      } else if (mode === 'sunset' && sunsetCanvas) {
        drawWorldScenario(
          sunsetCanvas,
          dt,
          phase,
          worldState,
          energy,
          opts.getConfig().visualizers.sunsetPalette,
          palette(),
        );
      } else if (mode === 'lockscreen' && lockCanvas) {
        drawLockscreenBackdrop(lockCanvas, phase, energy, palette(), flashlightOn());
      }

      rafId = window.requestAnimationFrame(tickVisualFrame);
    };

    createEffect(() => {
      if (isNewSceneMode(opts.getMode())) {
        if (!rafId) {
          lastFrame = performance.now();
          rafId = window.requestAnimationFrame(tickVisualFrame);
        }
      } else if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    });

    onCleanup(() => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (volToastTimer !== null) window.clearTimeout(volToastTimer);
      if (wheelPulseTimer !== null) window.clearTimeout(wheelPulseTimer);
    });

    // Timed meaningful 2-4 word phrases & camera trajectory for Aurora 3D + Book Match-Cut
    const wordTimeline = createMemo(() => {
      const lines = activeLines();
      const idx = activeLineIndex();
      if (!lines.length || idx < 0) {
        return {
          stepId: 0,
          prev3: '',
          prev2: '',
          prev1: '',
          current: '',
          next1: '',
          prefix: '',
          suffix: '',
          lineText: '',
        };
      }

      const line = lines[idx];
      const songDurMs = (opts.getSong().songDuration || 180) * 1000;
      const phrasesForIdx = (lineIdx: number) => {
        if (lineIdx < 0 || lineIdx >= lines.length || !lines[lineIdx].text.trim()) return [];
        const nTime = lineIdx + 1 < lines.length ? lines[lineIdx + 1].timeInMs : undefined;
        return buildTimedPhrasesForLine(lines[lineIdx], nTime, songDurMs);
      };

      if (!line.text.trim()) {
        const nextPhrases = phrasesForIdx(idx + 1);
        return {
          stepId: idx * 20,
          prev3: '',
          prev2: '',
          prev1: '',
          current: '♪',
          next1: nextPhrases[0]?.text ?? '',
          prefix: '',
          suffix: '',
          lineText: '',
        };
      }

      const timedPhrases = phrasesForIdx(idx);
      const nowMs = opts.getTimeMs();
      let pIdx = 0;
      for (let i = 0; i < timedPhrases.length; i++) {
        if (timedPhrases[i].timeInMs <= nowMs + 90) pIdx = i;
        else break;
      }

      const phraseAt = (offset: number): string => {
        const pos = pIdx + offset;
        if (pos >= 0 && pos < timedPhrases.length) return timedPhrases[pos].text;
        if (pos < 0 && idx > 0) {
          const prevList = phrasesForIdx(idx - 1);
          const fIdx = prevList.length + pos;
          if (fIdx >= 0 && fIdx < prevList.length) return prevList[fIdx].text;
        }
        if (pos >= timedPhrases.length && idx + 1 < lines.length) {
          const nextList = phrasesForIdx(idx + 1);
          const fIdx = pos - timedPhrases.length;
          if (fIdx >= 0 && fIdx < nextList.length) return nextList[fIdx].text;
        }
        return '';
      };

      const prefix = timedPhrases
        .slice(0, pIdx)
        .map((p) => p.text)
        .join(' ');
      const suffix = timedPhrases
        .slice(pIdx + 1)
        .map((p) => p.text)
        .join(' ');

      return {
        stepId: idx * 16 + pIdx,
        prev3: phraseAt(-3),
        prev2: phraseAt(-2),
        prev1: phraseAt(-1),
        current: phraseAt(0) || line.text,
        next1: phraseAt(1),
        prefix,
        suffix,
        lineText: line.text,
      };
    });

    // Helper generating surrounding dense rows for @blosvisuals Paper Match-Cut
    const matchCutPage = createMemo(() => {
      const rawLines = activeLines();
      const nonEmpty = rawLines.map((l) => l.text.trim()).filter((t) => t.length > 0);
      const plain = nonEmpty.length
        ? nonEmpty
        : getPlainFallbackLines().length
          ? getPlainFallbackLines()
          : [opts.getSong().title || 'Acustika', opts.getSong().artist || 'YouTube Music'];

      const rawIdx = rawLines.length ? Math.max(0, activeLineIndex()) : 0;
      // Align index accurately against rawLines so non-empty lookup never duplicates active line
      let safeCur = 0;
      if (nonEmpty.length && rawLines.length) {
        const curText = rawLines[rawIdx]?.text.trim();
        const found = plain.indexOf(curText);
        safeCur = found >= 0 ? found : Math.min(plain.length - 1, Math.max(0, rawIdx - 1));
      }
      const getRow = (off: number) => {
        if (!plain.length) return '';
        const i = ((safeCur + off) % plain.length + plain.length) % plain.length;
        return plain[i];
      };

      const tl = wordTimeline();
      const step = tl.stepId;

      return {
        stepId: step,
        creaseClass: 'calm',
        fontClass: 'font-2',
        scalePop: 1,
        tiltPop: 0,
        above3: `${getRow(-5)} · ${getRow(-4)} · ${getRow(-3)}`,
        above2: `${getRow(-3)} — ${getRow(-2)} — ${getRow(-1)}`,
        above1: `${getRow(-2)} · ${getRow(-1)}`,
        below1: `${getRow(1)} · ${getRow(2)}`,
        below2: `${getRow(2)} — ${getRow(3)} — ${getRow(4)}`,
        below3: `${getRow(4)} · ${getRow(5)} · ${getRow(6)}`,
        prefix: tl.prefix || `${getRow(-1)} ·`,
        focal: tl.current || getRow(0),
        suffix: tl.suffix || `· ${getRow(1)}`,
      };
    });

    // Redraw calm paper texture only when switching theme or song
    createEffect(() => {
      if (opts.getMode() !== 'book') return;
      const theme = opts.getConfig().visualizers.bookTheme;
      const vidSeed = lyricsStore.videoId.length;
      if (paperCanvas) {
        drawPaperTextureCanvas(paperCanvas, theme, vidSeed);
      }
    });

    // Auto-scroll active sentence when in Editorial Paragraph style
    createEffect(() => {
      if (opts.getMode() !== 'book' || opts.getConfig().visualizers.bookStyle !== 'editorial') {
        lastBookKey = '';
        return;
      }
      const el = bookEl();
      const idx = activeLineIndex();
      const lines = activeLines();
      if (!el || idx < 0 || !lines.length || Date.now() < manualBookPauseUntil) return;

      const key = `${lyricsStore.videoId}:${lyricsStore.provider}:${lines.length}`;
      const instant = key !== lastBookKey;
      lastBookKey = key;

      const scrollNow = () => {
        const curEl = bookEl();
        if (!curEl || !curEl.isConnected) return;
        const target = curEl.querySelectorAll<HTMLElement>('.sv-book-phrase')[idx];
        if (!target) return;
        const cRect = curEl.getBoundingClientRect();
        const tRect = target.getBoundingClientRect();
        if (cRect.height === 0) return;
        const offset = tRect.top - cRect.top + curEl.scrollTop - cRect.height / 2 + tRect.height / 2;
        curEl.scrollTo({ top: Math.max(0, offset), behavior: instant ? 'auto' : 'smooth' });
      };
      if (instant || el.getBoundingClientRect().height === 0) {
        requestAnimationFrame(scrollNow);
      } else {
        scrollNow();
      }
    });

    const flashWheel = () => {
      setWheelPulse(true);
      if (wheelPulseTimer !== null) window.clearTimeout(wheelPulseTimer);
      wheelPulseTimer = window.setTimeout(() => setWheelPulse(false), 260);
    };

    const adjustIpodVolume = (delta: number) => {
      flashWheel();
      const api = opts.getPlayerApi();
      const cur = api?.getVolume?.() ?? 80;
      const next = Math.max(0, Math.min(100, Math.round(cur + delta)));
      api?.setVolume?.(next);
      setVolToast(next);
      if (volToastTimer !== null) window.clearTimeout(volToastTimer);
      volToastTimer = window.setTimeout(() => setVolToast(null), 1300);
    };

    const fourIpodLines = createMemo(() => {
      const lines = activeLines();
      const idx = Math.max(0, activeLineIndex());
      if (!lines.length) return [];
      const start = Math.max(0, idx - 1);
      const end = Math.min(lines.length, start + 4);
      return lines.slice(start, end).map((l, off) => ({
        text: l.text.trim() || '♪ ♪ ♪',
        active: start + off === activeLineIndex(),
      }));
    });

    const setVisCfg = (mut: (v: AcustikaConfig['visualizers']) => void) => {
      opts.updateConfig((c) => mut(c.visualizers));
    };

    const mode = () => opts.getMode();
    const s = () => opts.getSong();
    const dur = () => s().songDuration || 0;
    const progressPct = () => (dur() > 0 ? Math.min(100, (opts.getTimeMs() / 1000 / dur()) * 100) : 0);

    const camPose = () => {
      const step = wordTimeline().stepId;
      return CAM_WAYPOINTS[step % CAM_WAYPOINTS.length];
    };

    return (
      <Show when={isNewSceneMode(mode())}>
        <div
          class="sv-shell"
          classList={{
            'sv-aurora': mode() === 'aurora3d',
            'sv-book': mode() === 'book',
            'theme-lavender': mode() === 'book' && opts.getConfig().visualizers.bookTheme === 'lavender',
            'theme-night': mode() === 'book' && opts.getConfig().visualizers.bookTheme === 'night',
            'sv-ipod': mode() === 'ipod',
            'sv-sunset': mode() === 'sunset',
          }}
          on:mousemove={(e: MouseEvent) => {
            bumpHud();
            if (mode() === 'ipod') {
              const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
              const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
              setIpodTilt({ x: -ny * 7, y: nx * 9 });
            }
          }}
        >
          {/* Floating Minimal Top-Right Controls + Global Audio/EQ Access */}
          <div class="sv-hud" classList={{ visible: hudVisible() }}>
            <Show when={mode() === 'aurora3d'}>
              <button
                class="sv-pill"
                on:click={(e) => {
                  (e.currentTarget as HTMLButtonElement).blur();
                  const order: AuroraPalette[] = ['aurora', 'album', 'mono'];
                  const next = order[(order.indexOf(opts.getConfig().visualizers.auroraPalette) + 1) % order.length];
                  setVisCfg((v) => (v.auroraPalette = next));
                }}
                type="button"
              >
                {t('Theme', 'Tema')}: {opts.getConfig().visualizers.auroraPalette}
              </button>
            </Show>

            <Show when={mode() === 'book'}>
              <button
                class="sv-pill light"
                on:click={(e) => {
                  (e.currentTarget as HTMLButtonElement).blur();
                  setVisCfg((v) => {
                    v.bookStyle = v.bookStyle === 'matchcut' ? 'editorial' : 'matchcut';
                  });
                }}
                type="button"
              >
                {t('Style', 'Estilo')}:{' '}
                {opts.getConfig().visualizers.bookStyle === 'matchcut'
                  ? 'Match-Cut'
                  : t('Paragraph', 'Párrafo')}
              </button>
              <button
                class="sv-pill light"
                on:click={(e) => {
                  (e.currentTarget as HTMLButtonElement).blur();
                  const order: BookTheme[] = ['cream', 'lavender', 'night'];
                  const next = order[(order.indexOf(opts.getConfig().visualizers.bookTheme) + 1) % order.length];
                  setVisCfg((v) => (v.bookTheme = next));
                }}
                type="button"
              >
                {getPaperLabel(opts.getConfig().visualizers.bookTheme)}
              </button>
            </Show>

            <Show when={mode() === 'ipod'}>
              <button
                class="sv-pill"
                on:click={(e) => {
                  (e.currentTarget as HTMLButtonElement).blur();
                  const order: IpodShell[] = ['classic', 'silver', 'obsidian'];
                  const next = order[(order.indexOf(opts.getConfig().visualizers.ipodShell) + 1) % order.length];
                  setVisCfg((v) => (v.ipodShell = next));
                }}
                type="button"
              >
                {t('Shell', 'Carcasa')}: {opts.getConfig().visualizers.ipodShell}
              </button>
            </Show>

            <Show when={mode() === 'sunset'}>
              <button
                class="sv-pill"
                on:click={(e) => {
                  (e.currentTarget as HTMLButtonElement).blur();
                  const order: SunsetPalette[] = ['flower-sunset', 'midnight-sky', 'neon-city', 'album'];
                  const next = order[(order.indexOf(opts.getConfig().visualizers.sunsetPalette) + 1) % order.length];
                  setVisCfg((v) => (v.sunsetPalette = next));
                }}
                type="button"
              >
                {t('Scenario', 'Escenario')}: {getScenarioLabel(opts.getConfig().visualizers.sunsetPalette)}
              </button>
            </Show>

            <Show when={mode() === 'lockscreen'}>
              <button
                class="sv-pill"
                on:click={(e) => {
                  (e.currentTarget as HTMLButtonElement).blur();
                  setVisCfg((v) => {
                    v.lockscreenFrame = v.lockscreenFrame === 'phone' ? 'fullscreen' : 'phone';
                  });
                }}
                type="button"
              >
                {t('Frame', 'Marco')}:{' '}
                {opts.getConfig().visualizers.lockscreenFrame === 'fullscreen'
                  ? t('Screen', 'Pantalla')
                  : 'iPhone 3D'}
              </button>
              <button
                class="sv-pill"
                on:click={(e) => {
                  (e.currentTarget as HTMLButtonElement).blur();
                  setVisCfg((v) => {
                    v.lockscreenStyle = v.lockscreenStyle === 'notifications' ? 'cover-lyrics' : 'notifications';
                  });
                }}
                type="button"
              >
                {t('Lyrics', 'Letras')}:{' '}
                {opts.getConfig().visualizers.lockscreenStyle === 'cover-lyrics'
                  ? t('Cover', 'Portada')
                  : t('Notifications', 'Notificaciones')}
              </button>
              <button
                class="sv-pill"
                on:click={(e) => {
                  (e.currentTarget as HTMLButtonElement).blur();
                  setFlashlightOn((on) => !on);
                }}
                type="button"
              >
                {t('Flashlight', 'Linterna')}: {flashlightOn() ? 'On' : 'Off'}
              </button>
            </Show>

            <button
              class="sv-pill"
              classList={{ light: mode() === 'book' }}
              on:click={(e) => {
                (e.currentTarget as HTMLButtonElement).blur();
                window.__acustikaOpenAudioEq?.();
              }}
              title={t('Open Equalizer & Audio FX (Alt+E)', 'Abrir Ecualizador y Audio FX (Alt+E)')}
              type="button"
            >
              <span>{t('Audio & EQ', 'Audio y EQ')}</span>
              <kbd>Alt+E</kbd>
            </button>

            <button
              class="sv-pill"
              classList={{ light: mode() === 'book' }}
              on:click={(e) => {
                (e.currentTarget as HTMLButtonElement).blur();
                opts.onOpenMenu();
              }}
              type="button"
            >
              <span>{t('Appearances', 'Apariencias')}</span>
              <kbd>Shift+V</kbd>
            </button>
            <button
              class="sv-pill"
              classList={{ light: mode() === 'book' }}
              on:click={(e) => {
                (e.currentTarget as HTMLButtonElement).blur();
                opts.onCycleNext();
              }}
              type="button"
            >
              <span>{t('Next', 'Siguiente')}</span>
              <kbd>F8</kbd>
            </button>
            <button
              class="sv-pill"
              classList={{ light: mode() === 'book' }}
              on:click={(e) => {
                (e.currentTarget as HTMLButtonElement).blur();
                opts.onExit();
              }}
              type="button"
            >
              <span>{t('Exit', 'Salir')}</span>
              <kbd>Esc</kbd>
            </button>
          </div>

          {/* SCENE 1: DEPTH 3D · RECORRIDO AURORA */}
          <Show when={mode() === 'aurora3d'}>
            <canvas class="sv-canvas" ref={(el) => (auroraCanvas = el)} />
            <div class="sv-aurora-stage">
              <div
                class="sv-aurora-cam"
                style={{
                  '--cam-x': `${camPose()[0] + auroraDrift().x}px`,
                  '--cam-y': `${camPose()[1] + auroraDrift().y}px`,
                  '--cam-z': `${auroraDrift().z}px`,
                  '--cam-rot': `${camPose()[2] + auroraDrift().rot}deg`,
                  '--cam-tilt': `${camPose()[3] + auroraDrift().tilt}deg`,
                  '--beat-scale': String(1 + beatVisual().beat * 0.16 + beatVisual().bass * 0.08),
                  '--aurora-glow': palette().bgGlow,
                  '--enter-x': `${-camPose()[0] * 1.4}px`,
                  '--enter-rot': `${camPose()[2] * 1.5}deg`,
                }}
              >
                <Show
                  when={activeLines().length > 0}
                  fallback={
                    <div class="sv-depth-stack">
                      <div class="sv-depth-word prev1">{s().artist || 'Acustika'}</div>
                      <div class="sv-depth-word current">{s().title || '♪'}</div>
                      <Show when={getPlainFallbackLines().length > 0}>
                        <div class="sv-depth-context">
                          {getPlainFallbackLines().slice(0, 2).join(' · ')}
                        </div>
                      </Show>
                    </div>
                  }
                >
                  <div class="sv-depth-stack">
                    <Show when={wordTimeline().prev3}>
                      <div class="sv-depth-word prev3">{wordTimeline().prev3}</div>
                    </Show>
                    <Show when={wordTimeline().prev2}>
                      <div class="sv-depth-word prev2">{wordTimeline().prev2}</div>
                    </Show>
                    <Show when={wordTimeline().prev1}>
                      <div class="sv-depth-word prev1">{wordTimeline().prev1}</div>
                    </Show>
                    <Show when={wordTimeline().current} keyed>
                      {(word) => <div class="sv-depth-word current">{word}</div>}
                    </Show>
                    <Show when={wordTimeline().next1}>
                      <div class="sv-depth-word next1">{wordTimeline().next1}</div>
                    </Show>
                    <Show when={wordTimeline().lineText}>
                      <div class="sv-depth-context">{wordTimeline().lineText}</div>
                    </Show>
                  </div>
                </Show>
              </div>
            </div>
          </Show>

          {/* SCENE 2: PAPER MATCH-CUT (@blosvisuals) + EDITORIAL */}
          <Show when={mode() === 'book'}>
            <canvas
              class="sv-canvas sv-paper-canvas"
              ref={(el) => {
                paperCanvas = el;
                drawPaperTextureCanvas(
                  el,
                  opts.getConfig().visualizers.bookTheme,
                  matchCutPage().stepId,
                );
              }}
            />
            <div class={`sv-paper-creases ${matchCutPage().creaseClass}`} />
            <div class="sv-paper-grain" />
            <div class="sv-book-header">
              {s().title || t('No playback', 'Sin reproducción')} {s().artist ? `— ${s().artist}` : ''}
            </div>

            <Show
              when={opts.getConfig().visualizers.bookStyle === 'matchcut'}
              fallback={
                <>
                  <div class="sv-book-blur-top" />
                  <div class="sv-book-blur-bottom" />
                  <div
                    class="sv-book-scroll"
                    on:touchmove={() => {
                      manualBookPauseUntil = Date.now() + 3600;
                    }}
                    on:wheel={() => {
                      manualBookPauseUntil = Date.now() + 3600;
                    }}
                    ref={setBookEl}
                  >
                    <Show
                      when={activeLines().length > 0}
                      fallback={
                        <Show
                          when={getPlainFallbackLines().length > 0}
                          fallback={
                            <div class="sv-status-empty">
                              {t(
                                '♪ Play a song with lyrics to open the book.',
                                '♪ Reproduce una canción con letra para abrir el libro.',
                              )}
                            </div>
                          }
                        >
                          <div class="sv-book-flow">
                            <For each={getPlainFallbackLines()}>
                              {(line) => <span class="sv-book-phrase near">{line}</span>}
                            </For>
                          </div>
                        </Show>
                      }
                    >
                      <div class="sv-book-flow">
                        <For each={activeLines()}>
                          {(line, idx) => {
                            const cur = () => activeLineIndex();
                            const isCur = () => idx() === cur();
                            const isNear = () => Math.abs(idx() - cur()) <= 3;
                            return (
                              <Show when={line.text.trim().length > 0}>
                                <span
                                  class="sv-book-phrase"
                                  classList={{ active: isCur(), near: !isCur() && isNear() }}
                                  on:click={() => opts.getPlayerApi()?.seekTo?.((line.timeInMs + 10) / 1000, true)}
                                >
                                  {line.text}
                                </span>
                              </Show>
                            );
                          }}
                        </For>
                      </div>
                    </Show>
                  </div>
                </>
              }
            >
              <div class={`sv-matchcut-stage ${matchCutPage().fontClass}`}>
                <Show when={`${matchCutPage().stepId}:${opts.getConfig().visualizers.bookTheme}`} keyed>
                  {(_key) => {
                    const mc = matchCutPage();
                    return (
                      <div
                        class="sv-mc-sheet"
                        style={{
                          '--mc-scale': String(mc.scalePop),
                          '--mc-rot': `${mc.tiltPop}deg`,
                          '--mc-kick-x': `${((mc.stepId % 3) - 1) * 28}px`,
                          '--mc-kick-y': `${(mc.stepId % 2 === 0 ? 1 : -1) * 14}px`,
                        }}
                      >
                        <div class="sv-mc-row far-2">{mc.above3}</div>
                        <div class="sv-mc-row far-2">{mc.above2}</div>
                        <div class="sv-mc-row far-1">{mc.above1}</div>
                        <div class="sv-mc-focal">
                          <span class="sv-mc-prefix">
                            <span>{mc.prefix}</span>
                          </span>
                          <span class="sv-mc-highlight">{mc.focal}</span>
                          <span class="sv-mc-suffix">
                            <span>{mc.suffix}</span>
                          </span>
                        </div>
                        <div class="sv-mc-row far-1">{mc.below1}</div>
                        <div class="sv-mc-row far-2">{mc.below2}</div>
                        <div class="sv-mc-row far-2">{mc.below3}</div>
                      </div>
                    );
                  }}
                </Show>
              </div>
            </Show>
          </Show>

          {/* SCENE 3: IPOD RETRO · LIVE STUDIO */}
          <Show when={mode() === 'ipod'}>
            <canvas class="sv-canvas" ref={(el) => (ipodCanvas = el)} />
            <div class="sv-ipod-stage-wrap">
              <div
                class={`sv-ipod-device shell-${opts.getConfig().visualizers.ipodShell}`}
                style={{
                  '--tilt-x': `${ipodTilt().x}deg`,
                  '--tilt-y': `${ipodTilt().y}deg`,
                  '--beat-scale': String(1 + beatVisual().beat * 0.02),
                  '--ipod-glow': palette().bgGlow,
                }}
              >
                <div class="sv-ipod-sheen" />
                <div class="sv-ipod-screen">
                  <Show when={s().imageSrc}>
                    <img class="sv-ipod-screen-bg" src={s().imageSrc} alt="" />
                  </Show>
                  <div class="sv-ipod-statusbar">
                    <span>{opts.getPlaying() ? '▶ Acustika' : t('❚❚ Paused', '❚❚ Pausa')}</span>
                    <span class="sv-ipod-battery" />
                  </div>

                  <div class="sv-ipod-lcd-body">
                    <Show
                      when={opts.getConfig().visualizers.ipodScreen === 'lyrics' && activeLines().length > 0}
                      fallback={
                        <div class="sv-ipod-np">
                          <div class="sv-ipod-art-wrap">
                            <img class="sv-ipod-np-art" src={s().imageSrc || ''} alt="" />
                            <div
                              class="sv-ipod-np-vinyl"
                              classList={{ spinning: opts.getPlaying() }}
                            />
                          </div>
                          <div class="sv-ipod-np-meta">
                            <div class="sv-ipod-np-title">{s().title || t('No song', 'Sin canción')}</div>
                            <div class="sv-ipod-np-artist">{s().artist || 'YouTube Music'}</div>
                            <div class="sv-ipod-np-progress">
                              <div class="sv-ipod-bar">
                                <div class="sv-ipod-bar-fill" style={{ width: `${progressPct()}%` }} />
                              </div>
                              <div class="sv-ipod-times">
                                <span>{fmtSec(opts.getTimeMs() / 1000)}</span>
                                <span>{fmtSec(dur())}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      }
                    >
                      <div class="sv-ipod-lyrics-head">
                        <Show when={s().imageSrc}>
                          <img class="sv-ipod-mini-thumb" src={s().imageSrc} alt="" />
                        </Show>
                        <div class="sv-ipod-lyrics-track">
                          {s().title || t('Lyrics', 'Letra')} {s().artist ? `· ${s().artist}` : ''}
                        </div>
                      </div>
                      <div class="sv-ipod-3lines">
                        <For each={fourIpodLines()}>
                          {(item) => (
                            <div class="sv-ipod-line" classList={{ active: item.active }}>
                              {item.text}
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>
                  </div>

                  <div class="sv-ipod-eq">
                    <For each={beatVisual().spectrum}>
                      {(val) => (
                        <div
                          class="sv-ipod-eq-bar"
                          style={{ height: `${Math.max(2, Math.round(val * 18))}px` }}
                        />
                      )}
                    </For>
                  </div>

                  <Show when={volToast() !== null}>
                    <div class="sv-ipod-vol-toast">
                      <span>VOL</span>
                      <div class="sv-ipod-bar" style={{ flex: 1 }}>
                        <div class="sv-ipod-bar-fill" style={{ width: `${volToast()}%` }} />
                      </div>
                      <span>{volToast()}%</span>
                    </div>
                  </Show>
                </div>

                <div
                  class="sv-ipod-wheel"
                  style={{ '--wheel-glow': wheelPulse() ? '1' : '0' }}
                  on:wheel={(e: WheelEvent) => {
                    e.preventDefault();
                    adjustIpodVolume(e.deltaY < 0 ? 5 : -5);
                  }}
                >
                  <button
                    class="sv-wheel-btn top"
                    on:click={(e) => {
                      (e.currentTarget as HTMLButtonElement).blur();
                      flashWheel();
                      setVisCfg((v) => {
                        v.ipodScreen = v.ipodScreen === 'lyrics' ? 'now-playing' : 'lyrics';
                      });
                    }}
                    title={t('Toggle Lyrics / Artwork screen', 'Alternar pantalla Letras / Carátula')}
                    type="button"
                  >
                    MENU
                  </button>
                  <button
                    class="sv-wheel-btn left"
                    on:click={(e) => {
                      (e.currentTarget as HTMLButtonElement).blur();
                      flashWheel();
                      opts.onCmd('previous');
                    }}
                    title={t('Previous', 'Anterior')}
                    type="button"
                  >
                    ◀◀
                  </button>
                  <button
                    class="sv-wheel-btn right"
                    on:click={(e) => {
                      (e.currentTarget as HTMLButtonElement).blur();
                      flashWheel();
                      opts.onCmd('next');
                    }}
                    title={t('Next', 'Siguiente')}
                    type="button"
                  >
                    ▶▶
                  </button>
                  <button
                    class="sv-wheel-btn bottom"
                    on:click={(e) => {
                      (e.currentTarget as HTMLButtonElement).blur();
                      flashWheel();
                      opts.onCmd('toggle-play');
                    }}
                    title={t('Play or pause', 'Reproducir o pausar')}
                    type="button"
                  >
                    ▶❚❚
                  </button>
                  <button
                    class="sv-wheel-center"
                    on:click={(e) => {
                      (e.currentTarget as HTMLButtonElement).blur();
                      flashWheel();
                      opts.onCmd('toggle-play');
                    }}
                    title={t('Play or pause', 'Reproducir o pausar')}
                    type="button"
                  />
                </div>
              </div>
              <div
                class="sv-ipod-reflection"
                style={{
                  '--ipod-glow': palette().bgGlow,
                  '--beat-val': String(beatVisual().beat),
                }}
              />
            </div>
          </Show>

          {/* SCENE 4: WORLD SCENARIOS (SUNSET / NIGHT / NEON CITY / ALBUM) */}
          <Show when={mode() === 'sunset'}>
            <canvas class="sv-canvas" ref={(el) => (sunsetCanvas = el)} />
            <div class="sv-sky-lyrics">
              <Show
                when={activeLines().length > 0 && activeLineIndex() >= 0}
                fallback={
                  <div class="sv-sky-burst">
                    <div class="sv-sky-main">{s().title || 'Acustika'}</div>
                    <div class="sv-sky-sub">{s().artist || 'World Stage'}</div>
                  </div>
                }
              >
                {(() => {
                  const idx = () => activeLineIndex();
                  const curText = () => activeLines()[idx()]?.text?.trim() || '♪ ♪ ♪';
                  const nextText = () => activeLines()[idx() + 1]?.text?.trim() || '';
                  return (
                    <div class="sv-sky-burst">
                      <svg
                        class="sv-comic-svg"
                        classList={{ pop: beatVisual().beat > 0.34 }}
                        style={{ '--beat-scale': String(0.95 + beatVisual().beat * 0.25) }}
                        viewBox="0 0 200 120"
                        preserveAspectRatio="none"
                      >
                        <polygon
                          fill={
                            opts.getConfig().visualizers.sunsetPalette === 'midnight-sky'
                              ? 'rgba(56, 189, 248, 0.20)'
                              : opts.getConfig().visualizers.sunsetPalette === 'neon-city'
                                ? 'rgba(236, 72, 153, 0.22)'
                                : opts.getConfig().visualizers.sunsetPalette === 'album'
                                  ? 'rgba(255, 255, 255, 0.22)'
                                  : 'rgba(255, 244, 180, 0.28)'
                          }
                          points="100,2 118,28 152,8 148,40 192,35 162,62 196,88 152,86 158,116 118,95 100,118 82,95 42,116 48,86 4,88 38,62 8,35 52,40 48,8 82,28"
                        />
                      </svg>
                      <Show when={curText()} keyed>
                        {(txt) => <div class="sv-sky-main">{txt}</div>}
                      </Show>
                      <Show when={nextText()}>
                        <div class="sv-sky-sub">{nextText()}</div>
                      </Show>
                    </div>
                  );
                })()}
              </Show>
            </div>
          </Show>

          {/* SCENE 5: IPHONE LOCKSCREEN · LIVE STAGE */}
          <Show when={mode() === 'lockscreen'}>
            <canvas class="sv-canvas" ref={(el) => (lockCanvas = el)} />
            <LockscreenStageView
              contextLine={() => wordTimeline().lineText}
              currentPhrase={() => wordTimeline().current}
              energy={beatVisual}
              flashlightOn={flashlightOn}
              frame={() => opts.getConfig().visualizers.lockscreenFrame || 'phone'}
              getPlayerApi={opts.getPlayerApi}
              lyricsStyle={() => opts.getConfig().visualizers.lockscreenStyle || 'notifications'}
              nextPhrase={() => wordTimeline().next1}
              onCmd={(act) => opts.onCmd(act)}
              onToggleFlashlight={() => setFlashlightOn((on) => !on)}
              onToggleFrame={() =>
                setVisCfg((v) => {
                  v.lockscreenFrame = v.lockscreenFrame === 'phone' ? 'fullscreen' : 'phone';
                })
              }
              onToggleLyricsStyle={() =>
                setVisCfg((v) => {
                  v.lockscreenStyle = v.lockscreenStyle === 'notifications' ? 'cover-lyrics' : 'notifications';
                })
              }
              palette={palette}
              playing={opts.getPlaying}
              song={s}
              timeMs={opts.getTimeMs}
            />
          </Show>

          {/* Hover Mini-Dock for playback controls */}
          <Show when={mode() !== 'ipod' && mode() !== 'lockscreen'}>
            <div class="sv-mini-dock" classList={{ visible: hudVisible() }}>
              <Show when={s().imageSrc}>
                <img class="sv-mini-art" src={s().imageSrc} alt="" />
              </Show>
              <div class="sv-mini-meta">
                <div class="sv-mini-title">{s().title || t('No playback', 'Sin reproducción')}</div>
                <div class="sv-mini-artist">{s().artist || 'Acustika'}</div>
              </div>
              <div class="sv-mini-btns">
                <button
                  class="sv-mini-btn"
                  on:click={(e) => {
                    (e.currentTarget as HTMLButtonElement).blur();
                    opts.onCmd('previous');
                  }}
                  type="button"
                >
                  ◀
                </button>
                <button
                  class="sv-mini-btn"
                  on:click={(e) => {
                    (e.currentTarget as HTMLButtonElement).blur();
                    opts.onCmd('toggle-play');
                  }}
                  type="button"
                >
                  {opts.getPlaying() ? '❚❚' : '▶'}
                </button>
                <button
                  class="sv-mini-btn"
                  on:click={(e) => {
                    (e.currentTarget as HTMLButtonElement).blur();
                    opts.onCmd('next');
                  }}
                  type="button"
                >
                  ▶
                </button>
              </div>
            </div>
          </Show>
        </div>
      </Show>
    );
  };

  render(() => <SceneHost />, mount);
}
