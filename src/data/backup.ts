import { db } from './db';
import { uid } from './repo';
import type { ActivityEntry, Membership, Operation, Period, Person, Tontine } from '@/domain/types';

export const BACKUP_FORMAT = 1;

export interface BackupFile {
  app: 'mboolo';
  format: number;
  exportedAt: string;
  data: {
    tontines: Tontine[];
    people: Person[];
    memberships: Membership[];
    periods: Period[];
    operations: Operation[];
    activity: ActivityEntry[];
  };
}

export async function createBackup(): Promise<BackupFile> {
  const [tontines, people, memberships, periods, operations, activity] = await Promise.all([
    db.tontines.toArray(), db.people.toArray(), db.memberships.toArray(),
    db.periods.toArray(), db.operations.toArray(), db.activity.toArray(),
  ]);
  return { app: 'mboolo', format: BACKUP_FORMAT, exportedAt: new Date().toISOString(), data: { tontines, people, memberships, periods, operations, activity } };
}

export interface BackupCheck {
  ok: boolean;
  error?: string;
  backup?: BackupFile;
  summary?: { tontines: number; people: number; operations: number; exportedAt: string };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const hasIds = (arr: unknown): arr is { id: string }[] => Array.isArray(arr) && arr.every((x) => isObj(x) && typeof x.id === 'string');

/** Contrôle une sauvegarde avant toute restauration : format, cohérence des références, montants entiers. */
export function checkBackup(raw: string): BackupCheck {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Ce fichier n'est pas une sauvegarde lisible." };
  }
  if (!isObj(parsed) || parsed.app !== 'mboolo' || !isObj(parsed.data)) return { ok: false, error: "Ce fichier n'est pas une sauvegarde Mboolo." };
  if (typeof parsed.format !== 'number' || parsed.format > BACKUP_FORMAT) return { ok: false, error: 'Cette sauvegarde provient d’une version plus récente de Mboolo.' };
  const d = parsed.data;
  for (const k of ['tontines', 'people', 'memberships', 'periods', 'operations', 'activity']) {
    if (!hasIds(d[k])) return { ok: false, error: `Sauvegarde incomplète (${k}).` };
  }
  const b = parsed as unknown as BackupFile;
  const tIds = new Set(b.data.tontines.map((t) => t.id));
  const pIds = new Set(b.data.people.map((p) => p.id));
  const mIds = new Set(b.data.memberships.map((m) => m.id));
  if (b.data.memberships.some((m) => !tIds.has(m.tontineId) || !pIds.has(m.personId))) return { ok: false, error: 'Sauvegarde incohérente : membre sans tontine.' };
  if (b.data.periods.some((p) => !tIds.has(p.tontineId))) return { ok: false, error: 'Sauvegarde incohérente : période orpheline.' };
  for (const o of b.data.operations) {
    if (!tIds.has(o.tontineId) || (o.membershipId && !mIds.has(o.membershipId))) return { ok: false, error: 'Sauvegarde incohérente : opération orpheline.' };
    if (!Number.isSafeInteger(o.amount)) return { ok: false, error: 'Sauvegarde invalide : montant non entier.' };
  }
  return {
    ok: true,
    backup: b,
    summary: { tontines: b.data.tontines.length, people: b.data.people.length, operations: b.data.operations.length, exportedAt: b.exportedAt },
  };
}

/** Remplace toutes les données locales par la sauvegarde (après contrôle et confirmation). */
export async function restoreBackup(b: BackupFile): Promise<void> {
  await db.transaction('rw', [db.tontines, db.people, db.memberships, db.periods, db.operations, db.activity, db.outbox, db.settings], async () => {
    await Promise.all([db.tontines.clear(), db.people.clear(), db.memberships.clear(), db.periods.clear(), db.operations.clear(), db.activity.clear(), db.outbox.clear()]);
    await db.tontines.bulkAdd(b.data.tontines);
    await db.people.bulkAdd(b.data.people);
    await db.memberships.bulkAdd(b.data.memberships);
    await db.periods.bulkAdd(b.data.periods);
    await db.operations.bulkAdd(b.data.operations);
    await db.activity.bulkAdd(b.data.activity);
    const isDemo = b.data.tontines.length > 0 && b.data.tontines.every((t) => t.isDemo);
    if (isDemo) await db.settings.put({ key: 'demo', value: true });
    else await db.settings.delete('demo');
    await db.activity.add({ id: uid(), at: new Date().toISOString(), actor: 'Organisateur', kind: 'backup.restored', params: { date: b.exportedAt, operations: b.data.operations.length } });
  });
}
