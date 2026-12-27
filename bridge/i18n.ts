import { createSignal } from 'solid-js';
import type { AcustikaConfig } from './types';

export type AppLanguage = 'en' | 'es';

const [lang, setLang] = createSignal<AppLanguage>('en');

export function getAppLanguage(): AppLanguage {
  return lang();
}

export function isEs(): boolean {
  return lang() === 'es';
}

export function syncLanguageFromConfig(cfg?: Pick<AcustikaConfig, 'language'> | null): void {
  setLang(cfg?.language === 'es' ? 'es' : 'en');
}

/** Reactive EN/ES text helper tracked automatically inside SolidJS scopes. */
export function t(en: string, es: string): string {
  return lang() === 'es' ? es : en;
}
