import { useState } from 'react';
import { Sheet } from '@/ui/Sheet';
import { Button } from '@/ui/Button';
import { ChoiceChips, MoneyField, SelectField, TextField } from '@/ui/Field';
import { KeyValue } from '@/ui/misc';
import { useFeedback } from '@/ui/feedback';
import { useBundle } from '@/data/hooks';
import { DomainError, recordWithdrawal } from '@/data/repo';
import { computeBalance } from '@/domain/ledger';
import { todayISO } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { PAYMENT_METHODS, methodLabel } from '@/i18n/labels';
import { t } from '@/i18n';
import type { ID, PaymentMethod } from '@/domain/types';

/** Retrait ou distribution d'une épargne collective, selon les règles du groupe. */
export default function WithdrawalSheet({ tontineId, onClose }: { tontineId: ID; onClose: () => void }) {
  const bundle = useBundle(tontineId);
  const { toast } = useFeedback();
  const today = todayISO();
  const [member, setMember] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  if (!bundle) return null;
  const balance = computeBalance(bundle.ops);

  async function submit() {
    if (!amount) return setError(t('Indiquez le montant.'));
    if (!note.trim()) return setError(t('Indiquez le motif du retrait.'));
    setSaving(true);
    try {
      await recordWithdrawal({ tontineId, membershipId: member || undefined, amount, date, method, note });
      toast({ message: t('Retrait de {amount} enregistré', { amount: formatMoney(amount) }) });
      onClose();
    } catch (e) {
      setError(e instanceof DomainError ? e.message : t('L’enregistrement a échoué.'));
      setSaving(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={t('Retrait ou distribution')} description={bundle.tontine.name} footer={<Button size="lg" block loading={saving} disabled={!amount} onClick={submit}>{t('Enregistrer')}</Button>}>
      <form className="flex flex-col gap-5 pt-1 pb-2" onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
        <dl className="rounded-[16px] border border-line px-4">
          <KeyValue label={t('Solde comptable')} hint={t('Calculé à partir des opérations')} value={formatMoney(balance.balance)} strong />
        </dl>
        <SelectField label={t('Bénéficiaire')} optional value={member} onChange={(e) => setMember(e.target.value)}>
          <option value="">{t('Tout le groupe')}</option>
          {bundle.members.map((m) => <option key={m.id} value={m.id}>{m.person.fullName}</option>)}
        </SelectField>
        <MoneyField label={t('Montant')} large value={amount} onChange={(v) => { setAmount(v); setError(undefined); }} hint={amount && amount > balance.balance ? t('Ce montant dépasse le solde comptable calculé.') : undefined} />
        <TextField label={t('Motif')} value={note} onChange={(e) => { setNote(e.target.value); setError(undefined); }} error={error} placeholder={t('Ex. Achat groupé décidé en réunion')} maxLength={300} />
        <ChoiceChips label={t('Moyen de remise')} value={method} onChange={setMethod} options={PAYMENT_METHODS.map((m) => ({ value: m, label: methodLabel(m) }))} />
        <TextField label={t('Date')} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
      </form>
    </Sheet>
  );
}
