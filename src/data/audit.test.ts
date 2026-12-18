/**
 * Tests ajoutés lors de l'audit de mise en production : scénarios financiers de bout en bout,
 * vérifiés sur la base de données (fake-indexeddb) et jamais sur l'affichage.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  addMember,
  changeRules,
  correctOperation,
  createTontine,
  pauseTontine,
  recordAdjustment,
  recordContribution,
  recordPayout,
  recordWithdrawal,
  removeOpenPeriod,
  resetAll,
  resumeTontine,
  setExemption,
  setMembershipStatus,
  verifyOperation,
  voidOperation,
  DomainError,
} from './repo';
import { checkBackup, createBackup, restoreBackup } from './backup';
import { addDays, addMonths, compareISO, nextDueDate, todayISO } from '@/domain/dates';
import { computeBalance, memberPeriodStatus, summarizePeriod, tontineTotals } from '@/domain/ledger';
import { parseMoney } from '@/domain/money';
import { shiftOpenPeriods } from '@/domain/schedule';
import type { Frequency, TontineType } from '@/domain/types';

const today = todayISO();

async function make(opts: { n?: number; start?: string; type?: TontineType; frequency?: Frequency; amount?: number; graceDays?: number; allowWithdrawals?: boolean } = {}) {
  const n = opts.n ?? 4;
  const type = opts.type ?? 'rotating';
  const id = await createTontine({
    name: 'Audit',
    type,
    rules: {
      amount: opts.amount ?? 10_000,
      frequency: opts.frequency ?? 'monthly',
      startDate: opts.start ?? addMonths(today, 1),
      periodsCount: n,
      hasRotation: type !== 'savings',
      graceDays: opts.graceDays ?? 0,
      allowWithdrawals: opts.allowWithdrawals ?? false,
      penalty: { enabled: false, amount: 0 },
      orderLocked: false,
    },
    members: Array.from({ length: n }, (_, i) => ({ fullName: `Membre ${i + 1}` })),
  });
  const periods = await db.periods.where('tontineId').equals(id).sortBy('index');
  return { id, periods };
}

const allOps = () => db.operations.toArray();
const sortedPeriods = (id: string) => db.periods.where('tontineId').equals(id).sortBy('index');

beforeEach(async () => {
  await resetAll();
  await db.settings.clear();
});

describe('saisie des montants XOF', () => {
  it('refuse les décimales au lieu de les lire comme des milliers', () => {
    expect(parseMoney('1.5')).toBeNull();
    expect(parseMoney('10.50')).toBeNull();
    expect(parseMoney('1.000.5')).toBeNull();
    expect(parseMoney('10,5')).toBeNull();
    expect(parseMoney('1.000.000')).toBe(1_000_000);
    expect(parseMoney('25 000 F')).toBe(25_000);
    expect(parseMoney('25000 fcfa')).toBe(25_000);
    expect(parseMoney('2\u202F500')).toBe(2_500);
  });
});

describe('paiements partiels, retards et vérification', () => {
  it('cumule plusieurs versements partiels jusqu’au paiement complet', async () => {
    const { id, periods } = await make({ n: 3 });
    const p = periods[0]!;
    const m = p.eligible[0]!;
    for (const amount of [3_000, 2_500, 4_500]) {
      await recordContribution({ tontineId: id, membershipId: m, periodId: p.id, amount, date: today, method: 'cash' });
    }
    const st = memberPeriodStatus(p, m, await allOps(), today, 0);
    expect(st).toMatchObject({ confirmed: 10_000, remaining: 0, status: 'paid' });
  });

  it('un excédent sans répartition reste un surplus et ne réduit pas le reste des autres', async () => {
    const { id, periods } = await make({ n: 3 });
    const p = periods[0]!;
    await recordContribution({ tontineId: id, membershipId: p.eligible[0]!, periodId: p.id, amount: 15_000, date: today, method: 'cash' });
    const s = summarizePeriod(p, await allOps(), today, 0);
    expect(s.confirmed).toBe(15_000);
    expect(s.remaining).toBe(20_000); // 30 000 attendus − 10 000 de la part du membre
    expect(s.surplus).toBe(5_000);
  });

  it('applique la tolérance avant de déclarer un retard', async () => {
    const start = addDays(today, -3);
    const { periods } = await make({ n: 3, start, graceDays: 2 });
    const p = periods[0]!;
    expect(memberPeriodStatus(p, p.eligible[0]!, [], today, 2).status).toBe('late');
    expect(memberPeriodStatus(p, p.eligible[0]!, [], today, 5).status).toBe('due');
    expect(memberPeriodStatus(p, p.eligible[0]!, [], addDays(start, 2), 2).status).toBe('due');
  });

  it('un paiement partiel en retard reste compté en retard pour le reste dû', async () => {
    const { id, periods } = await make({ n: 3, start: addDays(today, -10) });
    const p = periods[0]!;
    const m = p.eligible[1]!;
    await recordContribution({ tontineId: id, membershipId: m, periodId: p.id, amount: 4_000, date: today, method: 'wave' });
    const totals = tontineTotals(await sortedPeriods(id), await allOps(), today, 0);
    const st = memberPeriodStatus(p, m, await allOps(), today, 0);
    expect(st).toMatchObject({ status: 'partial', isLate: true, remaining: 6_000 });
    expect(totals.lateCount).toBe(3);
    expect(totals.lateAmount).toBe(26_000);
    expect(totals.remainingToDate).toBe(26_000);
  });

  it('un versement « à vérifier » n’est compté qu’après vérification', async () => {
    const { id, periods } = await make({ n: 3 });
    const p = periods[0]!;
    const [op] = await recordContribution({ tontineId: id, membershipId: p.eligible[0]!, periodId: p.id, amount: 10_000, date: today, method: 'orange_money', toVerify: true });
    expect(computeBalance(await allOps())).toMatchObject({ contributions: 0, pendingVerification: 10_000, balance: 0 });
    await verifyOperation(op!.id);
    expect(computeBalance(await allOps())).toMatchObject({ contributions: 10_000, pendingVerification: 0, balance: 10_000 });
  });

  it('la répartition en avance ne remplit pas un tour déjà couvert par un versement à vérifier', async () => {
    const { id, periods } = await make({ n: 3 });
    const m = periods[0]!.eligible[0]!;
    await recordContribution({ tontineId: id, membershipId: m, periodId: periods[1]!.id, amount: 10_000, date: today, method: 'wave', toVerify: true });
    const created = await recordContribution({ tontineId: id, membershipId: m, periodId: periods[0]!.id, amount: 20_000, date: today, method: 'cash', spread: true });
    expect(created.map((o) => [o.periodId, o.amount])).toEqual([[periods[0]!.id, 10_000], [periods[2]!.id, 10_000]]);
  });

  it('un excédent au-delà du cycle reste affecté au dernier tour (rien ne se perd)', async () => {
    const { id, periods } = await make({ n: 2 });
    const m = periods[0]!.eligible[0]!;
    const created = await recordContribution({ tontineId: id, membershipId: m, periodId: periods[0]!.id, amount: 25_000, date: today, method: 'cash', spread: true });
    expect(created.reduce((a, o) => a + o.amount, 0)).toBe(25_000);
    expect(created.at(-1)).toMatchObject({ periodId: periods[1]!.id, amount: 15_000 });
  });
});

describe('dispenses, distributions, soldes', () => {
  it('une dispense réduit l’attendu et le montant prévu de la distribution', async () => {
    const { id, periods } = await make({ n: 4 });
    const p = periods[0]!;
    await setExemption(p.id, p.eligible[2]!, 'Deuil');
    const fresh = (await sortedPeriods(id))[0]!;
    const s = summarizePeriod(fresh, [], today, 0);
    expect(s.expected).toBe(30_000);
    expect(s.payingCount).toBe(3);
    await expect(setExemption(p.id, p.eligible[2]!, '   ')).rejects.toThrow(DomainError);
  });

  it('garde le montant prévu et le montant remis, et calcule le solde comptable', async () => {
    const { id, periods } = await make({ n: 3 });
    const p = periods[0]!;
    for (const m of p.eligible) await recordContribution({ tontineId: id, membershipId: m, periodId: p.id, amount: 10_000, date: today, method: 'cash' });
    const payoutId = await recordPayout({ tontineId: id, periodId: p.id, membershipId: p.beneficiaryId, amount: 29_500, date: today, method: 'wave', note: 'Frais Wave déduits' });
    const payout = await db.operations.get(payoutId);
    expect(payout).toMatchObject({ plannedAmount: 30_000, amount: 29_500 });
    expect(computeBalance(await allOps()).balance).toBe(500);
  });

  it('annuler une distribution remet le tour à distribuer et rétablit le solde', async () => {
    const { id, periods } = await make({ n: 3 });
    const p = periods[0]!;
    const payoutId = await recordPayout({ tontineId: id, periodId: p.id, membershipId: p.beneficiaryId, amount: 30_000, date: today, method: 'cash' });
    expect(computeBalance(await allOps()).balance).toBe(-30_000);
    await voidOperation(payoutId, 'Erreur de tour');
    expect(computeBalance(await allOps()).balance).toBe(0);
    // Le tour peut de nouveau recevoir une distribution.
    await expect(recordPayout({ tontineId: id, periodId: p.id, membershipId: p.beneficiaryId, amount: 30_000, date: today, method: 'cash' })).resolves.toBeTypeOf('string');
  });

  it('épargne : retraits refusés si non autorisés, ajustements signés et motivés', async () => {
    const closed = await make({ n: 3, type: 'savings' });
    await expect(recordWithdrawal({ tontineId: closed.id, amount: 1_000, date: today, method: 'cash' })).rejects.toThrow(DomainError);
    await resetAll();
    const { id, periods } = await make({ n: 3, type: 'savings', allowWithdrawals: true });
    const p = periods[0]!;
    for (const m of p.eligible) await recordContribution({ tontineId: id, membershipId: m, periodId: p.id, amount: 10_000, date: today, method: 'cash' });
    await recordWithdrawal({ tontineId: id, membershipId: p.eligible[0], amount: 7_000, date: today, method: 'cash' });
    await recordAdjustment(id, -250, today, 'Frais de retrait');
    await expect(recordAdjustment(id, 500, today, '  ')).rejects.toThrow(DomainError);
    expect(computeBalance(await allOps())).toMatchObject({ contributions: 30_000, withdrawals: 7_000, adjustments: -250, balance: 22_750 });
  });

  it('une rectification de montant ne double jamais la somme comptée', async () => {
    const { id, periods } = await make({ n: 3 });
    const p = periods[0]!;
    const [op] = await recordContribution({ tontineId: id, membershipId: p.eligible[0]!, periodId: p.id, amount: 10_000, date: today, method: 'cash' });
    const id2 = await correctOperation(op!.id, { amount: 8_000 }, 'Montant réel');
    await correctOperation(id2, { amount: 9_000 }, 'Recompté');
    expect(computeBalance(await allOps()).contributions).toBe(9_000);
    await expect(correctOperation(op!.id, { amount: 1 }, 'x')).rejects.toThrow(DomainError);
  });
});

describe('changements de membres et de règles', () => {
  it('un nouveau tour s’ajoute après la dernière échéance réelle, même après un décalage', async () => {
    const { id } = await make({ n: 3, start: addMonths(today, -2) });
    await pauseTontine(id);
    const shifted = await resumeTontine(id, true);
    expect(shifted).toBeGreaterThan(0);
    await addMember(id, { fullName: 'Nouvelle' });
    const ps = await sortedPeriods(id);
    for (let i = 1; i < ps.length; i++) expect(compareISO(ps[i - 1]!.dueDate, ps[i]!.dueDate)).toBeLessThan(0);
    expect(ps.at(-1)!.dueDate).toBe(nextDueDate(ps.at(-2)!.dueDate, 'monthly', addMonths(today, -2)));
  });

  it('la reprise garde le calendrier dans l’ordre malgré un paiement en avance', async () => {
    const { id, periods } = await make({ n: 4, start: addMonths(today, -2) });
    const m = periods[0]!.eligible[0]!;
    // Paiement en avance sur le dernier tour, puis pause.
    await recordContribution({ tontineId: id, membershipId: m, periodId: periods[3]!.id, amount: 10_000, date: today, method: 'cash' });
    const shifts = shiftOpenPeriods(periods, await allOps(), (await db.tontines.get(id))!.rules, today);
    expect(shifts.map((s) => s.periodId)).toContain(periods[3]!.id);
    await pauseTontine(id);
    await resumeTontine(id, true);
    const ps = await sortedPeriods(id);
    for (let i = 1; i < ps.length; i++) expect(compareISO(ps[i - 1]!.dueDate, ps[i]!.dueDate)).toBeLessThan(0);
    expect(compareISO(ps[0]!.dueDate, today)).toBeGreaterThanOrEqual(0);
  });

  it('un tour déjà distribué ne bouge pas à la reprise', async () => {
    const { id, periods } = await make({ n: 3, start: addMonths(today, -1) });
    const p1 = periods[1]!;
    await recordPayout({ tontineId: id, periodId: p1.id, membershipId: p1.beneficiaryId, amount: 30_000, date: today, method: 'cash' });
    await pauseTontine(id);
    await resumeTontine(id, true);
    expect((await db.periods.get(p1.id))!.dueDate).toBe(p1.dueDate);
  });

  it('un membre ajouté en cours de cycle n’est pas appelé pour les tours passés', async () => {
    const { id } = await make({ n: 3, start: addMonths(today, -1) });
    const ms = await addMember(id, { fullName: 'Tardive' });
    const ps = await sortedPeriods(id);
    expect(ps[0]!.eligible).not.toContain(ms);
    expect(ps[1]!.eligible).toContain(ms);
    expect(summarizePeriod(ps[1]!, [], today, 0).expected).toBe(40_000);
    await expect(addMember(id, { personId: (await db.memberships.get(ms))!.personId, fullName: '' })).rejects.toThrow(DomainError);
  });

  it('désactiver un bénéficiaire garde son tour, qui peut ensuite être retiré avec motif', async () => {
    const { id, periods } = await make({ n: 3 });
    const last = periods[2]!;
    await setMembershipStatus(last.beneficiaryId!, 'inactive', 'Départ');
    const ps = await sortedPeriods(id);
    expect(ps[2]!.beneficiaryId).toBe(last.beneficiaryId);
    expect(ps[2]!.eligible).not.toContain(last.beneficiaryId);
    await expect(removeOpenPeriod(last.id, '')).rejects.toThrow(DomainError);
    await removeOpenPeriod(last.id, 'Départ du membre');
    expect(await sortedPeriods(id)).toHaveLength(2);
  });

  it('un tour qui contient une opération ne peut pas être retiré', async () => {
    const { id, periods } = await make({ n: 3 });
    const p = periods[0]!;
    await recordContribution({ tontineId: id, membershipId: p.eligible[0]!, periodId: p.id, amount: 1_000, date: today, method: 'cash' });
    await expect(removeOpenPeriod(p.id, 'Test')).rejects.toThrow(DomainError);
  });

  it('un changement de règles versionne sans toucher aux tours déjà commencés', async () => {
    const { id, periods } = await make({ n: 4 });
    await recordContribution({ tontineId: id, membershipId: periods[2]!.eligible[0]!, periodId: periods[2]!.id, amount: 10_000, date: today, method: 'cash' });
    const n = await changeRules(id, { amount: 12_500, graceDays: 3 }, 'AG de janvier', 1);
    expect(n).toBe(2); // tours 2 et 4 ; le tour 3 a déjà une opération
    const ps = await sortedPeriods(id);
    expect(ps.map((p) => p.expectedPerMember)).toEqual([10_000, 12_500, 10_000, 12_500]);
    const t = (await db.tontines.get(id))!;
    expect(t.rules).toMatchObject({ version: 2, effectiveFromPeriod: 1, amount: 12_500, graceDays: 3 });
    expect(t.ruleHistory.map((r) => r.amount)).toEqual([10_000, 12_500]);
    await expect(changeRules(id, { amount: 0 }, 'x')).rejects.toThrow(DomainError);
  });

  it('une tontine clôturée refuse les nouvelles cotisations', async () => {
    const { id, periods } = await make({ n: 3 });
    const { closeTontine } = await import('./repo');
    await closeTontine(id, 'Fin du cycle');
    await expect(recordContribution({ tontineId: id, membershipId: periods[0]!.eligible[0]!, periodId: periods[0]!.id, amount: 1_000, date: today, method: 'cash' })).rejects.toThrow(DomainError);
  });
});

describe('sauvegarde : fichiers abîmés refusés', () => {
  it('refuse un fichier dont un champ financier a été altéré', async () => {
    const { id, periods } = await make({ n: 3 });
    await recordContribution({ tontineId: id, membershipId: periods[0]!.eligible[0]!, periodId: periods[0]!.id, amount: 10_000, date: today, method: 'cash' });
    const good = await createBackup();
    expect(checkBackup(JSON.stringify(good)).ok).toBe(true);

    const mutate = (fn: (b: typeof good) => void) => {
      const b = structuredClone(good);
      fn(b);
      return checkBackup(JSON.stringify(b));
    };
    expect(mutate((b) => { b.data.operations[0]!.status = 'paid' as never; }).ok).toBe(false);
    expect(mutate((b) => { b.data.operations[0]!.amount = -5; }).ok).toBe(false);
    expect(mutate((b) => { b.data.operations[0]!.periodId = 'inconnu'; }).ok).toBe(false);
    expect(mutate((b) => { b.data.periods[0]!.eligible = 'x' as never; }).ok).toBe(false);
    expect(mutate((b) => { b.data.periods[0]!.dueDate = '2026-02-30'; }).ok).toBe(false);
    expect(mutate((b) => { b.data.tontines[0]!.rules.amount = 10.5; }).ok).toBe(false);
    expect(mutate((b) => { b.data.operations.push({ ...b.data.operations[0]!, id: 'dup' }); }).ok).toBe(false);

    // Un fichier refusé ne touche à rien.
    await restoreBackup(checkBackup(JSON.stringify(good)).backup!);
    expect(computeBalance(await allOps()).contributions).toBe(10_000);
  });
});

describe('rapprochement des totaux', () => {
  it('reçu = (attendu à date − reste) + excédents + versé en avance', async () => {
    const { id, periods } = await make({ n: 4, start: addMonths(today, -1) });
    const [p0, p1, p2] = periods;
    await recordContribution({ tontineId: id, membershipId: p0!.eligible[0]!, periodId: p0!.id, amount: 13_000, date: today, method: 'cash' });
    await recordContribution({ tontineId: id, membershipId: p1!.eligible[1]!, periodId: p1!.id, amount: 6_000, date: today, method: 'cash' });
    await recordContribution({ tontineId: id, membershipId: p2!.eligible[2]!, periodId: p2!.id, amount: 10_000, date: today, method: 'wave' });
    const ops = await allOps();
    const ps = await sortedPeriods(id);
    const tt = tontineTotals(ps, ops, today, 0);
    expect(tt.surplusToDate).toBe(3_000);
    expect(tt.paidAhead).toBe(compareISO(p1!.dueDate, today) > 0 ? 16_000 : 10_000);
    expect(tt.expectedToDate - tt.remainingToDate + tt.surplusToDate + tt.paidAhead).toBe(computeBalance(ops).contributions);
  });
});

describe('cohérence du jeu de démonstration', () => {
  it('chaque tontine de démonstration se rapproche au franc près', async () => {
    const { loadDemo } = await import('./demo');
    await loadDemo();
    for (const t of await db.tontines.toArray()) {
      const ps = await sortedPeriods(t.id);
      const ops = await db.operations.where('tontineId').equals(t.id).toArray();
      const tt = tontineTotals(ps, ops, today, t.rules.graceDays);
      const b = computeBalance(ops);
      expect(tt.expectedToDate - tt.remainingToDate + tt.surplusToDate + tt.paidAhead, t.name).toBe(b.contributions);
      expect(b.balance, t.name).toBe(b.contributions - b.payouts - b.withdrawals + b.adjustments);
      // Aucune distribution n'est enregistrée deux fois pour un même tour.
      const payoutPeriods = ops.filter((o) => o.type === 'payout' && o.status !== 'voided').map((o) => o.periodId);
      expect(new Set(payoutPeriods).size, t.name).toBe(payoutPeriods.length);
    }
  });
});
