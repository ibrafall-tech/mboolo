import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from './db';
import {
  addMember,
  changeRules,
  correctOperation,
  createTontine,
  recordContribution,
  recordPayout,
  reorderBeneficiaries,
  resetAll,
  setMembershipStatus,
  voidOperation,
  DomainError,
} from './repo';
import { checkBackup, createBackup, restoreBackup } from './backup';
import { loadDemo } from './demo';
import { addMonths, todayISO } from '@/domain/dates';
import { computeBalance, nextPayoutPeriod, summarizePeriod } from '@/domain/ledger';

async function makeTontine(n = 4) {
  const start = addMonths(todayISO(), 1);
  const id = await createTontine({
    name: 'Test',
    type: 'rotating',
    rules: { amount: 10_000, frequency: 'monthly', startDate: start, periodsCount: n, hasRotation: true, graceDays: 0, allowWithdrawals: false, penalty: { enabled: false, amount: 0 }, orderLocked: false },
    members: Array.from({ length: n }, (_, i) => ({ fullName: `Membre ${i + 1}` })),
  });
  const periods = await db.periods.where('tontineId').equals(id).sortBy('index');
  return { id, periods };
}

beforeEach(async () => {
  await resetAll();
  await db.settings.clear();
});

describe('parcours de bout en bout (données)', () => {
  it('crée une tontine, encaisse, distribue, et garde un historique traçable', async () => {
    const { id, periods } = await makeTontine(4);
    expect(periods).toHaveLength(4);
    const p0 = periods[0]!;
    const [m0, m1] = p0.eligible;

    await recordContribution({ tontineId: id, membershipId: m0!, periodId: p0.id, amount: 10_000, date: todayISO(), method: 'wave' });
    await recordContribution({ tontineId: id, membershipId: m1!, periodId: p0.id, amount: 5_000, date: todayISO(), method: 'cash' });

    let ops = await db.operations.toArray();
    let s = summarizePeriod(p0, ops, todayISO(), 0);
    expect(s.confirmed).toBe(15_000);
    expect(s.remaining).toBe(25_000);

    await recordPayout({ tontineId: id, periodId: p0.id, membershipId: p0.beneficiaryId, amount: 15_000, date: todayISO(), method: 'cash' });
    ops = await db.operations.toArray();
    expect(nextPayoutPeriod(periods, ops)?.id).toBe(periods[1]!.id);
    await expect(recordPayout({ tontineId: id, periodId: p0.id, amount: 1, date: todayISO(), method: 'cash' })).rejects.toThrow(DomainError);

    const kinds = (await db.activity.toArray()).map((a) => a.kind);
    expect(kinds).toContain('tontine.created');
    expect(kinds.filter((k) => k === 'contribution.recorded')).toHaveLength(2);
    expect(kinds).toContain('payout.recorded');
    expect(await db.outbox.count()).toBeGreaterThan(0);
    s = summarizePeriod(p0, ops, todayISO(), 0);
    expect(s.payoutDone).toBe(true);
  });

  it('ignore un doublon envoyé deux fois (même clé de requête)', async () => {
    const { id, periods } = await makeTontine(3);
    const p = periods[0]!;
    const input = { tontineId: id, membershipId: p.eligible[0]!, periodId: p.id, amount: 10_000, date: todayISO(), method: 'cash' as const, clientRequestId: 'req-1' };
    await recordContribution(input);
    await recordContribution(input);
    expect(await db.operations.count()).toBe(1);
  });

  it('répartit un paiement en avance sur plusieurs tours', async () => {
    const { id, periods } = await makeTontine(3);
    const m = periods[0]!.eligible[0]!;
    const created = await recordContribution({ tontineId: id, membershipId: m, periodId: periods[0]!.id, amount: 25_000, date: todayISO(), method: 'wave', spread: true });
    expect(created.map((o) => o.amount)).toEqual([10_000, 10_000, 5_000]);
  });

  it('annulation et rectification conservent la trace', async () => {
    const { id, periods } = await makeTontine(3);
    const p = periods[0]!;
    const [op] = await recordContribution({ tontineId: id, membershipId: p.eligible[0]!, periodId: p.id, amount: 1_000, date: todayISO(), method: 'cash' });
    const newId = await correctOperation(op!.id, { amount: 10_000 }, 'Erreur de saisie');
    const old = await db.operations.get(op!.id);
    const fresh = await db.operations.get(newId);
    expect(old?.status).toBe('voided');
    expect(old?.replacedById).toBe(newId);
    expect(fresh?.replacesId).toBe(op!.id);
    expect(computeBalance(await db.operations.toArray()).contributions).toBe(10_000);

    await voidOperation(newId, 'Doublon');
    expect(computeBalance(await db.operations.toArray()).contributions).toBe(0);
    expect(await db.operations.count()).toBe(2);
    await expect(voidOperation(newId, '  ')).rejects.toThrow();
    const corrected = (await db.activity.toArray()).find((a) => a.kind === 'operation.corrected');
    expect(corrected?.before).toMatchObject({ amount: 1_000 });
    expect(corrected?.after).toMatchObject({ amount: 10_000 });
  });

  it('changer le montant n’affecte pas les périodes déjà commencées', async () => {
    const { id, periods } = await makeTontine(4);
    const p0 = periods[0]!;
    await recordContribution({ tontineId: id, membershipId: p0.eligible[0]!, periodId: p0.id, amount: 10_000, date: todayISO(), method: 'cash' });
    const updated = await changeRules(id, { amount: 15_000 }, 'Décision du groupe', 0);
    expect(updated).toBe(3);
    const after = await db.periods.where('tontineId').equals(id).sortBy('index');
    expect(after.map((p) => p.expectedPerMember)).toEqual([10_000, 15_000, 15_000, 15_000]);
    const t = await db.tontines.get(id);
    expect(t?.ruleHistory).toHaveLength(2);
  });

  it('désactiver un membre le retire des tours à venir mais pas de l’historique', async () => {
    const { id, periods } = await makeTontine(4);
    const m = periods[0]!.eligible[3]!;
    await recordContribution({ tontineId: id, membershipId: m, periodId: periods[0]!.id, amount: 10_000, date: todayISO(), method: 'cash' });
    await setMembershipStatus(m, 'inactive', 'Départ');
    const after = await db.periods.where('tontineId').equals(id).sortBy('index');
    expect(after[0]!.eligible).toContain(m); // il a déjà versé pour ce tour
    expect(after[1]!.eligible).not.toContain(m);
    expect(await db.memberships.get(m)).toMatchObject({ status: 'inactive' });
    await setMembershipStatus(m, 'active');
    const again = await db.periods.where('tontineId').equals(id).sortBy('index');
    expect(again[1]!.eligible).toContain(m);
  });

  it('ajouter un membre ajoute un tour en fin de cycle', async () => {
    const { id } = await makeTontine(3);
    const msId = await addMember(id, { fullName: 'Nouvelle' });
    const periods = await db.periods.where('tontineId').equals(id).sortBy('index');
    expect(periods).toHaveLength(4);
    expect(periods[3]!.beneficiaryId).toBe(msId);
    expect(periods[0]!.eligible).toContain(msId);
  });

  it('modifie l’ordre de passage avec traçabilité', async () => {
    const { id, periods } = await makeTontine(3);
    const order = periods.map((p) => p.beneficiaryId!);
    await reorderBeneficiaries(id, [order[2]!, order[1]!, order[0]!], 'Urgence familiale');
    const after = await db.periods.where('tontineId').equals(id).sortBy('index');
    expect(after[0]!.beneficiaryId).toBe(order[2]);
    const entry = (await db.activity.toArray()).find((a) => a.kind === 'order.changed');
    expect(entry?.params.reason).toBe('Urgence familiale');
  });

  it('sauvegarde puis restauration à l’identique', async () => {
    await makeTontine(3);
    const backup = await createBackup();
    const check = checkBackup(JSON.stringify(backup));
    expect(check.ok).toBe(true);
    await resetAll();
    expect(await db.tontines.count()).toBe(0);
    await restoreBackup(check.backup!);
    expect(await db.tontines.count()).toBe(1);
    expect(await db.periods.count()).toBe(3);
    expect(checkBackup('{"app":"autre"}').ok).toBe(false);
    expect(checkBackup('pas du json').ok).toBe(false);
  });

  it('charge des données de démonstration cohérentes', async () => {
    await loadDemo();
    const tontines = await db.tontines.toArray();
    expect(tontines).toHaveLength(4);
    expect(tontines.every((t) => t.isDemo)).toBe(true);
    expect(tontines.filter((t) => t.status === 'closed')).toHaveLength(1);
    const ops = await db.operations.toArray();
    expect(ops.every((o) => Number.isSafeInteger(o.amount))).toBe(true);
    expect(ops.some((o) => o.status === 'to_verify')).toBe(true);
  });
});
