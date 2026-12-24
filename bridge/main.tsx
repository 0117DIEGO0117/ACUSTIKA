import { createSignal } from 'solid-js';
import { render } from 'solid-js/web';
import { DEFAULT_ACUSTIKA_CONFIG } from './config/defaults';
import { attachDomAdSkipper, installAdblocker } from './core/adblocker';
import {
  buildPlaybackSnapshot,
  extractSongFromApi,
  readLikeState,
  registerRemoteBridgeHandlers,
} from './core/playerBridge';
import { tauriInvoke } from './core/tauriIpc';
import { registerTrustedTypesPolicy } from './core/trustedTypes';
import { immersiveOpen, initImmersiveMode } from './features/immersiveMode';
import { createAudioEffectsController } from './features/audioEffects';
import { fetchAllLyrics } from './features/lyricsStore';
import { initMobileRemoteModal, mobileStatus } from './features/mobileRemoteModal';
import modalsCss from './features/modals.css?inline';
import {
  checkAndSkipDisliked,
  enforceAutoplayPreference,
  mountTopNavClock,
  notifyTrackChangeIfNeeded,
  resumeLastSongIfConfigured,
} from './features/playbackHelpers';
import { initQualitySelector } from './features/qualitySelector';
import { initSettingsModal } from './features/settingsModal';
import { initStageMode, stageOpen } from './features/stageMode';
import { initSyncedLyricsTab } from './features/syncedLyrics';
import { initTopMenuBar } from './features/topMenuBar';
import { initVideoToggle } from './features/videoToggle';
import {
  applyAlbumPalette,
  applyConfigClasses,
  injectVisualThemeCss,
  syncAmbientMode,
} from './features/visualTheme';
import type { SongInfo, AcustikaConfig, YtMusicPlayerApi } from './types';
import { extractSongPalette } from './utils/palette';

