/**
 * Règles financières centralisées. Ces fonctions sont pures et testées :
 * aucun écran ne recalcule un montant par lui-même.
 */
import { addDays, compareISO } from './dates';
import { sumMoney } from './money';
import type {
  ID,
  ISODate,
  MemberPeriodStatus,
  Money,
  Operation,
  Period,
  TontineRules,
} from './types';

/** Seules les opérations confirmées comptent comme argent reçu ou remis. */
export function isCounted(op: Operation): boolean {
  return op.status === 'confirmed';
}

export function isExempted(period: Period, membershipId: ID): boolean {
  return period.exempted.some((e) => e.membershipId === membershipId);
}

/** Membres appelés à cotiser pour la période (éligibles, non dispensés). */
export function payingMembers(period: Period): ID[] {
  return period.eligible.filter((id) => !isExempted(period, id));
}

/** Collecte attendue pour la période, d'après l'instantané des règles de la période. */
export function expectedForPeriod(period: Period): Money {
  return period.expectedPerMember * payingMembers(period).length;
}

export function isLateDate(dueDate: ISODate, today: ISODate, graceDays: number): boolean {
  return compareISO(today, addDays(dueDate, graceDays)) > 0;
}

export function memberPeriodStatus(
  period: Period,
  membershipId: ID,
  ops: readonly Operation[],
  today: ISODate,
  graceDays: number,
): MemberPeriodStatus {
  const mine = ops.filter(
    (o) => o.type === 'contribution' && o.periodId === period.id && o.membershipId === membershipId,
  );
  const confirmed = sumMoney(mine.filter((o) => o.status === 'confirmed').map((o) => o.amount));
  const toVerify = sumMoney(mine.filter((o) => o.status === 'to_verify').map((o) => o.amount));

  if (!period.eligible.includes(membershipId)) {
    return { membershipId, expected: 0, confirmed, toVerify, remaining: 0, isLate: false, status: 'not_eligible' };
  }
  if (isExempted(period, membershipId)) {
    return { membershipId, expected: 0, confirmed, toVerify, remaining: 0, isLate: false, status: 'exempted' };
  }
  const expected = period.expectedPerMember;
  const remaining = Math.max(0, expected - confirmed);
  const late = remaining > 0 && isLateDate(period.dueDate, today, graceDays);

  let status: MemberPeriodStatus['status'];
  if (remaining === 0) status = 'paid';
  else if (confirmed + toVerify >= expected) status = 'to_verify';
  else if (confirmed > 0) status = 'partial';
  else if (late) status = 'late';
  else status = 'due';

  return { membershipId, expected, confirmed, toVerify, remaining, isLate: late, status };
}

export interface PeriodSummary {
  periodId: ID;
  expected: Money;
  confirmed: Money;
  toVerify: Money;
  /** Reste à recevoir sur les cotisations attendues (jamais négatif). */
  remaining: Money;
  /** Excédent éventuel reçu au-delà de l'attendu. */
  surplus: Money;
  paidCount: number;
  payingCount: number;
  lateCount: number;
  members: MemberPeriodStatus[];
  payout?: Operation;
  payoutDone: boolean;
}

export function summarizePeriod(
  period: Period,
  ops: readonly Operation[],
  today: ISODate,
  graceDays: number,
): PeriodSummary {
  const members = period.eligible.map((id) => memberPeriodStatus(period, id, ops, today, graceDays));
  const paying = members.filter((m) => m.status !== 'exempted' && m.status !== 'not_eligible');
  const expected = expectedForPeriod(period);
  const confirmedAll = sumMoney(
    ops.filter((o) => o.type === 'contribution' && o.periodId === period.id && o.status === 'confirmed').map((o) => o.amount),
  );
  const toVerify = sumMoney(paying.map((m) => m.toVerify));
  const confirmedTowardExpected = sumMoney(paying.map((m) => Math.min(m.confirmed, m.expected)));
  const payout = ops.find((o) => o.type === 'payout' && o.periodId === period.id && o.status !== 'voided');
  return {
    periodId: period.id,
    expected,
    confirmed: confirmedAll,
    toVerify,
    remaining: Math.max(0, expected - confirmedTowardExpected),
    surplus: Math.max(0, confirmedAll - confirmedTowardExpected),
    paidCount: paying.filter((m) => m.status === 'paid').length,
    payingCount: paying.length,
    lateCount: paying.filter((m) => m.isLate).length,
    members,
    payout,
    payoutDone: payout?.status === 'confirmed',
  };
}

export interface Balance {
  contributions: Money;
  payouts: Money;
  withdrawals: Money;
  adjustments: Money;
  /** Solde comptable : calculé à partir du journal, ce n'est pas l'argent physiquement disponible. */
  balance: Money;
  pendingVerification: Money;
}

