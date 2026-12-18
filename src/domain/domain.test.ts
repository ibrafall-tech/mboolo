import { describe, expect, it } from 'vitest';
import { addMonths, dueDateFor, isValidISODate } from './dates';
import {
  allocatePayment,
  computeBalance,
  currentPeriod,
  expectedForPeriod,
  memberPeriodStatus,
  nextPayoutPeriod,
  rulesForPeriod,
  summarizePeriod,
  tontineTotals,
} from './ledger';
import { formatMoney, parseMoney, percent, sumMoney } from './money';
import { applyNewOrder, buildSchedule, drawOrder, shiftOpenPeriods } from './schedule';
import type { Operation, Period, TontineRules } from './types';

const rules = (over: Partial<TontineRules> = {}): TontineRules => ({
  version: 1,
  effectiveFromPeriod: 0,
  amount: 10_000,
  frequency: 'monthly',
  startDate: '2026-01-15',
  periodsCount: 10,
  hasRotation: true,
  graceDays: 0,
  allowWithdrawals: false,
  penalty: { enabled: false, amount: 0 },
  orderLocked: false,
  changedAt: '2026-01-01T00:00:00Z',
  ...over,
});

const members = Array.from({ length: 10 }, (_, i) => `m${i}`);

function periods(r = rules()): Period[] {
  return buildSchedule(r, members, members).map((d) => ({
    ...d,
    id: `p${d.index}`,
    tontineId: 't1',
    exempted: [],
    version: 1,
    updatedAt: '',
  }));
}

let seq = 0;
function op(over: Partial<Operation>): Operation {
  seq++;
  return {
    id: `o${seq}`,
    tontineId: 't1',
    type: 'contribution',
    amount: 10_000,
    date: '2026-01-10',
    status: 'confirmed',
    createdAt: '',
    createdBy: 'test',
    clientRequestId: `c${seq}`,
    version: 1,
    updatedAt: '',
    ...over,
  };
}

describe('montants', () => {
  it('formate en FCFA sans décimales', () => {
    expect(formatMoney(100000)).toBe('100\u202F000\u00A0FCFA');
    expect(formatMoney(0)).toBe('0\u00A0FCFA');
    expect(formatMoney(-5000)).toBe('−5\u202F000\u00A0FCFA');
  });
  it('lit les saisies utilisateur', () => {
    expect(parseMoney('10 000')).toBe(10000);
    expect(parseMoney('10.000')).toBe(10000);
    expect(parseMoney('5000 FCFA')).toBe(5000);
    expect(parseMoney('12,5')).toBeNull();
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('-3')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
  });
  it('additionne des entiers et refuse les flottants', () => {
    expect(sumMoney([1, 2, 3])).toBe(6);
    expect(() => sumMoney([0.1, 0.2])).toThrow();
  });
  it('calcule un pourcentage borné', () => {
    expect(percent(80_000, 100_000)).toBe(80);
    expect(percent(5, 0)).toBe(0);
    expect(percent(200, 100)).toBe(100);
  });
});

describe('calendrier', () => {
  it('garde le jour d’échéance et gère les fins de mois', () => {
    expect(addMonths('2026-01-31', 1, 31)).toBe('2026-02-28');
    expect(dueDateFor('2026-01-31', 'monthly', 2)).toBe('2026-03-31');
    expect(dueDateFor('2026-01-15', 'weekly', 2)).toBe('2026-01-29');
    expect(dueDateFor('2026-12-15', 'monthly', 1)).toBe('2027-01-15');
  });
  it('valide les dates', () => {
    expect(isValidISODate('2026-02-30')).toBe(false);
    expect(isValidISODate('2026-02-28')).toBe(true);
  });
  it('construit un cycle tournant de 10 tours avec un bénéficiaire par tour', () => {
    const ps = periods();
    expect(ps).toHaveLength(10);
    expect(ps[3]!.beneficiaryId).toBe('m3');
    expect(ps[3]!.dueDate).toBe('2026-04-15');
    expect(expectedForPeriod(ps[0]!)).toBe(100_000);
  });
});

