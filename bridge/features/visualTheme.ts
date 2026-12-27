import type { AcustikaConfig } from '../types';
import { DEFAULT_PALETTE, type SongPalette } from '../utils/palette';
import visualCss from './visualTheme.css?inline';

const ALBUM_VARS: Record<string, string> = {
  '--ytmusic-color-black1': '#212121',
  '--ytmusic-color-black2': '#181818',
  '--ytmusic-color-black3': '#030303',
  '--ytmusic-color-black4': '#030303',
  '--ytmusic-color-blackpure': '#000',
  '--dark-theme-background-color': '#212121',
  '--ytmusic-general-background-c': '#030303',
  '--ytmusic-brand-background-solid': '#212121',
  '--ytmusic-nav-bar': '#030303',
  '--ytmusic-player-bar-background': '#212121',
  '--ytmusic-menu-popup-background': '#212121',
  '--ytmusic-footer-background': '#181818',
  '--ytmusic-horizontal-action-card-background': '#000',
  '--ytmusic-static-brand-black': '#212121',
  '--ytmusic-text-primary-inverse': '#030303',
  '--yt-sys-color-baseline--base-background': '#0f0f0f',
  '--yt-sys-color-baseline--raised-background': '#212121',
  '--yt-sys-color-baseline--menu-background': '#282828',
  '--yt-sys-color-baseline--static-brand-black': '#212121',
  '--yt-sys-color-baseline--overlay-background-solid': '#000',
  '--yt-sys-color-baseline--overlay-background-heavy': 'rgba(0,0,0,0.8)',
  '--yt-sys-color-baseline--overlay-background-medium': 'rgba(0,0,0,0.6)',
  '--yt-sys-color-baseline--overlay-background-medium-light': 'rgba(0,0,0,0.3)',
  '--yt-sys-color-baseline--overlay-background-light': 'rgba(0,0,0,0.1)',
  '--yt-deprecated-general-background-a': '#181818',
  '--yt-deprecated-general-background-b': '#0f0f0f',
  '--yt-deprecated-general-background-c': '#030303',
  '--yt-spec-snackbar-background': '#030303',
  '--yt-spec-filled-button-text': '#030303',
  '--yt-deprecated-black-1': '#282828',
  '--yt-deprecated-black-2': '#1f1f1f',
  '--yt-deprecated-black-3': '#161616',
  '--yt-deprecated-black-4': '#0d0d0d',
  '--paper-toast-background-color': '#323232',
  '--ytmusic-search-background': '#030303',
  '--paper-slider-knob-color': '#f03',
  '--paper-dialog-background-color': '#212121',
  '--paper-progress-active-color-1': '#f03',
  '--paper-progress-active-color-2': '#ff2791',
  '--yt-sys-color-baseline--inverted-background': '#f3f3f3',
  background: 'rgba(3, 3, 3)',
  '--ytmusic-background': 'rgba(3, 3, 3)',
  '--ytmusic-detail-header': 'rgba(3, 3, 3)',
};

let sheetInjected = false;
let lastPalette: SongPalette = DEFAULT_PALETTE;
let ambientCleanup: (() => void) | null = null;
let ambientTimer: number | null = null;
let ambientLastMode: 'video' | 'image' | null = null;
let ambientLastSrc = '';

export function injectVisualThemeCss(): void {
  if (sheetInjected) return;
  sheetInjected = true;
  const style = document.createElement('style');
  style.id = 'acustika-visual-theme-css';
  style.textContent = visualCss;
  (document.head || document.documentElement).appendChild(style);
}

export function applyConfigClasses(cfg: AcustikaConfig): void {
  const b = document.body;
  if (!b) return;
  b.classList.toggle('acustika-blur-nav', cfg.blurNavBar);
  b.classList.toggle('acustika-transparent', cfg.transparentPlayer.enabled);
  b.classList.toggle('acustika-hide-upgrade', cfg.removeUpgradeButton);
  b.classList.toggle('acustika-hide-likes', cfg.likeButtons === 'hide');
  b.classList.toggle('acustika-force-likes', cfg.likeButtons === 'force');
  b.classList.toggle('acustika-album-theme', cfg.albumColorTheme.enabled);
  b.classList.toggle(
    'acustika-seekbar-theme',
    cfg.albumColorTheme.enabled && cfg.albumColorTheme.enableSeekbar,
  );
  const style = cfg.mainStyle || 'liquid-glass';
  b.classList.toggle('acustika-main-liquid', style === 'liquid-glass');
  b.classList.toggle('acustika-main-crystal', style === 'crystal-transparent');
  b.classList.toggle('acustika-main-aurora', style === 'frosted-aurora');
  b.classList.toggle('acustika-main-classic', style === 'classic');

  document.documentElement.style.setProperty(
    '--acustika-transparent-opacity',
    String(cfg.transparentPlayer.opacity),
  );
  document.documentElement.style.setProperty(
    '--acustika-glass-blur',
    style === 'crystal-transparent' ? '34px' : style === 'liquid-glass' ? '26px' : '22px',
  );
  applyAlbumPalette(lastPalette, cfg);
}

