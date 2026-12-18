/**
 * Accès aux données. Chaque écriture :
 *  1. s'exécute dans une transaction IndexedDB (tout ou rien) ;
 *  2. ajoute une entrée au journal d'activité (qui, quand, avant/après) ;
 *  3. ajoute une entrée à la file de synchronisation (outbox).
 * Les opérations financières ne sont jamais supprimées : elles sont annulées ou rectifiées.
 */
import { db, type SyncTable } from './db';
import { compareISO, dueDateFor, isValidISODate, nextDueDate, todayISO } from '@/domain/dates';
import { allocatePayment, currentPeriod, plannedPayout } from '@/domain/ledger';
import { isValidMoney } from '@/domain/money';
import { applyNewOrder, buildSchedule, drawOrder, reorderablePeriods, shiftOpenPeriods } from '@/domain/schedule';
import type {
  ActivityEntry,
  ActivityKind,
  ID,
  ISODate,
  Membership,
  MembershipStatus,
  Operation,
  PaymentMethod,
  Period,
  Person,
  Tontine,
  TontineRules,
  TontineType,
} from '@/domain/types';

export class DomainError extends Error {}

export const uid = (): ID =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const nowISO = () => new Date().toISOString();

const ALL_TABLES = [db.tontines, db.people, db.memberships, db.periods, db.operations, db.activity, db.outbox, db.settings];

async function actor(): Promise<string> {
  const row = await db.settings.get('profile');
  const name = (row?.value as { name?: string } | undefined)?.name;
  return name?.trim() || 'Organisateur';
}

async function track(table: SyncTable, record: { id: ID; version?: number }, op: 'put' | 'delete' = 'put') {
  await db.outbox.add({ table, recordId: record.id, op, version: record.version ?? 1, createdAt: nowISO() });
}

async function log(
  kind: ActivityKind,
  params: ActivityEntry['params'],
  extra: { tontineId?: ID; before?: unknown; after?: unknown } = {},
) {
  const entry: ActivityEntry = { id: uid(), at: nowISO(), actor: await actor(), kind, params, ...extra };
  await db.activity.add(entry);
  await track('activity', entry);
}

function bump<T extends { version: number; updatedAt: string }>(rec: T, changes: Partial<T>): T {
  return { ...rec, ...changes, version: rec.version + 1, updatedAt: nowISO() };
}

function assertMoney(value: number, label = 'Le montant') {
  if (!isValidMoney(value) || value <= 0) throw new DomainError(`${label} doit être un nombre entier positif.`);
}

function cleanText(s: string | undefined, max = 500): string | undefined {
  const v = s?.trim();
  return v ? v.slice(0, max) : undefined;
}

async function getTontine(id: ID): Promise<Tontine> {
  const t = await db.tontines.get(id);
  if (!t) throw new DomainError('Tontine introuvable.');
  return t;
}

async function personName(membershipId: ID | undefined): Promise<string> {
  if (!membershipId) return '';
  const m = await db.memberships.get(membershipId);
  const p = m ? await db.people.get(m.personId) : undefined;
  return p?.fullName ?? 'Membre';
}

/* ------------------------------------------------------------------ */
/* Tontines                                                            */
/* ------------------------------------------------------------------ */

export interface NewMemberInput {
  fullName: string;
  phone?: string;
  email?: string;
  personId?: ID;
}

export interface CreateTontineInput {
  name: string;
  description?: string;
  type: TontineType;
  rules: Omit<TontineRules, 'version' | 'effectiveFromPeriod' | 'changedAt'>;
  /** Membres dans l'ordre de passage souhaité. */
  members: NewMemberInput[];
  /** Si présent, l'ordre a été tiré au sort avec cette graine. */
  drawSeed?: number;
  /** L'ordre fourni a déjà été tiré au sort avec cette graine (affiché à l'utilisateur) : on le trace. */
  drawnSeed?: number;
  isDemo?: boolean;
  createdAt?: string;
}

