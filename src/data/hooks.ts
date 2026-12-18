import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import type { ID, Membership, Operation, Period, Person, Tontine } from '@/domain/types';

export interface MemberView extends Membership {
  person: Person;
}

export interface TontineBundle {
  tontine: Tontine;
  members: MemberView[];
  periods: Period[];
  ops: Operation[];
}

async function loadBundle(t: Tontine, people: Map<ID, Person>): Promise<TontineBundle> {
  const [ms, periods, ops] = await Promise.all([
    db.memberships.where('tontineId').equals(t.id).toArray(),
    db.periods.where('tontineId').equals(t.id).sortBy('index'),
    db.operations.where('tontineId').equals(t.id).toArray(),
  ]);
  const members = ms
    .map((m) => ({ ...m, person: people.get(m.personId)! }))
    .filter((m) => m.person)
    .sort((a, b) => a.person.fullName.localeCompare(b.person.fullName, 'fr'));
  return { tontine: t, members, periods, ops };
}

async function peopleMap(): Promise<Map<ID, Person>> {
  return new Map((await db.people.toArray()).map((p) => [p.id, p]));
}

/** Toutes les tontines avec leurs données (volume local raisonnable : quelques milliers d'opérations). */
export function useAllBundles(): TontineBundle[] | undefined {
  return useLiveQuery(async () => {
    const [tontines, people] = await Promise.all([db.tontines.toArray(), peopleMap()]);
    const bundles = await Promise.all(tontines.map((t) => loadBundle(t, people)));
    return bundles.sort((a, b) => a.tontine.name.localeCompare(b.tontine.name, 'fr'));
  });
}

export function useBundle(id: ID | undefined): TontineBundle | null | undefined {
  return useLiveQuery(async () => {
    if (!id) return null;
    const t = await db.tontines.get(id);
    if (!t) return null;
    return loadBundle(t, await peopleMap());
  }, [id]);
}

export function useSetting<T>(key: string, fallback: T): T | undefined {
  return useLiveQuery(async () => {
    const row = await db.settings.get(key);
    return (row?.value as T | undefined) ?? fallback;
  }, [key]);
}

export function useOutboxCount(): number {
  return useLiveQuery(() => db.outbox.count(), [], 0);
}

export function useActivity(tontineId?: ID, limit = 200) {
  return useLiveQuery(async () => {
    const coll = tontineId ? db.activity.where('tontineId').equals(tontineId) : db.activity.toCollection();
    const all = await coll.toArray();
    return all.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, limit);
  }, [tontineId, limit]);
}

export function usePeople() {
  return useLiveQuery(async () => {
    const [people, memberships, tontines] = await Promise.all([db.people.toArray(), db.memberships.toArray(), db.tontines.toArray()]);
    const tmap = new Map(tontines.map((t) => [t.id, t]));
    return people
      .map((p) => ({ person: p, memberships: memberships.filter((m) => m.personId === p.id).map((m) => ({ ...m, tontine: tmap.get(m.tontineId)! })).filter((m) => m.tontine) }))
      .sort((a, b) => a.person.fullName.localeCompare(b.person.fullName, 'fr'));
  });
}
