import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ArrowLeft } from 'lucide-react';
import { Sheet } from '@/ui/Sheet';
import { Button } from '@/ui/Button';
import { ChoiceChips, MoneyField, SelectField, TextField, Toggle } from '@/ui/Field';
import { Avatar } from '@/ui/misc';
import { useFeedback } from '@/ui/feedback';
import { TontinePicker, MemberPicker } from './pickers';
import type { ContributionTarget } from './ActionsProvider';
import { useAllBundles, useSetting } from '@/data/hooks';
import { DomainError, recordContribution, setSetting, uid, voidOperation } from '@/data/repo';
import { currentPeriod, memberPeriodStatus } from '@/domain/ledger';
import { formatDateShort, isValidISODate, todayISO } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { PAYMENT_METHODS, methodLabel, memberStatusLabel } from '@/i18n/labels';
import { t } from '@/i18n';
import type { ID, PaymentMethod } from '@/domain/types';

export default function ContributionSheet({ target, onClose }: { target: ContributionTarget; onClose: () => void }) {
  const bundles = useAllBundles();
  const lastMethod = useSetting<PaymentMethod>('lastMethod', 'cash');
  const { toast } = useFeedback();
  const today = todayISO();

  const active = useMemo(() => (bundles ?? []).filter((b) => b.tontine.status === 'active'), [bundles]);
  const [tontineId, setTontineId] = useState<ID | undefined>(target.tontineId);
  const [membershipId, setMembershipId] = useState<ID | undefined>(target.membershipId);
  const [periodId, setPeriodId] = useState<ID | undefined>(target.periodId);
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [date, setDate] = useState(today);
  const [toVerify, setToVerify] = useState(false);
  const [spread, setSpread] = useState(true);
  const [more, setMore] = useState(false);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const requestId = useRef(uid());

  useEffect(() => {
    if (!tontineId && active.length === 1) setTontineId(active[0]!.tontine.id);
  }, [active, tontineId]);

  const bundle = bundles?.find((b) => b.tontine.id === tontineId);
  const grace = bundle?.tontine.rules.graceDays ?? 0;
  const period = bundle ? (bundle.periods.find((p) => p.id === periodId) ?? currentPeriod(bundle.periods, today)) : undefined;

  const statuses = useMemo(() => {
    const map = new Map<string, ReturnType<typeof memberPeriodStatus>>();
    if (!bundle || !period) return map;
    for (const id of period.eligible) map.set(id, memberPeriodStatus(period, id, bundle.ops, today, grace));
    return map;
  }, [bundle, period, today, grace]);

  const member = bundle?.members.find((m) => m.id === membershipId);
  const status = member && period ? memberPeriodStatus(period, member.id, bundle!.ops, today, grace) : undefined;

  // Pré-remplit le montant avec le reste à verser dès que le membre et la période sont connus.
  const prefillKey = `${membershipId}:${period?.id}`;
  const prefilled = useRef<string>('');
  // Une saisie manuelle n'est jamais écrasée par le pré-remplissage.
  const typed = useRef(false);
  useEffect(() => {
    if (status && prefilled.current !== prefillKey && !typed.current) {
      prefilled.current = prefillKey;
      setAmount(Math.max(0, status.remaining - status.toVerify) || status.expected || null);
    }
  }, [status, prefillKey]);

  const memberPeriods = useMemo(() => {
    if (!bundle || !member) return [];
    return bundle.periods
      .filter((p) => p.eligible.includes(member.id))
      .map((p) => ({ p, s: memberPeriodStatus(p, member.id, bundle.ops, today, grace) }));
  }, [bundle, member, today, grace]);

  const effectiveMethod = method ?? lastMethod ?? 'cash';
  const room = status ? Math.max(0, status.remaining - status.toVerify) : 0;
  const exceeds = amount !== null && status !== undefined && amount > room;

  async function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (!bundle || !member || !period) return;
    if (!amount || amount <= 0) return setError(t('Indiquez le montant reçu.'));
    if (!isValidISODate(date)) return setError(t('La date est invalide.'));
    if (date > today) return setError(t('La date de réception ne peut pas être dans le futur.'));
    setSaving(true);
    try {
      const created = await recordContribution({
        tontineId: bundle.tontine.id,
        membershipId: member.id,
        periodId: period.id,
        amount,
        date,
        method: effectiveMethod,
        reference,
        note,
        toVerify,
        spread: exceeds && spread,
        clientRequestId: requestId.current,
      });
      await setSetting('lastMethod', effectiveMethod);
      onClose();
      const first = member.person.fullName.split(' ')[0];
      toast({
        message: toVerify
          ? t('Versement de {name} noté, à vérifier · {amount}', { name: first, amount: formatMoney(amount) })
          : t('Cotisation de {name} enregistrée · {amount}', { name: first, amount: formatMoney(amount) }),
        action: {
          label: t('Annuler'),
          onClick: () => {
            Promise.all(created.map((o) => voidOperation(o.id, t('Annulée juste après la saisie'))))
              .then(() => toast({ message: t('Saisie annulée. Elle reste visible dans l’historique.'), tone: 'info' }))
              .catch(() => toast({ message: t('Impossible d’annuler. Réessayez depuis l’historique.'), tone: 'error' }));
          },
        },
      });
    } catch (err) {
      setError(err instanceof DomainError ? err.message : t('L’enregistrement a échoué. Vos données n’ont pas été modifiées.'));
      setSaving(false);
    }
  }

  const back = () => {
    setError(undefined);
    if (member && !target.membershipId) setMembershipId(undefined);
    else if (tontineId && !target.tontineId) setTontineId(undefined);
  };
  const canGoBack = (member && !target.membershipId) || (!member && tontineId && !target.tontineId && active.length > 1);

  const title = member ? t('Enregistrer une cotisation') : bundle ? bundle.tontine.name : t('Enregistrer une cotisation');

  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      description={
        canGoBack ? (
          <button type="button" onClick={back} className="press -ml-1 inline-flex h-8 items-center gap-1 rounded-full px-1 text-[14px] font-semibold text-forest">
            <ArrowLeft className="size-4" aria-hidden /> {t('Retour')}
          </button>
        ) : undefined
      }
      footer={
        member && period ? (
          <Button size="lg" block loading={saving} onClick={() => submit()} disabled={!amount}>
            {amount ? t('Enregistrer {amount}', { amount: formatMoney(amount) }) : t('Enregistrer')}
          </Button>
        ) : undefined
      }
    >
      {bundles === undefined ? null : active.length === 0 ? (
        <p className="py-6 text-center text-muted">{t('Aucune tontine en cours. Créez-en une ou reprenez une tontine suspendue.')}</p>
      ) : !bundle ? (
        <TontinePicker bundles={active} onPick={setTontineId} />
      ) : !member || !period ? (
        period ? (
          <>
            <p className="mb-1 text-[14px] text-muted">
              {t('Tour {n} · échéance le {date}', { n: period.index + 1, date: formatDateShort(period.dueDate) })}
            </p>
            <MemberPicker members={bundle.members} statuses={statuses} onPick={setMembershipId} />
          </>
        ) : (
          <p className="py-6 text-center text-muted">{t('Cette tontine n’a pas de période programmée.')}</p>
        )
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-5 pt-1 pb-2" noValidate>
          <div className="flex items-center gap-3 rounded-[16px] bg-ivory p-3">
            <Avatar name={member.person.fullName} size={44} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{member.person.fullName}</p>
              <p className="tabular text-[14px] text-muted">
                {status && status.expected > 0
                  ? t('Attendu {expected} · déjà reçu {got}', { expected: formatMoney(status.expected), got: formatMoney(status.confirmed) })
                  : status
                    ? memberStatusLabel(status.status)
                    : ''}
              </p>
            </div>
          </div>

          <SelectField label={t('Période concernée')} value={period.id} onChange={(e) => { typed.current = false; setPeriodId(e.target.value); setError(undefined); }}>
            {memberPeriods.map(({ p, s }) => (
              <option key={p.id} value={p.id}>
                {t('Tour {n} — {date}', { n: p.index + 1, date: formatDateShort(p.dueDate) })} · {s.remaining > 0 ? t('reste {amount}', { amount: formatMoney(s.remaining) }) : memberStatusLabel(s.status).toLowerCase()}
              </option>
            ))}
          </SelectField>

          <MoneyField
            label={t('Montant reçu')}
            value={amount}
            large
            onChange={(v) => { typed.current = true; setAmount(v); setError(undefined); }}
            error={error}
            hint={
              status && amount !== null && amount > 0 && amount < room
                ? t('Paiement partiel : il restera {amount} à verser.', { amount: formatMoney(room - amount) })
                : status && room === 0
                  ? t('La part de ce tour est déjà couverte.')
                  : undefined
            }
          />

          {exceeds && (
            <div className="-mt-2 rounded-[14px] bg-sage-50 p-3">
              <Toggle
                label={t('Répartir sur les tours suivants')}
                hint={t('Le surplus de {amount} sera affecté aux prochaines échéances (paiement en avance).', { amount: formatMoney(amount! - room) })}
                checked={spread}
                onChange={setSpread}
              />
            </div>
          )}

          <ChoiceChips
            label={t('Moyen de paiement')}
            value={effectiveMethod}
            onChange={setMethod}
            options={PAYMENT_METHODS.map((m) => ({ value: m, label: methodLabel(m) }))}
          />

          <TextField label={t('Date de réception')} type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />

          <Toggle
            label={t('À vérifier')}
            hint={t('Par exemple si vous attendez la confirmation du transfert. Le montant ne sera compté qu’après vérification.')}
            checked={toVerify}
            onChange={setToVerify}
          />

          <div>
            <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="press inline-flex h-10 items-center gap-1 rounded-full font-semibold text-forest">
              <ChevronDown className={`size-5 transition-transform ${more ? 'rotate-180' : ''}`} aria-hidden />
              {t('Référence et commentaire')}
            </button>
            {more && (
              <div className="mt-3 flex flex-col gap-4 animate-rise">
                <TextField label={t('Référence')} optional placeholder={t('Ex. numéro de transaction Wave')} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} />
                <TextField label={t('Commentaire')} optional value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
              </div>
            )}
          </div>
          <p className="text-[13px] text-faint">{t('Mboolo tient le registre : aucun paiement n’est effectué ni vérifié auprès d’un opérateur.')}</p>
          <button type="submit" hidden aria-hidden tabIndex={-1} />
        </form>
      )}
    </Sheet>
  );
}