export async function createTontine(input: CreateTontineInput): Promise<ID> {
  const name = cleanText(input.name, 80);
  if (!name) throw new DomainError('Donnez un nom à la tontine.');
  assertMoney(input.rules.amount, 'La cotisation');
  if (!isValidISODate(input.rules.startDate)) throw new DomainError('La date de démarrage est invalide.');
  if (input.members.length < 2) throw new DomainError('Ajoutez au moins deux membres.');
  if (input.rules.periodsCount < 1 || input.rules.periodsCount > 520) throw new DomainError('La durée du cycle est invalide.');

  const at = input.createdAt ?? nowISO();
  const tontineId = uid();
  const rules: TontineRules = { ...input.rules, version: 1, effectiveFromPeriod: 0, changedAt: at };

  return db.transaction('rw', ALL_TABLES, async () => {
    // Écritures groupées (bulk) : une seule aller-retour par table, rapide même sur un téléphone modeste.
    const people: Person[] = [];
    const memberships: Membership[] = [];
    for (const m of input.members) {
      let personId = m.personId;
      if (!personId) {
        const fullName = cleanText(m.fullName, 80);
        if (!fullName) throw new DomainError('Chaque membre doit avoir un nom.');
        const person: Person = {
          id: uid(),
          fullName,
          phone: cleanText(m.phone, 30),
          email: cleanText(m.email, 120),
          createdAt: at,
          updatedAt: at,
          version: 1,
          isDemo: !!input.isDemo,
        };
        people.push(person);
        personId = person.id;
      }
      memberships.push({ id: uid(), tontineId, personId, status: 'active', role: 'member', joinedAt: at, version: 1, updatedAt: at });
    }
    let order = memberships.map((m) => m.id);
    if (input.drawSeed !== undefined) order = drawOrder(order, input.drawSeed);

    const tontine: Tontine = {
      id: tontineId,
      name,
      description: cleanText(input.description),
      type: input.type,
      status: 'active',
      currency: 'XOF',
      rules,
      ruleHistory: [rules],
      createdAt: at,
      updatedAt: at,
      version: 1,
      isDemo: !!input.isDemo,
    };
    const periods: Period[] = buildSchedule(rules, order, order).map((d) => ({ ...d, id: uid(), tontineId, exempted: [], version: 1, updatedAt: at }));
    await db.people.bulkAdd(people);
    await db.tontines.add(tontine);
    await db.memberships.bulkAdd(memberships);
    await db.periods.bulkAdd(periods);
    const stamp = nowISO();
    await db.outbox.bulkAdd([
      ...people.map((r) => ({ table: 'people', recordId: r.id, op: 'put' as const, version: 1, createdAt: stamp })),
      { table: 'tontines', recordId: tontine.id, op: 'put' as const, version: 1, createdAt: stamp },
      ...memberships.map((r) => ({ table: 'memberships', recordId: r.id, op: 'put' as const, version: 1, createdAt: stamp })),
      ...periods.map((r) => ({ table: 'periods', recordId: r.id, op: 'put' as const, version: 1, createdAt: stamp })),
    ]);
    await log('tontine.created', { name, members: memberships.length }, { tontineId });
    const seed = input.drawSeed ?? input.drawnSeed;
    if (seed !== undefined) {
      const nameOf = new Map([...people, ...(await db.people.bulkGet(memberships.map((m) => m.personId))).filter((p): p is Person => !!p)].map((p) => [p.id, p.fullName]));
      const names = order.map((id) => nameOf.get(memberships.find((m) => m.id === id)!.personId) ?? '');
      await log('order.drawn', { seed, order: names.join(', ') }, { tontineId, after: order });
    }
    return tontineId;
  });
}

export async function updateTontineInfo(id: ID, changes: { name?: string; description?: string }) {
  await db.transaction('rw', ALL_TABLES, async () => {
    const t = await getTontine(id);
    const name = changes.name !== undefined ? cleanText(changes.name, 80) : t.name;
    if (!name) throw new DomainError('Le nom ne peut pas être vide.');
    const next = bump(t, { name, description: changes.description !== undefined ? cleanText(changes.description) : t.description });
    await db.tontines.put(next);
    await track('tontines', next);
    await log('tontine.updated', { name }, { tontineId: id, before: { name: t.name, description: t.description }, after: { name: next.name, description: next.description } });
  });
}

