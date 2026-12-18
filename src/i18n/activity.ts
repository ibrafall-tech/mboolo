import { t } from './index';
import { methodLabel, opTypeLabel } from './labels';
import { formatMoney } from '@/domain/money';
import type { ActivityEntry, OperationType, PaymentMethod } from '@/domain/types';

const m = (v: unknown) => formatMoney(Number(v ?? 0));

/** Phrase naturelle décrivant une entrée du journal. */
export function describeActivity(a: ActivityEntry): string {
  const p = a.params;
  switch (a.kind) {
    case 'tontine.created':
      return t('Tontine « {name} » créée avec {n} membres', { name: p.name, n: p.members });
    case 'tontine.updated':
      return t('Informations de « {name} » modifiées', { name: p.name });
    case 'tontine.rules_changed':
      return t('Règles modifiées à partir du tour {n}', { n: p.from }) + (p.reason ? ` — ${p.reason}` : '');
    case 'tontine.paused':
      return t('Tontine « {name} » suspendue', { name: p.name });
    case 'tontine.resumed':
      return t('Tontine « {name} » reprise', { name: p.name }) + (Number(p.shifted) > 0 ? ` · ${t('{n} échéances décalées', { n: p.shifted })}` : '');
    case 'tontine.closed':
      return t('Tontine « {name} » clôturée', { name: p.name });
    case 'member.added':
      return t('{member} a été ajouté·e', { member: p.member }) + (p.turn ? ` · ${t('tour {n}', { n: p.turn })}` : '');
    case 'member.updated':
      return t('Fiche de {member} modifiée', { member: p.member });
    case 'member.deactivated':
      return t('{member} a été désactivé·e', { member: p.member }) + (p.reason ? ` — ${p.reason}` : '');
    case 'member.suspended':
      return t('{member} a été suspendu·e', { member: p.member });
    case 'member.reactivated':
      return t('{member} a été réactivé·e', { member: p.member });
    case 'contribution.recorded':
      return p.status === 'to_verify'
        ? t('{member} a versé {amount} (à vérifier)', { member: p.member, amount: m(p.amount) })
        : t('{member} a versé {amount}', { member: p.member, amount: m(p.amount) }) +
            (Number(p.turns) > 1 ? ` · ${t('réparti sur {n} tours', { n: p.turns })}` : '');
    case 'contribution.verified':
      return t('Versement de {member} vérifié ({amount})', { member: p.member, amount: m(p.amount) });
    case 'payout.recorded':
      return t('Distribution de {amount} à {member}', { amount: m(p.amount), member: p.member || t('un membre') });
    case 'withdrawal.recorded':
      return t('Retrait de {amount}', { amount: m(p.amount) }) + (p.member ? ` · ${p.member}` : '');
    case 'adjustment.recorded':
      return t('Ajustement de {amount} — {reason}', { amount: formatMoney(Number(p.amount), 'XOF', { sign: true }), reason: p.reason });
    case 'operation.voided':
      return t('{type} de {amount} annulée — {reason}', { type: opTypeLabel(p.type as OperationType), amount: m(p.amount), reason: p.reason });
    case 'operation.corrected':
      return t('{type} rectifiée : {from} → {to} — {reason}', { type: opTypeLabel(p.type as OperationType), from: m(p.from), to: m(p.to), reason: p.reason });
    case 'order.changed':
      return t("Ordre de passage modifié — {reason}", { reason: p.reason });
    case 'order.drawn':
      return t('Ordre tiré au sort (graine {seed}) : {order}', { seed: p.seed, order: p.order });
    case 'exemption.added':
      return t('{member} dispensé·e au tour {n} — {reason}', { member: p.member, n: p.turn, reason: p.reason });
    case 'exemption.removed':
      return t('Dispense de {member} retirée (tour {n})', { member: p.member, n: p.turn });
    case 'period.removed':
      return t('Tour {n} retiré — {reason}', { n: p.turn, reason: p.reason });
    case 'backup.restored':
      return t('Sauvegarde restaurée ({n} opérations)', { n: p.operations });
  }
}

export function isFinancial(a: ActivityEntry): boolean {
  return a.kind.startsWith('contribution') || a.kind.startsWith('payout') || a.kind.startsWith('withdrawal') || a.kind.startsWith('adjustment') || a.kind.startsWith('operation');
}

export interface ChangeLine {
  label: string;
  before: string;
  after: string;
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Nom',
  description: 'Description',
  fullName: 'Nom',
  phone: 'Téléphone',
  email: 'E-mail',
  amount: 'Montant',
  date: 'Date',
  method: 'Moyen',
  reference: 'Référence',
  graceDays: 'Tolérance avant retard',
  goal: 'Objectif',
  allowWithdrawals: 'Retraits',
  orderLocked: 'Ordre de passage',
  penalty: 'Pénalité indicative',
  effectiveFromPeriod: 'Appliquée dès le tour',
};

function show(key: string, v: unknown): string {
  if (v === undefined || v === null || v === '') return '—';
  if (key === 'amount' || key === 'goal') return formatMoney(Number(v));
  if (key === 'method') return methodLabel(v as PaymentMethod);
  if (key === 'graceDays') return t('{n} j', { n: Number(v) });
  if (key === 'effectiveFromPeriod') return String(Number(v) + 1);
  if (key === 'allowWithdrawals') return v ? t('Autorisés') : t('Non autorisés');
  if (key === 'orderLocked') return v ? t('Verrouillé') : t('Modifiable');
  if (key === 'penalty') {
    const p = v as { enabled?: boolean; amount?: number };
    return p.enabled ? formatMoney(Number(p.amount ?? 0)) : t('Aucune');
  }
  return String(v);
}

/**
 * Valeurs avant/après d'une entrée du journal, lisibles par une personne (libellés français,
 * montants formatés) : seules les valeurs qui ont réellement changé sont listées.
 */
export function describeChanges(a: ActivityEntry): ChangeLine[] {
  const before = a.before;
  const after = a.after;
  if (typeof before !== 'object' || typeof after !== 'object' || !before || !after) return [];
  const b = before as Record<string, unknown>;
  const n = after as Record<string, unknown>;
  const lines: ChangeLine[] = [];
  for (const key of Object.keys(FIELD_LABELS)) {
    if (!(key in b) && !(key in n)) continue;
    const from = show(key, b[key]);
    const to = show(key, n[key]);
    if (from !== to) lines.push({ label: t(FIELD_LABELS[key]!), before: from, after: to });
  }
  return lines;
}
