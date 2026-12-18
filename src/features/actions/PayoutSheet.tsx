import { useEffect, useMemo, useRef, useState } from 'react';
import { Sheet } from '@/ui/Sheet';
import { Button } from '@/ui/Button';
import { ChoiceChips, MoneyField, SelectField, TextField } from '@/ui/Field';
import { Avatar, KeyValue } from '@/ui/misc';
import { useFeedback } from '@/ui/feedback';
import { TontinePicker } from './pickers';
import { useAllBundles } from '@/data/hooks';
import { DomainError, recordPayout, uid } from '@/data/repo';
import { computeBalance, nextPayoutPeriod, summarizePeriod } from '@/domain/ledger';
import { formatDateShort, isValidISODate, todayISO } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { PAYMENT_METHODS, methodLabel } from '@/i18n/labels';
import { t } from '@/i18n';
import type { ID, PaymentMethod } from '@/domain/types';

export default function PayoutSheet({ tontineId: initialTontine, periodId: initialPeriod, onClose }: { tontineId?: ID; periodId?: ID; onClose: () => void }) {
  const bundles = useAllBundles();
  const { toast } = useFeedback();
  const today = todayISO();
  const rotating = useMemo(() => (bundles ?? []).filter((b) => b.tontine.status !== 'closed' && b.tontine.rules.hasRotation), [bundles]);
  const [tontineId, setTontineId] = useState(initialTontine);
  const [periodId, setPeriodId] = useState(initialPeriod);
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [date, setDate] = useState(today);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const requestId = useRef(uid());

  useEffect(() => {
    if (!tontineId && rotating.length === 1) setTontineId(rotating[0]!.tontine.id);
  }, [rotating, tontineId]);

  const bundle = bundles?.find((b) => b.tontine.id === tontineId);
  const pending = useMemo(() => {
    if (!bundle) return [];
    const paid = new Set(bundle.ops.filter((o) => o.type === 'payout' && o.status !== 'voided').map((o) => o.periodId));
    return bundle.periods.filter((p) => p.beneficiaryId && !paid.has(p.id));
  }, [bundle]);
  const period = bundle ? (pending.find((p) => p.id === periodId) ?? nextPayoutPeriod(bundle.periods, bundle.ops)) : undefined;
  const summary = bundle && period ? summarizePeriod(period, bundle.ops, today, bundle.tontine.rules.graceDays) : undefined;
  const beneficiary = bundle?.members.find((m) => m.id === period?.beneficiaryId);
  const balance = bundle ? computeBalance(bundle.ops).balance : 0;
  const overBalance = amount !== null && amount > balance;

  const pk = period?.id;
  const filled = useRef<string | undefined>(undefined);
  const typed = useRef(false);
  useEffect(() => {
    if (summary && filled.current !== pk && !typed.current) {
      filled.current = pk;
      setAmount(summary.confirmed || null);
    }
  }, [summary, pk]);

  async function submit() {
    if (!bundle || !period) return;
    if (!amount) return setError(t('Indiquez le montant remis.'));
    if (!isValidISODate(date) || date > today) return setError(t('La date est invalide.'));
    setSaving(true);
    try {
      await recordPayout({ tontineId: bundle.tontine.id, periodId: period.id, membershipId: period.beneficiaryId, amount, date, method, note, clientRequestId: requestId.current });
      onClose();
      toast({ message: t('Distribution à {name} enregistrée · {amount}', { name: beneficiary?.person.fullName.split(' ')[0] ?? '', amount: formatMoney(amount) }) });
    } catch (e) {
      setError(e instanceof DomainError ? e.message : t('L’enregistrement a échoué.'));
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Enregistrer une distribution')}
      description={bundle?.tontine.name}
      footer={period ? <Button size="lg" block loading={saving} disabled={!amount} onClick={submit}>{amount ? t('Enregistrer {amount}', { amount: formatMoney(amount) }) : t('Enregistrer')}</Button> : undefined}
    >
      {bundles === undefined ? null : rotating.length === 0 ? (
        <p className="py-6 text-center text-muted">{t('Aucune tontine tournante en cours.')}</p>
      ) : !bundle ? (
        <TontinePicker bundles={rotating} onPick={setTontineId} />
      ) : !period ? (
        <p className="py-6 text-center text-muted">{t('Tous les tours de cette tontine ont déjà une distribution enregistrée.')}</p>
      ) : (
        <form className="flex flex-col gap-5 pt-1 pb-2" onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
          {pending.length > 1 && (
            <SelectField label={t('Tour')} value={period.id} onChange={(e) => { typed.current = false; setPeriodId(e.target.value); }}>
              {pending.map((p) => (
                <option key={p.id} value={p.id}>
                  {t('Tour {n} — {date}', { n: p.index + 1, date: formatDateShort(p.dueDate) })} · {bundle.members.find((m) => m.id === p.beneficiaryId)?.person.fullName}
                </option>
              ))}
            </SelectField>
          )}
          <div className="flex items-center gap-3 rounded-[16px] bg-ivory p-3">
            <Avatar name={beneficiary?.person.fullName ?? '?'} size={44} />
            <div className="min-w-0">
              <p className="text-[13px] font-semibold tracking-wide text-muted uppercase">{t('Bénéficiaire')}</p>
              <p className="truncate font-semibold">{beneficiary?.person.fullName}</p>
            </div>
          </div>
          {summary && (
            <dl className="divide-y divide-line rounded-[16px] border border-line px-4">
              <KeyValue label={t('Montant prévu')} value={formatMoney(summary.expected)} />
              <KeyValue label={t('Cotisations confirmées')} value={formatMoney(summary.confirmed)} strong />
              {summary.remaining > 0 && <KeyValue label={t('Encore attendu')} value={formatMoney(summary.remaining)} />}
              {summary.toVerify > 0 && <KeyValue label={t('À vérifier')} value={formatMoney(summary.toVerify)} />}
            </dl>
          )}
          <MoneyField
            label={t('Montant effectivement remis')}
            value={amount}
            large
            onChange={(v) => { typed.current = true; setAmount(v); setError(undefined); }}
            error={error}
            hint={summary && amount !== null && amount !== summary.expected ? t('Différent du montant prévu ({amount}). C’est possible : le registre gardera les deux.', { amount: formatMoney(summary.expected) }) : undefined}
          />
          {overBalance && (
            <p role="status" className="-mt-2 rounded-[14px] bg-ochre-100 p-3 text-[14px] text-ochre-700">
              {t('Ce montant dépasse le solde comptable de la tontine ({amount}). Vérifiez que toutes les cotisations reçues ont bien été saisies.', { amount: formatMoney(balance) })}
            </p>
          )}
          <ChoiceChips label={t('Moyen de remise')} value={method} onChange={setMethod} options={PAYMENT_METHODS.map((m) => ({ value: m, label: methodLabel(m) }))} />
          <TextField label={t('Date de remise')} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          <TextField label={t('Référence ou commentaire')} optional value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
          <p className="text-[13px] text-faint">{t('La distribution est notée dans le registre. Mboolo ne déplace pas d’argent.')}</p>
        </form>
      )}
    </Sheet>
  );
}
