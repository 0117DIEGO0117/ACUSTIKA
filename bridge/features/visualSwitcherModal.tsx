import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { render } from 'solid-js/web';
import type { AcustikaConfig, StageMaterial, SunsetPalette, VisualModeId } from '../types';
import switcherCss from './visualSwitcherModal.css?inline';

export interface VisualModeDescriptor {
  id: VisualModeId;
  title: string;
  desc: string;
  shortcut: string;
  keywords: string[];
  previewLabel: string;
}

export const VISUAL_MODES: readonly VisualModeDescriptor[] = [
  {
    id: 'normal',
    title: 'YouTube Music',
    desc: 'Vista estándar del reproductor',
    shortcut: 'Alt+0',
    keywords: ['normal', 'estandar', 'ytm', 'youtube', 'salir', 'inicio', 'default'],
    previewLabel: '▶ YouTube Music',
  },
  {
    id: 'immersive',
    title: 'Modo Inmersivo',
    desc: 'Vinilo giratorio, fondo ambiental y letra',
    shortcut: 'Shift+F · Alt+1',
    keywords: ['inmersivo', 'immersive', 'vinilo', 'vinyl', 'caratula', 'letra'],
    previewLabel: '◉ Vinilo · Glass',
  },
  {
    id: 'stage',
    title: 'Liquid Stage',
    desc: 'Liquid Glass, Water, Fluido y carrusel 3D',
    shortcut: 'Shift+L · Alt+2',
    keywords: ['stage', 'liquid', 'glass', 'water', 'fluido', 'agua', 'carrusel'],
    previewLabel: '◈ Liquid Glass',
  },
  {
    id: 'aurora3d',
    title: 'Depth 3D · Aurora',
    desc: 'Recorrido cinético 3D y brillo reactivo al beat',
    shortcut: 'Alt+3',
    keywords: ['aurora', '3d', 'depth', 'voxel', 'pulso', 'recorrido', 'palabras'],
    previewLabel: 'Skyline',
  },
  {
    id: 'book',
    title: 'Papel Match-Cut',
    desc: 'Hojas arrugadas con resaltador centrado y párrafo',
    shortcut: 'Alt+4',
    keywords: ['papel', 'matchcut', 'libro', 'book', 'editorial', 'lectura', 'tilt'],
    previewLabel: 'match cut',
  },
  {
    id: 'ipod',
    title: 'iPod Studio 3D',
    desc: 'iPod vivo con Click Wheel, reflejo neón y espectro',
    shortcut: 'Alt+5',
    keywords: ['ipod', 'retro', 'wheel', 'click', 'walkman', 'clasico', 'espectro'],
    previewLabel: '▣ MENU · EQ',
  },
  {
    id: 'sunset',
    title: 'Escenarios Vivos',
    desc: 'Atardecer, Noche estrellada, Ciudad Neon y Álbum',
    shortcut: 'Alt+6',
    keywords: ['sunset', 'cielo', 'atardecer', 'noche', 'ciudad', 'neon', 'sky', 'escenario'],
    previewLabel: 'SKY · CITY',
  },
  {
    id: 'lockscreen',
    title: 'iPhone LockScreen',
    desc: 'Pantalla de bloqueo iOS, Dynamic Island, notificaciones y linterna',
    shortcut: 'Alt+7',
    keywords: ['iphone', 'ios', 'bloqueo', 'lockscreen', 'celular', 'island', 'notificaciones'],
    previewLabel: '2:59 · iOS',
  },
];

interface PaletteItem {
  key: string;
  kind: 'mode' | 'action';
  title: string;
  subtitle: string;
  shortcut: string;
  keywords: string[];
  mode?: VisualModeDescriptor;
  run: () => void;
}

export const [visualMenuOpen, setVisualMenuOpen] = createSignal(false);

