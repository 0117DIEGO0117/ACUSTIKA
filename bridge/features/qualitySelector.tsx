import { createSignal, For, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { t } from '../i18n';
import type { AcustikaConfig, YtMusicPlayerApi } from '../types';

const STYLE_TEXT = `
.acustika-q-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}
.acustika-q-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: none;
  background: transparent;
  color: rgba(255, 255, 255, 0.85);
  cursor: pointer;
}
.acustika-q-btn:hover {
  background: rgba(255, 255, 255, 0.14);
}
.acustika-q-menu {
  position: absolute;
  top: 42px;
  right: 0;
  min-width: 170px;
  padding: 6px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: rgba(16, 18, 28, 0.94);
  backdrop-filter: blur(20px);
  box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
  z-index: 900;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.acustika-q-item {
  width: 100%;
  text-align: left;
  padding: 7px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: rgba(255, 255, 255, 0.86);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.acustika-q-item:hover {
  background: rgba(255, 255, 255, 0.12);
}
.acustika-q-item.active {
  color: #ff6b81;
  background: rgba(255, 78, 106, 0.16);
}
`;

let styleInjected = false;

export function initQualitySelector(
  api: YtMusicPlayerApi,
  getConfig: () => AcustikaConfig,
): void {
  if (!styleInjected) {
    styleInjected = true;
    const s = document.createElement('style');
    s.id = 'acustika-quality-css';
    s.textContent = STYLE_TEXT;
    (document.head || document.documentElement).appendChild(s);
  }

  const mount = () => {
    const container = document.querySelector('.top-row-buttons.ytmusic-player');
    if (!container || container.querySelector('.acustika-q-wrap')) return;

    const host = document.createElement('div');
    host.className = 'acustika-q-wrap';
    container.prepend(host);

    const [open, setOpen] = createSignal(false);
    const [levels, setLevels] = createSignal<string[]>([]);
    const [labels, setLabels] = createSignal<string[]>([]);
    const [current, setCurrent] = createSignal('');

    const refresh = () => {
      setLevels(api.getAvailableQualityLevels?.() ?? []);
      setLabels(api.getAvailableQualityLabels?.() ?? []);
      setCurrent(api.getPlaybackQuality?.() ?? '');
    };

    window.addEventListener('click', (e) => {
      if (open() && !host.contains(e.target as Node)) {
        setOpen(false);
      }
    });

    render(
      () => (
        <Show when={getConfig().qualityChanger}>
          <button
            class="acustika-q-btn"
            on:click={(e: MouseEvent) => {
              e.stopPropagation();
              refresh();
              setOpen(!open());
            }}
            title={t('Change playback quality', 'Cambiar calidad de reproducción')}
            type="button"
          >
            <svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
          </button>
          <Show when={open() && labels().length > 0}>
            <div class="acustika-q-menu" on:click={(e: MouseEvent) => e.stopPropagation()}>
              <For each={labels()}>
                {(lbl, idx) => (
                  <button
                    class="acustika-q-item"
                    classList={{ active: levels()[idx()] === current() }}
                    on:click={() => {
                      const nextLevel = levels()[idx()];
                      if (nextLevel) {
                        api.setPlaybackQualityRange?.(nextLevel);
                        api.setPlaybackQuality?.(nextLevel);
                        setCurrent(nextLevel);
                      }
                      setOpen(false);
                    }}
                    type="button"
                  >
                    <span>{lbl}</span>
                    <Show when={levels()[idx()] === current()}>
                      <span>✓</span>
                    </Show>
                  </button>
                )}
              </For>
            </div>
          </Show>
        </Show>
      ),
      host,
    );
  };

  mount();
  const obs = new MutationObserver(mount);
  obs.observe(document.body, { childList: true, subtree: true });
}