export function applyAlbumPalette(palette: SongPalette, cfg: AcustikaConfig): void {
  lastPalette = palette;
  const root = document.documentElement.style;
  if (!cfg.albumColorTheme.enabled) {
    for (const k of Object.keys(ALBUM_VARS)) {
      root.removeProperty(k);
    }
    root.removeProperty('--acustika-album-color');
    root.removeProperty('--acustika-album-color-dark');
    root.removeProperty('--acustika-album-ratio');
    return;
  }

  root.setProperty('--acustika-album-color', palette.baseRgb.join(', '));
  root.setProperty('--acustika-album-color-dark', palette.darkRgb.join(', '));
  const ratioPct = Math.round(cfg.albumColorTheme.ratio * 100);
  root.setProperty('--acustika-album-ratio', `${ratioPct}%`);

  const alpha = cfg.transparentPlayer.enabled ? cfg.transparentPlayer.opacity : 1;

  for (const [variable, baseColor] of Object.entries(ALBUM_VARS)) {
    const isDarkKey =
      variable === 'background' ||
      variable === '--ytmusic-background' ||
      variable === '--ytmusic-detail-header';
    const keyVar = isDarkKey ? '--acustika-album-color-dark' : '--acustika-album-color';
    const mult =
      variable.startsWith('--paper-progress') || variable.includes('inverted-background')
        ? 1.75
        : 1;
    const keyAlpha = `rgba(var(${keyVar}), ${alpha})`;
    const colorRatio =
      mult === 1
        ? `var(--acustika-album-ratio, 50%)`
        : `calc(var(--acustika-album-ratio, 50%) * ${mult})`;
    const origRatio = `calc(100% - ${colorRatio})`;
    root.setProperty(
      variable,
      `color-mix(in srgb, ${baseColor} ${origRatio}, ${keyAlpha} ${colorRatio})`,
      'important',
    );
  }
}

export function syncAmbientMode(cfg: AcustikaConfig): void {
  if (ambientTimer !== null) {
    window.clearInterval(ambientTimer);
    ambientTimer = null;
  }
  ambientCleanup?.();
  ambientCleanup = null;
  ambientLastMode = null;
  ambientLastSrc = '';

  if (!cfg.ambientMode.enabled) return;

  const tick = (force = false) => {
    const layout = document.querySelector('#layout');
    if (!layout?.hasAttribute('player-page-open')) {
      ambientCleanup?.();
      ambientCleanup = null;
      ambientLastMode = null;
      ambientLastSrc = '';
      return;
    }

    const songImage = document.querySelector<HTMLElement>('#song-image');
    const img = songImage?.querySelector<HTMLImageElement>('yt-img-shadow > img');
    const songVideo = document.querySelector<HTMLElement>('#song-video');
    const video = document.querySelector<HTMLVideoElement>('.html5-video-container > video');
    const wrapper = document.querySelector<HTMLElement>('#song-video > .player-wrapper');
    const isVideo = Boolean(songVideo && getComputedStyle(songVideo).display !== 'none');

    if (isVideo && video && wrapper) {
      if (!force && ambientLastMode === 'video' && ambientLastSrc === video.src) return;
      ambientCleanup?.();
      ambientLastMode = 'video';
      ambientLastSrc = video.src;

      const canvas = document.createElement('canvas');
      canvas.className = 'acustika-ambient-canvas';
      if (cfg.ambientMode.fullscreen) canvas.classList.add('fullscreen');
      canvas.width = 48;
      canvas.height = 27;
      canvas.style.setProperty('--acustika-ambient-blur', `${cfg.ambientMode.blur}px`);
      canvas.style.setProperty('--acustika-ambient-opacity', String(cfg.ambientMode.opacity));
      canvas.style.setProperty('--acustika-ambient-size', `${cfg.ambientMode.size}%`);

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const drawTimer = window.setInterval(() => {
        if (!ctx || video.paused || video.readyState < 2) return;
        try {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        } catch {
          // ignore cross-origin video frames
        }
      }, 65);
      wrapper.prepend(canvas);
      ambientCleanup = () => {
        window.clearInterval(drawTimer);
        canvas.remove();
      };
    } else if (songImage && img?.src) {
      if (!force && ambientLastMode === 'image' && ambientLastSrc === img.src) return;
      ambientCleanup?.();
      ambientLastMode = 'image';
      ambientLastSrc = img.src;

      const blurImg = document.createElement('img');
      blurImg.className = 'acustika-ambient-image';
      blurImg.src = img.src;
      blurImg.style.setProperty('--acustika-ambient-blur', `${cfg.ambientMode.blur}px`);
      blurImg.style.setProperty('--acustika-ambient-opacity', String(cfg.ambientMode.opacity));
      blurImg.style.setProperty('--acustika-ambient-size', `${cfg.ambientMode.size}%`);
      songImage.prepend(blurImg);
      ambientCleanup = () => blurImg.remove();
    }
  };

  tick(true);
  ambientTimer = window.setInterval(() => tick(false), 900);
}
