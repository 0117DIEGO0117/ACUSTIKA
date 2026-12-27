import { t } from '../i18n';
import { LYRICS_PROVIDERS, lyricsStore } from '../features/lyricsStore';
import type {
  PlaybackSnapshot,
  RemoteBrowseResult,
  RemoteQueueItem,
  RemoteSearchResult,
  SongInfo,
  YtMusicPlayerApi,
} from '../types';
import { tauriInvoke } from './tauriIpc';
import { parseBrowseResponse, parseQueueItems, parseSearchResponse } from './ytmParser';

interface YtmAppElement extends HTMLElement {
  networkManager?: {
    fetch: (endpoint: string, body: Record<string, unknown>) => Promise<unknown>;
  };
}

interface SearchBoxElement extends HTMLElement {
  getSearchboxStats?: () => unknown;
}

interface QueueElement extends HTMLElement {
  queue?: {
    getItems: () => unknown[];
    clear?: () => void;
    removeItem?: (idx: number) => void;
    playVideo?: (idx: number) => void;
  };
}

interface PlayerBarElement extends HTMLElement {
  getState?: () => { queue?: { repeatMode?: string } };
  queue?: { shuffle?: () => void };
}

export function getYtmQueueItems(): RemoteQueueItem[] {
  const q = document.querySelector<QueueElement>('#queue');
  const items = (q?.queue?.getItems?.() ?? []) as Parameters<typeof parseQueueItems>[0];
  return parseQueueItems(items);
}

export function jumpYtmQueueItem(index: number): void {
  document.querySelector<QueueElement>('#queue')?.queue?.playVideo?.(index);
}

export async function searchYtmCatalog(
  query: string,
  params?: string,
): Promise<RemoteSearchResult> {
  const appEl = document.querySelector<YtmAppElement>('ytmusic-app');
  if (!appEl?.networkManager) throw new Error('App no lista');
  const sb = document.querySelector<SearchBoxElement>('ytmusic-search-box');
  const raw = await appEl.networkManager.fetch('/search', {
    query,
    params: params || undefined,
    suggestStats: sb?.getSearchboxStats?.(),
  });
  return parseSearchResponse(raw);
}

export async function browseYtmPage(browseId = 'FEmusic_home'): Promise<RemoteBrowseResult> {
  const appEl = document.querySelector<YtmAppElement>('ytmusic-app');
  if (!appEl?.networkManager) throw new Error('App no lista');
  const normalized = browseId === 'FEmusic_liked_videos' ? 'VLLM' : browseId;
  const raw = await appEl.networkManager.fetch('/browse', { browseId: normalized });
  let parsed = parseBrowseResponse(raw, browseId);
  if (browseId === 'FEmusic_liked_videos' && !parsed.sections.length) {
    const fallbackRaw = await appEl.networkManager.fetch('/browse', {
      browseId: 'FEmusic_liked_videos',
    });
    parsed = parseBrowseResponse(fallbackRaw, browseId);
  }
  return parsed;
}

export function isGoogleSignedIn(): boolean {
  const loginLink = document.querySelector(
    'ytmusic-nav-bar a.sign-in-link, ytmusic-nav-bar a[href*="ServiceLogin"]',
  );
  if (loginLink) return false;
  return Boolean(
    document.querySelector('ytmusic-nav-bar ytmusic-settings-button, ytmusic-nav-bar #avatar-btn'),
  );
}

export function openGoogleAccountLogin(chooseAccount = false): void {
  const signInHref = document.querySelector<HTMLAnchorElement>(
    'ytmusic-nav-bar a.sign-in-link, ytmusic-nav-bar a[href*="ServiceLogin"]',
  )?.href;
  const target =
    !chooseAccount && signInHref
      ? signInHref
      : `https://accounts.google.com/${chooseAccount ? 'AccountChooser' : 'ServiceLogin'}?service=youtube&continue=${encodeURIComponent('https://music.youtube.com/')}`;
  window.location.href = target;
}

