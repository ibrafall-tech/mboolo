/**
 * Synchronisation.
 *
 * Mboolo fonctionne d'abord en local (IndexedDB). Chaque écriture ajoute une entrée dans
 * la file `outbox`. Un adaptateur distant (ex. Supabase) videra cette file lorsqu'il sera
 * configuré. Tant qu'aucun adaptateur n'est configuré, rien n'est envoyé et l'interface
 * l'indique clairement : aucune synchronisation n'est simulée.
 *
 * Principes prévus pour l'adaptateur distant :
 *  - identifiants générés côté client (UUID) → upsert idempotent, pas de doublon ;
 *  - opérations financières en ajout seul (append-only) → pas de conflit d'écriture ;
 *  - autres enregistrements : champ `version` ; si la version distante est plus récente,
 *    l'enregistrement est placé en conflit et présenté à l'utilisateur (jamais écrasé en silence).
 */
import { db } from '@/data/db';
import type { OutboxEntry } from '@/domain/types';

export interface SyncAdapter {
  name: string;
  push(entries: OutboxEntry[]): Promise<{ pushed: number[]; conflicts: number[] }>;
}

export type SyncState =
  | { kind: 'local-only' }
  | { kind: 'idle'; lastSyncAt?: string }
  | { kind: 'syncing' }
  | { kind: 'error'; message: string };

export function remoteConfigured(): boolean {
  return Boolean(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
}

/** Aucun adaptateur distant n'est livré dans cette version : voir README, « Synchronisation ». */
export function getAdapter(): SyncAdapter | null {
  return null;
}

export async function syncNow(): Promise<SyncState> {
  const adapter = getAdapter();
  if (!adapter) return { kind: 'local-only' };
  const entries = await db.outbox.orderBy('id').limit(200).toArray();
  if (entries.length === 0) return { kind: 'idle', lastSyncAt: new Date().toISOString() };
  try {
    const { pushed } = await adapter.push(entries);
    await db.outbox.bulkDelete(pushed);
    return { kind: 'idle', lastSyncAt: new Date().toISOString() };
  } catch (e) {
    return { kind: 'error', message: e instanceof Error ? e.message : 'Erreur de synchronisation' };
  }
}

/** Demande au navigateur de ne pas effacer les données locales en cas de manque d'espace. */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
