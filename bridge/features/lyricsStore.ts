import { createStore } from 'solid-js/store';
import { tauriInvoke } from '../core/tauriIpc';
import type { LrcLine, LyricsFetchResult, SongInfo } from '../types';
import { parseLrc } from '../utils/lrc';

export const LYRICS_PROVIDERS = ['YTMusic', 'LRCLib', 'LyricsGenius'] as const;
export type LyricsProvider = (typeof LYRICS_PROVIDERS)[number];

export interface LyricsEntryData {
  lines?: LrcLine[];
  plainText?: string;
}

export interface ProviderLyricsState {
  state: 'idle' | 'fetching' | 'done' | 'error';
  data: LyricsEntryData | null;
  error?: string;
}

function emptyEntries(): Record<LyricsProvider, ProviderLyricsState> {
  return {
    YTMusic: { state: 'idle', data: null },
    LRCLib: { state: 'idle', data: null },
    LyricsGenius: { state: 'idle', data: null },
  };
}

export const [lyricsStore, setLyricsStore] = createStore<{
  provider: LyricsProvider;
  videoId: string;
  entries: Record<LyricsProvider, ProviderLyricsState>;
}>({
  provider: 'YTMusic',
  videoId: '',
  entries: emptyEntries(),
});

let latestVideoId = '';
const inFlight = new Set<string>();

function hasUsefulData(data: LyricsEntryData | null): boolean {
  return Boolean(data?.lines?.length || data?.plainText?.trim());
}

export async function fetchLyricsForProvider(
  provider: LyricsProvider,
  song: SongInfo,
  force = false,
): Promise<void> {
  if (!song.videoId) return;
  const key = `${song.videoId}:${provider}`;
  if (inFlight.has(key)) return;
  const existing = lyricsStore.entries[provider];
  if (
    !force &&
    lyricsStore.videoId === song.videoId &&
    (existing.state === 'done' || hasUsefulData(existing.data))
  ) {
    return;
  }

  inFlight.add(key);
  if (lyricsStore.videoId !== song.videoId) {
    latestVideoId = song.videoId;
    setLyricsStore('videoId', song.videoId);
    setLyricsStore('entries', emptyEntries());
  }
  setLyricsStore('entries', provider, { state: 'fetching', data: null, error: undefined });

  try {
    const res = await tauriInvoke<LyricsFetchResult>('fetch_lyrics', {
      query: {
        provider,
        videoId: song.videoId,
        title: song.title || '',
        artist: song.artist || '',
        album: song.album || null,
        durationSec: song.songDuration || null,
      },
    });
    if (latestVideoId !== song.videoId) return;

    if (res.status === 'success') {
      let parsed: LyricsEntryData | null = null;
      if (res.syncedLyrics?.trim()) {
        const lrc = parseLrc(res.syncedLyrics);
        if (lrc.lines.length) {
          parsed = { lines: lrc.lines };
        }
      }
      if (!parsed && res.plainLyrics?.trim()) {
        parsed = { plainText: res.plainLyrics.trim() };
      }
      setLyricsStore('entries', provider, { state: 'done', data: parsed });
      autoSelectBestProvider();
    } else {
      setLyricsStore('entries', provider, { state: 'done', data: null });
    }
  } catch (err) {
    if (latestVideoId !== song.videoId) return;
    setLyricsStore('entries', provider, {
      state: 'error',
      data: null,
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    inFlight.delete(key);
  }
}

export function fetchAllLyrics(song: SongInfo): void {
  if (!song.videoId) return;
  if (latestVideoId !== song.videoId) {
    latestVideoId = song.videoId;
    setLyricsStore('videoId', song.videoId);
    setLyricsStore('entries', emptyEntries());
  }
  for (const p of LYRICS_PROVIDERS) {
    void fetchLyricsForProvider(p, song);
  }
}

export function autoSelectBestProvider(): void {
  const rank = (p: LyricsProvider) => {
    const e = lyricsStore.entries[p];
    if (e.data?.lines?.length) return p === 'YTMusic' ? 4 : 3;
    if (e.data?.plainText) return 2;
    if (e.state === 'fetching') return 1;
    return 0;
  };
  const current = lyricsStore.provider;
  const best = [...LYRICS_PROVIDERS].sort((a, b) => rank(b) - rank(a))[0];
  if (rank(best) > rank(current)) {
    setLyricsStore('provider', best);
  }
}