export type RuleChange = Partial<Pick<TontineRules, 'amount' | 'graceDays' | 'goal' | 'allowWithdrawals' | 'penalty' | 'orderLocked'>>;

/**
 * Crée une nouvelle version des règles. Le nouveau montant ne s'applique qu'aux périodes
 * à partir de `fromIndex` sans aucune opération enregistrée : l'historique reste intact.
 */
export async function changeRules(id: ID, change: RuleChange, reason: string, fromIndex?: number): Promise<number> {
  if (change.amount !== undefined) assertMoney(change.amount, 'La cotisation');
  return db.transaction('rw', ALL_TABLES, async () => {
    const t = await getTontine(id);
    const periods = await db.periods.where('tontineId').equals(id).sortBy('index');
    const ops = await db.operations.where('tontineId').equals(id).toArray();
    const touched = new Set(ops.map((o) => o.periodId));
    const today = todayISO();
    const start = fromIndex ?? (currentPeriod(periods, today)?.index ?? 0);
    const at = nowISO();
    const rules: TontineRules = {
      ...t.rules,
      ...change,
      version: t.rules.version + 1,
      effectiveFromPeriod: start,
      changedAt: at,
      reason: cleanText(reason, 200),
    };
    let updated = 0;
    if (change.amount !== undefined && change.amount !== t.rules.amount) {
      for (const p of periods) {
        if (p.index < start || touched.has(p.id)) continue;
        const np = bump(p, { expectedPerMember: change.amount });
        await db.periods.put(np);
        await track('periods', np);
        updated++;
      }
    }
    const next = bump(t, { rules, ruleHistory: [...t.ruleHistory, rules] });
    await db.tontines.put(next);
    await track('tontines', next);
    await log('tontine.rules_changed', { name: t.name, from: start + 1, reason: rules.reason }, { tontineId: id, before: t.rules, after: rules });
    return updated;
  });
}

export async function pauseTontine(id: ID) {
  await db.transaction('rw', ALL_TABLES, async () => {
    const t = await getTontine(id);
    if (t.status !== 'active') throw new DomainError('Seule une tontine active peut être suspendue.');
    const next = bump(t, { status: 'paused', pausedAt: nowISO() });
    await db.tontines.put(next);
    await track('tontines', next);
    await log('tontine.paused', { name: t.name }, { tontineId: id });
  });
}

/** Reprend une tontine ; si demandé, décale les échéances non commencées après aujourd'hui. */
export async function resumeTontine(id: ID, shiftDates: boolean): Promise<number> {
  return db.transaction('rw', ALL_TABLES, async () => {
    const t = await getTontine(id);
    if (t.status !== 'paused') throw new DomainError("Cette tontine n'est pas suspendue.");
    let shifted = 0;
    if (shiftDates) {
      const periods = await db.periods.where('tontineId').equals(id).toArray();
      const ops = await db.operations.where('tontineId').equals(id).toArray();
      for (const s of shiftOpenPeriods(periods, ops, t.rules, todayISO())) {
        const p = periods.find((x) => x.id === s.periodId)!;
        if (p.dueDate === s.dueDate) continue;
        const np = bump(p, { dueDate: s.dueDate });
        await db.periods.put(np);
        await track('periods', np);
        shifted++;
      }
    }
    const next = bump(t, { status: 'active', pausedAt: undefined });
    await db.tontines.put(next);
    await track('tontines', next);
    await log('tontine.resumed', { name: t.name, shifted }, { tontineId: id });
    return shifted;
  });
}

export async function closeTontine(id: ID, reason?: string) {
  await db.transaction('rw', ALL_TABLES, async () => {
    const t = await getTontine(id);
    if (t.status === 'closed') return;
    const next = bump(t, { status: 'closed', closedAt: nowISO() });
    await db.tontines.put(next);
    await track('tontines', next);
    await log('tontine.closed', { name: t.name, reason: cleanText(reason, 200) }, { tontineId: id });
  });
}

/** Réouvre une tontine clôturée par erreur (tracé). */
export async function reopenTontine(id: ID) {
  await db.transaction('rw', ALL_TABLES, async () => {
    const t = await getTontine(id);
    if (t.status !== 'closed') return;
    const next = bump(t, { status: 'active', closedAt: undefined });
    await db.tontines.put(next);
    await track('tontines', next);
    await log('tontine.resumed', { name: t.name, shifted: 0 }, { tontineId: id });
  });
}

