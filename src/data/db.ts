import Dexie, { type EntityTable } from 'dexie';
import type { ActivityEntry, Membership, Operation, OutboxEntry, Period, Person, Tontine } from '@/domain/types';

export interface SettingRow {
  key: string;
  value: unknown;
}

export class MbooloDB extends Dexie {
  tontines!: EntityTable<Tontine, 'id'>;
  people!: EntityTable<Person, 'id'>;
  memberships!: EntityTable<Membership, 'id'>;
  periods!: EntityTable<Period, 'id'>;
  operations!: EntityTable<Operation, 'id'>;
  activity!: EntityTable<ActivityEntry, 'id'>;
  outbox!: EntityTable<OutboxEntry, 'id'>;
  settings!: EntityTable<SettingRow, 'key'>;

  constructor(name = 'mboolo') {
    super(name);
    this.version(1).stores({
      tontines: 'id, status, updatedAt',
      people: 'id, fullName',
      memberships: 'id, tontineId, personId, [tontineId+personId]',
      periods: 'id, tontineId, [tontineId+index], dueDate',
      operations: 'id, tontineId, periodId, membershipId, date, createdAt, &clientRequestId',
      activity: 'id, at, tontineId',
      outbox: '++id, table, recordId',
      settings: 'key',
    });
  }
}

export const db = new MbooloDB();

/** Tables synchronisables (dans l'ordre des dépendances). */
export const SYNC_TABLES = ['tontines', 'people', 'memberships', 'periods', 'operations', 'activity'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];