export function initVisualSwitcherModal(opts: {
  getMode: () => VisualModeId;
  getConfig: () => AcustikaConfig;
  updateConfig: (fn: (c: AcustikaConfig) => void) => void;
  onSelectMode: (mode: VisualModeId) => void;
  onCycleNext: () => void;
  onOpenSettings: () => void;
  onOpenMobileQr: () => void;
  onCmd: (action: string) => void;
  onToggleFullscreen: () => void;
}): {
  open: (force?: boolean, focusSearch?: boolean) => void;
  showToast: (text: string) => void;
} {
  if (!document.getElementById('acustika-visual-menu-css')) {
    const st = document.createElement('style');
    st.id = 'acustika-visual-menu-css';
    st.textContent = switcherCss;
    (document.head || document.documentElement).appendChild(st);
  }

  let mount = document.getElementById('acustika-visual-menu-root');
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'acustika-visual-menu-root';
    document.body.appendChild(mount);
  }

  const [query, setQuery] = createSignal('');
  const [selectedIndex, setSelectedIndex] = createSignal(0);
  const [toastText, setToastText] = createSignal<string | null>(null);
  let inputEl: HTMLInputElement | undefined;
  let toastTimer: number | null = null;

  const showToast = (text: string) => {
    setToastText(text);
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => setToastText(null), 1450);
  };

  const open = (force?: boolean, focusSearch = true) => {
    const next = typeof force === 'boolean' ? force : !visualMenuOpen();
    setVisualMenuOpen(next);
    if (next) {
      setQuery('');
      setSelectedIndex(0);
      if (focusSearch) {
        requestAnimationFrame(() => inputEl?.focus());
      }
    }
  };

  const setStageMaterialAndOpen = (mat: StageMaterial, label: string) => {
    opts.updateConfig((c) => {
      c.stageVisuals.material = mat;
    });
    opts.onSelectMode('stage');
    showToast(`Liquid Stage · ${label}`);
  };

  const setWorldScenarioAndOpen = (pal: SunsetPalette, label: string) => {
    opts.updateConfig((c) => {
      c.visualizers.sunsetPalette = pal;
    });
    opts.onSelectMode('sunset');
    showToast(`Escenario · ${label}`);
  };

  const allItems = createMemo<PaletteItem[]>(() => {
    const modeItems: PaletteItem[] = VISUAL_MODES.map((m) => ({
      key: `mode-${m.id}`,
      kind: 'mode',
      title: m.title,
      subtitle: m.desc,
      shortcut: m.shortcut,
      keywords: m.keywords,
      mode: m,
      run: () => opts.onSelectMode(m.id),
    }));

    const actionItems: PaletteItem[] = [
      {
        key: 'act-water',
        kind: 'action',
        title: 'Liquid Stage · Material Water (Ondas)',
        subtitle: 'Cambia directamente al material interactivo Water',
        shortcut: 'water',
        keywords: ['water', 'agua', 'ondas', 'liquid'],
        run: () => setStageMaterialAndOpen('water', 'Water'),
      },
      {
        key: 'act-fluid',
        kind: 'action',
        title: 'Liquid Stage · Material Fluido (Aurora)',
        subtitle: 'Cambia al material orgánico Fluido',
        shortcut: 'fluido',
        keywords: ['fluido', 'fluid', 'aurora', 'stage'],
        run: () => setStageMaterialAndOpen('fluid', 'Fluido'),
      },
      {
        key: 'act-next',
        kind: 'action',
        title: 'Siguiente visualización',
        subtitle: 'Rota al siguiente modo visual de la lista',
        shortcut: 'F8',
        keywords: ['siguiente', 'next', 'ciclo', 'cambiar', 'rotar'],
        run: () => opts.onCycleNext(),
      },
      {
        key: 'act-reactive',
        kind: 'action',
        title: `Animaciones reactivas al audio (${opts.getConfig().visualizers.audioReactive ? 'Activas' : 'Pausadas'})`,
        subtitle: 'Pulsa luces, escalas y partículas con los graves reales',
        shortcut: 'audio',
        keywords: ['audio', 'reactivo', 'beat', 'graves', 'pulso'],
        run: () => {
          const next = !opts.getConfig().visualizers.audioReactive;
          opts.updateConfig((c) => {
            c.visualizers.audioReactive = next;
          });
          showToast(next ? 'Audio reactivo activado' : 'Audio reactivo desactivado');
        },
      },
      {
        key: 'act-play',
        kind: 'action',
        title: 'Reproducir / Pausar canción',
        subtitle: 'Alterna la reproducción actual',
        shortcut: 'Espacio',
        keywords: ['play', 'pausa', 'pause', 'reproducir'],
        run: () => opts.onCmd('toggle-play'),
      },
      {
        key: 'act-qr',
        kind: 'action',
        title: 'Control remoto móvil (QR)',
        subtitle: 'Abre el código QR y PIN para iPhone o Android',
        shortcut: 'qr',
        keywords: ['qr', 'movil', 'celular', 'telefono', 'remoto'],
        run: () => opts.onOpenMobileQr(),
      },
      {
        key: 'act-night',
        kind: 'action',
        title: 'Escenario · Noche Estrellada',
        subtitle: 'Luna llena pulsante, estrellas fugaces y luciérnagas',
        shortcut: 'noche',
        keywords: ['noche', 'luna', 'estrellas', 'midnight', 'night'],
        run: () => setWorldScenarioAndOpen('midnight-sky', 'Noche Estrellada'),
      },
      {
        key: 'act-city',
        kind: 'action',
        title: 'Escenario · Ciudad Nocturna (Neon City)',
        subtitle: 'Rascacielos iluminados al beat, tráfico y reflejos en agua',
        shortcut: 'ciudad',
        keywords: ['ciudad', 'city', 'neon', 'skyline', 'cyberpunk', 'edificios'],
        run: () => setWorldScenarioAndOpen('neon-city', 'Ciudad Nocturna'),
      },
      {
        key: 'act-main-liquid',
        kind: 'action',
        title: 'Pantalla principal · Liquid Glass',
        subtitle: 'Aplica vidrio líquido translúcido a barras, búsqueda y tarjetas',
        shortcut: 'vidrio',
        keywords: ['principal', 'liquid', 'glass', 'vidrio', 'inicio', 'home'],
        run: () => {
          opts.updateConfig((c) => {
            c.mainStyle = 'liquid-glass';
          });
          opts.onSelectMode('normal');
          showToast('Principal · Liquid Glass');
        },
      },
      {
        key: 'act-main-crystal',
        kind: 'action',
        title: 'Pantalla principal · Cristal Transparente',
        subtitle: 'Reproductor flotante transparente tipo cápsula con desenfoque profundo',
        shortcut: 'cristal',
        keywords: ['principal', 'cristal', 'transparente', 'transparencia', 'dock'],
        run: () => {
          opts.updateConfig((c) => {
            c.mainStyle = 'crystal-transparent';
            c.transparentPlayer.enabled = true;
          });
          opts.onSelectMode('normal');
          showToast('Principal · Cristal Transparente');
        },
      },
      {
        key: 'act-main-aurora',
        kind: 'action',
        title: 'Pantalla principal · Aurora Neón',
        subtitle: 'Resplandor ambiental violeta/cian en toda la ventana principal',
        shortcut: 'aurora',
        keywords: ['principal', 'aurora', 'neon', 'inicio'],
        run: () => {
          opts.updateConfig((c) => {
            c.mainStyle = 'frosted-aurora';
          });
          opts.onSelectMode('normal');
          showToast('Principal · Aurora Neón');
        },
      },
      {
        key: 'act-main-classic',
        kind: 'action',
        title: 'Pantalla principal · Clásico',
        subtitle: 'Estilo limpio tradicional sin capas extra de vidrio',
        shortcut: 'clasico',
        keywords: ['principal', 'clasico', 'nativo', 'normal'],
        run: () => {
          opts.updateConfig((c) => {
            c.mainStyle = 'classic';
          });
          opts.onSelectMode('normal');
          showToast('Principal · Clásico');
        },
      },
      {
        key: 'act-eq',
        kind: 'action',
        title: 'Ecualizador 5 bandas y Audio FX',
        subtitle: 'Abre los ajustes de sonido encima de la visualización actual',
        shortcut: 'Alt+E',
        keywords: ['eq', 'ecualizador', 'audio', 'compresor', 'crossfade', 'sonido'],
        run: () => window.__acustikaOpenAudioEq?.(),
      },
      {
        key: 'act-settings',
        kind: 'action',
        title: 'Configuración completa · Acustika',
        subtitle: 'General, apariencia, dispositivos y complementos',
        shortcut: 'ajustes',
        keywords: ['ajustes', 'configuracion', 'fx', 'opciones'],
        run: () => opts.onOpenSettings(),
      },
      {
        key: 'act-fs',
        kind: 'action',
        title: 'Alternar pantalla completa',
        subtitle: 'Expande o restaura la ventana principal',
        shortcut: 'F11',
        keywords: ['fullscreen', 'pantalla', 'completa', 'f11'],
        run: () => opts.onToggleFullscreen(),
      },
    ];

    return [...modeItems, ...actionItems];
  });

  const filteredItems = createMemo(() => {
    const q = query().trim().toLowerCase().replace(/^\/+/, '');
    const list = allItems();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.shortcut.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q)),
    );
  });

  const filteredModes = createMemo(() =>
    filteredItems().filter((item) => item.kind === 'mode'),
  );
  const filteredActions = createMemo(() =>
    filteredItems().filter((item) => item.kind === 'action'),
  );

  createEffect(() => {
    const total = filteredItems().length;
    if (selectedIndex() >= total) {
      setSelectedIndex(Math.max(0, total - 1));
    }
  });

  const executeItem = (item: PaletteItem | undefined) => {
    if (!item) return;
    open(false, false);
    item.run();
  };

  render(
    () => (
      <>
        <Show when={visualMenuOpen()}>
          <div
            class="vm-backdrop"
            on:click={(e: MouseEvent) => {
              if (e.target === e.currentTarget) open(false, false);
            }}
          >
            <div class="vm-card" role="dialog" aria-label="Menú de Apariencias y Comandos">
              <div class="vm-search-row">
                <svg class="vm-search-icon" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <input
                  class="vm-search-input"
                  onInput={(e) => {
                    setQuery(e.currentTarget.value);
                    setSelectedIndex(0);
                  }}
                  onKeyDown={(e) => {
                    const list = filteredItems();
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      if (list.length) setSelectedIndex((i) => (i + 1) % list.length);
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      if (list.length) setSelectedIndex((i) => (i - 1 + list.length) % list.length);
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      executeItem(list[selectedIndex()] ?? list[0]);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      e.stopImmediatePropagation();
                      open(false, false);
                    }
                  }}
                  placeholder="Escribe un comando o apariencia: ipod, libro, aurora, sunset, liquid, water, inmersivo, qr, eq..."
                  ref={inputEl}
                  type="text"
                  value={query()}
                />
                <span class="vm-kbd">Esc</span>
              </div>

              <div class="vm-body">
                <Show when={filteredModes().length > 0}>
                  <div>
                    <div class="vm-section-head">
                      <span>Visualizaciones y Apariencias</span>
                      <span>F8 Siguiente · Alt+0 a Alt+7</span>
                    </div>
                    <div class="vm-grid">
                      <For each={filteredModes()}>
                        {(item) => {
                          const mode = item.mode!;
                          const flatIdx = () => filteredItems().findIndex((x) => x.key === item.key);
                          return (
                            <button
                              class="vm-mode-card"
                              classList={{
                                active: opts.getMode() === mode.id,
                                highlighted: selectedIndex() === flatIdx(),
                              }}
                              on:click={() => executeItem(item)}
                              type="button"
                            >
                              <div class={`vm-preview ${mode.id}`}>
                                <Show when={mode.id === 'book'} fallback={<span>{mode.previewLabel}</span>}>
                                  <span>
                                    por eso{' '}
                                    <span class="vm-preview-pill">{mode.previewLabel}</span> hoy
                                  </span>
                                </Show>
                              </div>
                              <div class="vm-card-top">
                                <span class="vm-card-title">{mode.title}</span>
                                <span class="vm-kbd">{mode.shortcut}</span>
                              </div>
                              <div class="vm-card-desc">{mode.desc}</div>
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  </div>
                </Show>

                <Show when={filteredActions().length > 0}>
                  <div>
                    <div class="vm-section-head">
                      <span>Comandos Rápidos</span>
                      <span>Enter para ejecutar</span>
                    </div>
                    <div class="vm-cmds">
                      <For each={filteredActions()}>
                        {(item) => {
                          const flatIdx = () => filteredItems().findIndex((x) => x.key === item.key);
                          return (
                            <button
                              class="vm-cmd-row"
                              classList={{ highlighted: selectedIndex() === flatIdx() }}
                              on:click={() => executeItem(item)}
                              type="button"
                            >
                              <div class="vm-cmd-meta">
                                <span class="vm-cmd-title">{item.title}</span>
                                <span class="vm-cmd-sub">{item.subtitle}</span>
                              </div>
                              <span class="vm-kbd">{item.shortcut}</span>
                            </button>
                          );
                        }}
                      </For>
                    </div>
                  </div>
                </Show>

                <Show when={filteredItems().length === 0}>
                  <div class="vm-cmd-sub" style="padding:18px;text-align:center;font-size:13px">
                    Sin coincidencias para "{query()}". Prueba: <b>ipod</b>, <b>libro</b>, <b>aurora</b>, <b>sunset</b>, <b>liquid</b>, <b>inmersivo</b> o <b>normal</b>.
                  </div>
                </Show>
              </div>

              <div class="vm-footer">
                <span>Menú: <b>Shift+V</b> o <b>Ctrl+K</b> · Cambiar en ciclo: <b>F8</b> / <b>Shift+F8</b></span>
                <span>Directos: <b>Alt+0..7</b> · <b>Shift+F</b> · <b>Shift+L</b> · <b>Alt+E</b></span>
              </div>
            </div>
          </div>
        </Show>

        <Show when={toastText()}>
          {(txt) => <div class="vm-toast">{txt()}</div>}
        </Show>
      </>
    ),
    mount,
  );

  return { open, showToast };
}
