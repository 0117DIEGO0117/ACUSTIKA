import type { TauriCoreBridge } from '../types';

function getCore(): TauriCoreBridge | null {
  return window.__TAURI__?.core ?? window.__TAURI_INTERNALS__ ?? null;
}

export async function tauriInvoke<T = unknown>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  const core = getCore();
  if (!core) {
    throw new Error(`Tauri IPC unavailable for command: ${cmd}`);
  }
  return core.invoke<T>(cmd, args);
}
