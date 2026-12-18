/**
 * Données de démonstration — entièrement fictives et toujours marquées comme telles
 * (bandeau permanent dans l'application). Les dates sont calculées par rapport à aujourd'hui.
 */
import { db } from './db';
import { createTontine, resetAll, setSetting, uid } from './repo';
import { addDays, addMonths, compareISO, todayISO } from '@/domain/dates';
import { expectedForPeriod } from '@/domain/ledger';
import type { ActivityEntry, ISODate, Operation, PaymentMethod, Period } from '@/domain/types';

const NAMES = [
  'Awa Ndiaye', 'Fatou Diop', 'Moussa Sarr', 'Aminata Fall', 'Ousmane Ba', 'Mariama Sow', 'Ibrahima Gueye',
  'Khady Faye', 'Cheikh Mbaye', 'Ndèye Diouf', 'Abdoulaye Cissé', 'Coumba Thiam', 'Mamadou Kane', 'Seynabou Ndour',
  'Pape Seck', 'Astou Diallo', 'Modou Niang', 'Rokhaya Sy', 'Babacar Diagne', 'Adja Touré', 'Aïssatou Camara',
  'Lamine Diatta', 'Bineta Sène', 'Saliou Thiaw',
];

const METHODS: PaymentMethod[] = ['wave', 'orange_money', 'cash', 'wave', 'cash', 'bank_transfer'];

function monthlyStart(today: ISODate, day: number, monthsAgo: number): ISODate {
  const base = `${today.slice(0, 7)}-${String(day).padStart(2, '0')}`;
  return addMonths(base, -monthsAgo, day);
}

interface OpSeed {
  tontineId: string;
  period: Period;
  membershipId: string;
  amount: number;
  date: ISODate;
  type?: Operation['type'];
  status?: Operation['status'];
  method?: PaymentMethod;
}

function makeOp(s: OpSeed, n: number): { op: Operation; act: ActivityEntry } {
  const at = `${s.date}T${String(8 + (n % 10)).padStart(2, '0')}:${String((n * 7) % 60).padStart(2, '0')}:00.000Z`;
  const op: Operation = {
    id: uid(),
    tontineId: s.tontineId,
    periodId: s.period.id,
    membershipId: s.membershipId,
    type: s.type ?? 'contribution',
    amount: s.amount,
    plannedAmount: s.type === 'payout' ? expectedForPeriod(s.period) : undefined,
    date: s.date,
    method: s.method ?? METHODS[n % METHODS.length],
    status: s.status ?? 'confirmed',
    createdAt: at,
    createdBy: 'Organisateur',
    clientRequestId: uid(),
    version: 1,
    updatedAt: at,
  };
  return {
    op,
    act: {
      id: uid(), at, actor: 'Organisateur', tontineId: s.tontineId,
      kind: op.type === 'payout' ? 'payout.recorded' : 'contribution.recorded',
      params: { member: '', amount: op.amount, turns: 1, status: op.status },
      after: { membershipId: s.membershipId },
    },
  };
}

async function fillHistory(
  tontineId: string,
  today: ISODate,
  plan: (p: Period, members: string[], isPast: boolean) => { pay: Record<string, number | 'verify'>; payout?: boolean },
) {
  const periods = await db.periods.where('tontineId').equals(tontineId).sortBy('index');
  const ms = await db.memberships.where('tontineId').equals(tontineId).toArray();
  const people = new Map((await db.people.toArray()).map((p) => [p.id, p.fullName]));
  const nameOf = (mid: string) => people.get(ms.find((m) => m.id === mid)?.personId ?? '') ?? '';
  const ops: Operation[] = [];
  const acts: ActivityEntry[] = [];
  let n = 0;
  for (const p of periods) {
    const isPast = compareISO(p.dueDate, today) < 0;
    const { pay, payout } = plan(p, p.eligible, isPast);
    for (const [mid, v] of Object.entries(pay)) {
      const offset = -((n * 3) % 6);
      const date = isPast || compareISO(addDays(p.dueDate, offset), today) <= 0 ? addDays(p.dueDate, offset) : today;
      const r = makeOp({
        tontineId, period: p, membershipId: mid,
        amount: v === 'verify' ? p.expectedPerMember : v,
        status: v === 'verify' ? 'to_verify' : 'confirmed',
        date: compareISO(date, today) > 0 ? today : date,
      }, n++);
      r.act.params.member = nameOf(mid);
      ops.push(r.op);
      acts.push(r.act);
    }
    if (payout && p.beneficiaryId) {
      const total = ops.filter((o) => o.periodId === p.id && o.status === 'confirmed').reduce((a, o) => a + o.amount, 0);
      const date = compareISO(addDays(p.dueDate, 1), today) <= 0 ? addDays(p.dueDate, 1) : today;
      const r = makeOp({ tontineId, period: p, membershipId: p.beneficiaryId, amount: total, date, type: 'payout', method: 'cash' }, n++);
      r.act.params.member = nameOf(p.beneficiaryId);
      ops.push(r.op);
      acts.push(r.act);
    }
  }
  await db.operations.bulkAdd(ops);
  await db.activity.bulkAdd(acts);
}

const all = (members: string[], amount: number) => Object.fromEntries(members.map((m) => [m, amount]));

/** Charge la démonstration dans une seule transaction (rapide, et tout ou rien). */
export async function loadDemo(): Promise<void> {
  await db.transaction('rw', [db.tontines, db.people, db.memberships, db.periods, db.operations, db.activity, db.outbox, db.settings], seed);
}

