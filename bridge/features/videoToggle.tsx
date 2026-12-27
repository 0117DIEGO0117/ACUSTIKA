import { createSignal, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { t } from '../i18n';
import type { AcustikaConfig, YtMusicPlayerApi } from '../types';
import cssText from './videoToggle.css?inline';

let cssAdded = false;
let mountNode: HTMLDivElement | null = null;
let disposeRender: (() => void) | null = null;
let resyncTimers: number[] = [];
const [visible, setVisible] = createSignal(false);
const [videoShown, setVideoShown] = createSignal(false);
const [alignMode, setAlignMode] = createSignal<'left' | 'middle' | 'right'>('left');

export function initVideoToggle(
  playerApi: YtMusicPlayerApi,
  getConfig: () => AcustikaConfig,
  updateConfig: (fn: (c: AcustikaConfig) => void) => void,
): void {
  if (!cssAdded) {
    cssAdded = true;
    const style = document.createElement('style');
    style.id = 'acustika-video-toggle-css';
    style.textContent = cssText;
    (document.head || document.documentElement).appendChild(style);
  }

  const clearResyncTimers = () => {
    for (const id of resyncTimers) window.clearTimeout(id);
    resyncTimers = [];
  };

  const getNativeAvToggle = () => document.querySelector<HTMLElement>('ytmusic-av-toggle');

  const nativeSwitchAvailable = (): boolean => {
    const av = getNativeAvToggle();
    return Boolean(av && !av.hasAttribute('toggle-disabled'));
  };

  const hasRenderableVideo = (): boolean => {
    const details = playerApi.getPlayerResponse?.()?.videoDetails;
    const videoEl = document.querySelector<HTMLVideoElement>('#movie_player video, video');
    const hasDims = Boolean(videoEl && videoEl.videoWidth > 0 && videoEl.videoHeight > 0);
    if (hasDims) return true;
    if (!details) return false;
    return details.musicVideoType !== 'MUSIC_VIDEO_TYPE_ATV';
  };

  const applyModeClasses = () => {
    const cfg = getConfig();
    setAlignMode(cfg.videoToggle.align);
    document.body.classList.toggle(
      'acustika-vt-custom',
      cfg.videoToggle.enabled && cfg.videoToggle.mode === 'custom',
    );
    const av = getNativeAvToggle();
    if (!cfg.videoToggle.enabled || cfg.videoToggle.mode === 'disabled') {
      av?.setAttribute('toggle-disabled', '');
    } else if (cfg.videoToggle.mode === 'native') {
      av?.removeAttribute('toggle-disabled');
    }
  };
  applyModeClasses();

  const applyVideoState = (showVideo: boolean, persist = true, fromUserClick = false) => {
    // Never hide cover art to expose an empty black audio-only container
    const canSwitchNative = nativeSwitchAvailable();
    const effectiveShow = showVideo && (hasRenderableVideo() || canSwitchNative);

    setVideoShown(effectiveShow);
    if (persist) {
      updateConfig((c) => {
        c.videoToggle.hideVideo = !effectiveShow;
      });
    }

    if (fromUserClick && canSwitchNative) {
      const btnSelector = effectiveShow
        ? 'ytmusic-av-toggle .video-button, ytmusic-av-toggle button[aria-label*="Video"]'
        : 'ytmusic-av-toggle .song-button, ytmusic-av-toggle button[aria-label*="Canción"], ytmusic-av-toggle button[aria-label*="Song"]';
      document.querySelector<HTMLElement>(btnSelector)?.click();
      window.setTimeout(syncOnTrack, 250);
      window.setTimeout(syncOnTrack, 900);
    }

    const player = document.querySelector<HTMLElement>('ytmusic-player');
    if (player) {
      player.style.margin = effectiveShow ? '' : 'auto 0px';
      player.setAttribute('playback-mode', effectiveShow ? 'OMV_PREFERRED' : 'ATV_PREFERRED');
    }

    const sv = document.querySelector<HTMLElement>('#song-video.ytmusic-player');
    const si = document.querySelector<HTMLElement>('#song-image');
    const videoEl = document.querySelector<HTMLVideoElement>('#movie_player video, video');
    const videoHasFrames = Boolean(videoEl && videoEl.videoWidth > 0);
    // Keep cover image visible until the underlying video actually has decoded frames
    const showRealVideoBox = effectiveShow && videoHasFrames;
    if (sv) sv.style.display = showRealVideoBox ? 'block' : 'none';
    if (si) si.style.display = showRealVideoBox ? 'none' : 'block';
    window.dispatchEvent(new Event('resize'));
  };

  const attachVideoListener = () => {
    const videoEl = document.querySelector<HTMLVideoElement>('#movie_player video, video');
    if (videoEl && !videoEl.dataset.acustikaVtBound) {
      videoEl.dataset.acustikaVtBound = '1';
      videoEl.addEventListener('loadedmetadata', syncOnTrack);
      videoEl.addEventListener('loadeddata', syncOnTrack);
    }
  };

  const syncOnTrack = () => {
    applyModeClasses();
    attachVideoListener();
    const cfg = getConfig();
    if (!cfg.videoToggle.enabled || cfg.videoToggle.mode !== 'custom') {
      setVisible(false);
      return;
    }

    const details = playerApi.getPlayerResponse?.()?.videoDetails;
    if (!details) {
      setVisible(false);
      applyVideoState(false, false);
      return;
    }

    const canShowToggle = nativeSwitchAvailable() || hasRenderableVideo();
    if (!canShowToggle) {
      setVisible(false);
      applyVideoState(false, false);
    } else {
      const thumbs = details.thumbnail?.thumbnails ?? [];
      const hiThumb = thumbs[thumbs.length - 1]?.url?.split('?')[0];
      const songImg = document.querySelector<HTMLImageElement>(
        '#song-image #img.style-scope.yt-img-shadow',
      );
      if (songImg && hiThumb) songImg.src = hiThumb;
      setVisible(true);
      applyVideoState(!cfg.videoToggle.hideVideo, false);
    }
  };

  const scheduleTrackResync = () => {
    clearResyncTimers();
    syncOnTrack();
    for (const delay of [200, 700, 1500]) {
      resyncTimers.push(window.setTimeout(syncOnTrack, delay));
    }
  };

  const ensureMounted = () => {
    const target = document.querySelector('#song-video.ytmusic-player');
    if (!target || mountNode?.isConnected) return;
    disposeRender?.();
    mountNode?.remove();

    mountNode = document.createElement('div');
    mountNode.className = 'acustika-vt-host';
    target.after(mountNode);
    attachVideoListener();

    disposeRender = render(
      () => (
        <Show when={visible() && getConfig().videoToggle.enabled && getConfig().videoToggle.mode === 'custom'}>
          <div class={`acustika-vt-wrap align-${alignMode()}`}>
            <div
              class="acustika-vt-pill"
              classList={{ 'video-active': videoShown() }}
              on:click={(e: MouseEvent) => e.stopPropagation()}
            >
              <div class="acustika-vt-thumb" />
              <button
                classList={{ active: !videoShown() }}
                on:click={() => applyVideoState(false, true, true)}
                type="button"
              >
                {t('Song', 'Canción')}
              </button>
              <button
                classList={{ active: videoShown() }}
                on:click={() => applyVideoState(true, true, true)}
                type="button"
              >
                Video
              </button>
            </div>
          </div>
        </Show>
      ),
      mountNode,
    );
  };

  ensureMounted();
  scheduleTrackResync();
  document.addEventListener('videodatachange', () => {
    ensureMounted();
    scheduleTrackResync();
  });
}