/* ------------------------------------------------------------------ */
/* Membres                                                             */
/* ------------------------------------------------------------------ */

/**
 * Ajoute un membre à partir de la période en cours. Les périodes passées ne changent pas.
 * Pour une tontine tournante, un tour supplémentaire est ajouté en fin de cycle pour ce membre.
 */
export async function addMember(tontineId: ID, input: NewMemberInput): Promise<ID> {
  return db.transaction('rw', ALL_TABLES, async () => {
    const t = await getTontine(tontineId);
    if (t.status === 'closed') throw new DomainError('Cette tontine est clôturée.');
    const at = nowISO();
    let personId = input.personId;
    if (personId) {
      const exists = await db.memberships.where({ tontineId, personId }).first();
      if (exists) throw new DomainError('Cette personne fait déjà partie de la tontine.');
    } else {
      const fullName = cleanText(input.fullName, 80);
      if (!fullName) throw new DomainError('Indiquez le nom du membre.');
      const person: Person = {
        id: uid(), fullName, phone: cleanText(input.phone, 30), email: cleanText(input.email, 120),
        createdAt: at, updatedAt: at, version: 1, isDemo: t.isDemo,
      };
      await db.people.add(person);
      await track('people', person);
      personId = person.id;
    }
    const ms: Membership = { id: uid(), tontineId, personId, status: 'active', role: 'member', joinedAt: at, version: 1, updatedAt: at };
    await db.memberships.add(ms);
    await track('memberships', ms);

    const periods = await db.periods.where('tontineId').equals(tontineId).sortBy('index');
    const today = todayISO();
    for (const p of periods) {
      if (compareISO(p.dueDate, today) < 0) continue;
      const np = bump(p, { eligible: [...p.eligible, ms.id] });
      await db.periods.put(np);
      await track('periods', np);
    }
    let addedTurn: number | undefined;
    if (t.rules.hasRotation) {
      const last = periods[periods.length - 1];
      const index = (last?.index ?? -1) + 1;
      const allActive = (await db.memberships.where('tontineId').equals(tontineId).toArray()).filter((m) => m.status === 'active').map((m) => m.id);
      const p: Period = {
        id: uid(), tontineId, index,
        // Après le dernier tour réel : le calendrier a pu être décalé par une pause.
        dueDate: last ? nextDueDate(last.dueDate, t.rules.frequency, t.rules.startDate) : dueDateFor(t.rules.startDate, t.rules.frequency, index),
        expectedPerMember: t.rules.amount,
        eligible: allActive,
        exempted: [], beneficiaryId: ms.id, version: 1, updatedAt: at,
      };
      await db.periods.add(p);
      await track('periods', p);
      addedTurn = index + 1;
      const next = bump(t, { rules: { ...t.rules, periodsCount: index + 1 } });
      await db.tontines.put(next);
      await track('tontines', next);
    }
    const name = (await db.people.get(personId))?.fullName ?? '';
    await log('member.added', { member: name, turn: addedTurn }, { tontineId });
    return ms.id;
  });
}

export async function updatePerson(id: ID, changes: Partial<Pick<Person, 'fullName' | 'phone' | 'email' | 'notes'>>) {
  await db.transaction('rw', ALL_TABLES, async () => {
    const p = await db.people.get(id);
    if (!p) throw new DomainError('Membre introuvable.');
    const fullName = changes.fullName !== undefined ? cleanText(changes.fullName, 80) : p.fullName;
    if (!fullName) throw new DomainError('Le nom ne peut pas être vide.');
    const next = bump(p, {
      fullName,
      phone: changes.phone !== undefined ? cleanText(changes.phone, 30) : p.phone,
      email: changes.email !== undefined ? cleanText(changes.email, 120) : p.email,
      notes: changes.notes !== undefined ? cleanText(changes.notes, 1000) : p.notes,
    });
    await db.people.put(next);
    await track('people', next);
    await log('member.updated', { member: fullName }, { before: { fullName: p.fullName, phone: p.phone, email: p.email }, after: { fullName: next.fullName, phone: next.phone, email: next.email } });
  });
}

