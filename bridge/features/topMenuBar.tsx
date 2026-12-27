import { createEffect, createSignal, For, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { APP_AUTHOR, APP_REPO_URL, APP_VERSION } from '../config/defaults';
import { isGoogleSignedIn, openGoogleAccountLogin } from '../core/playerBridge';
import { tauriInvoke } from '../core/tauriIpc';
import { t } from '../i18n';
import type { AcustikaConfig, VisualModeId } from '../types';
import { requestTrackNotificationPermission, togglePictureInPicture } from './playbackHelpers';
import topMenuCss from './topMenuBar.css?inline';

type MenuKey = 'plugins' | 'options' | 'view' | 'nav' | 'about' | null;

interface MenuItemDef {
  sep?: boolean;
  label?: string;
  checked?: (c: AcustikaConfig) => boolean;
  hint?: (c: AcustikaConfig) => string;
  onClick?: () => void;
}

const START_PAGE_ORDER: AcustikaConfig['startPage'][] = [
  'default',
  'explore',
  'library',
  'liked',
  'last',
];

const getStartPageLabel = (page: AcustikaConfig['startPage']): string => {
  switch (page) {
    case 'explore':
      return t('Explore', 'Explorar');
    case 'library':
      return t('Library', 'Biblioteca');
    case 'liked':
      return t('Liked Music', 'Me gusta');
    case 'last':
      return t('Last visited', 'Última página');
    default:
      return t('Home', 'Inicio');
  }
};

const MAIN_STYLE_ORDER: AcustikaConfig['mainStyle'][] = [
  'liquid-glass',
  'crystal-transparent',
  'frosted-aurora',
  'classic',
];

const getMainStyleLabel = (style: AcustikaConfig['mainStyle']): string => {
  switch (style) {
    case 'crystal-transparent':
      return t('Crystal Transparent', 'Cristal Transparente');
    case 'frosted-aurora':
      return t('Neon Aurora', 'Aurora Neón');
    case 'classic':
      return t('Classic', 'Clásico');
    default:
      return 'Liquid Glass';
  }
};

export function initTopMenuBar(
  getConfig: () => AcustikaConfig,
  updateConfig: (fn: (c: AcustikaConfig) => void) => void,
  actions: {
    openSettings: () => void;
    openMobileQr: () => void;
    openVisualMenu: () => void;
    switchMode: (mode: VisualModeId) => void;
  },
): void {
  if (!document.getElementById('acustika-topmenu-css')) {
    const st = document.createElement('style');
    st.id = 'acustika-topmenu-css';
    st.textContent = topMenuCss;
    (document.head || document.documentElement).appendChild(st);
  }

  const [activeMenu, setActiveMenu] = createSignal<MenuKey>(null);

  createEffect(() => {
    document.body.classList.toggle('acustika-topmenu', getConfig().showTopMenuBar);
  });

  const applyZoom = (nextFactor: number) => {
    const clamped = Math.max(0.5, Math.min(2.0, Math.round(nextFactor * 10) / 10));
    updateConfig((c) => {
      c.zoomFactor = clamped;
    });
    void tauriInvoke('set_zoom', { factor: clamped }).catch(() => {});
  };

  const toggleFullscreen = async () => {
    const isFs = Boolean(document.fullscreenElement);
    try {
      await tauriInvoke('set_fullscreen', { enabled: !isFs });
    } catch {
      // ignore
    }
  };

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.key === 'F11') {
      e.preventDefault();
      void toggleFullscreen();
    } else if (e.ctrlKey && !e.shiftKey && !e.altKey) {
      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        applyZoom(getConfig().zoomFactor + 0.1);
      } else if (e.key === '-') {
        e.preventDefault();
        applyZoom(getConfig().zoomFactor - 0.1);
      } else if (e.key === '0') {
        e.preventDefault();
        applyZoom(1.0);
      }
    } else if (e.key === 'Escape' && activeMenu()) {
      setActiveMenu(null);
    }
  });

  window.addEventListener('click', () => setActiveMenu(null));

  const menus: Record<Exclude<MenuKey, null>, () => MenuItemDef[]> = {
    plugins: () => [
      {
        label: t('Appearances & Commands Menu', 'Menú de Apariencias y Comandos'),
        hint: () => 'Shift+V',
        onClick: actions.openVisualMenu,
      },
      { sep: true },
      {
        label: t('Liquid Stage View', 'Vista Liquid Stage'),
        hint: () => 'Shift+L',
        onClick: () => actions.switchMode('stage'),
      },
      {
        label: t('Immersive Mode (Vinyl & Lyrics)', 'Modo Inmersivo (Vinilo y Letra)'),
        hint: () => 'Shift+F',
        onClick: () => actions.switchMode('immersive'),
      },
      {
        label: 'Depth 3D · Aurora',
        hint: () => 'Alt+3',
        onClick: () => actions.switchMode('aurora3d'),
      },
      {
        label: t('Paper Match-Cut / Book', 'Papel Match-Cut / Libro'),
        hint: () => 'Alt+4',
        onClick: () => actions.switchMode('book'),
      },
      {
        label: 'iPod Studio 3D',
        hint: () => 'Alt+5',
        onClick: () => actions.switchMode('ipod'),
      },
      {
        label: t('Living Worlds (Sunset / Night / City)', 'Escenarios Vivos (Atardecer / Noche / Ciudad)'),
        hint: () => 'Alt+6',
        onClick: () => actions.switchMode('sunset'),
      },
      {
        label: t('Audio & Equalizer (5-band)', 'Audio y Ecualizador (5 bandas)'),
        hint: () => 'Alt+E',
        onClick: () => window.__acustikaOpenAudioEq?.(),
      },
      {
        label: t('Audio-reactive visualizers', 'Visualizaciones reactivas al audio'),
        checked: (c) => c.visualizers.audioReactive,
        onClick: () =>
          updateConfig((c) => (c.visualizers.audioReactive = !c.visualizers.audioReactive)),
      },
      { sep: true },
      {
        label: t('Mobile Remote Control (QR)', 'Control Remoto Móvil (QR)'),
        onClick: actions.openMobileQr,
      },
      { sep: true },
      {
        label: t('Equalizer (5-band)', 'Ecualizador (5 bandas)'),
        checked: (c) => c.equalizer.enabled,
        onClick: () => updateConfig((c) => (c.equalizer.enabled = !c.equalizer.enabled)),
      },
      {
        label: t('Audio compressor', 'Compresor de audio'),
        checked: (c) => c.audioCompressor,
        onClick: () => updateConfig((c) => (c.audioCompressor = !c.audioCompressor)),
      },
      {
        label: t('Crossfade between tracks', 'Crossfade entre canciones'),
        checked: (c) => c.crossfade.enabled,
        onClick: () => updateConfig((c) => (c.crossfade.enabled = !c.crossfade.enabled)),
      },
      {
        label: t('Skip silences', 'Saltar silencios'),
        checked: (c) => c.skipSilences,
        onClick: () => updateConfig((c) => (c.skipSilences = !c.skipSilences)),
      },
      {
        label: t('Skip disliked songs', 'Saltar canciones que no me gustan'),
        checked: (c) => c.skipDisliked,
        onClick: () => updateConfig((c) => (c.skipDisliked = !c.skipDisliked)),
      },
      {
        label: t('Disable autoplay', 'Desactivar reproducción automática'),
        checked: (c) => c.disableAutoplay,
        onClick: () => updateConfig((c) => (c.disableAutoplay = !c.disableAutoplay)),
      },
      {
        label: t('Track notifications', 'Notificaciones de canción'),
        checked: (c) => c.notifications,
        onClick: () => {
          const next = !getConfig().notifications;
          if (next) void requestTrackNotificationPermission();
          updateConfig((c) => (c.notifications = next));
        },
      },
      {
        label: 'Picture-in-Picture',
        onClick: () => void togglePictureInPicture(),
      },
      {
        label: t('Clock in top navigation bar', 'Reloj en barra superior'),
        checked: (c) => c.showClock,
        onClick: () => updateConfig((c) => (c.showClock = !c.showClock)),
      },
      { sep: true },
      {
        label: t('Adblocker (Do not track)', 'Bloqueador de anuncios (No rastrear)'),
        checked: (c) => c.adblocker,
        onClick: () => updateConfig((c) => (c.adblocker = !c.adblocker)),
      },
      {
        label: t('Video quality adjuster', 'Ajustador de calidad de vídeo'),
        checked: (c) => c.qualityChanger,
        onClick: () => updateConfig((c) => (c.qualityChanger = !c.qualityChanger)),
      },
      {
        label: t('Video toggle (Song / Video)', 'Alternador de vídeo (Canción / Video)'),
        checked: (c) => c.videoToggle.enabled,
        onClick: () => updateConfig((c) => (c.videoToggle.enabled = !c.videoToggle.enabled)),
      },
      {
        label: t('Album color theme', 'Tema de color según álbum'),
        checked: (c) => c.albumColorTheme.enabled,
        onClick: () =>
          updateConfig((c) => (c.albumColorTheme.enabled = !c.albumColorTheme.enabled)),
      },
      {
        label: t('Blur navigation bar', 'Desenfocar barra de navegación'),
        checked: (c) => c.blurNavBar,
        onClick: () => updateConfig((c) => (c.blurNavBar = !c.blurNavBar)),
      },
      {
        label: t('Ambient mode', 'Modo ambiente'),
        checked: (c) => c.ambientMode.enabled,
        onClick: () => updateConfig((c) => (c.ambientMode.enabled = !c.ambientMode.enabled)),
      },
      {
        label: t('Transparent player', 'Reproductor transparente'),
        checked: (c) => c.transparentPlayer.enabled,
        onClick: () =>
          updateConfig((c) => (c.transparentPlayer.enabled = !c.transparentPlayer.enabled)),
      },
      {
        label: 'Discord Rich Presence',
        checked: (c) => c.discord.enabled,
        onClick: () => updateConfig((c) => (c.discord.enabled = !c.discord.enabled)),
      },
      {
        label: t('Local Amuse API (:9863)', 'Amuse API local (:9863)'),
        checked: (c) => c.amuseEnabled,
        onClick: () => updateConfig((c) => (c.amuseEnabled = !c.amuseEnabled)),
      },
    ],

    options: () => [
      {
        label: t('Language / Idioma', 'Idioma / Language'),
        hint: (c) => (c.language === 'es' ? 'Español' : 'English'),
        onClick: () =>
          updateConfig((c) => {
            c.language = c.language === 'es' ? 'en' : 'es';
          }),
      },
      {
        label: t('Resume last song on startup', 'Reanudar última canción al iniciar'),
        checked: (c) => c.resumeOnStart,
        onClick: () => updateConfig((c) => (c.resumeOnStart = !c.resumeOnStart)),
      },
      {
        label: t('Start page', 'Página de inicio'),
        hint: (c) => getStartPageLabel(c.startPage),
        onClick: () =>
          updateConfig((c) => {
            const idx = (START_PAGE_ORDER.indexOf(c.startPage) + 1) % START_PAGE_ORDER.length;
            c.startPage = START_PAGE_ORDER[idx];
          }),
      },
      {
        label: t('Main window style', 'Estilo de ventana principal'),
        hint: (c) => getMainStyleLabel(c.mainStyle || 'liquid-glass'),
        onClick: () =>
          updateConfig((c) => {
            const idx = (MAIN_STYLE_ORDER.indexOf(c.mainStyle || 'liquid-glass') + 1) % MAIN_STYLE_ORDER.length;
            c.mainStyle = MAIN_STYLE_ORDER[idx];
          }),
      },
      {
        label: t('Auto Liquid Stage in player', 'Liquid Stage automático en reproductor'),
        checked: (c) => c.stageVisuals.enabled,
        onClick: () =>
          updateConfig((c) => (c.stageVisuals.enabled = !c.stageVisuals.enabled)),
      },
      { sep: true },
      {
        label: t('Always on top', 'Siempre al frente'),
        checked: (c) => c.alwaysOnTop,
        onClick: () => {
          const next = !getConfig().alwaysOnTop;
          updateConfig((c) => (c.alwaysOnTop = next));
          void tauriInvoke('set_always_on_top', { enabled: next }).catch(() => {});
        },
      },
      {
        label: t('Hide menu bar', 'Ocultar menú'),
        checked: (c) => !c.showTopMenuBar,
        onClick: () => updateConfig((c) => (c.showTopMenuBar = !c.showTopMenuBar)),
      },
      {
        label: t('Launch on Windows startup', 'Iniciar al iniciar sesión (Windows)'),
        checked: (c) => c.launchOnStartup,
        onClick: () => {
          const next = !getConfig().launchOnStartup;
          updateConfig((c) => (c.launchOnStartup = next));
          void tauriInvoke('set_launch_on_startup', { enabled: next }).catch(() => {});
        },
      },
      {
        label: t('Minimize to tray on close', 'Minimizar a bandeja al cerrar'),
        checked: (c) => c.tray,
        onClick: () => updateConfig((c) => (c.tray = !c.tray)),
      },
      { sep: true },
      {
        label: t('All Settings · Acustika', 'Configuración completa · Acustika'),
        onClick: actions.openSettings,
      },
    ],

    view: () => [
      { label: t('Reload', 'Recargar'), hint: () => 'Ctrl+R', onClick: () => location.reload() },
      {
        label: t('Force reload', 'Forzar la recarga'),
        onClick: () => {
          window.location.href = window.location.href;
        },
      },
      { sep: true },
      {
        label: t('Zoom in', 'Acercar'),
        hint: () => 'Ctrl++',
        onClick: () => applyZoom(getConfig().zoomFactor + 0.1),
      },
      {
        label: t('Zoom out', 'Alejar'),
        hint: () => 'Ctrl+-',
        onClick: () => applyZoom(getConfig().zoomFactor - 0.1),
      },
      {
        label: t('Reset zoom', 'Tamaño actual'),
        hint: (c) => `${Math.round(c.zoomFactor * 100)}%`,
        onClick: () => applyZoom(1.0),
      },
      { sep: true },
      {
        label: t('Toggle fullscreen', 'Alternar pantalla completa'),
        hint: () => 'F11',
        onClick: () => void toggleFullscreen(),
      },
    ],

    nav: () => [
      { label: t('Back', 'Atrás'), onClick: () => history.back() },
      { label: t('Forward', 'Adelante'), onClick: () => history.forward() },
      {
        label: t('Go to Home (YouTube Music)', 'Ir a Inicio (YouTube Music)'),
        onClick: () => {
          window.location.href = 'https://music.youtube.com/';
        },
      },
      { sep: true },
      {
        label: isGoogleSignedIn()
          ? t('Switch Google account', 'Cambiar cuenta de Google')
          : t('Sign in with Google', 'Iniciar sesión con Google'),
        onClick: () => openGoogleAccountLogin(isGoogleSignedIn()),
      },
    ],

    about: () => [
      { label: `Acustika v${APP_VERSION}`, onClick: actions.openSettings },
      { label: `${t('Created by', 'Creado por')} ${APP_AUTHOR}`, onClick: actions.openSettings },
      { sep: true },
      {
        label: t('Open GitHub repository', 'Abrir repositorio en GitHub'),
        onClick: () => window.open(APP_REPO_URL, '_blank', 'noopener,noreferrer'),
      },
    ],
  };

  let mount = document.getElementById('acustika-topmenu-root');
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'acustika-topmenu-root';
    document.body.appendChild(mount);
  }

  const tabs: ReadonlyArray<{ key: Exclude<MenuKey, null>; label: () => string }> = [
    { key: 'plugins', label: () => t('Plugins', 'Complementos') },
    { key: 'options', label: () => t('Options', 'Opciones') },
    { key: 'view', label: () => t('View', 'Ver') },
    { key: 'nav', label: () => t('Navigation', 'Navegación') },
    { key: 'about', label: () => t('About', 'Acerca de') },
  ];

  render(
    () => (
      <div class="tmb-bar" on:click={(e) => e.stopPropagation()}>
        <For each={tabs}>
          {(tab) => (
            <div class="tmb-menu-wrap">
              <button
                class="tmb-menu-btn"
                classList={{ open: activeMenu() === tab.key }}
                on:click={() => setActiveMenu((cur) => (cur === tab.key ? null : tab.key))}
                on:mouseenter={() => {
                  if (activeMenu() !== null) setActiveMenu(tab.key);
                }}
                type="button"
              >
                {tab.label()}
              </button>

              <Show when={activeMenu() === tab.key}>
                <div class="tmb-dropdown">
                  <For each={menus[tab.key]()}>
                    {(item) => (
                      <Show when={!item.sep} fallback={<div class="tmb-sep" />}>
                        <button
                          class="tmb-item"
                          on:click={() => {
                            item.onClick?.();
                            setActiveMenu(null);
                          }}
                          type="button"
                        >
                          <span class="tmb-item-left">
                            <span class="tmb-check">
                              {item.checked?.(getConfig()) ? '✓' : ''}
                            </span>
                            <span>{item.label}</span>
                          </span>
                          <Show when={item.hint}>
                            {(h) => <span class="tmb-hint">{h()(getConfig())}</span>}
                          </Show>
                        </button>
                      </Show>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          )}
        </For>
      </div>
    ),
    mount,
  );
}
