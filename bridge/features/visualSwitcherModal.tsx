import { createEffect, createMemo, createSignal, For, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { t } from '../i18n';
import type { AcustikaConfig, StageMaterial, SunsetPalette, VisualModeId } from '../types';
import switcherCss from './visualSwitcherModal.css?inline';

export interface VisualModeDescriptor {
  id: VisualModeId;
  readonly title: string;
  readonly desc: string;
  shortcut: string;
  keywords: string[];
  readonly previewLabel: string;
}

export const VISUAL_MODES: readonly VisualModeDescriptor[] = [
  {
    id: 'normal',
    title: 'YouTube Music',
    get desc() {
      return t('Standard player view', 'Vista estándar del reproductor');
    },
    shortcut: 'Alt+0',
    keywords: ['normal', 'standard', 'estandar', 'ytm', 'youtube', 'exit', 'salir', 'home', 'inicio', 'default'],
    previewLabel: '▶ YouTube Music',
  },
  {
    id: 'immersive',
    get title() {
      return t('Immersive Mode', 'Modo Inmersivo');
    },
    get desc() {
      return t('Spinning vinyl, ambient backdrop & lyrics', 'Vinilo giratorio, fondo ambiental y letra');
    },
    shortcut: 'Shift+F · Alt+1',
    keywords: ['immersive', 'inmersivo', 'vinyl', 'vinilo', 'cover', 'caratula', 'lyrics', 'letra'],
    get previewLabel() {
      return t('◉ Vinyl · Glass', '◉ Vinilo · Glass');
    },
  },
  {
    id: 'stage',
    title: 'Liquid Stage',
    get desc() {
      return t('Liquid Glass, Water, Fluid & 3D carousel', 'Liquid Glass, Water, Fluido y carrusel 3D');
    },
    shortcut: 'Shift+L · Alt+2',
    keywords: ['stage', 'liquid', 'glass', 'water', 'fluid', 'fluido', 'agua', 'carousel', 'carrusel'],
    previewLabel: '◈ Liquid Glass',
  },
  {
    id: 'aurora3d',
    title: 'Depth 3D · Aurora',
    get desc() {
      return t('3D kinetic path & beat-reactive glow', 'Recorrido cinético 3D y brillo reactivo al beat');
    },
    shortcut: 'Alt+3',
    keywords: ['aurora', '3d', 'depth', 'voxel', 'pulse', 'pulso', 'path', 'recorrido', 'words', 'palabras'],
    previewLabel: 'Skyline',
  },
  {
    id: 'book',
    get title() {
      return t('Paper Match-Cut', 'Papel Match-Cut');
    },
    get desc() {
      return t('Textured paper sheets with centered highlight & paragraph flow', 'Hojas arrugadas con resaltador centrado y párrafo');
    },
    shortcut: 'Alt+4',
    keywords: ['paper', 'papel', 'matchcut', 'book', 'libro', 'editorial', 'reading', 'lectura', 'tilt'],
    previewLabel: 'match cut',
  },
  {
    id: 'ipod',
    title: 'iPod Studio 3D',
    get desc() {
      return t('Living iPod with Click Wheel, neon glow & spectrum', 'iPod vivo con Click Wheel, reflejo neón y espectro');
    },
    shortcut: 'Alt+5',
    keywords: ['ipod', 'retro', 'wheel', 'click', 'walkman', 'classic', 'clasico', 'spectrum', 'espectro'],
    previewLabel: '▣ MENU · EQ',
  },
  {
    id: 'sunset',
    get title() {
      return t('Living Worlds', 'Escenarios Vivos');
    },
    get desc() {
      return t('Sunset, Midnight Sky, Neon City & Album Art', 'Atardecer, Noche estrellada, Ciudad Neon y Álbum');
    },
    shortcut: 'Alt+6',
    keywords: ['sunset', 'sky', 'cielo', 'atardecer', 'night', 'noche', 'city', 'ciudad', 'neon', 'worlds', 'escenario'],
    previewLabel: 'SKY · CITY',
  },
  {
    id: 'lockscreen',
    title: 'iPhone LockScreen',
    get desc() {
      return t('iOS Lock Screen, Dynamic Island, live notifications & flashlight', 'Pantalla de bloqueo iOS, Dynamic Island, notificaciones y linterna');
    },
    shortcut: 'Alt+7',
    keywords: ['iphone', 'ios', 'lock', 'bloqueo', 'lockscreen', 'phone', 'celular', 'island', 'notifications', 'notificaciones'],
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
    showToast(`${t('World', 'Escenario')} · ${label}`);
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
        title: t('Liquid Stage · Water Material (Ripples)', 'Liquid Stage · Material Water (Ondas)'),
        subtitle: t('Switch directly to interactive Water shader', 'Cambia directamente al material interactivo Water'),
        shortcut: 'water',
        keywords: ['water', 'agua', 'ripples', 'ondas', 'liquid'],
        run: () => setStageMaterialAndOpen('water', 'Water'),
      },
      {
        key: 'act-fluid',
        kind: 'action',
        title: t('Liquid Stage · Fluid Material (Aurora)', 'Liquid Stage · Material Fluido (Aurora)'),
        subtitle: t('Switch to organic Fluid aurora shader', 'Cambia al material orgánico Fluido'),
        shortcut: 'fluid',
        keywords: ['fluid', 'fluido', 'aurora', 'stage'],
        run: () => setStageMaterialAndOpen('fluid', t('Fluid', 'Fluido')),
      },
      {
        key: 'act-next',
        kind: 'action',
        title: t('Next visualizer', 'Siguiente visualización'),
        subtitle: t('Cycle to the next visual mode', 'Rota al siguiente modo visual de la lista'),
        shortcut: 'F8',
        keywords: ['next', 'siguiente', 'cycle', 'ciclo', 'switch', 'cambiar', 'rotate', 'rotar'],
        run: () => opts.onCycleNext(),
      },
      {
        key: 'act-reactive',
        kind: 'action',
        title: t(
          `Audio-reactive animations (${opts.getConfig().visualizers.audioReactive ? 'On' : 'Paused'})`,
          `Animaciones reactivas al audio (${opts.getConfig().visualizers.audioReactive ? 'Activas' : 'Pausadas'})`,
        ),
        subtitle: t('Pulse lights, scale, and particles to live bass energy', 'Pulsa luces, escalas y partículas con los graves reales'),
        shortcut: 'audio',
        keywords: ['audio', 'reactive', 'reactivo', 'beat', 'bass', 'graves', 'pulse', 'pulso'],
        run: () => {
          const next = !opts.getConfig().visualizers.audioReactive;
          opts.updateConfig((c) => {
            c.visualizers.audioReactive = next;
          });
          showToast(
            next
              ? t('Audio-reactive visualizer enabled', 'Audio reactivo activado')
              : t('Audio-reactive visualizer paused', 'Audio reactivo desactivado'),
          );
        },
      },
      {
        key: 'act-play',
        kind: 'action',
        title: t('Play / Pause track', 'Reproducir / Pausar canción'),
        subtitle: t('Toggle current playback', 'Alterna la reproducción actual'),
        shortcut: t('Space', 'Espacio'),
        keywords: ['play', 'pause', 'pausa', 'reproducir'],
        run: () => opts.onCmd('toggle-play'),
      },
      {
        key: 'act-qr',
        kind: 'action',
        title: t('Mobile Remote Control (QR)', 'Control remoto móvil (QR)'),
        subtitle: t('Open QR code & PIN for iPhone or Android', 'Abre el código QR y PIN para iPhone o Android'),
        shortcut: 'qr',
        keywords: ['qr', 'mobile', 'movil', 'phone', 'celular', 'telefono', 'remote', 'remoto'],
        run: () => opts.onOpenMobileQr(),
      },
      {
        key: 'act-night',
        kind: 'action',
        title: t('Living World · Midnight Sky', 'Escenario · Noche Estrellada'),
        subtitle: t('Pulsing full moon, shooting stars & fireflies', 'Luna llena pulsante, estrellas fugaces y luciérnagas'),
        shortcut: 'night',
        keywords: ['night', 'noche', 'moon', 'luna', 'stars', 'estrellas', 'midnight'],
        run: () => setWorldScenarioAndOpen('midnight-sky', t('Midnight Sky', 'Noche Estrellada')),
      },
      {
        key: 'act-city',
        kind: 'action',
        title: t('Living World · Neon City', 'Escenario · Ciudad Nocturna (Neon City)'),
        subtitle: t('Beat-synced skyscraper lights, traffic & water reflections', 'Rascacielos iluminados al beat, tráfico y reflejos en agua'),
        shortcut: 'city',
        keywords: ['city', 'ciudad', 'neon', 'skyline', 'cyberpunk', 'buildings', 'edificios'],
        run: () => setWorldScenarioAndOpen('neon-city', t('Neon City', 'Ciudad Nocturna')),
      },
      {
        key: 'act-main-liquid',
        kind: 'action',
        title: t('Main Player · Liquid Glass', 'Pantalla principal · Liquid Glass'),
        subtitle: t('Apply translucent liquid glass to bars, search & cards', 'Aplica vidrio líquido translúcido a barras, búsqueda y tarjetas'),
        shortcut: 'glass',
        keywords: ['main', 'home', 'principal', 'liquid', 'glass', 'vidrio', 'inicio'],
        run: () => {
          opts.updateConfig((c) => {
            c.mainStyle = 'liquid-glass';
          });
          opts.onSelectMode('normal');
          showToast(t('Home · Liquid Glass', 'Principal · Liquid Glass'));
        },
      },
      {
        key: 'act-main-crystal',
        kind: 'action',
        title: t('Main Player · Crystal Transparent', 'Pantalla principal · Cristal Transparente'),
        subtitle: t('Floating capsule dock with deep frosted backdrop blur', 'Reproductor flotante transparente tipo cápsula con desenfoque profundo'),
        shortcut: 'crystal',
        keywords: ['main', 'principal', 'crystal', 'cristal', 'transparent', 'transparente', 'transparencia', 'dock'],
        run: () => {
          opts.updateConfig((c) => {
            c.mainStyle = 'crystal-transparent';
            c.transparentPlayer.enabled = true;
          });
          opts.onSelectMode('normal');
          showToast(t('Home · Crystal Transparent', 'Principal · Cristal Transparente'));
        },
      },
      {
        key: 'act-main-aurora',
        kind: 'action',
        title: t('Main Player · Neon Aurora', 'Pantalla principal · Aurora Neón'),
        subtitle: t('Violet/cyan ambient glow across the main window', 'Resplandor ambiental violeta/cian en toda la ventana principal'),
        shortcut: 'aurora',
        keywords: ['main', 'principal', 'aurora', 'neon', 'inicio'],
        run: () => {
          opts.updateConfig((c) => {
            c.mainStyle = 'frosted-aurora';
          });
          opts.onSelectMode('normal');
          showToast(t('Home · Neon Aurora', 'Principal · Aurora Neón'));
        },
      },
      {
        key: 'act-main-classic',
        kind: 'action',
        title: t('Main Player · Classic', 'Pantalla principal · Clásico'),
        subtitle: t('Clean native-style layout with no extra glass layers', 'Estilo limpio tradicional sin capas extra de vidrio'),
        shortcut: 'classic',
        keywords: ['main', 'principal', 'classic', 'clasico', 'native', 'nativo', 'normal'],
        run: () => {
          opts.updateConfig((c) => {
            c.mainStyle = 'classic';
          });
          opts.onSelectMode('normal');
          showToast(t('Home · Classic', 'Principal · Clásico'));
        },
      },
      {
        key: 'act-eq',
        kind: 'action',
        title: t('5-band Equalizer & Audio FX', 'Ecualizador 5 bandas y Audio FX'),
        subtitle: t('Open sound controls above the current visualizer', 'Abre los ajustes de sonido encima de la visualización actual'),
        shortcut: 'Alt+E',
        keywords: ['eq', 'equalizer', 'ecualizador', 'audio', 'compressor', 'compresor', 'crossfade', 'sound', 'sonido'],
        run: () => window.__acustikaOpenAudioEq?.(),
      },
      {
        key: 'act-settings',
        kind: 'action',
        title: t('All Settings · Acustika', 'Configuración completa · Acustika'),
        subtitle: t('General, appearance, audio devices & plugins', 'General, apariencia, dispositivos y complementos'),
        shortcut: 'settings',
        keywords: ['settings', 'ajustes', 'config', 'configuracion', 'fx', 'options', 'opciones'],
        run: () => opts.onOpenSettings(),
      },
      {
        key: 'act-fs',
        kind: 'action',
        title: t('Toggle fullscreen', 'Alternar pantalla completa'),
        subtitle: t('Expand or restore the main window', 'Expande o restaura la ventana principal'),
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
            <div
              class="vm-card"
              role="dialog"
              aria-label={t('Appearances & Commands Menu', 'Menú de Apariencias y Comandos')}
            >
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
                  placeholder={t(
                    'Type a command or appearance: ipod, paper, aurora, sunset, lockscreen, liquid, eq...',
                    'Escribe un comando o apariencia: ipod, libro, aurora, sunset, liquid, water, inmersivo, qr, eq...',
                  )}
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
                      <span>{t('Visualizers & Appearances', 'Visualizaciones y Apariencias')}</span>
                      <span>{t('F8 Next · Alt+0 to Alt+7', 'F8 Siguiente · Alt+0 a Alt+7')}</span>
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
                                    {t('so ', 'por eso ')}
                                    <span class="vm-preview-pill">{mode.previewLabel}</span>{' '}
                                    {t('today', 'hoy')}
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
                      <span>{t('Quick Commands', 'Comandos Rápidos')}</span>
                      <span>{t('Enter to run', 'Enter para ejecutar')}</span>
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
                    <Show
                      when={t('en', 'es') === 'es'}
                      fallback={
                        <>
                          No matches for "{query()}". Try: <b>ipod</b>, <b>paper</b>, <b>aurora</b>,{' '}
                          <b>sunset</b>, <b>lockscreen</b>, <b>liquid</b>, <b>immersive</b>, or{' '}
                          <b>normal</b>.
                        </>
                      }
                    >
                      Sin coincidencias para "{query()}". Prueba: <b>ipod</b>, <b>libro</b>, <b>aurora</b>, <b>sunset</b>, <b>liquid</b>, <b>inmersivo</b> o <b>normal</b>.
                    </Show>
                  </div>
                </Show>
              </div>

              <div class="vm-footer">
                <Show
                  when={t('en', 'es') === 'es'}
                  fallback={
                    <span>
                      Menu: <b>Shift+V</b> or <b>Ctrl+K</b> · Cycle views: <b>F8</b> / <b>Shift+F8</b>
                    </span>
                  }
                >
                  <span>Menú: <b>Shift+V</b> o <b>Ctrl+K</b> · Cambiar en ciclo: <b>F8</b> / <b>Shift+F8</b></span>
                </Show>
                <span>{t('Direct:', 'Directos:')} <b>Alt+0..7</b> · <b>Shift+F</b> · <b>Shift+L</b> · <b>Alt+E</b></span>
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
