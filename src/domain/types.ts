/**
 * Modèle métier de Mboolo.
 * Tous les montants sont des entiers exprimés dans la plus petite unité de la devise
 * (1 franc CFA pour XOF). Aucun nombre flottant n'est utilisé pour l'argent.
 */

export type ID = string;
/** Montant entier, en unités de la devise (XOF : franc). */
export type Money = number;
/** Date civile au format AAAA-MM-JJ. */
export type ISODate = string;
/** Horodatage ISO 8601 complet. */
export type ISODateTime = string;

export type TontineType = 'rotating' | 'savings' | 'custom';
export type TontineStatus = 'active' | 'paused' | 'closed';
export type Frequency = 'daily' | 'weekly' | 'biweekly' | 'monthly';
export type PaymentMethod = 'cash' | 'wave' | 'orange_money' | 'bank_transfer' | 'other';
export type CurrencyCode = 'XOF';

export interface PenaltyRule {
  /** Désactivé par défaut. Aucun frais n'est jamais appliqué automatiquement. */
  enabled: boolean;
  amount: Money;
}

/**
 * Version des règles. Chaque modification crée une nouvelle version qui ne s'applique
 * qu'à partir de `effectiveFromPeriod` : l'historique n'est jamais recalculé.
 */
export interface TontineRules {
  version: number;
  effectiveFromPeriod: number;
  amount: Money;
  frequency: Frequency;
  startDate: ISODate;
  periodsCount: number;
  hasRotation: boolean;
  graceDays: number;
  goal?: Money;
  allowWithdrawals: boolean;
  penalty: PenaltyRule;
  orderLocked: boolean;
  changedAt: ISODateTime;
  reason?: string;
}

export interface SyncMeta {
  /** Incrémenté à chaque modification locale ; sert à détecter les conflits. */
  version: number;
  updatedAt: ISODateTime;
}

export interface Tontine extends SyncMeta {
  id: ID;
  name: string;
  description?: string;
  type: TontineType;
  status: TontineStatus;
  currency: CurrencyCode;
  rules: TontineRules;
  ruleHistory: TontineRules[];
  createdAt: ISODateTime;
  pausedAt?: ISODateTime;
  closedAt?: ISODateTime;
  isDemo: boolean;
}

export interface Person extends SyncMeta {
  id: ID;
  fullName: string;
  phone?: string;
  email?: string;
  notes?: string;
  createdAt: ISODateTime;
  isDemo: boolean;
}

export type MembershipStatus = 'active' | 'suspended' | 'inactive';
export type Role = 'organizer' | 'treasurer' | 'member' | 'viewer';

export interface Membership extends SyncMeta {
  id: ID;
  tontineId: ID;
  personId: ID;
  status: MembershipStatus;
  role: Role;
  joinedAt: ISODateTime;
  leftAt?: ISODateTime;
}

export interface Exemption {
  membershipId: ID;
  reason: string;
}

/**
 * Une période (un « tour ») conserve un instantané des paramètres applicables :
 * montant attendu par membre et liste des membres appelés à cotiser.
 */
export interface Period extends SyncMeta {
  id: ID;
  tontineId: ID;
  index: number;
  dueDate: ISODate;
  expectedPerMember: Money;
  eligible: ID[];
  exempted: Exemption[];
  beneficiaryId?: ID;
}

export type OperationType = 'contribution' | 'payout' | 'withdrawal' | 'adjustment';
/**
 * - confirmed : opération validée, comptée dans les sommes reçues/distribuées.
 * - to_verify : saisie à confirmer, jamais comptée comme reçue.
 * - voided    : annulée ; conservée pour la traçabilité, jamais comptée.
 */
export type OperationStatus = 'confirmed' | 'to_verify' | 'voided';

export interface Operation extends SyncMeta {
  id: ID;
  tontineId: ID;
  periodId?: ID;
  membershipId?: ID;
  type: OperationType;
  /** Toujours positif, sauf pour un ajustement (signé). */
  amount: Money;
  /** Pour une distribution : montant prévu au moment de l'enregistrement. */
  plannedAmount?: Money;
  date: ISODate;
  method?: PaymentMethod;
  reference?: string;
  note?: string;
  status: OperationStatus;
  createdAt: ISODateTime;
  createdBy: string;
  voidedAt?: ISODateTime;
  voidReason?: string;
  /** Rectification : identifiant de l'opération remplacée. */
  replacesId?: ID;
  replacedById?: ID;
  /** Clé d'idempotence : empêche les doublons lors des resynchronisations. */
  clientRequestId: string;
}

export type ActivityKind =
  | 'tontine.created'
  | 'tontine.updated'
  | 'tontine.rules_changed'
  | 'tontine.paused'
  | 'tontine.resumed'
  | 'tontine.closed'
  | 'member.added'
  | 'member.updated'
  | 'member.deactivated'
  | 'member.reactivated'
  | 'member.suspended'
  | 'contribution.recorded'
  | 'contribution.verified'
  | 'payout.recorded'
  | 'withdrawal.recorded'
  | 'adjustment.recorded'
  | 'operation.voided'
  | 'operation.corrected'
  | 'order.changed'
  | 'order.drawn'
  | 'exemption.added'
  | 'exemption.removed'
  | 'period.removed'
  | 'backup.restored';

export interface ActivityEntry {
  id: ID;
  at: ISODateTime;
  actor: string;
  tontineId?: ID;
  kind: ActivityKind;
  params: Record<string, string | number | undefined>;
  /** Anciennes et nouvelles valeurs, pour les corrections et modifications. */
  before?: unknown;
  after?: unknown;
}

export type OutboxOp = 'put' | 'delete';
export interface OutboxEntry {
  id?: number;
  table: string;
  recordId: ID;
  op: OutboxOp;
  version: number;
  createdAt: ISODateTime;
}

export type MemberPeriodStatusCode =
  | 'due'
  | 'partial'
  | 'paid'
  | 'late'
  | 'exempted'
  | 'to_verify'
  | 'not_eligible';

export interface MemberPeriodStatus {
  membershipId: ID;
  expected: Money;
  confirmed: Money;
  toVerify: Money;
  remaining: Money;
  isLate: boolean;
  status: MemberPeriodStatusCode;
}