export function playYtmTarget(target: {
  videoId?: string;
  playlistId?: string;
  params?: string;
}): boolean {
  const appEl = document.querySelector<YtmAppElement>('ytmusic-app');
  if (!appEl) return false;
  const endpoint = target.videoId
    ? {
        watchEndpoint: {
          videoId: target.videoId,
          playlistId: target.playlistId || undefined,
          params: target.params || undefined,
        },
      }
    : target.playlistId
      ? {
          watchPlaylistEndpoint: {
            playlistId: target.playlistId,
            params: target.params || undefined,
          },
        }
      : null;
  if (!endpoint) return false;
  appEl.dispatchEvent(
    new CustomEvent('yt-navigate', {
      bubbles: true,
      composed: true,
      detail: { endpoint },
    }),
  );
  return true;
}

export function extractSongFromApi(api: YtMusicPlayerApi | null): SongInfo {
  const details = api?.getPlayerResponse?.()?.videoDetails;
  const video = document.querySelector<HTMLVideoElement>('video');
  const titleEl = document.querySelector('.title.ytmusic-player-bar')?.textContent?.trim() ?? '';
  const bylineEl = document.querySelector('.byline.ytmusic-player-bar')?.textContent?.trim() ?? '';
  const thumbImg = document
    .querySelector<HTMLImageElement>('ytmusic-player-bar .image.ytmusic-player-bar')
    ?.src;
  const thumbs = details?.thumbnail?.thumbnails ?? [];
  const bestThumb = thumbs[thumbs.length - 1]?.url?.split('?')[0] ?? thumbImg;

  return {
    title: details?.title || titleEl,
    artist: details?.author || bylineEl.split('•')[0]?.trim() || '',
    album: bylineEl.split('•')[1]?.trim(),
    videoId: details?.videoId ?? '',
    imageSrc: bestThumb,
    songDuration: Number(details?.lengthSeconds ?? api?.getDuration?.() ?? 0) || 0,
    elapsedSeconds: api?.getCurrentTime?.() ?? video?.currentTime ?? 0,
    isPaused: api ? api.getPlayerState?.() !== 1 : true,
    musicVideoType: details?.musicVideoType,
  };
}

export function readLikeState(): string | null {
  return (
    document.querySelector('#like-button-renderer')?.getAttribute('like-status') ?? null
  );
}

export function buildPlaybackSnapshot(
  api: YtMusicPlayerApi | null,
  immersiveActive: boolean,
): PlaybackSnapshot {
  const song = extractSongFromApi(api);
  const playerBar = document.querySelector<PlayerBarElement>('ytmusic-player-bar');
  const repeat = playerBar?.getState?.()?.queue?.repeatMode ?? 'NONE';
  const shuffle = playerBar?.hasAttribute('shuffle-on') ?? false;

  return {
    title: song.title,
    artist: song.artist,
    album: song.album ?? '',
    videoId: song.videoId,
    imageSrc: song.imageSrc ?? '',
    isPlaying: api ? api.getPlayerState?.() === 1 : false,
    position: api?.getCurrentTime?.() ?? 0,
    duration: api?.getDuration?.() || song.songDuration || 0,
    volume: api?.getVolume?.() ?? 80,
    muted: api?.isMuted?.() ?? false,
    shuffle,
    repeat,
    likeState: readLikeState(),
    immersiveActive,
  };
}