describe('cotisations', () => {
  const ps = periods();
  const p0 = ps[0]!;

  it('paiement intégral', () => {
    const s = memberPeriodStatus(p0, 'm0', [op({ periodId: 'p0', membershipId: 'm0' })], '2026-01-10', 0);
    expect(s.status).toBe('paid');
    expect(s.remaining).toBe(0);
  });

  it('paiement partiel : reste calculé automatiquement', () => {
    const s = memberPeriodStatus(p0, 'm1', [op({ periodId: 'p0', membershipId: 'm1', amount: 5_000 })], '2026-01-10', 0);
    expect(s.status).toBe('partial');
    expect(s.remaining).toBe(5_000);
    expect(s.isLate).toBe(false);
  });

  it('retard après échéance + tolérance', () => {
    expect(memberPeriodStatus(p0, 'm2', [], '2026-01-16', 0).status).toBe('late');
    expect(memberPeriodStatus(p0, 'm2', [], '2026-01-16', 3).status).toBe('due');
    expect(memberPeriodStatus(p0, 'm2', [], '2026-01-15', 0).status).toBe('due');
  });

  it('une opération à vérifier n’est jamais comptée comme reçue', () => {
    const s = memberPeriodStatus(p0, 'm3', [op({ periodId: 'p0', membershipId: 'm3', status: 'to_verify' })], '2026-01-10', 0);
    expect(s.status).toBe('to_verify');
    expect(s.confirmed).toBe(0);
    expect(s.remaining).toBe(10_000);
  });

  it('une opération annulée est ignorée', () => {
    const s = memberPeriodStatus(p0, 'm4', [op({ periodId: 'p0', membershipId: 'm4', status: 'voided' })], '2026-01-20', 0);
    expect(s.status).toBe('late');
  });

  it('dispense selon les règles : retire le membre de la collecte attendue', () => {
    const p = { ...p0, exempted: [{ membershipId: 'm5', reason: 'Accord du groupe' }] };
    expect(memberPeriodStatus(p, 'm5', [], '2026-02-01', 0).status).toBe('exempted');
    expect(expectedForPeriod(p)).toBe(90_000);
  });

  it('membre non éligible (désactivé avant la période)', () => {
    const p = { ...p0, eligible: p0.eligible.filter((m) => m !== 'm6') };
    expect(memberPeriodStatus(p, 'm6', [], '2026-02-01', 0).status).toBe('not_eligible');
    expect(expectedForPeriod(p)).toBe(90_000);
  });

  it('résumé de période : attendu, confirmé, reste — exemple tour 4 sur 10', () => {
    const p3 = ps[3]!;
    const ops = members.slice(0, 8).map((m) => op({ periodId: p3.id, membershipId: m }));
    const s = summarizePeriod(p3, ops, '2026-04-10', 0);
    expect(s.expected).toBe(100_000);
    expect(s.confirmed).toBe(80_000);
    expect(s.remaining).toBe(20_000);
    expect(s.paidCount).toBe(8);
  });

  it('un excédent ne réduit pas le reste des autres membres', () => {
    const ops = [op({ periodId: 'p0', membershipId: 'm0', amount: 30_000 })];
    const s = summarizePeriod(p0, ops, '2026-01-10', 0);
    expect(s.remaining).toBe(90_000);
    expect(s.surplus).toBe(20_000);
  });

  it('paiement en avance réparti sur les périodes suivantes', () => {
    const ops = [op({ periodId: 'p0', membershipId: 'm0', amount: 4_000 })];
    const r = allocatePayment(26_000, 'm0', ps, 'p0', ops, '2026-01-10', 0);
    expect(r.allocations).toEqual([
      { periodId: 'p0', amount: 6_000 },
      { periodId: 'p1', amount: 10_000 },
      { periodId: 'p2', amount: 10_000 },
    ]);
    expect(r.leftover).toBe(0);
  });

  it('paiement en retard affecté à la période choisie', () => {
    const r = allocatePayment(10_000, 'm1', ps, 'p0', [], '2026-03-01', 0);
    expect(r.allocations).toEqual([{ periodId: 'p0', amount: 10_000 }]);
  });

  it('reliquat signalé quand toutes les périodes sont payées', () => {
    const ops = ps.map((p) => op({ periodId: p.id, membershipId: 'm2' }));
    const r = allocatePayment(5_000, 'm2', ps, 'p0', ops, '2026-01-10', 0);
    expect(r.allocations).toEqual([]);
    expect(r.leftover).toBe(5_000);
  });

  it('refuse un montant non entier ou négatif', () => {
    expect(() => allocatePayment(10.5, 'm0', ps, 'p0', [], '2026-01-10', 0)).toThrow();
    expect(() => allocatePayment(-1, 'm0', ps, 'p0', [], '2026-01-10', 0)).toThrow();
  });
});

