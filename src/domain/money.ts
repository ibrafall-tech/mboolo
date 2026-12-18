import type { CurrencyCode, Money } from './types';

/** Plafond de sécurité pour une saisie : 1 000 milliards. */
export const MAX_AMOUNT = 1_000_000_000_000;

const CURRENCIES: Record<CurrencyCode, { symbol: string; decimals: number }> = {
  XOF: { symbol: 'FCFA', decimals: 0 },
};

let numberFormat = new Intl.NumberFormat('fr-SN', { maximumFractionDigits: 0 });

export function setMoneyLocale(locale: string): void {
  numberFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
}

export function isValidMoney(value: unknown): value is Money {
  return typeof value === 'number' && Number.isSafeInteger(value) && Math.abs(value) <= MAX_AMOUNT;
}

/** Formate un montant : 10000 → « 10 000 FCFA ». Espaces insécables pour éviter les coupures. */
export function formatMoney(amount: Money, currency: CurrencyCode = 'XOF', opts: { sign?: boolean } = {}): string {
  if (!isValidMoney(amount)) return '—';
  const body = numberFormat.format(Math.abs(amount)).replace(/\s/g, '\u202F');
  const sign = amount < 0 ? '−' : opts.sign && amount > 0 ? '+' : '';
  return `${sign}${body}\u00A0${CURRENCIES[currency].symbol}`;
}

/** Montant seul sans devise : 10000 → « 10 000 ». */
export function formatAmount(amount: Money): string {
  if (!isValidMoney(amount)) return '—';
  return numberFormat.format(amount).replace(/\s/g, '\u202F');
}

/**
 * Lit une saisie utilisateur (« 10 000 », « 10000 », « 10.000 ») et renvoie un entier.
 * Renvoie null si la saisie est vide, contient des décimales ou n'est pas un nombre.
 */
export function parseMoney(input: string): Money | null {
  const body = input.trim().replace(/\s*(fcfa|cfa|f)$/i, '').replace(/[\s\u00A0\u202F]/g, '');
  // Le point n'est accepté que comme séparateur de milliers (« 10.000 ») : « 1.5 » ou « 10,50 »
  // sont refusés au lieu d'être lus silencieusement comme 15 ou 1050 (le franc CFA n'a pas de décimales).
  if (body.includes('.') && !/^\d{1,3}(\.\d{3})+$/.test(body)) return null;
  const cleaned = body.replace(/\./g, '');
  if (cleaned === '' || !/^\d+$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isSafeInteger(value) || value > MAX_AMOUNT) return null;
  return value;
}

/** Additionne des montants en vérifiant qu'ils restent des entiers sûrs. */
export function sumMoney(values: readonly Money[]): Money {
  let total = 0;
  for (const v of values) {
    if (!Number.isSafeInteger(v)) throw new Error('Montant invalide');
    total += v;
  }
  if (!Number.isSafeInteger(total)) throw new Error('Dépassement de capacité');
  return total;
}

/** Pourcentage entier borné 0–100, sans division par zéro. */
export function percent(part: Money, total: Money): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.floor((part * 100) / total)));
}
