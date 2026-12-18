import { compareISO, dueDateFor } from './dates';
import type { ID, ISODate, Operation, Period, TontineRules } from './types';

export interface PeriodDraft {
  index: number;
  dueDate: ISODate;
  expectedPerMember: number;
  eligible: ID[];
  beneficiaryId?: ID;
}

/**
 * Génère le calendrier d'un cycle. Pour une tontine tournante, le tour n
 * est attribué au membre en position n de l'ordre de passage.
 */
export function buildSchedule(rules: TontineRules, eligible: readonly ID[], order: readonly ID[]): PeriodDraft[] {
  const drafts: PeriodDraft[] = [];
  for (let i = 0; i < rules.periodsCount; i++) {
    drafts.push({
      index: i,
      dueDate: dueDateFor(rules.startDate, rules.frequency, i),
      expectedPerMember: rules.amount,
      eligible: [...eligible],
      beneficiaryId: rules.hasRotation ? order[i] : undefined,
    });
  }
  return drafts;
}

/** Une période est « verrouillée » si une opération (même annulée) y est rattachée ou si elle est échue. */
export function isPeriodOpen(period: Period, ops: readonly Operation[], today: ISODate): boolean {
  if (compareISO(period.dueDate, today) < 0) return false;
  return !ops.some((o) => o.periodId === period.id);
}

/** Périodes dont l'ordre peut encore changer : aucune distribution enregistrée (non annulée). */
export function reorderablePeriods(periods: readonly Period[], ops: readonly Operation[]): Period[] {
  const paid = new Set(ops.filter((o) => o.type === 'payout' && o.status !== 'voided').map((o) => o.periodId));
  return [...periods].sort((a, b) => a.index - b.index).filter((p) => p.beneficiaryId && !paid.has(p.id));
}

/**
 * Applique un nouvel ordre de bénéficiaires aux seuls tours encore modifiables.
 * Retourne les changements (pour la traçabilité) sans toucher aux tours déjà distribués.
 */
export function applyNewOrder(
  periods: readonly Period[],
  ops: readonly Operation[],
  newOrder: readonly ID[],
): { periodId: ID; index: number; from?: ID; to: ID }[] {
  const slots = reorderablePeriods(periods, ops);
  if (slots.length !== newOrder.length) throw new Error("Le nouvel ordre doit couvrir tous les tours restants");
  const before = new Set(slots.map((p) => p.beneficiaryId));
  for (const id of newOrder) if (!before.has(id)) throw new Error('Bénéficiaire inattendu dans le nouvel ordre');
  if (new Set(newOrder).size !== newOrder.length) throw new Error('Un membre apparaît deux fois');
  const changes: { periodId: ID; index: number; from?: ID; to: ID }[] = [];
  slots.forEach((p, i) => {
    const to = newOrder[i]!;
    if (p.beneficiaryId !== to) changes.push({ periodId: p.id, index: p.index, from: p.beneficiaryId, to });
  });
  return changes;
}

/** Générateur pseudo-aléatoire déterministe (mulberry32) : un tirage peut être rejoué à partir de sa graine. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tirage au sort transparent : mélange de Fisher-Yates avec une graine enregistrée. */
export function drawOrder<T>(items: readonly T[], seed: number): T[] {
  const rnd = seededRandom(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Après une pause, décale les échéances pour que le premier tour non commencé tombe au plus tôt à `from`.
 * Les tours antérieurs, déjà commencés, ne bougent pas. Tous les tours suivants sont décalés du même
 * nombre de pas (y compris ceux qui ont reçu un paiement en avance) afin que le calendrier reste dans
 * l'ordre ; seuls les tours dont la distribution est déjà enregistrée gardent leur date.
 */
export function shiftOpenPeriods(
  periods: readonly Period[],
  ops: readonly Operation[],
  rules: TontineRules,
  from: ISODate,
): { periodId: ID; dueDate: ISODate }[] {
  const touched = new Set(ops.filter((o) => o.periodId).map((o) => o.periodId));
  const paidOut = new Set(ops.filter((o) => o.type === 'payout' && o.status !== 'voided').map((o) => o.periodId));
  const sorted = [...periods].sort((a, b) => a.index - b.index);
  const open = sorted.filter((p) => !touched.has(p.id) && compareISO(p.dueDate, from) < 0);
  if (open.length === 0) return [];
  const firstOpen = sorted.findIndex((p) => p.id === open[0]!.id);
  const pending = sorted.slice(firstOpen).filter((p) => !paidOut.has(p.id));
  // Trouve le premier rang k tel que la date calculée soit ≥ from.
  let k = pending[0]!.index;
  while (compareISO(dueDateFor(rules.startDate, rules.frequency, k), from) < 0) k++;
  const offset = k - pending[0]!.index;
  return pending.map((p) => ({ periodId: p.id, dueDate: dueDateFor(rules.startDate, rules.frequency, p.index + offset) }));
}
