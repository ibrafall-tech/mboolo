/**
 * Vue calculée d'une tontine, partagée par tous les écrans (accueil, liste, détail, rapports).
 * Toute la logique financière vient de domain/ledger : rien n'est recalculé ailleurs.
 */
import { compareISO, diffDays } from '@/domain/dates';
import {
  computeBalance,
  currentPeriod,
  nextPayoutPeriod,
  summarizePeriod,
  tontineTotals,
  type Balance,
  type PeriodSummary,
  type TontineTotals,
} from '@/domain/ledger';
import type { ID, ISODate, Period } from '@/domain/types';
import type { MemberView, TontineBundle } from '@/data/hooks';

export interface TontineView {
  bundle: TontineBundle;
  current?: Period;
  currentSummary?: PeriodSummary;
  nextPayout?: Period;
  nextPayoutSummary?: PeriodSummary;
  totals: TontineTotals;
  balance: Balance;
  memberById: Map<ID, MemberView>;
  /** Nombre de tours distribués. */
  payoutsDone: number;
  isFinished: boolean;
}

export function buildView(bundle: TontineBundle, today: ISODate): TontineView {
  const { periods, ops, tontine } = bundle;
  const grace = tontine.rules.graceDays;
  const current = currentPeriod(periods, today);
  const nextPayout = tontine.rules.hasRotation ? nextPayoutPeriod(periods, ops) : undefined;
  const payoutsDone = new Set(ops.filter((o) => o.type === 'payout' && o.status === 'confirmed').map((o) => o.periodId)).size;
  const lastDue = periods[periods.length - 1]?.dueDate;
  const isFinished =
    tontine.status === 'closed' ||
    (tontine.rules.hasRotation ? nextPayout === undefined && periods.length > 0 : !!lastDue && compareISO(lastDue, today) < 0);
  return {
    bundle,
    current,
    currentSummary: current ? summarizePeriod(current, ops, today, grace) : undefined,
    nextPayout,
    nextPayoutSummary: nextPayout ? summarizePeriod(nextPayout, ops, today, grace) : undefined,
    totals: tontineTotals(periods, ops, today, grace),
    balance: computeBalance(ops),
    memberById: new Map(bundle.members.map((m) => [m.id, m])),
    payoutsDone,
    isFinished,
  };
}

export interface AgendaItem {
  key: string;
  date: ISODate;
  kind: 'due' | 'payout' | 'late';
  tontineId: ID;
  tontineName: string;
  periodId: ID;
  turn: number;
  /** Tontine avec bénéficiaires : on parle de « tour » ; sinon de « période ». */
  rotation: boolean;
  title: string;
  detail?: string;
  amount: number;
  done: boolean;
}

/** Événements du calendrier : échéances, distributions prévues/effectuées, retards. */
export function agendaItems(views: readonly TontineView[], today: ISODate): AgendaItem[] {
  const items: AgendaItem[] = [];
  for (const v of views) {
    const { tontine, periods, ops } = v.bundle;
    if (tontine.status === 'closed') continue;
    for (const p of periods) {
      const s = summarizePeriod(p, ops, today, tontine.rules.graceDays);
      items.push({
        key: `${p.id}:due`,
        date: p.dueDate,
        kind: s.lateCount > 0 ? 'late' : 'due',
        tontineId: tontine.id,
        tontineName: tontine.name,
        periodId: p.id,
        turn: p.index + 1,
        rotation: tontine.rules.hasRotation,
        title: 'Cotisations',
        detail: `${s.paidCount}/${s.payingCount}`,
        amount: s.expected,
        done: s.remaining === 0,
      });
      if (p.beneficiaryId) {
        const who = v.memberById.get(p.beneficiaryId)?.person.fullName ?? '';
        items.push({
          key: `${p.id}:payout`,
          date: s.payout?.date ?? p.dueDate,
          kind: 'payout',
          tontineId: tontine.id,
          tontineName: tontine.name,
          periodId: p.id,
          turn: p.index + 1,
          rotation: true,
          title: who,
          amount: s.payout?.amount ?? s.expected,
          done: s.payoutDone,
        });
      }
    }
  }
  return items.sort((a, b) => compareISO(a.date, b.date) || (a.kind === 'payout' ? 1 : -1));
}

export interface Reminder {
  key: string;
  level: 'late' | 'soon' | 'payout' | 'verify';
  tontineId: ID;
  title: string;
  detail: string;
  date?: ISODate;
}

/** Rappels utiles calculés localement (aucun envoi externe). */
export function computeReminders(views: readonly TontineView[], today: ISODate, daysBefore: number): Reminder[] {
  const out: Reminder[] = [];
  for (const v of views) {
    const { tontine } = v.bundle;
    if (tontine.status !== 'active') continue;
    if (v.totals.lateCount > 0) {
      out.push({ key: `${tontine.id}:late`, level: 'late', tontineId: tontine.id, title: tontine.name, detail: `${v.totals.lateCount}`, date: undefined });
    }
    if (v.balance.pendingVerification > 0) {
      out.push({ key: `${tontine.id}:verify`, level: 'verify', tontineId: tontine.id, title: tontine.name, detail: `${v.balance.pendingVerification}` });
    }
    const c = v.current;
    if (c && v.currentSummary && v.currentSummary.remaining > 0) {
      const d = diffDays(c.dueDate, today);
      if (d >= 0 && d <= daysBefore) out.push({ key: `${c.id}:soon`, level: 'soon', tontineId: tontine.id, title: tontine.name, detail: `${d}`, date: c.dueDate });
    }
    const np = v.nextPayout;
    if (np && compareISO(np.dueDate, today) <= 0) {
      out.push({ key: `${np.id}:payout`, level: 'payout', tontineId: tontine.id, title: tontine.name, detail: v.memberById.get(np.beneficiaryId!)?.person.fullName ?? '', date: np.dueDate });
    }
  }
  const order = { late: 0, payout: 1, soon: 2, verify: 3 };
  return out.sort((a, b) => order[a.level] - order[b.level]);
}