describe('soldes et distributions', () => {
  const ps = periods();
  it('solde comptable = reçu − distribué − retraits + ajustements', () => {
    const ops = [
      op({ periodId: 'p0', membershipId: 'm0', amount: 10_000 }),
      op({ periodId: 'p0', membershipId: 'm1', amount: 10_000 }),
      op({ periodId: 'p0', membershipId: 'm2', amount: 10_000, status: 'to_verify' }),
      op({ periodId: 'p0', membershipId: 'm3', amount: 10_000, status: 'voided' }),
      op({ type: 'payout', periodId: 'p0', membershipId: 'm0', amount: 15_000 }),
      op({ type: 'withdrawal', amount: 1_000 }),
      op({ type: 'adjustment', amount: -500 }),
    ];
    const b = computeBalance(ops);
    expect(b.contributions).toBe(20_000);
    expect(b.payouts).toBe(15_000);
    expect(b.balance).toBe(3_500);
    expect(b.pendingVerification).toBe(10_000);
  });

  it('le prochain bénéficiaire dépend des distributions enregistrées, pas de la date', () => {
    const ops = [op({ type: 'payout', periodId: 'p0', membershipId: 'm0', amount: 100_000 })];
    expect(nextPayoutPeriod(ps, ops)?.beneficiaryId).toBe('m1');
    expect(nextPayoutPeriod(ps, [])?.beneficiaryId).toBe('m0');
    const voided = [op({ type: 'payout', periodId: 'p0', amount: 100_000, status: 'voided' })];
    expect(nextPayoutPeriod(ps, voided)?.beneficiaryId).toBe('m0');
  });

  it('période en cours', () => {
    expect(currentPeriod(ps, '2026-03-16')?.index).toBe(3);
    expect(currentPeriod(ps, '2026-03-15')?.index).toBe(2);
    expect(currentPeriod(ps, '2030-01-01')?.index).toBe(9);
  });

  it('totaux à date : ne réclame pas les cotisations futures', () => {
    const ops = [op({ periodId: 'p0', membershipId: 'm0' })];
    const t = tontineTotals(ps, ops, '2026-01-20', 0);
    expect(t.expectedToDate).toBe(100_000);
    expect(t.confirmed).toBe(10_000);
    expect(t.remainingToDate).toBe(90_000);
    expect(t.lateCount).toBe(9);
    expect(t.lateAmount).toBe(90_000);
    expect(t.expectedTotal).toBe(1_000_000);
  });
});

describe('rotation et règles', () => {
  const ps = periods();
  it('modifie l’ordre sans toucher aux tours déjà distribués', () => {
    const ops = [op({ type: 'payout', periodId: 'p0', membershipId: 'm0', amount: 100_000 })];
    const remaining = members.slice(1);
    const swapped = [remaining[1]!, remaining[0]!, ...remaining.slice(2)];
    const changes = applyNewOrder(ps, ops, swapped);
    expect(changes).toEqual([
      { periodId: 'p1', index: 1, from: 'm1', to: 'm2' },
      { periodId: 'p2', index: 2, from: 'm2', to: 'm1' },
    ]);
  });
  it('refuse un ordre incomplet ou avec doublon', () => {
    expect(() => applyNewOrder(ps, [], members.slice(1))).toThrow();
    expect(() => applyNewOrder(ps, [], [...members.slice(1), 'm1'])).toThrow();
  });
  it('tirage au sort reproductible avec sa graine', () => {
    const a = drawOrder(members, 42);
    expect(drawOrder(members, 42)).toEqual(a);
    expect([...a].sort()).toEqual([...members].sort());
  });
  it('les règles d’une période sont celles de la version en vigueur', () => {
    const history = [rules(), rules({ version: 2, effectiveFromPeriod: 4, amount: 15_000 })];
    expect(rulesForPeriod(history, 3)?.amount).toBe(10_000);
    expect(rulesForPeriod(history, 4)?.amount).toBe(15_000);
  });
  it('après une pause, décale uniquement les tours non commencés', () => {
    const ops = [op({ periodId: 'p0', membershipId: 'm0' })];
    const shifts = shiftOpenPeriods(ps, ops, rules(), '2026-03-01');
    expect(shifts[0]).toEqual({ periodId: 'p1', dueDate: '2026-03-15' });
    expect(shifts).toHaveLength(9);
    expect(shifts.find((s) => s.periodId === 'p0')).toBeUndefined();
  });
});
