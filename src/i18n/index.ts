/**
 * Internationalisation légère de type « gettext » : la clé est la phrase française source.
 * Ajouter une langue = ajouter un dictionnaire (ex. wo.ts) qui traduit ces phrases.
 * Les phrases absentes d'un dictionnaire retombent sur le français.
 */
import { setDateLocale } from '@/domain/dates';
import { setMoneyLocale } from '@/domain/money';
import { wo } from './wo';

export type Lang = 'fr' | 'wo';
export const LANGS: { code: Lang; label: string; locale: string; ready: boolean }[] = [
  { code: 'fr', label: 'Français', locale: 'fr-SN', ready: true },
  { code: 'wo', label: 'Wolof (bientôt)', locale: 'fr-SN', ready: false },
];

const dictionaries: Record<Lang, Record<string, string>> = { fr: {}, wo };
let current: Lang = 'fr';

export function setLang(lang: Lang) {
  current = lang;
  const def = LANGS.find((l) => l.code === lang) ?? LANGS[0]!;
  setDateLocale(def.locale);
  setMoneyLocale(def.locale);
  document.documentElement.lang = lang === 'fr' ? 'fr' : 'wo';
}

export function t(source: string, params?: Record<string, string | number | undefined>): string {
  const text = dictionaries[current][source] ?? source;
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? ''));
}

/** Accord simple singulier / pluriel. */
export function plural(n: number, one: string, many: string): string {
  return t(n > 1 ? many : one, { n });
}
