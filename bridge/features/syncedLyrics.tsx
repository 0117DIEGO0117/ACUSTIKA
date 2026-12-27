import { createEffect, createMemo, createSignal, For, onCleanup, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { t } from '../i18n';
import type { AcustikaConfig, SongInfo, YtMusicPlayerApi } from '../types';
import { romanizeLine } from '../utils/romanize';
import {
  fetchAllLyrics,
  fetchLyricsForProvider,
  LYRICS_PROVIDERS,
  type LyricsProvider,
  lyricsStore,
  setLyricsStore,
} from './lyricsStore';
import slCss from './syncedLyrics.css?inline';

let cssAdded = false;

export function initSyncedLyricsTab(
  playerApi: YtMusicPlayerApi,
  getSong: () => SongInfo,
  getConfig: () => AcustikaConfig,
  getTimeMs: () => number,
): void {
  if (!cssAdded) {
    cssAdded = true;
    const style = document.createElement('style');
    style.id = 'acustika-synced-lyrics-css';
    style.textContent = slCss;
    (document.head || document.documentElement).appendChild(style);
  }

  let manualPauseUntil = 0;

  const SyncedLyricsTabView = () => {
    const [listEl, setListEl] = createSignal<HTMLDivElement>();
    const entry = () => lyricsStore.entries[lyricsStore.provider];
    let lastVid = '';
    let lastScopeKey = '';
    let resumeTimer: number | null = null;

    const providerStatus = (p: LyricsProvider) => {
      const e = lyricsStore.entries[p];
      if (e.state === 'fetching') return 'fetching';
      if (e.state === 'error') return 'error';
      if (e.data?.lines?.length) return 'synced';
      if (e.data?.plainText) return 'plain';
      return 'empty';
    };

    const activeIndex = createMemo(() => {
      const lines = entry().data?.lines;
      if (!lines?.length) return -1;
      const nowMs = getTimeMs();
      let idx = -1;
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].timeInMs <= nowMs + 140) idx = i;
        else break;
      }
      return idx;
    });

    const scrollToIdx = (idx: number, instant = false) => {
      const el = listEl();
      if (!el || idx < 0 || Date.now() < manualPauseUntil) return;
      const run = () => {
        const curEl = listEl();
        if (!curEl || !curEl.isConnected || Date.now() < manualPauseUntil) return;
        const target = curEl.querySelectorAll<HTMLElement>('.acustika-sl-line')[idx];
        if (!target) return;
        const lRect = curEl.getBoundingClientRect();
        const tRect = target.getBoundingClientRect();
        if (lRect.height === 0) return;
        const offset =
          tRect.top - lRect.top + curEl.scrollTop - lRect.height / 2 + tRect.height / 2;
        curEl.scrollTo({ top: Math.max(0, offset), behavior: instant ? 'auto' : 'smooth' });
      };
      if (instant || el.getBoundingClientRect().height === 0) {
        requestAnimationFrame(run);
      } else {
        run();
      }
    };

    const handleUserScroll = () => {
      manualPauseUntil = Date.now() + 3500;
      if (resumeTimer !== null) window.clearTimeout(resumeTimer);
      resumeTimer = window.setTimeout(() => {
        manualPauseUntil = 0;
        scrollToIdx(activeIndex());
      }, 3600);
    };

    onCleanup(() => {
      if (resumeTimer !== null) window.clearTimeout(resumeTimer);
    });

    createEffect(() => {
      const vid = getSong().videoId;
      if (!vid || vid === lastVid) return;
      lastVid = vid;
      lastScopeKey = '';
      manualPauseUntil = 0;
      const el = listEl();
      if (el) el.scrollTop = 0;
    });

    createEffect(() => {
      const el = listEl();
      const lines = entry().data?.lines;
      const idx = activeIndex();
      if (!el || !lines?.length || idx < 0) return;

      const scopeKey = `${lyricsStore.videoId}:${lyricsStore.provider}:${lines.length}`;
      const isInitial = scopeKey !== lastScopeKey;
      lastScopeKey = scopeKey;
      scrollToIdx(idx, isInitial);
    });

    return (
      <div class="acustika-sl-root">
        <div class="acustika-sl-picker">
          <div class="acustika-sl-pills">
            <For each={LYRICS_PROVIDERS}>
              {(p) => (
                <button
                  class="acustika-sl-pill"
                  classList={{ active: lyricsStore.provider === p }}
                  on:click={() => {
                    setLyricsStore('provider', p);
                    const s = getSong();
                    if (s.videoId) void fetchLyricsForProvider(p, s);
                  }}
                  type="button"
                >
                  <span class={`acustika-sl-dot ${providerStatus(p)}`} />
                  <span>{p}</span>
                </button>
              )}
            </For>
          </div>
          <button
            class="acustika-sl-retry"
            on:click={() => {
              const s = getSong();
              if (s.videoId) {
                void fetchLyricsForProvider(lyricsStore.provider, s, true);
              }
            }}
            type="button"
          >
            {t('Retry', 'Reintentar')}
          </button>
        </div>

        <div
          class="acustika-sl-list"
          on:touchmove={handleUserScroll}
          on:wheel={handleUserScroll}
          ref={setListEl}
        >
          <Show when={!getSong().videoId}>
            <div class="acustika-sl-status">
              {t('♪ Play a song to view its lyrics.', '♪ Reproduce una canción para ver su letra.')}
            </div>
          </Show>
          <Show when={Boolean(getSong().videoId) && entry().state === 'fetching'}>
            <div class="acustika-sl-status">
              {t(`Searching lyrics on ${lyricsStore.provider}...`, `Buscando letra en ${lyricsStore.provider}...`)}
            </div>
          </Show>
          <Show when={Boolean(getSong().videoId) && entry().state !== 'fetching'}>
            <Show
              fallback={
                <Show
                  fallback={
                    <div class="acustika-sl-status">
                      {t(
                        `No lyrics found on ${lyricsStore.provider}. Try another provider above.`,
                        `No se encontró letra en ${lyricsStore.provider}. Prueba otro proveedor arriba.`,
                      )}
                    </div>
                  }
                  when={entry().data?.plainText}
                >
                  {(plain) => <div class="acustika-sl-plain">{plain()}</div>}
                </Show>
              }
              when={entry().data?.lines?.length ? entry().data!.lines! : undefined}
            >
              {(lines) => (
                <For each={lines()}>
                  {(line, idx) => {
                    const isCur = () => idx() === activeIndex();
                    const isBreak = () => !line.text.trim();
                    const dist = () => Math.abs(idx() - activeIndex());
                    const rom = () =>
                      getConfig().syncedLyrics.romanization ? romanizeLine(line.text) : null;
                    return (
                      <div
                        class="acustika-sl-line"
                        classList={{ active: isCur(), far: dist() >= 4 }}
                        on:click={(e: MouseEvent) => {
                          (e.currentTarget as HTMLDivElement).blur?.();
                          playerApi.seekTo?.((line.timeInMs + 10) / 1000, true);
                        }}
                      >
                        <div>
                          <Show
                            fallback={isBreak() ? '♪ ♪ ♪' : line.text}
                            when={isCur() && line.words.length > 0}
                          >
                            <For each={line.words}>
                              {(w, wIdx) => (
                                <span
                                  class="acustika-sl-word"
                                  classList={{ lit: getTimeMs() >= w.timeInMs }}
                                >
                                  {wIdx() < line.words.length - 1 ? `${w.word} ` : w.word}
                                </span>
                              )}
                            </For>
                          </Show>
                        </div>
                        <Show when={rom()}>{(r) => <div class="acustika-sl-rom">{r()}</div>}</Show>
                      </div>
                    );
                  }}
                </For>
              )}
            </Show>
          </Show>
        </div>
      </div>
    );
  };

  const tryMountTab = async () => {
    const tabRenderer = document.querySelector<HTMLElement>(
      '#tab-renderer[page-type="MUSIC_PAGE_TYPE_TRACK_LYRICS"]',
    );
    if (!tabRenderer || tabRenderer.querySelector('#acustika-synced-lyrics-container')) return;

    const container = document.createElement('div');
    container.id = 'acustika-synced-lyrics-container';
    tabRenderer.appendChild(container);
    render(() => <SyncedLyricsTabView />, container);

    const s = getSong();
    if (s.videoId) fetchAllLyrics(s);
  };

  void tryMountTab();
  const obs = new MutationObserver(() => void tryMountTab());
  obs.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['page-type'],
  });
}