/**
 * Change le statut d'un membre dans une tontine. Un membre désactivé reste dans l'historique ;
 * il est seulement retiré des périodes à venir où il n'a encore rien versé.
 */
export async function setMembershipStatus(membershipId: ID, status: MembershipStatus, reason?: string) {
  await db.transaction('rw', ALL_TABLES, async () => {
    const ms = await db.memberships.get(membershipId);
    if (!ms) throw new DomainError('Membre introuvable.');
    if (ms.status === status) return;
    const today = todayISO();
    const periods = await db.periods.where('tontineId').equals(ms.tontineId).toArray();
    const ops = await db.operations.where('membershipId').equals(membershipId).toArray();
    const paidPeriods = new Set(ops.filter((o) => o.status !== 'voided').map((o) => o.periodId));
    for (const p of periods) {
      if (compareISO(p.dueDate, today) < 0) continue;
      const has = p.eligible.includes(membershipId);
      if (status === 'active' && !has) {
        const np = bump(p, { eligible: [...p.eligible, membershipId] });
        await db.periods.put(np);
        await track('periods', np);
      } else if (status !== 'active' && has && !paidPeriods.has(p.id)) {
        const np = bump(p, { eligible: p.eligible.filter((x) => x !== membershipId) });
        await db.periods.put(np);
        await track('periods', np);
      }
    }
    const next = bump(ms, { status, leftAt: status === 'inactive' ? nowISO() : undefined });
    await db.memberships.put(next);
    await track('memberships', next);
    const kind: ActivityKind = status === 'active' ? 'member.reactivated' : status === 'inactive' ? 'member.deactivated' : 'member.suspended';
    await log(kind, { member: await personName(membershipId), reason: cleanText(reason, 200) }, { tontineId: ms.tontineId, before: ms.status, after: status });
  });
}

export async function setExemption(periodId: ID, membershipId: ID, reason: string | null) {
  await db.transaction('rw', ALL_TABLES, async () => {
    const p = await db.periods.get(periodId);
    if (!p) throw new DomainError('Période introuvable.');
    const without = p.exempted.filter((e) => e.membershipId !== membershipId);
    const r = reason === null ? null : cleanText(reason, 200);
    if (reason !== null && !r) throw new DomainError('Indiquez le motif de la dispense.');
    const exempted = r ? [...without, { membershipId, reason: r }] : without;
    const np = bump(p, { exempted });
    await db.periods.put(np);
    await track('periods', np);
    await log(r ? 'exemption.added' : 'exemption.removed', { member: await personName(membershipId), turn: p.index + 1, reason: r ?? undefined }, { tontineId: p.tontineId });
  });
}

/* ------------------------------------------------------------------ */
/* Opérations financières                                              */
/* ------------------------------------------------------------------ */

export interface ContributionInput {
  tontineId: ID;
  membershipId: ID;
  periodId: ID;
  amount: number;
  date: ISODate;
  method: PaymentMethod;
  reference?: string;
  note?: string;
  toVerify?: boolean;
  /** Répartir l'excédent sur les périodes suivantes (paiement en avance). */
  spread?: boolean;
  clientRequestId?: string;
}

