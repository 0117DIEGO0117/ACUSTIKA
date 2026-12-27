import { createSignal, For, Show } from 'solid-js';
import { render } from 'solid-js/web';
import { tauriInvoke } from '../core/tauriIpc';
import { t } from '../i18n';
import type { MobileRemoteStatus } from '../types';

function formatProfiles(profiles?: string[]): string {
  if (!profiles?.length) return t('Active network', 'Red activa');
  return profiles
    .map((p) => {
      if (p === 'Public') return t('Public Network', 'Red Pública');
      if (p === 'Private') return t('Private Network', 'Red Privada');
      if (p === 'Domain') return t('Domain Network', 'Red de Dominio');
      return p;
    })
    .join(', ');
}

export const [mobileModalOpen, setMobileModalOpen] = createSignal(false);
export const [mobileStatus, setMobileStatus] = createSignal<MobileRemoteStatus | null>(null);

export async function refreshMobileStatus(): Promise<void> {
  try {
    const next = await tauriInvoke<MobileRemoteStatus>('mobile_get_status');
    setMobileStatus(next);
  } catch (err) {
    console.error('[acustika-mobile] status error:', err);
  }
}

export function initMobileRemoteModal(): {
  open: (force?: boolean) => void;
} {
  const [copied, setCopied] = createSignal(false);
  const [authorizingFw, setAuthorizingFw] = createSignal(false);

  const toggle = (force?: boolean) => {
    const target = typeof force === 'boolean' ? force : !mobileModalOpen();
    if (target) void refreshMobileStatus();
    setMobileModalOpen(target);
    document.body.classList.toggle('acustika-mobile-open', target);
  };

  window.addEventListener(
    'keydown',
    (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileModalOpen()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        toggle(false);
      }
    },
    true,
  );

  window.__acustikaStatusChanged = (s) => setMobileStatus(s);
  window.__acustikaOpenMobileModal = () => toggle(true);

  let mount = document.querySelector<HTMLDivElement>('#acustika-mobile-root');
  if (!mount) {
    mount = document.createElement('div');
    mount.id = 'acustika-mobile-root';
    document.body.appendChild(mount);
  }

  const runCmd = async (cmd: string, args?: Record<string, unknown>) => {
    try {
      const next = await tauriInvoke<MobileRemoteStatus>(cmd, args);
      setMobileStatus(next);
    } catch (err) {
      console.error(`[acustika-mobile] ${cmd}:`, err);
    }
  };

  render(
    () => (
      <Show when={mobileModalOpen() && mobileStatus()}>
        {(status) => (
          <div
            class="sm-backdrop"
            on:click={(e: MouseEvent) => {
              if (e.target === e.currentTarget) toggle(false);
            }}
          >
            <div class="sm-card" role="dialog" aria-label={t('Mobile remote control', 'Control remoto móvil')}>
              <div class="sm-header">
                <div>
                  <h2 class="sm-title">{t('Phone Remote Control · Acustika', 'Control remoto en tu celular · Acustika')}</h2>
                  <p class="sm-sub">
                    {t(
                      'Scan with your iPhone or Android camera on the same Wi-Fi network',
                      'Escanea con la cámara de iPhone o Android en el mismo Wi-Fi',
                    )}
                  </p>
                </div>
                <button class="sm-close" on:click={() => toggle(false)} type="button">
                  ✕
                </button>
              </div>

              <div class="sm-body">
                <div class="sm-qr-col">
                  <div class="sm-qr-box">
                    <svg shape-rendering="crispEdges" viewBox={status().qr.viewBox}>
                      <rect fill="#ffffff" height={status().qr.size} rx="3" width={status().qr.size} />
                      <path d={status().qr.pathData} fill="#0b0c12" />
                    </svg>
                  </div>
                  <div class="sm-pin-badge">
                    <span class="sm-label">PIN</span>
                    <span class="sm-pin-val">{status().pairPin}</span>
                  </div>
                  <button
                    class="sm-btn-ghost"
                    on:click={() => void runCmd('mobile_regenerate_pin')}
                    type="button"
                  >
                    {t('Change PIN', 'Cambiar PIN')}
                  </button>
                </div>

                <div class="sm-info-col">
                  <div class="sm-field">
                    <span class="sm-label">{t('Wi-Fi network address', 'Dirección en tu red Wi-Fi')}</span>
                    <div class="sm-url-row">
                      <code class="sm-url-code">{status().url}</code>
                      <button
                        class="sm-btn-primary"
                        on:click={() => {
                          navigator.clipboard?.writeText(status().url);
                          setCopied(true);
                          window.setTimeout(() => setCopied(false), 1800);
                        }}
                        type="button"
                      >
                        {copied() ? t('Copied', 'Copiado') : t('Copy', 'Copiar')}
                      </button>
                    </div>
                  </div>

                  <Show when={status().addresses.length > 1}>
                    <div class="sm-field">
                      <span class="sm-label">{t('Network adapter / IP', 'Adaptador / IP de red')}</span>
                      <select
                        class="sm-select"
                        onChange={(e) =>
                          void runCmd('mobile_set_preferred_host', {
                            host: e.currentTarget.value,
                          })
                        }
                        value={status().host}
                      >
                        <For each={status().addresses}>
                          {(addr) => (
                            <option value={addr.address}>
                              {addr.name} · {addr.address}
                              {addr.recommended ? t(' (Recommended)', ' (Recomendada)') : ''}
                            </option>
                          )}
                        </For>
                      </select>
                    </div>
                  </Show>

                  <label class="sm-toggle-row">
                    <span>{t('Require PIN for new devices', 'Pedir PIN a nuevos dispositivos')}</span>
                    <input
                      checked={status().requirePin}
                      onChange={(e) =>
                        void runCmd('mobile_set_require_pin', {
                          requirePin: e.currentTarget.checked,
                        })
                      }
                      type="checkbox"
                    />
                  </label>

                  <div class="sm-field">
                    <div style="display:flex;justify-content:space-between;align-items:center">
                      <span class="sm-label">
                        {t(
                          `Linked phones (${status().authorizedDevices.length})`,
                          `Celulares vinculados (${status().authorizedDevices.length})`,
                        )}
                      </span>
                      <span style="font-size:11px;font-weight:700;color:#5eead4">
                        {status().activeClients} {t('online', 'en línea')}
                      </span>
                    </div>
                    <Show
                      fallback={
                        <p class="sm-sub">
                          {t(
                            'No phones linked yet. Scan the QR code with Safari or Chrome.',
                            'Ningún celular vinculado aún. Escanea el QR en Safari o Chrome.',
                          )}
                        </p>
                      }
                      when={status().authorizedDevices.length > 0}
                    >
                      <div class="sm-devices">
                        <For each={status().authorizedDevices}>
                          {(dev) => (
                            <div class="sm-device-row">
                              <span>{dev.name}</span>
                              <button
                                class="sm-btn-ghost"
                                on:click={() =>
                                  void runCmd('mobile_revoke_device', { deviceId: dev.id })
                                }
                                type="button"
                              >
                                {t('Remove', 'Quitar')}
                              </button>
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>
                  </div>

                  <Show when={status().firewall?.supported ? status().firewall! : undefined}>
                    {(fw) => (
                      <div class="sm-fw-box" classList={{ ok: fw().ok, warn: !fw().ok }}>
                        <div class="sm-fw-row">
                          <div>
                            <span class="sm-fw-title">
                              {fw().ok
                                ? t('✓ Windows Firewall ready', '✓ Firewall de Windows listo')
                                : fw().blockAllInbound
                                  ? t(
                                      '⚠ Windows is blocking incoming connections',
                                      '⚠ Windows bloquea conexiones entrantes',
                                    )
                                  : t(
                                      '⚠ Firewall blocking mobile connection',
                                      '⚠ Firewall bloqueando el celular',
                                    )}
                            </span>
                            <span class="sm-fw-sub">
                              {fw().ok
                                ? t(
                                    `Allowed on ${formatProfiles(fw().activeProfiles)}`,
                                    `Permitido en ${formatProfiles(fw().activeProfiles)}`,
                                  )
                                : fw().blockAllInbound
                                  ? t(
                                      `Turn off "Block all incoming connections" in Windows Security (${formatProfiles(fw().activeProfiles)}) or switch to Private Network.`,
                                      `Desactiva "Bloquear todas las conexiones entrantes" en Seguridad de Windows (${formatProfiles(fw().activeProfiles)}) o pasa a Red Privada.`,
                                    )
                                  : t(
                                      `Missing inbound permission for ${formatProfiles(fw().activeProfiles)} (port ${status().port}).`,
                                      `Falta permiso entrante para ${formatProfiles(fw().activeProfiles)} (puerto ${status().port}).`,
                                    )}
                            </span>
                            <Show when={fw().error}>
                              {(err) => <span class="sm-fw-err">{err()}</span>}
                            </Show>
                          </div>
                          <button
                            class={fw().ok ? 'sm-btn-ghost' : 'sm-btn-primary'}
                            disabled={authorizingFw()}
                            on:click={() => {
                              if (authorizingFw()) return;
                              setAuthorizingFw(true);
                              void runCmd('mobile_authorize_firewall').finally(() =>
                                setAuthorizingFw(false),
                              );
                            }}
                            type="button"
                          >
                            {authorizingFw()
                              ? t('Applying...', 'Aplicando...')
                              : fw().ok
                                ? t('Reapply', 'Reaplicar')
                                : t('Allow in Firewall', 'Permitir en Firewall')}
                          </button>
                        </div>
                        <Show when={(fw().thirdPartyFirewalls?.length ?? 0) > 0}>
                          <div class="sm-fw-av">
                            {t('Antivirus firewall detected:', 'Firewall de antivirus detectado:')}{' '}
                            <strong>{fw().thirdPartyFirewalls?.join(', ')}</strong>.{' '}
                            {t('If your phone fails to connect, allow', 'Si no carga desde el celular, permite')}{' '}
                            <code>Acustika.exe</code> {t('or port', 'o el puerto')}{' '}
                            <code>{status().port}</code> {t('there as well.', 'ahí también.')}
                          </div>
                        </Show>
                      </div>
                    )}
                  </Show>
                </div>
              </div>
            </div>
          </div>
        )}
      </Show>
    ),
    mount,
  );

  void refreshMobileStatus();
  return { open: toggle };
}