export function registerRemoteBridgeHandlers(
  getApi: () => YtMusicPlayerApi | null,
  getImmersive: () => boolean,
  onImmersiveToggle: () => void,
  onSnapshotPush: () => void,
): void {
  window.__acustikaPlayerCmd = (action, payload = {}) => {
    const api = getApi();
    switch (action) {
      case 'toggle-play':
        if (api?.getPlayerState?.() === 1) api.pauseVideo?.();
        else api?.playVideo?.();
        break;
      case 'play':
        api?.playVideo?.();
        break;
      case 'pause':
        api?.pauseVideo?.();
        break;
      case 'next':
        document.querySelector<HTMLElement>('.next-button.ytmusic-player-bar')?.click();
        break;
      case 'previous':
        document.querySelector<HTMLElement>('.previous-button.ytmusic-player-bar')?.click();
        break;
      case 'like':
        document
          .querySelector<HTMLElement>('#like-button-renderer yt-button-shape:nth-of-type(2) button, #like-button-renderer #button-shape-like button')
          ?.click();
        break;
      case 'dislike':
        document
          .querySelector<HTMLElement>('#like-button-renderer yt-button-shape:nth-of-type(1) button, #like-button-renderer #button-shape-dislike button')
          ?.click();
        break;
      case 'shuffle':
        document.querySelector<PlayerBarElement>('ytmusic-player-bar')?.queue?.shuffle?.();
        break;
      case 'repeat':
        document.querySelector<HTMLElement>('#right-controls .repeat')?.click();
        break;
      case 'toggle-mute':
        if (api?.isMuted?.()) api.unMute?.();
        else api?.mute?.();
        break;
      case 'seek':
        if (typeof payload.seconds === 'number') {
          api?.seekTo?.(payload.seconds, true);
        }
        break;
      case 'volume':
        if (typeof payload.volume === 'number') {
          api?.setVolume?.(Math.max(0, Math.min(100, Math.round(payload.volume))));
        }
        break;
      case 'immersive-toggle':
        onImmersiveToggle();
        break;
    }
    window.setTimeout(onSnapshotPush, 120);
  };

  window.__acustikaRpcDispatch = async (req) => {
    const reply = (ok: boolean, data?: unknown, error?: string) => {
      void tauriInvoke('mobile_rpc_response', {
        reqId: req.reqId,
        ok,
        data: data ?? null,
        error: error ?? null,
      });
    };

    try {
      const appEl = document.querySelector<YtmAppElement>('ytmusic-app');
      const payload = req.payload ?? {};

      switch (req.action) {
        case 'snapshot':
          reply(true, buildPlaybackSnapshot(getApi(), getImmersive()));
          return;

        case 'search': {
          const result = await searchYtmCatalog(
            String(payload.query ?? ''),
            typeof payload.params === 'string' ? payload.params : undefined,
          );
          reply(true, result);
          return;
        }

        case 'browse': {
          const targetId = String(payload.browseId || 'FEmusic_home');
          reply(true, await browseYtmPage(targetId));
          return;
        }

        case 'play': {
          const started = playYtmTarget({
            videoId: payload.videoId as string | undefined,
            playlistId: payload.playlistId as string | undefined,
            params: payload.params as string | undefined,
          });
          if (!started) return reply(false, undefined, 'Sin elemento reproducible');
          reply(true, { ok: true });
          return;
        }

        case 'queue-get':
          reply(true, getYtmQueueItems());
          return;

        case 'queue-add': {
          if (!appEl) return reply(false, undefined, 'App no lista');
          const videoId = payload.videoId as string | undefined;
          const position = String(payload.position || 'INSERT_AT_END');
          if (videoId) {
            appEl.dispatchEvent(
              new CustomEvent('yt-action', {
                bubbles: true,
                composed: true,
                detail: {
                  actionName: 'yt-add-to-queue-action',
                  args: [{ videoId }, position],
                },
              }),
            );
          }
          reply(true, { ok: true });
          return;
        }

        case 'queue-jump': {
          const idx = Number(payload.index ?? 0);
          jumpYtmQueueItem(idx);
          reply(true, { ok: true });
          return;
        }

        case 'queue-remove': {
          const idx = Number(payload.index ?? 0);
          document.querySelector<QueueElement>('#queue')?.queue?.removeItem?.(idx);
          reply(true, { ok: true });
          return;
        }

        case 'queue-clear': {
          document.querySelector<QueueElement>('#queue')?.queue?.clear?.();
          reply(true, { ok: true });
          return;
        }

        case 'lyrics': {
          const song = extractSongFromApi(getApi());
          let entry = lyricsStore.entries[lyricsStore.provider];
          if (!entry?.data) {
            for (const p of LYRICS_PROVIDERS) {
              if (lyricsStore.entries[p]?.data) {
                entry = lyricsStore.entries[p];
                break;
              }
            }
          }
          const lines = (entry?.data?.lines ?? []).map((l) => ({
            timeInMs: l.timeInMs,
            text: l.text,
          }));
          reply(true, {
            videoId: song.videoId,
            provider: lyricsStore.provider,
            synced: lines.length > 0,
            lines,
            plainText: entry?.data?.plainText ?? '',
          });
          return;
        }

        default:
          reply(false, undefined, t(`Unknown action: ${req.action}`, `Acción desconocida: ${req.action}`));
      }
    } catch (err) {
      reply(false, undefined, err instanceof Error ? err.message : String(err));
    }
  };
}
