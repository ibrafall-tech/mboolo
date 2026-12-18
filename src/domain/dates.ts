import type { Frequency, ISODate } from './types';

/** Date du jour (fuseau local) au format AAAA-MM-JJ. */
export function todayISO(now: Date = new Date()): ISODate {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function toUTC(date: ISODate): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUTC(dt: Date): ISODate {
  return dt.toISOString().slice(0, 10);
}

export function addDays(date: ISODate, days: number): ISODate {
  const dt = toUTC(date);
  dt.setUTCDate(dt.getUTCDate() + days);
  return fromUTC(dt);
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/** Ajoute des mois en conservant le jour d'échéance (31 → dernier jour du mois si besoin). */
export function addMonths(date: ISODate, months: number, anchorDay?: number): ISODate {
  const dt = toUTC(date);
  const day = anchorDay ?? dt.getUTCDate();
  const target = dt.getUTCMonth() + months;
  const year = dt.getUTCFullYear() + Math.floor(target / 12);
  const month = ((target % 12) + 12) % 12;
  const clamped = Math.min(day, daysInMonth(year, month));
  return fromUTC(new Date(Date.UTC(year, month, clamped)));
}

/** Date d'échéance de la période n (0 = première), calculée depuis la date de départ. */
export function dueDateFor(startDate: ISODate, frequency: Frequency, index: number): ISODate {
  switch (frequency) {
    case 'daily':
      return addDays(startDate, index);
    case 'weekly':
      return addDays(startDate, index * 7);
    case 'biweekly':
      return addDays(startDate, index * 14);
    case 'monthly':
      return addMonths(startDate, index, toUTC(startDate).getUTCDate());
  }
}

/**
 * Échéance qui suit `previous` d'un pas de fréquence. Sert à prolonger un calendrier qui a pu
 * être décalé (pause) : on part de la dernière échéance réelle, pas de la date de départ.
 */
export function nextDueDate(previous: ISODate, frequency: Frequency, startDate: ISODate): ISODate {
  switch (frequency) {
    case 'daily':
      return addDays(previous, 1);
    case 'weekly':
      return addDays(previous, 7);
    case 'biweekly':
      return addDays(previous, 14);
    case 'monthly':
      return addMonths(previous, 1, toUTC(startDate).getUTCDate());
  }
}

export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((toUTC(a).getTime() - toUTC(b).getTime()) / 86_400_000);
}

export function compareISO(a: ISODate, b: ISODate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

let locale = 'fr-SN';
export function setDateLocale(l: string): void {
  locale = l;
}

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = locale + JSON.stringify(opts);
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, { ...opts, timeZone: 'UTC' });
    cache.set(key, f);
  }
  return f;
}

/** « 15 janvier » ou « 15 janvier 2027 » si l'année diffère. */
export function formatDate(date: ISODate, opts: { withYear?: boolean; today?: ISODate } = {}): string {
  const today = opts.today ?? todayISO();
  const withYear = opts.withYear ?? date.slice(0, 4) !== today.slice(0, 4);
  return fmt({ day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}) }).format(toUTC(date));
}

export function formatDateShort(date: ISODate): string {
  return fmt({ day: 'numeric', month: 'short' }).format(toUTC(date));
}

export function formatWeekday(date: ISODate): string {
  return fmt({ weekday: 'long', day: 'numeric', month: 'long' }).format(toUTC(date));
}

export function formatMonthYear(date: ISODate): string {
  return fmt({ month: 'long', year: 'numeric' }).format(toUTC(date));
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
}

/** Libellé relatif simple : « Aujourd'hui », « Demain », « Dans 3 jours », « Il y a 2 jours ». */
export function relativeDay(date: ISODate, today: ISODate = todayISO()): string {
  const d = diffDays(date, today);
  if (d === 0) return "Aujourd'hui";
  if (d === 1) return 'Demain';
  if (d === -1) return 'Hier';
  if (d > 1 && d < 7) return `Dans ${d} jours`;
  if (d < -1 && d > -7) return `Il y a ${-d} jours`;
  return formatDate(date, { today });
}
