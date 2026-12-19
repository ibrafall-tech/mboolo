import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowUp, Shuffle, ArrowUpDown, CheckCircle2, Trash2 } from 'lucide-react';
import type { TontineView } from '@/features/model';
import { Avatar, Card, Pill } from '@/ui/misc';
import { Button, IconButton } from '@/ui/Button';
import { Sheet } from '@/ui/Sheet';
import { TextField } from '@/ui/Field';
import { useFeedback } from '@/ui/feedback';
import { reorderBeneficiaries, removeOpenPeriod, DomainError } from '@/data/repo';
import { reorderablePeriods } from '@/domain/schedule';
import { drawOrder } from '@/domain/schedule';
import { compareISO, formatDate } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { summarizePeriod } from '@/domain/ledger';
import { t } from '@/i18n';
import { cx } from '@/lib/cx';
import type { ID } from '@/domain/types';

export default function RotationTab({ view, today }: { view: TontineView; today: string }) {
  const { tontine, periods, ops } = view.bundle;
  const [reordering, setReordering] = useState(false);
  const { confirm, toast } = useFeedback();
  const slots = reorderablePeriods(periods, ops);
  const canEdit = tontine.status !== 'closed' && !tontine.rules.orderLocked && slots.length > 1;

  async function removeTurn(periodId: ID, name: string) {
    const r = await confirm({
      title: t('Retirer ce tour ?'),
      message: t('Le tour de {name} sera retiré du calendrier. Possible uniquement s’il ne contient aucune opération.', { name }),
      confirmLabel: t('Retirer le tour'),
      tone: 'danger',
      reason: { label: t('Motif'), placeholder: t('Ex. départ du membre') },
    });
    if (!r) return;
    try {
      await removeOpenPeriod(periodId, r);
      toast({ message: t('Tour retiré.') });
    } catch (e) {
      toast({ message: e instanceof DomainError ? e.message : t('Action impossible.'), tone: 'error' });
    }
  }

  return (
    <div className="pb-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-[15px] text-muted">
          {t('{done} tours distribués sur {total}', { done: view.payoutsDone, total: periods.length })}
          {tontine.rules.orderLocked && ` · ${t('ordre verrouillé par les règles')}`}
        </p>
        {canEdit && (
          <Button size="sm" variant="secondary" icon={<ArrowUpDown className="size-4" aria-hidden />} onClick={() => setReordering(true)}>
            {t('Modifier l’ordre')}
          </Button>
        )}
      </div>
      <Card as="section">
        <ol className="divide-y divide-line">
          {periods.map((p) => {
            const s = summarizePeriod(p, ops, today, tontine.rules.graceDays);
            const m = p.beneficiaryId ? view.memberById.get(p.beneficiaryId) : undefined;
            const isNext = view.nextPayout?.id === p.id;
            const past = compareISO(p.dueDate, today) < 0;
            const removable = !ops.some((o) => o.periodId === p.id) && m && m.status !== 'active' && tontine.status !== 'closed';
            return (
              <li key={p.id} className={cx('flex items-center gap-3 px-4 py-3', isNext && 'bg-clay-50')}>
                <span className={cx('tabular flex size-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold', s.payoutDone ? 'bg-forest text-white' : isNext ? 'bg-clay-700 text-white' : 'bg-ivory-deep text-muted')}>
                  {p.index + 1}
                </span>
                {m ? <Avatar name={m.person.fullName} size={36} muted={m.status !== 'active'} /> : <span className="size-9 rounded-full bg-ivory-deep" />}
                <div className="min-w-0 flex-1">
                  <p className="leading-snug font-semibold break-words">
                    {m ? <Link to={`/membres/${m.personId}`} className="hover:underline">{m.person.fullName}</Link> : t('Non défini')}
                  </p>
                  <p className="text-[13.5px] text-muted">{formatDate(p.dueDate)}{m && m.status !== 'active' ? ` · ${t('membre inactif')}` : ''}</p>
                </div>
                {s.payoutDone ? (
                  <span className="flex items-center gap-1 text-[14px] font-semibold text-forest">
                    <CheckCircle2 className="size-4" aria-hidden />
                    <span className="tabular">{formatMoney(s.payout!.amount)}</span>
                  </span>
                ) : isNext ? (
                  <Pill tone="clay">{past ? t('À distribuer') : t('Prochain')}</Pill>
                ) : (
                  <span className="text-[13.5px] text-muted">{past ? t('Non distribué') : t('À venir')}</span>
                )}
                {removable && (
                  <IconButton label={t('Retirer le tour de {name}', { name: m.person.fullName })} onClick={() => removeTurn(p.id, m.person.fullName)}>
                    <Trash2 className="size-[18px] text-clay-700" aria-hidden />
                  </IconButton>
                )}
              </li>
            );
          })}
        </ol>
      </Card>
      <p className="mt-3 text-[13.5px] text-muted">{t('Les tours déjà distribués ne peuvent pas changer de bénéficiaire. Chaque changement d’ordre est conservé dans l’historique avec son motif.')}</p>
      {reordering && <ReorderSheet view={view} onClose={() => setReordering(false)} />}
    </div>
  );
}