/** Enregistre une cotisation. Renvoie les opérations créées. Idempotent via clientRequestId. */
export async function recordContribution(input: ContributionInput): Promise<Operation[]> {
  assertMoney(input.amount);
  if (!isValidISODate(input.date)) throw new DomainError('La date de réception est invalide.');
  const requestId = input.clientRequestId ?? uid();
  return db.transaction('rw', ALL_TABLES, async () => {
    const already = await db.operations.where('clientRequestId').startsWith(requestId).toArray();
    if (already.length) return already;
    const t = await getTontine(input.tontineId);
    if (t.status === 'closed') throw new DomainError('Cette tontine est clôturée.');
    const ms = await db.memberships.get(input.membershipId);
    if (!ms || ms.tontineId !== t.id) throw new DomainError('Ce membre ne fait pas partie de la tontine.');
    const periods = await db.periods.where('tontineId').equals(t.id).toArray();
    const ops = await db.operations.where('tontineId').equals(t.id).toArray();
    const target = periods.find((p) => p.id === input.periodId);
    if (!target) throw new DomainError('Période introuvable.');

    let parts: { periodId: ID; amount: number }[];
    if (input.spread) {
      const r = allocatePayment(input.amount, ms.id, periods, target.id, ops, todayISO(), t.rules.graceDays);
      parts = r.allocations;
      if (r.leftover > 0) {
        if (parts.length === 0) parts = [{ periodId: target.id, amount: input.amount }];
        else parts[parts.length - 1] = { ...parts[parts.length - 1]!, amount: parts[parts.length - 1]!.amount + r.leftover };
      }
    } else {
      parts = [{ periodId: target.id, amount: input.amount }];
    }
    const at = nowISO();
    const by = await actor();
    const created: Operation[] = [];
    for (const [i, part] of parts.entries()) {
      const op: Operation = {
        id: uid(),
        tontineId: t.id,
        periodId: part.periodId,
        membershipId: ms.id,
        type: 'contribution',
        amount: part.amount,
        date: input.date,
        method: input.method,
        reference: cleanText(input.reference, 80),
        note: cleanText(input.note, 300),
        status: input.toVerify ? 'to_verify' : 'confirmed',
        createdAt: at,
        createdBy: by,
        clientRequestId: parts.length > 1 ? `${requestId}:${i}` : requestId,
        version: 1,
        updatedAt: at,
      };
      await db.operations.add(op);
      await track('operations', op);
      created.push(op);
    }
    const name = await personName(ms.id);
    await log('contribution.recorded', {
      member: name,
      amount: input.amount,
      turns: parts.length,
      status: input.toVerify ? 'to_verify' : 'confirmed',
    }, { tontineId: t.id, after: created.map((o) => ({ id: o.id, periodId: o.periodId, amount: o.amount })) });
    return created;
  });
}

export async function verifyOperation(id: ID) {
  await db.transaction('rw', ALL_TABLES, async () => {
    const op = await db.operations.get(id);
    if (!op) throw new DomainError('Opération introuvable.');
    if (op.status !== 'to_verify') return;
    const next = bump(op, { status: 'confirmed' });
    await db.operations.put(next);
    await track('operations', next);
    await log('contribution.verified', { member: await personName(op.membershipId), amount: op.amount }, { tontineId: op.tontineId });
  });
}

/** Annule une opération : elle reste visible, barrée, avec son motif. */
export async function voidOperation(id: ID, reason: string) {
  const r = cleanText(reason, 200);
  if (!r) throw new DomainError("Indiquez le motif de l'annulation.");
  await db.transaction('rw', ALL_TABLES, async () => {
    const op = await db.operations.get(id);
    if (!op) throw new DomainError('Opération introuvable.');
    if (op.status === 'voided') return;
    const next = bump(op, { status: 'voided', voidedAt: nowISO(), voidReason: r });
    await db.operations.put(next);
    await track('operations', next);
    await log('operation.voided', { type: op.type, member: await personName(op.membershipId), amount: op.amount, reason: r }, { tontineId: op.tontineId, before: op.status, after: 'voided' });
  });
}

export type CorrectionInput = Partial<Pick<Operation, 'amount' | 'date' | 'method' | 'reference' | 'note' | 'periodId'>>;

