import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { CheckCheck, PencilLine, Ban, Link2 } from 'lucide-react';
import { Sheet } from '@/ui/Sheet';
import { Button } from '@/ui/Button';
import { ChoiceChips, MoneyField, TextField } from '@/ui/Field';
import { KeyValue, Pill } from '@/ui/misc';
import { useFeedback } from '@/ui/feedback';
import { db } from '@/data/db';
import { correctOperation, DomainError, verifyOperation, voidOperation } from '@/data/repo';
import { formatDate, formatDateTime, todayISO } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { PAYMENT_METHODS, methodLabel, opStatusLabel, opTypeLabel } from '@/i18n/labels';
import { t } from '@/i18n';
import type { ID, PaymentMethod } from '@/domain/types';

export default function OperationSheet({ id, onClose }: { id: ID; onClose: () => void }) {
  const { toast, confirm } = useFeedback();
  const [currentId, setCurrentId] = useState(id);
  const data = useLiveQuery(async () => {
    const op = await db.operations.get(currentId);
    if (!op) return null;
    const [tontine, period, ms] = await Promise.all([
      db.tontines.get(op.tontineId),
      op.periodId ? db.periods.get(op.periodId) : undefined,
      op.membershipId ? db.memberships.get(op.membershipId) : undefined,
    ]);
    const person = ms ? await db.people.get(ms.personId) : undefined;
    return { op, tontine, period, person };
  }, [currentId]);

  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState<number | null>(null);
  const [date, setDate] = useState('');
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  if (data === undefined) return null;
  if (data === null) {
    return (
      <Sheet open onClose={onClose} title={t('Opération introuvable')}>
        <p className="pb-4 text-muted">{t('Cette opération n’existe plus sur cet appareil.')}</p>
      </Sheet>
    );
  }
  const { op, tontine, period, person } = data;
  const closed = tontine?.status === 'closed';

  const startEdit = () => {
    setAmount(op.amount);
    setDate(op.date);
    setMethod(op.method ?? 'cash');
    setReason('');
    setError(undefined);
    setEditing(true);
  };

  async function saveCorrection() {
    if (!amount) return setError(t('Indiquez le montant corrigé.'));
    if (!reason.trim()) return setError(t('Le motif de la correction est obligatoire.'));
    setBusy(true);
    try {
      const newId = await correctOperation(op.id, { amount, date, method }, reason);
      toast({ message: t('Opération rectifiée. L’ancienne version reste dans l’historique.') });
      setEditing(false);
      setCurrentId(newId);
    } catch (e) {
      setError(e instanceof DomainError ? e.message : t('La correction a échoué.'));
    } finally {
      setBusy(false);
    }
  }

  async function doVoid() {
    const r = await confirm({
      title: t('Annuler cette opération ?'),
      message: t('Elle ne sera plus comptée, mais restera visible dans l’historique avec son motif.'),
      confirmLabel: t('Annuler l’opération'),
      tone: 'danger',
      reason: { label: t('Motif'), placeholder: t('Ex. saisie en double') },
    });
    if (!r) return;
    try {
      await voidOperation(op.id, r);
      toast({ message: t('Opération annulée.'), tone: 'info' });
    } catch (e) {
      toast({ message: e instanceof DomainError ? e.message : t('L’annulation a échoué.'), tone: 'error' });
    }
  }

  async function doVerify() {
    try {
      await verifyOperation(op.id);
      toast({ message: t('Versement vérifié et compté.') });
    } catch (e) {
      toast({ message: e instanceof DomainError ? e.message : t('La vérification a échoué.'), tone: 'error' });
    }
  }

  const tone = op.status === 'confirmed' ? 'green' : op.status === 'to_verify' ? 'slate' : 'clay';

  return (
    <Sheet
      open
      onClose={onClose}
      title={`${opTypeLabel(op.type)} · ${formatMoney(op.amount)}`}
      description={tontine?.name}
      footer={
        editing ? (
          <div className="flex gap-3">
            <Button variant="secondary" block onClick={() => setEditing(false)}>{t('Retour')}</Button>
            <Button block loading={busy} onClick={saveCorrection}>{t('Enregistrer la correction')}</Button>
          </div>
        ) : op.status !== 'voided' && !closed ? (
          <div className="flex flex-col gap-2">
            {op.status === 'to_verify' && (
              <Button block icon={<CheckCheck className="size-5" aria-hidden />} onClick={doVerify}>{t('Marquer comme vérifié')}</Button>
            )}
            <div className="flex gap-2">
              <Button variant="secondary" block icon={<PencilLine className="size-5" aria-hidden />} onClick={startEdit}>{t('Corriger')}</Button>
              <Button variant="secondary" block icon={<Ban className="size-5" aria-hidden />} onClick={doVoid} className="text-clay-700! hover:border-clay-700!">{t('Annuler')}</Button>
            </div>
          </div>
        ) : undefined
      }
    >
      {editing ? (
        <form className="flex flex-col gap-5 pt-1 pb-2" onSubmit={(e) => { e.preventDefault(); void saveCorrection(); }} noValidate>
          <p className="rounded-[14px] bg-ivory p-3 text-[14px] text-muted">{t('La correction crée une nouvelle opération et annule l’originale. Les deux restent consultables.')}</p>
          <MoneyField label={t('Montant corrigé')} value={amount} onChange={setAmount} large />
          <TextField label={t('Date')} type="date" value={date} max={todayISO()} onChange={(e) => setDate(e.target.value)} />
          <ChoiceChips label={t('Moyen de paiement')} value={method} onChange={setMethod} options={PAYMENT_METHODS.map((m) => ({ value: m, label: methodLabel(m) }))} />
          <TextField label={t('Motif de la correction')} value={reason} onChange={(e) => { setReason(e.target.value); setError(undefined); }} error={error} placeholder={t('Ex. erreur de montant')} maxLength={200} />
        </form>
      ) : (
        <div className="pb-3">
          <div className="mb-3 flex flex-wrap gap-2">
            <Pill tone={tone}>{opStatusLabel(op.status)}</Pill>
            {op.replacesId && <Pill tone="slate">{t('Rectification')}</Pill>}
          </div>
          <dl className="divide-y divide-line">
            {person && <KeyValue label={op.type === 'payout' ? t('Bénéficiaire') : t('Membre')} value={person.fullName} />}
            {period && <KeyValue label={t('Période')} value={t('Tour {n} · {date}', { n: period.index + 1, date: formatDate(period.dueDate) })} />}
            <KeyValue label={t('Montant')} value={formatMoney(op.amount)} strong />
            {op.plannedAmount !== undefined && op.plannedAmount !== op.amount && <KeyValue label={t('Montant prévu')} value={formatMoney(op.plannedAmount)} />}
            <KeyValue label={t('Date')} value={formatDate(op.date)} />
            {op.method && <KeyValue label={t('Moyen')} value={methodLabel(op.method)} />}
            {op.reference && <KeyValue label={t('Référence')} value={op.reference} />}
            {op.note && <KeyValue label={t('Commentaire')} value={<span className="whitespace-normal">{op.note}</span>} />}
            <KeyValue label={t('Saisie')} value={`${formatDateTime(op.createdAt)} · ${op.createdBy}`} />
            {op.status === 'voided' && <KeyValue label={t('Annulée')} value={<span className="whitespace-normal">{op.voidedAt ? formatDateTime(op.voidedAt) : ''} — {op.voidReason}</span>} />}
          </dl>
          {(op.replacesId || op.replacedById) && (
            <button
              type="button"
              onClick={() => setCurrentId((op.replacedById ?? op.replacesId)!)}
              className="press mt-3 inline-flex h-10 items-center gap-2 rounded-full px-1 font-semibold text-forest"
            >
              <Link2 className="size-4" aria-hidden />
              {op.replacedById ? t('Voir la version corrigée') : t('Voir l’opération d’origine')}
            </button>
          )}
          {closed && <p className="mt-3 text-[14px] text-muted">{t('La tontine est clôturée : ses opérations ne peuvent plus être modifiées.')}</p>}
        </div>
      )}
    </Sheet>
  );
}