function ReorderSheet({ view, onClose }: { view: TontineView; onClose: () => void }) {
  const { tontine, periods, ops } = view.bundle;
  const slots = reorderablePeriods(periods, ops);
  const [order, setOrder] = useState<ID[]>(slots.map((p) => p.beneficiaryId!));
  const [seed, setSeed] = useState<number>();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const { toast } = useFeedback();

  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    const next = [...order];
    [next[i], next[j]] = [next[j]!, next[i]!];
    setOrder(next);
    setSeed(undefined);
  };

  const draw = () => {
    const s = Math.floor(Math.random() * 1_000_000);
    setSeed(s);
    setOrder(drawOrder(slots.map((p) => p.beneficiaryId!), s));
  };

  async function save() {
    if (!reason.trim()) return setError(t('Indiquez le motif du changement.'));
    setSaving(true);
    try {
      await reorderBeneficiaries(tontine.id, order, reason, seed);
      toast({ message: t('Nouvel ordre enregistré.') });
      onClose();
    } catch (e) {
      setError(e instanceof DomainError ? e.message : t('L’enregistrement a échoué.'));
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Modifier l’ordre de passage')}
      description={t('Seuls les tours non encore distribués sont concernés.')}
      footer={<Button size="lg" block loading={saving} onClick={save}>{t('Confirmer le nouvel ordre')}</Button>}
    >
      <Button variant="quiet" size="sm" icon={<Shuffle className="size-4" aria-hidden />} onClick={draw} className="mb-3">
        {t('Tirer au sort')}
      </Button>
      {seed !== undefined && <p className="mb-3 text-[13.5px] text-muted">{t('Tirage enregistré avec la graine {seed} : il pourra être vérifié et rejoué.', { seed })}</p>}
      <ol className="mb-5 divide-y divide-line rounded-[16px] border border-line">
        {order.map((id, i) => {
          const m = view.memberById.get(id);
          return (
            <li key={id} className="flex items-center gap-3 px-3 py-2">
              <span className="tabular w-14 shrink-0 text-[13px] font-semibold text-muted">{t('Tour {n}', { n: slots[i]!.index + 1 })}</span>
              <span className="min-w-0 flex-1 truncate font-semibold">{m?.person.fullName}</span>
              <IconButton label={t('Monter {name}', { name: m?.person.fullName ?? '' })} disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp className="size-5" aria-hidden />
              </IconButton>
              <IconButton label={t('Descendre {name}', { name: m?.person.fullName ?? '' })} disabled={i === order.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown className="size-5" aria-hidden />
              </IconButton>
            </li>
          );
        })}
      </ol>
      <TextField label={t('Motif du changement')} value={reason} onChange={(e) => { setReason(e.target.value); setError(undefined); }} error={error} placeholder={t('Ex. accord du groupe pour une urgence')} maxLength={200} />
      <div className="h-3" />
    </Sheet>
  );
}