/** Rectifie une opération : l'originale est annulée et liée à une nouvelle opération corrigée. */
export async function correctOperation(id: ID, changes: CorrectionInput, reason: string): Promise<ID> {
  const r = cleanText(reason, 200);
  if (!r) throw new DomainError('Indiquez le motif de la correction.');
  if (changes.amount !== undefined) assertMoney(changes.amount);
  if (changes.date !== undefined && !isValidISODate(changes.date)) throw new DomainError('Date invalide.');
  return db.transaction('rw', ALL_TABLES, async () => {
    const op = await db.operations.get(id);
    if (!op) throw new DomainError('Opération introuvable.');
    if (op.status === 'voided') throw new DomainError('Une opération annulée ne peut pas être corrigée.');
    const at = nowISO();
    const replacement: Operation = {
      ...op,
      ...changes,
      reference: changes.reference !== undefined ? cleanText(changes.reference, 80) : op.reference,
      note: changes.note !== undefined ? cleanText(changes.note, 300) : op.note,
      id: uid(),
      replacesId: op.id,
      replacedById: undefined,
      voidedAt: undefined,
      voidReason: undefined,
      createdAt: at,
      createdBy: await actor(),
      clientRequestId: uid(),
      version: 1,
      updatedAt: at,
    };
    const voided = bump(op, { status: 'voided', voidedAt: at, voidReason: `Rectifiée : ${r}`, replacedById: replacement.id });
    await db.operations.put(voided);
    await db.operations.add(replacement);
    await track('operations', voided);
    await track('operations', replacement);
    await log('operation.corrected', { type: op.type, member: await personName(op.membershipId), from: op.amount, to: replacement.amount, reason: r }, {
      tontineId: op.tontineId,
      before: { amount: op.amount, date: op.date, method: op.method, reference: op.reference, periodId: op.periodId },
      after: { amount: replacement.amount, date: replacement.date, method: replacement.method, reference: replacement.reference, periodId: replacement.periodId },
    });
    return replacement.id;
  });
}

export interface PayoutInput {
  tontineId: ID;
  periodId?: ID;
  membershipId?: ID;
  amount: number;
  date: ISODate;
  method: PaymentMethod;
  reference?: string;
  note?: string;
  clientRequestId?: string;
}

/** Enregistre une distribution. Jamais automatique : c'est toujours une saisie explicite. */
export async function recordPayout(input: PayoutInput): Promise<ID> {
  assertMoney(input.amount);
  if (!isValidISODate(input.date)) throw new DomainError('Date invalide.');
  const requestId = input.clientRequestId ?? uid();
  return db.transaction('rw', ALL_TABLES, async () => {
    const dup = await db.operations.where('clientRequestId').equals(requestId).first();
    if (dup) return dup.id;
    const t = await getTontine(input.tontineId);
    let planned: number | undefined;
    if (input.periodId) {
      const p = await db.periods.get(input.periodId);
      if (!p || p.tontineId !== t.id) throw new DomainError('Tour introuvable.');
      const existing = await db.operations.where('periodId').equals(p.id).filter((o) => o.type === 'payout' && o.status !== 'voided').first();
      if (existing) throw new DomainError('Une distribution est déjà enregistrée pour ce tour. Annulez-la ou corrigez-la.');
      planned = plannedPayout(p);
    }
    const at = nowISO();
    const op: Operation = {
      id: uid(), tontineId: t.id, periodId: input.periodId, membershipId: input.membershipId,
      type: 'payout', amount: input.amount, plannedAmount: planned, date: input.date, method: input.method,
      reference: cleanText(input.reference, 80), note: cleanText(input.note, 300), status: 'confirmed',
      createdAt: at, createdBy: await actor(), clientRequestId: requestId, version: 1, updatedAt: at,
    };
    await db.operations.add(op);
    await track('operations', op);
    await log('payout.recorded', { member: await personName(input.membershipId), amount: input.amount, planned }, { tontineId: t.id });
    return op.id;
  });
}

export async function recordWithdrawal(input: Omit<PayoutInput, 'periodId'>): Promise<ID> {
  assertMoney(input.amount);
  if (!isValidISODate(input.date)) throw new DomainError('Date invalide.');
  return db.transaction('rw', ALL_TABLES, async () => {
    const t = await getTontine(input.tontineId);
    if (!t.rules.allowWithdrawals) throw new DomainError("Les retraits ne sont pas autorisés par les règles de cette tontine.");
    const at = nowISO();
    const op: Operation = {
      id: uid(), tontineId: t.id, membershipId: input.membershipId, type: 'withdrawal', amount: input.amount,
      date: input.date, method: input.method, reference: cleanText(input.reference, 80), note: cleanText(input.note, 300),
      status: 'confirmed', createdAt: at, createdBy: await actor(), clientRequestId: input.clientRequestId ?? uid(), version: 1, updatedAt: at,
    };
    await db.operations.add(op);
    await track('operations', op);
    await log('withdrawal.recorded', { member: await personName(input.membershipId), amount: input.amount }, { tontineId: t.id });
    return op.id;
  });
}

