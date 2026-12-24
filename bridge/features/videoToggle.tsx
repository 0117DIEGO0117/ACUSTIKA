import { createSignal, Show } from 'solid-js';
import { render } from 'solid-js/web';
import type { AcustikaConfig, YtMusicPlayerApi } from '../types';
import cssText from './videoToggle.css?inline';

let cssAdded = false;
let mountNode: HTMLDivElement | null = null;
let disposeRender: (() => void) | null = null;
const [visible, setVisible] = createSignal(true);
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

  const applyModeClasses = () => {
    const cfg = getConfig();
    setAlignMode(cfg.videoToggle.align);
    document.body.classList.toggle(
      'acustika-vt-custom',
      cfg.videoToggle.enabled && cfg.videoToggle.mode === 'custom',
    );
    if (!cfg.videoToggle.enabled || cfg.videoToggle.mode === 'disabled') {
      document.querySelector('ytmusic-av-toggle')?.setAttribute('toggle-disabled', '');
    } else if (cfg.videoToggle.mode === 'native') {
      document.querySelector('ytmusic-av-toggle')?.removeAttribute('toggle-disabled');
    }
  };
  applyModeClasses();

  const applyVideoState = (showVideo: boolean, persist = true) => {
    setVideoShown(showVideo);
    if (persist) {
      updateConfig((c) => {
        c.videoToggle.hideVideo = !showVideo;
      });
    }
    const player = document.querySelector<HTMLElement>('ytmusic-player');
    if (player) {
      player.style.margin = showVideo ? '' : 'auto 0px';
      player.setAttribute('playback-mode', showVideo ? 'OMV_PREFERRED' : 'ATV_PREFERRED');
    }
    const sv = document.querySelector<HTMLElement>('#song-video.ytmusic-player');
    const si = document.querySelector<HTMLElement>('#song-image');
    if (sv) sv.style.display = showVideo ? 'block' : 'none';
    if (si) si.style.display = showVideo ? 'none' : 'block';
    window.dispatchEvent(new Event('resize'));
  };

  const syncOnTrack = () => {
    applyModeClasses();
    const cfg = getConfig();
    if (!cfg.videoToggle.enabled || cfg.videoToggle.mode !== 'custom') {
      setVisible(false);
      return;
    }
    const details = playerApi.getPlayerResponse?.()?.videoDetails;
    if (!details) return;

    if (details.musicVideoType === 'MUSIC_VIDEO_TYPE_ATV') {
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

  const ensureMounted = () => {
    const target = document.querySelector('#song-video.ytmusic-player');
    if (!target || mountNode?.isConnected) return;
    disposeRender?.();
    mountNode?.remove();

    mountNode = document.createElement('div');
    mountNode.className = 'acustika-vt-wrap';
    target.after(mountNode);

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
                on:click={() => applyVideoState(false, true)}
                type="button"
              >
                Canción
              </button>
              <button
                classList={{ active: videoShown() }}
                on:click={() => applyVideoState(true, true)}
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
  syncOnTrack();
  document.addEventListener('videodatachange', () => {
    ensureMounted();
    syncOnTrack();
  });
}
