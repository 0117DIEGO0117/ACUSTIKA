import { createSignal, For, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { APP_AUTHOR, APP_REPO_URL, APP_VERSION } from '../config/defaults';
import { isGoogleSignedIn, openGoogleAccountLogin } from '../core/playerBridge';
import { tauriInvoke } from '../core/tauriIpc';
import { type AppLanguage, t } from '../i18n';
import type { AcustikaConfig, StageMaterial } from '../types';
import {
  type AudioOutputOption,
  EQ_BAND_LABELS,
  EQ_PRESETS,
  listAudioOutputDevices,
} from './audioEffects';
import { requestTrackNotificationPermission, togglePictureInPicture } from './playbackHelpers';

export const [settingsOpen, setSettingsOpen] = createSignal(false);

type SettingsTab = 'general' | 'appearance' | 'audio' | 'plugins';

interface ToggleSettingItem {
  label: () => string;
  get: (c: AcustikaConfig) => boolean;
  set: (c: AcustikaConfig, checked: boolean) => void;
  onChanged?: (checked: boolean) => void;
}

export function initSettingsModal(
  getConfig: () => AcustikaConfig,
  updateConfig: (fn: (c: AcustikaConfig) => void) => void,
): { open: (force?: boolean, tab?: SettingsTab) => void } {
  const [activeTab, setActiveTab] = createSignal<SettingsTab>('general');
  const [outputDevices, setOutputDevices] = createSignal<AudioOutputOption[]>([]);

  const refreshDevices = async (withPermission: boolean) => {
    const list = await listAudioOutputDevices(withPermission);
    setOutputDevices(list);
  };

  const toggle = (force?: boolean, tab?: SettingsTab) => {
    const target = typeof force === 'boolean' ? force : !settingsOpen();
    if (tab) setActiveTab(tab);
    setSettingsOpen(target);
    document.body.classList.toggle('acustika-settings-open', target);
    if (target) {
      void refreshDevices(false);
    }
  };

  window.addEventListener(
    'keydown',
    (e: KeyboardEvent) => {
      if (e.key === 'Escape' && settingsOpen()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        toggle(false);
      }
    },
    true,
  );

  window.__acustikaOpenSettings = () => toggle(true);
  window.__acustikaOpenAudioEq = () => toggle(true, 'audio');

  let mount = document.querySelector<HTMLDivElement>('#acustika-settings-root');
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'acustika-settings-root';
    document.body.appendChild(mount);
  }

  const generalToggles: readonly ToggleSettingItem[] = [
    {
      label: () => t('Resume last played song on launch', 'Reanudar la última canción al iniciar la aplicación'),
      get: (c) => c.resumeOnStart,
      set: (c, v) => {
        c.resumeOnStart = v;
      },
    },
    {
      label: () => t('Always on top (keep above other windows)', 'Siempre al frente (sobre otras ventanas)'),
      get: (c) => c.alwaysOnTop,
      set: (c, v) => {
        c.alwaysOnTop = v;
      },
      onChanged: (v) => void tauriInvoke('set_always_on_top', { enabled: v }).catch(() => {}),
    },
    {
      label: () => t('Show top menu bar (Plugins / Options / View)', 'Mostrar barra de menú superior (Complementos / Opciones / Ver)'),
      get: (c) => c.showTopMenuBar,
      set: (c, v) => {
        c.showTopMenuBar = v;
      },
    },
    {
      label: () => t('Launch automatically on Windows startup', 'Iniciar automáticamente al iniciar sesión en Windows'),
      get: (c) => c.launchOnStartup,
      set: (c, v) => {
        c.launchOnStartup = v;
      },
      onChanged: (v) => void tauriInvoke('set_launch_on_startup', { enabled: v }).catch(() => {}),
    },
    {
      label: () => t('Minimize to system tray on close', 'Minimizar a la bandeja del sistema al cerrar'),
      get: (c) => c.tray,
      set: (c, v) => {
        c.tray = v;
      },
    },
  ];

  const appearanceToggles: readonly ToggleSettingItem[] = [
    {
      label: () => t('Audio-reactive visualizers (live bass & beat sync)', 'Visualizaciones reactivas al audio (graves y beat en tiempo real)'),
      get: (c) => c.visualizers.audioReactive,
      set: (c, v) => {
        c.visualizers.audioReactive = v;
      },
    },
    {
      label: () => t('Auto Liquid Stage in expanded player', 'Vista Liquid Stage automática en reproductor principal'),
      get: (c) => c.stageVisuals.enabled,
      set: (c, v) => {
        c.stageVisuals.enabled = v;
      },
    },
    {
      label: () => t('Open Liquid Stage on startup', 'Abrir Liquid Stage directamente al iniciar'),
      get: (c) => c.stageVisuals.startOnLaunch,
      set: (c, v) => {
        c.stageVisuals.startOnLaunch = v;
      },
    },
    {
      label: () => t('Adaptive accent theme from album art', 'Tema de color según la portada del álbum'),
      get: (c) => c.albumColorTheme.enabled,
      set: (c, v) => {
        c.albumColorTheme.enabled = v;
      },
    },
    {
      label: () => t('Ambient Mode (glow behind album art)', 'Modo Ambiente (resplandor detrás de la portada)'),
      get: (c) => c.ambientMode.enabled,
      set: (c, v) => {
        c.ambientMode.enabled = v;
      },
    },
    {
      label: () => t('Blurred navigation bar', 'Barra de navegación difuminada (Blur)'),
      get: (c) => c.blurNavBar,
      set: (c, v) => {
        c.blurNavBar = v;
      },
    },
    {
      label: () => t('Translucent frosted player', 'Reproductor transparente'),
      get: (c) => c.transparentPlayer.enabled,
      set: (c, v) => {
        c.transparentPlayer.enabled = v;
      },
    },
    {
      label: () => t('Mini clock in top navigation bar', 'Mini reloj en la barra superior de YouTube Music'),
      get: (c) => c.showClock,
      set: (c, v) => {
        c.showClock = v;
      },
    },
  ];

  const pluginToggles: readonly ToggleSettingItem[] = [
    {
      label: () => t('Built-in adblocker & tracker shield', 'Bloqueador de anuncios integrado (No rastrear)'),
      get: (c) => c.adblocker,
      set: (c, v) => {
        c.adblocker = v;
      },
    },
    {
      label: () => t('Song / Video switcher pill', 'Selector Canción / Video'),
      get: (c) => c.videoToggle.enabled,
      set: (c, v) => {
        c.videoToggle.enabled = v;
      },
    },
    {
      label: () => t('Video quality selector', 'Ajustador de calidad de vídeo'),
      get: (c) => c.qualityChanger,
      set: (c, v) => {
        c.qualityChanger = v;
      },
    },
    {
      label: () => t('Automatic lyrics romanization', 'Romanización automática en letras'),
      get: (c) => c.syncedLyrics.romanization,
      set: (c, v) => {
        c.syncedLyrics.romanization = v;
      },
    },
    {
      label: () => t('Skip disliked songs automatically', 'Saltar canciones marcadas como No me gusta'),
      get: (c) => c.skipDisliked,
      set: (c, v) => {
        c.skipDisliked = v;
      },
    },
    {
      label: () => t('Disable autoplay when queue ends', 'Desactivar reproducción automática al terminar cola'),
      get: (c) => c.disableAutoplay,
      set: (c, v) => {
        c.disableAutoplay = v;
      },
    },
    {
      label: () => t('Desktop notifications on track change', 'Notificaciones del sistema al cambiar canción'),
      get: (c) => c.notifications,
      set: (c, v) => {
        c.notifications = v;
      },
      onChanged: (v) => {
        if (v) void requestTrackNotificationPermission();
      },
    },
  ];

  const renderToggleList = (items: readonly ToggleSettingItem[]) => (
    <For each={items}>
      {(item) => (
        <label class="sm-toggle-row">
          <span>{item.label()}</span>
          <input
            checked={item.get(getConfig())}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              updateConfig((c) => item.set(c, checked));
              item.onChanged?.(checked);
            }}
            type="checkbox"
          />
        </label>
      )}
    </For>
  );

  render(
    () => (
      <Show when={settingsOpen()}>
        <div
          class="sm-backdrop"
          on:click={(e: MouseEvent) => {
            if (e.target === e.currentTarget) toggle(false);
          }}
        >
          <div class="sm-card" role="dialog" aria-label={t('Acustika Settings', 'Configuración Acustika')}>
            <div class="sm-header">
              <div>
                <h2 class="sm-title">{t('Settings · Acustika', 'Configuración · Acustika')}</h2>
                <p class="sm-sub">
                  {t(
                    'Local settings saved in Rust (general, Stage visuals, audio FX, and plugins)',
                    'Ajustes locales guardados en Rust (general, diseño Stage, audio FX y complementos)',
                  )}
                </p>
              </div>
              <button class="sm-close" on:click={() => toggle(false)} type="button">
                ✕
              </button>
            </div>

            <div class="sm-tabs">
              <For
                each={
                  [
                    ['general', () => t('General', 'General')],
                    ['appearance', () => t('Appearance', 'Apariencia')],
                    ['audio', () => t('Audio & FX', 'Audio y FX')],
                    ['plugins', () => t('Plugins', 'Complementos')],
                  ] as Array<[SettingsTab, () => string]>
                }
              >
                {([id, label]) => (
                  <button
                    class="sm-tab-btn"
                    classList={{ active: activeTab() === id }}
                    on:click={() => setActiveTab(id)}
                    type="button"
                  >
                    {label()}
                  </button>
                )}
              </For>
            </div>

            <Show when={activeTab() === 'general'}>
              <div class="sm-settings-grid">
                <div class="sm-account-row">
                  <div>
                    <div class="sm-account-title">
                      {t('Google Account (YouTube Music)', 'Cuenta de Google (YouTube Music)')}
                    </div>
                    <div class="sm-account-sub">
                      {isGoogleSignedIn()
                        ? t('✓ Signed in on this PC', '✓ Sesión iniciada en esta PC')
                        : t(
                            'Sign in once to access your playlists and liked songs',
                            'Inicia sesión una vez para cargar tus playlists y favoritos',
                          )}
                    </div>
                  </div>
                  <button
                    class={isGoogleSignedIn() ? 'sm-btn-ghost' : 'sm-btn-primary'}
                    on:click={() => {
                      toggle(false);
                      openGoogleAccountLogin(isGoogleSignedIn());
                    }}
                    type="button"
                  >
                    {isGoogleSignedIn()
                      ? t('Switch account', 'Cambiar cuenta')
                      : t('Sign in', 'Iniciar sesión')}
                  </button>
                </div>

                <label class="sm-toggle-row">
                  <span>{t('Language / Idioma', 'Idioma / Language')}</span>
                  <select
                    class="sm-select sm-select-compact"
                    onChange={(e) => {
                      const nextLang = e.currentTarget.value as AppLanguage;
                      updateConfig((c) => {
                        c.language = nextLang;
                      });
                      void refreshDevices(false);
                    }}
                    value={getConfig().language === 'es' ? 'es' : 'en'}
                  >
                    <option value="en">English</option>
                    <option value="es">Español</option>
                  </select>
                </label>

                <label class="sm-toggle-row">
                  <span>{t('Start page on launch', 'Página de inicio al abrir Acustika')}</span>
                  <select
                    class="sm-select sm-select-compact"
                    onChange={(e) =>
                      updateConfig((c) => {
                        c.startPage = e.currentTarget.value as AcustikaConfig['startPage'];
                      })
                    }
                    value={getConfig().startPage}
                  >
                    <option value="default">{t('Home', 'Inicio')}</option>
                    <option value="explore">{t('Explore', 'Explorar')}</option>
                    <option value="library">{t('Library', 'Biblioteca')}</option>
                    <option value="liked">{t('Liked Music', 'Tus Me gusta')}</option>
                    <option value="last">{t('Last visited page', 'Última página visitada')}</option>
                  </select>
                </label>

                <div class="sm-toggle-row">
                  <span>
                    {t(
                      `Interface zoom (${Math.round(getConfig().zoomFactor * 100)}%)`,
                      `Zoom de interfaz (${Math.round(getConfig().zoomFactor * 100)}%)`,
                    )}
                  </span>
                  <div class="sm-range-row">
                    <input
                      max="1.5"
                      min="0.7"
                      onInput={(e) => {
                        const val = Number(e.currentTarget.value);
                        updateConfig((c) => {
                          c.zoomFactor = val;
                        });
                        void tauriInvoke('set_zoom', { factor: val }).catch(() => {});
                      }}
                      step="0.05"
                      type="range"
                      value={getConfig().zoomFactor}
                    />
                    <button
                      class="sm-btn-ghost"
                      on:click={() => {
                        updateConfig((c) => {
                          c.zoomFactor = 1.0;
                        });
                        void tauriInvoke('set_zoom', { factor: 1.0 }).catch(() => {});
                      }}
                      type="button"
                    >
                      100%
                    </button>
                  </div>
                </div>

                {renderToggleList(generalToggles)}
              </div>
            </Show>

            <Show when={activeTab() === 'appearance'}>
              <div class="sm-settings-grid">
                <div class="sm-account-row">
                  <div>
                    <div class="sm-account-title">
                      {t(
                        'Appearances & Visualizers (Shift+V / Ctrl+K)',
                        'Apariencias y Visualizaciones (Shift+V / Ctrl+K)',
                      )}
                    </div>
                    <div class="sm-account-sub">
                      {t(
                        'Immersive, Liquid Stage, Depth 3D Aurora, Paper Match-Cut, iPod Retro, iPhone LockScreen & World Stage',
                        'Inmersivo, Liquid Stage, Depth 3D Aurora, Modo Libro, iPod Retro, iPhone LockScreen y Sunset Sky',
                      )}
                    </div>
                  </div>
                  <button
                    class="sm-btn-primary"
                    on:click={() => {
                      toggle(false);
                      window.__acustikaOpenVisualMenu?.(false);
                    }}
                    type="button"
                  >
                    {t('Choose view', 'Elegir vista')}
                  </button>
                </div>

                <label class="sm-toggle-row">
                  <span>{t('Main window visual style', 'Estilo visual en ventana principal')}</span>
                  <select
                    class="sm-select sm-select-compact"
                    onChange={(e) =>
                      updateConfig((c) => {
                        c.mainStyle = e.currentTarget.value as AcustikaConfig['mainStyle'];
                      })
                    }
                    value={getConfig().mainStyle}
                  >
                    <option value="liquid-glass">{t('Liquid Glass (Default)', 'Liquid Glass (Predeterminado)')}</option>
                    <option value="crystal-transparent">{t('Crystal Transparent (Floating dock)', 'Cristal Transparente (Dock flotante)')}</option>
                    <option value="frosted-aurora">{t('Neon Aurora', 'Aurora Neón')}</option>
                    <option value="classic">{t('Classic / Native', 'Clásico / Nativo')}</option>
                  </select>
                </label>

                <div class="sm-toggle-row">
                  <span>
                    {t(
                      `Glass & bar transparency (${Math.round(getConfig().transparentPlayer.opacity * 100)}%)`,
                      `Transparencia de vidrio y barras (${Math.round(getConfig().transparentPlayer.opacity * 100)}%)`,
                    )}
                  </span>
                  <div class="sm-range-row">
                    <input
                      max="0.92"
                      min="0.18"
                      onInput={(e) => {
                        const val = Number(e.currentTarget.value);
                        updateConfig((c) => {
                          c.transparentPlayer.opacity = val;
                        });
                      }}
                      step="0.02"
                      type="range"
                      value={getConfig().transparentPlayer.opacity}
                    />
                  </div>
                </div>

                <label class="sm-toggle-row">
                  <span>{t('Stage visual material', 'Material visual en Stage')}</span>
                  <select
                    class="sm-select sm-select-compact"
                    onChange={(e) =>
                      updateConfig((c) => {
                        c.stageVisuals.material = e.currentTarget.value as StageMaterial;
                      })
                    }
                    value={getConfig().stageVisuals.material}
                  >
                    <option value="liquid-glass">Liquid Glass</option>
                    <option value="water">{t('Water (Ripples)', 'Water (Ondas)')}</option>
                    <option value="fluid">{t('Fluid (Aurora)', 'Fluido (Aurora)')}</option>
                  </select>
                </label>

                <label class="sm-toggle-row">
                  <span>{t('Like buttons in player bar', 'Ocultar botones Me gusta en barra')}</span>
                  <select
                    class="sm-select sm-select-compact"
                    onChange={(e) =>
                      updateConfig((c) => {
                        c.likeButtons = e.currentTarget.value as 'default' | 'hide' | 'force';
                      })
                    }
                    value={getConfig().likeButtons}
                  >
                    <option value="hide">{t('Hidden', 'Ocultos')}</option>
                    <option value="default">{t('Default', 'Normal')}</option>
                    <option value="force">{t('Force visible', 'Forzar visibles')}</option>
                  </select>
                </label>

                {renderToggleList(appearanceToggles)}
              </div>
            </Show>

            <Show when={activeTab() === 'audio'}>
              <div class="sm-settings-grid">
                <div class="sm-eq-panel">
                  <div class="sm-eq-header">
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:13px;font-weight:600">
                      <input
                        checked={getConfig().equalizer.enabled}
                        onChange={(e) =>
                          updateConfig((c) => {
                            c.equalizer.enabled = e.currentTarget.checked;
                          })
                        }
                        type="checkbox"
                      />
                      <span>{t('5-band Equalizer', 'Ecualizador de 5 bandas')}</span>
                    </label>
                    <select
                      class="sm-select sm-select-compact"
                      onChange={(e) => {
                        const presetKey = e.currentTarget.value;
                        const preset = EQ_PRESETS[presetKey];
                        updateConfig((c) => {
                          c.equalizer.preset = presetKey;
                          if (preset) c.equalizer.bands = [...preset.bands];
                        });
                      }}
                      value={getConfig().equalizer.preset}
                    >
                      <For each={Object.entries(EQ_PRESETS)}>
                        {([k, p]) => <option value={k}>{p.label}</option>}
                      </For>
                      <option value="custom">{t('Custom', 'Personalizado')}</option>
                    </select>
                  </div>

                  <div class="sm-eq-grid">
                    <For each={EQ_BAND_LABELS}>
                      {(label, idx) => (
                        <div class="sm-eq-col">
                          <span>{getConfig().equalizer.bands[idx()] > 0 ? `+${getConfig().equalizer.bands[idx()]}` : getConfig().equalizer.bands[idx()]} dB</span>
                          <input
                            max="12"
                            min="-12"
                            onInput={(e) => {
                              const val = Number(e.currentTarget.value);
                              updateConfig((c) => {
                                const next = [...c.equalizer.bands] as [number, number, number, number, number];
                                next[idx()] = val;
                                c.equalizer.bands = next;
                                c.equalizer.preset = 'custom';
                                c.equalizer.enabled = true;
                              });
                            }}
                            step="1"
                            type="range"
                            value={getConfig().equalizer.bands[idx()]}
                          />
                          <span>{label}</span>
                        </div>
                      )}
                    </For>
                  </div>
                </div>

                <label class="sm-toggle-row">
                  <span>{t('Dynamic audio compressor (levels volume)', 'Compresor dinámico de audio (nivela volumen)')}</span>
                  <input
                    checked={getConfig().audioCompressor}
                    onChange={(e) =>
                      updateConfig((c) => {
                        c.audioCompressor = e.currentTarget.checked;
                      })
                    }
                    type="checkbox"
                  />
                </label>

                <div class="sm-toggle-row">
                  <label style="display:flex;align-items:center;gap:8px;cursor:pointer">
                    <input
                      checked={getConfig().crossfade.enabled}
                      onChange={(e) =>
                        updateConfig((c) => {
                          c.crossfade.enabled = e.currentTarget.checked;
                        })
                      }
                      type="checkbox"
                    />
                    <span>
                      {t(
                        `Smooth crossfade (${getConfig().crossfade.durationSec.toFixed(1)}s)`,
                        `Crossfade suave (${getConfig().crossfade.durationSec.toFixed(1)}s)`,
                      )}
                    </span>
                  </label>
                  <div class="sm-range-row">
                    <input
                      max="6"
                      min="1"
                      onInput={(e) =>
                        updateConfig((c) => {
                          c.crossfade.durationSec = Number(e.currentTarget.value);
                        })
                      }
                      step="0.5"
                      type="range"
                      value={getConfig().crossfade.durationSec}
                    />
                  </div>
                </div>

                <label class="sm-toggle-row">
                  <span>{t('Skip long silences', 'Saltar silencios prolongados')}</span>
                  <input
                    checked={getConfig().skipSilences}
                    onChange={(e) =>
                      updateConfig((c) => {
                        c.skipSilences = e.currentTarget.checked;
                      })
                    }
                    type="checkbox"
                  />
                </label>

                <div class="sm-account-row">
                  <div style="min-width:0;flex:1">
                    <div class="sm-account-title">{t('Audio output device', 'Dispositivo de salida de audio')}</div>
                    <select
                      class="sm-select"
                      style="margin-top:6px"
                      onChange={(e) =>
                        updateConfig((c) => {
                          c.audioOutputDevice = e.currentTarget.value;
                        })
                      }
                      value={getConfig().audioOutputDevice}
                    >
                      <option value="">{t('System Default', 'Predeterminado del sistema')}</option>
                      <For each={outputDevices()}>
                        {(d) => <option value={d.deviceId}>{d.label}</option>}
                      </For>
                    </select>
                  </div>
                  <button
                    class="sm-btn-ghost"
                    on:click={() => void refreshDevices(true)}
                    type="button"
                  >
                    {t('Detect outputs', 'Detectar salidas')}
                  </button>
                </div>
              </div>
            </Show>

            <Show when={activeTab() === 'plugins'}>
              <div class="sm-settings-grid">
                {renderToggleList(pluginToggles)}

                <div class="sm-account-row">
                  <div>
                    <div class="sm-account-title">{t('Floating window (Picture-in-Picture)', 'Ventana flotante (Picture-in-Picture)')}</div>
                    <div class="sm-account-sub">{t('Keep the player floating above other apps', 'Muestra el reproductor encima de tus demás apps')}</div>
                  </div>
                  <button
                    class="sm-btn-ghost"
                    on:click={() => void togglePictureInPicture()}
                    type="button"
                  >
                    {t('Toggle PiP', 'Alternar PiP')}
                  </button>
                </div>

                <div class="sm-discord-card">
                  <label class="sm-discord-header">
                    <span>{t('Discord Rich Presence (custom App ID)', 'Discord Rich Presence (App ID propio)')}</span>
                    <input
                      checked={getConfig().discord.enabled}
                      onChange={(e) =>
                        updateConfig((c) => {
                          c.discord.enabled = e.currentTarget.checked;
                        })
                      }
                      type="checkbox"
                    />
                  </label>
                  <input
                    class="sm-input"
                    onChange={(e) =>
                      updateConfig((c) => {
                        c.discord.clientId = e.currentTarget.value.trim();
                      })
                    }
                    placeholder={t(
                      'Discord Developer Portal Application ID (optional)',
                      'Application ID de Discord Developer Portal (opcional)',
                    )}
                    type="text"
                    value={getConfig().discord.clientId}
                  />
                </div>
              </div>
            </Show>

            <div class="sm-about-card">
              <span class="sm-about-meta">
                <strong>Acustika v{APP_VERSION}</strong> · {t('Created by', 'Creado por')} {APP_AUTHOR} · MIT
              </span>
              <a
                class="sm-about-link"
                href={APP_REPO_URL}
                rel="noopener noreferrer"
                target="_blank"
              >
                github.com/0117DIEGO0117/acustika
              </a>
            </div>
          </div>
        </div>
      </Show>
    ),
    mount,
  );

  return { open: toggle };
}