/** Ajustement comptable signé, toujours motivé (ex. frais de transfert, écart de caisse constaté). */
export async function recordAdjustment(tontineId: ID, amount: number, date: ISODate, note: string): Promise<ID> {
  if (!isValidMoney(amount) || amount === 0) throw new DomainError("Le montant de l'ajustement est invalide.");
  const n = cleanText(note, 300);
  if (!n) throw new DomainError("Indiquez le motif de l'ajustement.");
  return db.transaction('rw', ALL_TABLES, async () => {
    const t = await getTontine(tontineId);
    const at = nowISO();
    const op: Operation = {
      id: uid(), tontineId: t.id, type: 'adjustment', amount, date, note: n, status: 'confirmed',
      createdAt: at, createdBy: await actor(), clientRequestId: uid(), version: 1, updatedAt: at,
    };
    await db.operations.add(op);
    await track('operations', op);
    await log('adjustment.recorded', { amount, reason: n }, { tontineId });
    return op.id;
  });
}

/* ------------------------------------------------------------------ */
/* Ordre de passage                                                    */
/* ------------------------------------------------------------------ */

export async function reorderBeneficiaries(tontineId: ID, newOrder: ID[], reason: string, drawSeed?: number) {
  const r = cleanText(reason, 200);
  if (!r) throw new DomainError('Indiquez le motif du changement.');
  await db.transaction('rw', ALL_TABLES, async () => {
    const t = await getTontine(tontineId);
    if (t.rules.orderLocked) throw new DomainError("Les règles de cette tontine interdisent de modifier l'ordre.");
    const periods = await db.periods.where('tontineId').equals(tontineId).toArray();
    const ops = await db.operations.where('tontineId').equals(tontineId).toArray();
    const before = reorderablePeriods(periods, ops).map((p) => p.beneficiaryId);
    const changes = applyNewOrder(periods, ops, newOrder);
    for (const c of changes) {
      const p = periods.find((x) => x.id === c.periodId)!;
      const np = bump(p, { beneficiaryId: c.to });
      await db.periods.put(np);
      await track('periods', np);
    }
    const names = await Promise.all(newOrder.map((id) => personName(id)));
    await log(drawSeed !== undefined ? 'order.drawn' : 'order.changed', { reason: r, seed: drawSeed, order: names.join(', '), changes: changes.length }, { tontineId, before, after: newOrder });
  });
}

/** Retire un tour à venir qui n'a aucune opération (ex. membre parti avant son tour). */
export async function removeOpenPeriod(periodId: ID, reason: string) {
  const r = cleanText(reason, 200);
  if (!r) throw new DomainError('Indiquez le motif.');
  await db.transaction('rw', ALL_TABLES, async () => {
    const p = await db.periods.get(periodId);
    if (!p) throw new DomainError('Tour introuvable.');
    const n = await db.operations.where('periodId').equals(periodId).count();
    if (n > 0) throw new DomainError('Ce tour contient des opérations et ne peut pas être retiré.');
    await db.periods.delete(periodId);
    await track('periods', p, 'delete');
    await log('period.removed', { turn: p.index + 1, member: await personName(p.beneficiaryId), reason: r }, { tontineId: p.tontineId, before: p });
  });
}

/* ------------------------------------------------------------------ */
/* Réglages, sauvegarde, remise à zéro                                 */
/* ------------------------------------------------------------------ */

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key);
  return (row?.value as T | undefined) ?? fallback;
}

export async function setSetting(key: string, value: unknown) {
  await db.settings.put({ key, value });
}

export async function resetAll() {
  await db.transaction('rw', ALL_TABLES, async () => {
    for (const t of ALL_TABLES) {
      if (t === db.settings) continue;
      await t.clear();
    }
    await db.settings.delete('demo');
  });
}

export async function counts() {
  const [tontines, people, operations, activity, outbox] = await Promise.all([
    db.tontines.count(), db.people.count(), db.operations.count(), db.activity.count(), db.outbox.count(),
  ]);
  return { tontines, people, operations, activity, outbox };
}