export function computeBalance(ops: readonly Operation[]): Balance {
  const counted = ops.filter(isCounted);
  const sumType = (t: Operation['type']) => sumMoney(counted.filter((o) => o.type === t).map((o) => o.amount));
  const contributions = sumType('contribution');
  const payouts = sumType('payout');
  const withdrawals = sumType('withdrawal');
  const adjustments = sumType('adjustment');
  const pendingVerification = sumMoney(
    ops.filter((o) => o.status === 'to_verify' && o.type === 'contribution').map((o) => o.amount),
  );
  return {
    contributions,
    payouts,
    withdrawals,
    adjustments,
    balance: contributions - payouts - withdrawals + adjustments,
    pendingVerification,
  };
}

/** Période « en cours » : la première dont l'échéance n'est pas encore passée, sinon la dernière. */
export function currentPeriod(periods: readonly Period[], today: ISODate): Period | undefined {
  const sorted = [...periods].sort((a, b) => a.index - b.index);
  return sorted.find((p) => compareISO(p.dueDate, today) >= 0) ?? sorted[sorted.length - 1];
}

/**
 * Prochain tour à distribuer : le premier tour avec bénéficiaire et sans distribution confirmée.
 * Une distribution n'est jamais déduite de la date : elle doit être enregistrée.
 */
export function nextPayoutPeriod(periods: readonly Period[], ops: readonly Operation[]): Period | undefined {
  const done = new Set(
    ops.filter((o) => o.type === 'payout' && o.status === 'confirmed' && o.periodId).map((o) => o.periodId),
  );
  return [...periods]
    .sort((a, b) => a.index - b.index)
    .find((p) => p.beneficiaryId !== undefined && !done.has(p.id));
}

export interface Allocation {
  periodId: ID;
  amount: Money;
}

/**
 * Répartit un versement sur les périodes d'un membre, en commençant par la période choisie
 * puis les suivantes (paiement en avance). Renvoie aussi le reliquat non affecté.
 */
export function allocatePayment(
  amount: Money,
  membershipId: ID,
  periods: readonly Period[],
  startPeriodId: ID,
  ops: readonly Operation[],
  today: ISODate,
  graceDays: number,
): { allocations: Allocation[]; leftover: Money } {
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Le montant doit être un entier positif');
  const sorted = [...periods].sort((a, b) => a.index - b.index);
  const startIdx = sorted.findIndex((p) => p.id === startPeriodId);
  if (startIdx < 0) throw new Error('Période introuvable');
  let left = amount;
  const allocations: Allocation[] = [];
  for (const p of sorted.slice(startIdx)) {
    if (left === 0) break;
    const st = memberPeriodStatus(p, membershipId, ops, today, graceDays);
    if (st.status === 'not_eligible' || st.status === 'exempted') continue;
    const room = Math.max(0, st.remaining - st.toVerify);
    if (room === 0) continue;
    const part = Math.min(room, left);
    allocations.push({ periodId: p.id, amount: part });
    left -= part;
  }
  return { allocations, leftover: left };
}

/** Montant prévu pour la distribution d'un tour : la collecte attendue de ce tour. */
export function plannedPayout(period: Period): Money {
  return expectedForPeriod(period);
}

/** Règles applicables à une période donnée, d'après l'historique des versions. */
export function rulesForPeriod(history: readonly TontineRules[], index: number): TontineRules | undefined {
  return [...history]
    .sort((a, b) => b.effectiveFromPeriod - a.effectiveFromPeriod || b.version - a.version)
    .find((r) => r.effectiveFromPeriod <= index);
}

export interface TontineTotals {
  expectedToDate: Money;
  confirmed: Money;
  remainingToDate: Money;
  lateCount: number;
  lateAmount: Money;
  expectedTotal: Money;
  /** Cotisations confirmées sur des tours pas encore échus (paiements en avance). */
  paidAhead: Money;
  /** Versé au-delà de la part attendue sur les tours échus (excédents). */
  surplusToDate: Money;
}

/**
 * Totaux d'une tontine. « À date » = périodes dont l'échéance est atteinte (≤ aujourd'hui) :
 * on ne réclame pas une cotisation future.
 */
export function tontineTotals(
  periods: readonly Period[],
  ops: readonly Operation[],
  today: ISODate,
  graceDays: number,
): TontineTotals {
  let expectedToDate = 0;
  let remainingToDate = 0;
  let lateCount = 0;
  let lateAmount = 0;
  let expectedTotal = 0;
  let paidAhead = 0;
  let surplusToDate = 0;
  for (const p of periods) {
    const s = summarizePeriod(p, ops, today, graceDays);
    expectedTotal += s.expected;
    if (compareISO(p.dueDate, today) <= 0) {
      expectedToDate += s.expected;
      remainingToDate += s.remaining;
      surplusToDate += s.surplus;
    } else {
      paidAhead += s.confirmed;
    }
    for (const m of s.members) {
      if (m.isLate) {
        lateCount += 1;
        lateAmount += m.remaining;
      }
    }
  }
  const confirmed = sumMoney(ops.filter((o) => o.type === 'contribution' && isCounted(o)).map((o) => o.amount));
  return { expectedToDate, confirmed, remainingToDate, lateCount, lateAmount, expectedTotal, paidAhead, surplusToDate };
}
