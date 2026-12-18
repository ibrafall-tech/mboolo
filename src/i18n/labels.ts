import { t } from './index';
import type { Frequency, MemberPeriodStatusCode, MembershipStatus, OperationStatus, OperationType, PaymentMethod, Role, TontineStatus, TontineType } from '@/domain/types';

export const typeLabel = (x: TontineType) =>
  ({ rotating: t('Tontine tournante'), savings: t('Épargne collective'), custom: t('Tontine personnalisée') })[x];

export const typeHint = (x: TontineType) =>
  ({
    rotating: t('Chaque tour, un membre reçoit la somme collectée, selon un ordre défini.'),
    savings: t('Le groupe épargne ensemble vers un objectif. Les retraits suivent vos règles.'),
    custom: t('Vous choisissez la fréquence, la durée et s’il y a des bénéficiaires.'),
  })[x];

export const statusLabel = (x: TontineStatus) =>
  ({ active: t('En cours'), paused: t('Suspendue'), closed: t('Clôturée') })[x];

export const frequencyLabel = (x: Frequency) =>
  ({ daily: t('Chaque jour'), weekly: t('Chaque semaine'), biweekly: t('Toutes les deux semaines'), monthly: t('Chaque mois') })[x];

export const frequencyUnit = (x: Frequency) =>
  ({ daily: t('jour'), weekly: t('semaine'), biweekly: t('quinzaine'), monthly: t('mois') })[x];

export const methodLabel = (x: PaymentMethod) =>
  ({ cash: t('Espèces'), wave: 'Wave', orange_money: 'Orange Money', bank_transfer: t('Virement'), other: t('Autre') })[x];

export const PAYMENT_METHODS: PaymentMethod[] = ['cash', 'wave', 'orange_money', 'bank_transfer', 'other'];

export const memberStatusLabel = (x: MemberPeriodStatusCode) =>
  ({
    due: t('À payer'),
    partial: t('Partiellement payé'),
    paid: t('Payé'),
    late: t('En retard'),
    exempted: t('Dispensé'),
    to_verify: t('À vérifier'),
    not_eligible: t('Non concerné'),
  })[x];

export const membershipLabel = (x: MembershipStatus) =>
  ({ active: t('Actif'), suspended: t('Suspendu'), inactive: t('Désactivé') })[x];

export const roleLabel = (x: Role) =>
  ({ organizer: t('Organisateur'), treasurer: t('Trésorier'), member: t('Membre'), viewer: t('Lecture seule') })[x];

export const opTypeLabel = (x: OperationType) =>
  ({ contribution: t('Cotisation'), payout: t('Distribution'), withdrawal: t('Retrait'), adjustment: t('Ajustement') })[x];

export const opStatusLabel = (x: OperationStatus) =>
  ({ confirmed: t('Confirmée'), to_verify: t('À vérifier'), voided: t('Annulée') })[x];