(function bootstrapAcustikaBridge() {
  // Bounce back to YouTube Music if Google post-login drops onto standard youtube.com root
  if (
    location.hostname === 'www.youtube.com' &&
    (location.pathname === '/' || location.pathname === '') &&
    !location.search.includes('v=') &&
    document.referrer.includes('google')
  ) {
    window.location.replace('https://music.youtube.com/');
    return;
  }

  // Subtle shortcut back to Acustika if Google shows an optional recovery/selfie nag page
  if (location.hostname === 'gds.google.com' || location.hostname === 'myaccount.google.com') {
    const injectReturnChip = () => {
      if (!document.body || document.getElementById('acustika-return-ytm')) return;
      const btn = document.createElement('button');
      btn.id = 'acustika-return-ytm';
      btn.type = 'button';
      btn.textContent = 'Saltar e ir a Acustika →';
      btn.style.cssText =
        'position:fixed;right:20px;bottom:20px;z-index:2147483000;padding:10px 16px;border-radius:999px;border:1px solid rgba(255,255,255,0.28);background:#151826;color:#fff;font:600 13px/1 Segoe UI,sans-serif;cursor:pointer;box-shadow:0 10px 28px rgba(0,0,0,0.4);';
      btn.onclick = () => {
        window.location.href = 'https://music.youtube.com/';
      };
      document.body.appendChild(btn);
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', injectReturnChip, { once: true });
    } else {
      injectReturnChip();
    }
    return;
  }

  if (window.top !== window.self) return;
  if (location.hostname !== 'music.youtube.com') return;
  if (window.__acustikaBooted) return;
  window.__acustikaBooted = true;

  registerTrustedTypesPolicy();

  const isSameSongMeta = (a: SongInfo, b: SongInfo): boolean =>
    a.videoId === b.videoId &&
    a.title === b.title &&
    a.artist === b.artist &&
    a.album === b.album &&
    a.imageSrc === b.imageSrc &&
    a.songDuration === b.songDuration &&
    a.musicVideoType === b.musicVideoType;

  const [config, setConfig] = createSignal<AcustikaConfig>(structuredClone(DEFAULT_ACUSTIKA_CONFIG));
  const [song, setSong] = createSignal<SongInfo>(
    {
      title: '',
      artist: '',
      videoId: '',
      songDuration: 0,
    },
    { equals: isSameSongMeta },
  );
  const [timeMs, setTimeMs] = createSignal(0);
  const [playing, setPlaying] = createSignal(false);
  const [liked, setLiked] = createSignal(false);

  // Install ad-pruning immediately BEFORE page scripts execute
  installAdblocker(() => config().adblocker);

  let playerApi: YtMusicPlayerApi | null = null;
  let lastVideoId = '';
  let lastThumbUrl = '';
  let saveTimer: number | null = null;

  let audioFx: ReturnType<typeof createAudioEffectsController> | null = null;

  const updateConfig = (mutator: (draft: AcustikaConfig) => void) => {
    const draft = structuredClone(config());
    mutator(draft);
    setConfig(draft);
    applyConfigClasses(draft);
    syncAmbientMode(draft);
    audioFx?.sync();
    if (saveTimer !== null) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      void tauriInvoke<AcustikaConfig>('save_config', { config: draft }).catch((err) =>
        console.error('[acustika] save_config failed:', err),
      );
    }, 150);
  };

  const pushSnapshotToRust = () => {
    const snap = buildPlaybackSnapshot(playerApi, immersiveOpen());
    void tauriInvoke('mobile_push_snapshot', { snapshot: snap }).catch(() => {});
  };

  const onDomReady = async () => {
    injectVisualThemeCss();
    const modalsStyle = document.createElement('style');
    modalsStyle.id = 'acustika-modals-css';
    modalsStyle.textContent = modalsCss;
    (document.head || document.documentElement).appendChild(modalsStyle);

    try {
      const loaded = await tauriInvoke<AcustikaConfig>('get_config');
      setConfig(loaded);
    } catch {
      // keep default config
    }

    applyConfigClasses(config());
    syncAmbientMode(config());
    attachDomAdSkipper(() => config().adblocker);

    const mobileModal = initMobileRemoteModal();
    const settingsModal = initSettingsModal(config, updateConfig);
    audioFx = createAudioEffectsController(config, () => playerApi);
    audioFx.sync();
    mountTopNavClock(() => config().showClock);

    // Wait for #movie_player API
    const waitForPlayer = () => {
      const el = document.querySelector<YtMusicPlayerApi>('#movie_player');
      if (!el || typeof el.getPlayerState !== 'function') {
        window.setTimeout(waitForPlayer, 250);
        return;
      }
      playerApi = el;
      onPlayerReady(el);
    };

    const refreshTrackState = () => {
      if (!playerApi) return;
      const latest = extractSongFromApi(playerApi);
      setSong(latest);
      setTimeMs((playerApi.getCurrentTime?.() ?? 0) * 1000);
      setPlaying(playerApi.getPlayerState?.() === 1);
      setLiked(readLikeState() === 'LIKE');

      if (latest.videoId && latest.videoId !== lastVideoId) {
        lastVideoId = latest.videoId;
        fetchAllLyrics(latest);
        audioFx?.onTrackChanged(latest.videoId);
        notifyTrackChangeIfNeeded(latest, config().notifications);
        window.setTimeout(() => {
          checkAndSkipDisliked(config().skipDisliked);
          enforceAutoplayPreference(config().disableAutoplay);
        }, 550);
      }
      if (latest.imageSrc && latest.imageSrc !== lastThumbUrl) {
        lastThumbUrl = latest.imageSrc;
        void extractSongPalette(latest.imageSrc).then((pal) => {
          applyAlbumPalette(pal, config());
        });
      }
    };

    const immersiveCtrl = initImmersiveMode(
      () => playerApi,
      song,
      config,
      updateConfig,
      timeMs,
      playing,
      liked,
      (action, payload) => {
        window.__acustikaPlayerCmd?.(action, payload);
      },
      () => mobileModal.open(true),
    );

    const stageCtrl = initStageMode(
      () => playerApi,
      song,
      config,
      updateConfig,
      timeMs,
      playing,
      (action, payload) => {
        window.__acustikaPlayerCmd?.(action, payload);
      },
      () => mobileModal.open(true),
      () => settingsModal.open(true),
    );
    window.__acustikaOpenStage = () => stageCtrl.open(true);
    initTopMenuBar(config, updateConfig, {
      openSettings: () => settingsModal.open(true),
      openMobileQr: () => mobileModal.open(true),
      openImmersive: () => void immersiveCtrl.toggle(),
      openStage: () => stageCtrl.open(true),
    });

    const onPlayerReady = (api: YtMusicPlayerApi) => {
      initVideoToggle(api, config, updateConfig);
      initQualitySelector(api, config);
      initSyncedLyricsTab(api, song, config, timeMs);
      registerRemoteBridgeHandlers(
        () => playerApi,
        immersiveOpen,
        () => void immersiveCtrl.toggle(),
        pushSnapshotToRust,
      );

      refreshTrackState();
      pushSnapshotToRust();
      audioFx?.sync();
      resumeLastSongIfConfigured(config(), () => playerApi);

      document.addEventListener('videodatachange', () => {
        refreshTrackState();
        pushSnapshotToRust();
      });

      const videoEl = document.querySelector('video');
      videoEl?.addEventListener('seeked', () => {
        refreshTrackState();
        pushSnapshotToRust();
      });
      videoEl?.addEventListener('play', () => {
        refreshTrackState();
        pushSnapshotToRust();
      });
      videoEl?.addEventListener('pause', () => {
        refreshTrackState();
        pushSnapshotToRust();
      });
      videoEl?.addEventListener('volumechange', pushSnapshotToRust);

      window.setInterval(() => {
        refreshTrackState();
      }, 220);
      window.setInterval(() => {
        pushSnapshotToRust();
      }, 1000);
      window.setInterval(() => {
        const cur = song();
        const pos = Math.floor(playerApi?.getCurrentTime?.() ?? 0);
        const cfg = config();
        const needsUrl = cfg.startPage === 'last' && cfg.lastUrl !== location.href;
        const needsSong =
          cfg.resumeOnStart &&
          Boolean(cur.videoId) &&
          (cfg.lastSong.videoId !== cur.videoId || Math.abs(cfg.lastSong.position - pos) >= 6);
        if (needsUrl || needsSong) {
          updateConfig((d) => {
            if (needsUrl) d.lastUrl = location.href;
            if (needsSong) d.lastSong = { videoId: cur.videoId, position: pos };
          });
        }
      }, 5000);

      mountPlayerBarActions(
        () => mobileModal.open(),
        () => void immersiveCtrl.toggle(),
        () => settingsModal.open(),
        () => stageCtrl.open(undefined, true),
      );

      // Sync Stage View automatically with YTM's main player page state
      const ytmApp = document.querySelector('ytmusic-app');
      if (ytmApp) {
        let wasPlayerPageOpen = ytmApp.hasAttribute('player-page-open');
        if (config().stageVisuals.startOnLaunch || (wasPlayerPageOpen && config().stageVisuals.enabled)) {
          stageCtrl.open(true);
        }
        const playerPageObs = new MutationObserver(() => {
          const isOpen = ytmApp.hasAttribute('player-page-open');
          if (isOpen === wasPlayerPageOpen) return;
          wasPlayerPageOpen = isOpen;
          if (isOpen && config().stageVisuals.enabled) {
            stageCtrl.open(true);
          } else if (!isOpen && stageOpen()) {
            stageCtrl.open(false);
          }
        });
        playerPageObs.observe(ytmApp, {
          attributes: true,
          attributeFilter: ['player-page-open'],
        });
      } else if (config().stageVisuals.startOnLaunch) {
        stageCtrl.open(true);
      }
    };

    const mountPlayerBarActions = (
      onMobile: () => void,
      onImmersive: () => void,
      onSettings: () => void,
      onStage: () => void,
    ) => {
      const inject = () => {
        const pbTarget = document.querySelector('#right-controls .right-controls-buttons');
        const existing = document.querySelector<HTMLElement>('.acustika-playerbar-actions');
        if (existing) {
          if (pbTarget && existing.parentElement !== pbTarget) {
            const expandBtn = pbTarget.querySelector('.toggle-player-page-button');
            if (expandBtn) pbTarget.insertBefore(existing, expandBtn);
            else pbTarget.appendChild(existing);
          }
          return;
        }
        const host = pbTarget ?? document.querySelector('ytmusic-nav-bar #right-content');
        if (!host) return;

        const wrap = document.createElement('div');
        wrap.className = 'acustika-playerbar-actions';
        const expandBtn = pbTarget?.querySelector('.toggle-player-page-button');
        if (expandBtn && pbTarget) pbTarget.insertBefore(wrap, expandBtn);
        else host.insertBefore(wrap, host.firstChild);

        render(
          () => (
            <>
              <button
                class="acustika-pb-btn"
                on:click={(e: MouseEvent) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSettings();
                }}
                title="Configuración Acustika"
                type="button"
              >
                <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="3" />
                  <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                </svg>
              </button>
              <button
                class="acustika-pb-btn"
                classList={{ 'acustika-has-clients': (mobileStatus()?.activeClients ?? 0) > 0 }}
                on:click={(e: MouseEvent) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onMobile();
                }}
                title="Control remoto móvil (QR)"
                type="button"
              >
                <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <rect height="18" rx="2.5" width="12" x="6" y="3" />
                  <path d="M11 17.5h2" />
                </svg>
              </button>
              <button
                class="acustika-pb-btn"
                classList={{ 'acustika-pb-active': immersiveOpen() }}
                on:click={(e: MouseEvent) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onImmersive();
                }}
                title="Modo Inmersivo (Shift+F)"
                type="button"
              >
                <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
                </svg>
              </button>
              <button
                class="acustika-pb-btn"
                classList={{ 'acustika-pb-active': stageOpen() }}
                on:click={(e: MouseEvent) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onStage();
                }}
                title="Vista Liquid Stage (Shift+L)"
                type="button"
              >
                <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path d="M12 2.5C8.5 7 6 10.2 6 13.8a6 6 0 0 0 12 0C18 10.2 15.5 7 12 2.5Z" />
                </svg>
              </button>
            </>
          ),
          wrap,
        );
      };

      inject();
      const obs = new MutationObserver(inject);
      obs.observe(document.body, { childList: true, subtree: true });
    };

    waitForPlayer();
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => void onDomReady(), { once: true });
  } else {
    void onDomReady();
  }
})();