async function seed(): Promise<void> {
  await resetAll();
  const today = todayISO();
  const created = (monthsAgo: number) => new Date(Date.parse(`${addMonths(today, -monthsAgo)}T09:00:00Z`)).toISOString();

  // 1. Tontine familiale : 10 membres, 10 000 FCFA, le 15, cycle de 10 tours, 7 tours distribués.
  const famStart = monthlyStart(today, 15, 7);
  const fam = await createTontine({
    name: 'Tontine de la famille Diop',
    description: 'Entre cousins et cousines, chaque 15 du mois.',
    type: 'rotating',
    rules: { amount: 10_000, frequency: 'monthly', startDate: famStart, periodsCount: 10, hasRotation: true, graceDays: 2, allowWithdrawals: false, penalty: { enabled: false, amount: 0 }, orderLocked: false },
    // Aucun numéro de téléphone dans la démo : un numéro « inventé » au format sénégalais pourrait appartenir à quelqu'un.
    members: NAMES.slice(0, 10).map((fullName) => ({ fullName })),
    isDemo: true,
    createdAt: created(8),
  });
  await fillHistory(fam, today, (p, members, isPast) => {
    const cur = compareISO(p.dueDate, addDays(today, -28)) > 0;
    if (isPast && !cur) return { pay: all(members, p.expectedPerMember), payout: true };
    if (isPast) {
      // Tour récent : 7 payés, 1 partiel, 1 à vérifier, 1 en retard ; distribution prévue, pas encore faite.
      const pay: Record<string, number | 'verify'> = all(members.slice(0, 7), p.expectedPerMember);
      pay[members[7]!] = 5_000;
      pay[members[8]!] = 'verify';
      return { pay, payout: false };
    }
    if (compareISO(p.dueDate, addMonths(today, 1)) <= 0) return { pay: all(members.slice(0, 3), p.expectedPerMember) };
    return { pay: {} };
  });

  // 2. Collègues : 8 membres, 20 000 FCFA, le 5.
  const colStart = monthlyStart(today, 5, 3);
  const col = await createTontine({
    name: 'Collègues du bureau',
    description: 'Tontine mensuelle de l’équipe, versements le 5.',
    type: 'rotating',
    rules: { amount: 20_000, frequency: 'monthly', startDate: colStart, periodsCount: 8, hasRotation: true, graceDays: 3, allowWithdrawals: false, penalty: { enabled: false, amount: 0 }, orderLocked: false },
    members: NAMES.slice(10, 18).map((fullName) => ({ fullName })),
    drawSeed: 2027,
    isDemo: true,
    createdAt: created(4),
  });
  await fillHistory(col, today, (p, members, isPast) => {
    const recent = compareISO(p.dueDate, addDays(today, -31)) > 0;
    if (isPast && !recent) return { pay: all(members, p.expectedPerMember), payout: true };
    if (isPast) {
      const pay: Record<string, number | 'verify'> = all(members.slice(0, 5), p.expectedPerMember);
      pay[members[5]!] = 10_000;
      return { pay, payout: false };
    }
    return { pay: {} };
  });

  // 3. Épargne collective hebdomadaire avec objectif.
  const savStart = addDays(today, -7 * 9);
  const sav = await createTontine({
    name: 'Épargne Tabaski',
    description: 'On met de côté chaque semaine pour la fête.',
    type: 'savings',
    rules: { amount: 5_000, frequency: 'weekly', startDate: savStart, periodsCount: 20, hasRotation: false, graceDays: 1, goal: 600_000, allowWithdrawals: true, penalty: { enabled: false, amount: 0 }, orderLocked: false },
    members: NAMES.slice(18, 24).map((fullName) => ({ fullName })),
    isDemo: true,
    createdAt: created(3),
  });
  await fillHistory(sav, today, (p, members, isPast) => {
    if (!isPast) return { pay: {} };
    const pay = all(members, p.expectedPerMember);
    if (p.index % 3 === 2) delete pay[members[p.index % members.length]!];
    return { pay };
  });

  // 4. Tontine terminée.
  const doneStart = monthlyStart(today, 10, 14);
  const byName = new Map((await db.people.toArray()).map((p) => [p.fullName, p.id]));
  const done = await createTontine({
    name: 'Commerçantes du marché HLM',
    description: 'Cycle terminé — toutes les distributions ont été faites.',
    type: 'rotating',
    rules: { amount: 25_000, frequency: 'monthly', startDate: doneStart, periodsCount: 6, hasRotation: true, graceDays: 0, allowWithdrawals: false, penalty: { enabled: false, amount: 0 }, orderLocked: true },
    members: [NAMES[1]!, NAMES[3]!, NAMES[5]!, NAMES[13]!, NAMES[15]!, NAMES[20]!].map((fullName) => ({ fullName, personId: byName.get(fullName) })),
    isDemo: true,
    createdAt: created(15),
  });
  await fillHistory(done, today, (p, members) => ({ pay: all(members, p.expectedPerMember), payout: true }));
  const t = await db.tontines.get(done);
  if (t) await db.tontines.put({ ...t, status: 'closed', closedAt: new Date(Date.parse(`${addMonths(doneStart, 6)}T10:00:00Z`)).toISOString() });

  await db.outbox.clear();
  await setSetting('demo', true);
  await setSetting('onboarded', true);
}
