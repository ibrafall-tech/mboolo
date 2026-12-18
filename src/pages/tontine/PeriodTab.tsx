import { useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, Gift, MinusCircle, Undo2, CheckCircle2 } from 'lucide-react';
import type { TontineView } from '@/features/model';
import { useActions } from '@/features/actions/ActionsProvider';
import { Avatar, Card, KeyValue, StatusBadge } from '@/ui/misc';
import { Button, IconButton } from '@/ui/Button';
import { useFeedback } from '@/ui/feedback';
import { setExemption, DomainError } from '@/data/repo';
import { summarizePeriod } from '@/domain/ledger';
import { compareISO, formatDate, relativeDay } from '@/domain/dates';
import { formatAmount, formatMoney } from '@/domain/money';
import { methodLabel } from '@/i18n/labels';
import { t } from '@/i18n';
import { cx } from '@/lib/cx';

export default function PeriodTab({ view, today }: { view: TontineView; today: string }) {
  const { tontine, periods, ops } = view.bundle;
  const [params, setParams] = useSearchParams();
  const { openContribution, openPayout, openOperation } = useActions();
  const { confirm, toast } = useFeedback();

  if (periods.length === 0) return <p className="py-8 text-center text-muted">{t('Aucune période programmée.')}</p>;

  const raw = params.get('periode');
  const requested = raw === null ? undefined : Number(raw);
  const period = periods.find((p) => p.index === requested) ?? view.current ?? periods[0]!;
  const pos = periods.findIndex((p) => p.id === period.id);
  const s = summarizePeriod(period, ops, today, tontine.rules.graceDays);
  const go = (i: number) => {
    const p = periods[i];
    if (!p) return;
    params.set('periode', String(p.index));
    setParams(params, { replace: true });
  };
  const editable = tontine.status === 'active';
  const beneficiary = period.beneficiaryId ? view.memberById.get(period.beneficiaryId) : undefined;
  const periodOps = ops.filter((o) => o.periodId === period.id).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  const isFuture = compareISO(period.dueDate, today) > 0;

  async function toggleExemption(membershipId: string, exempted: boolean, name: string) {
    try {
      if (exempted) {
        await setExemption(period.id, membershipId, null);
        toast({ message: t('Dispense retirée pour {name}.', { name }) });
        return;
      }
      const r = await confirm({
        title: t('Dispenser {name} pour ce tour ?', { name }),
        message: t('Selon les règles du groupe. Sa cotisation ne sera plus attendue pour ce tour, et la collecte prévue sera réduite d’autant.'),
        confirmLabel: t('Dispenser'),
        reason: { label: t('Motif'), placeholder: t('Ex. décision de la réunion du 3 mars') },
      });
      if (r) {
        await setExemption(period.id, membershipId, r);
        toast({ message: t('{name} est dispensé·e pour ce tour.', { name }) });
      }
    } catch (e) {
      toast({ message: e instanceof DomainError ? e.message : t('Action impossible.'), tone: 'error' });
    }
  }

  const rows = [...s.members].sort((a, b) => {
    const order = { late: 0, partial: 1, due: 2, to_verify: 3, paid: 4, exempted: 5, not_eligible: 6 };
    return order[a.status] - order[b.status] || (view.memberById.get(a.membershipId)?.person.fullName ?? '').localeCompare(view.memberById.get(b.membershipId)?.person.fullName ?? '', 'fr');
  });

  return (
    <div className="grid grid-cols-1 gap-5 pb-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        {/* Navigation entre périodes */}
        <div className="mb-3 flex items-center gap-2">
          <IconButton label={t('Tour précédent')} onClick={() => go(pos - 1)} disabled={pos <= 0} className="bg-surface ring-1 ring-line">
            <ChevronLeft className="size-5" aria-hidden />
          </IconButton>
          <div className="min-w-0 flex-1 text-center" aria-live="polite">
            <p className="font-semibold">{tontine.rules.hasRotation ? t('Tour {n}', { n: period.index + 1 }) : t('Période {n}', { n: period.index + 1 })} · {formatDate(period.dueDate)}</p>
            <p className="text-[13.5px] text-muted">
              {period.id === view.current?.id ? t('En cours') : isFuture ? t('À venir') : t('Passée')} · {relativeDay(period.dueDate, today)}
            </p>
          </div>
          <IconButton label={t('Tour suivant')} onClick={() => go(pos + 1)} disabled={pos >= periods.length - 1} className="bg-surface ring-1 ring-line">
            <ChevronRight className="size-5" aria-hidden />
          </IconButton>
        </div>

        <Card className="mb-4 grid grid-cols-3 divide-x divide-line text-center">
          <Mini label={t('Attendu')} value={s.expected} />
          <Mini label={t('Confirmé')} value={s.confirmed} />
          <Mini label={t('Reste')} value={s.remaining} tone={s.remaining > 0 && !isFuture ? 'clay' : undefined} />
        </Card>

        <h3 className="sr-only">{t('Membres et cotisations')}</h3>
        <p className="mb-2 text-[14px] text-muted">{t('{paid} sur {total} ont payé', { paid: s.paidCount, total: s.payingCount })}{s.toVerify > 0 ? ` · ${t('{amount} à vérifier', { amount: formatMoney(s.toVerify) })}` : ''}</p>
        <Card className="divide-y divide-line">
          {rows.map((m) => {
            const mv = view.memberById.get(m.membershipId);
            if (!mv) return null;
            const exempted = m.status === 'exempted';
            const name = mv.person.fullName;
            return (
              <div key={m.membershipId} className="flex items-center gap-3 px-3 py-3 sm:px-4">
                <span className="hidden shrink-0 min-[400px]:block"><Avatar name={name} muted={exempted} /></span>
                <div className="min-w-0 flex-1">
                  <p className={cx('truncate font-semibold', exempted && 'text-muted')}>{name}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <StatusBadge status={m.status} late={m.isLate} />
                    {m.expected > 0 && m.confirmed > 0 && m.remaining > 0 && (
                      <span className="tabular text-[13.5px] text-muted">{t('{got} reçus · reste {left}', { got: formatMoney(m.confirmed), left: formatMoney(m.remaining) })}</span>
                    )}
                    {exempted && <span className="text-[13.5px] text-muted">{period.exempted.find((e) => e.membershipId === m.membershipId)?.reason}</span>}
                  </div>
                </div>
                {editable && m.remaining > 0 && m.status !== 'to_verify' && (
                  <Button size="sm" variant="quiet" onClick={() => openContribution({ tontineId: tontine.id, membershipId: m.membershipId, periodId: period.id })} aria-label={t('Encaisser la cotisation de {name}', { name })}>
                    {t('Encaisser')}
                  </Button>
                )}
                {editable && m.confirmed === 0 && m.toVerify === 0 && (
                  <IconButton label={exempted ? t('Retirer la dispense de {name}', { name }) : t('Dispenser {name} pour ce tour', { name })} onClick={() => toggleExemption(m.membershipId, exempted, name)}>
                    {exempted ? <Undo2 className="size-[18px]" aria-hidden /> : <MinusCircle className="size-[18px] text-faint" aria-hidden />}
                  </IconButton>
                )}
              </div>
            );
          })}
          {rows.length === 0 && <p className="p-4 text-muted">{t('Aucun membre n’est appelé à cotiser pour cette période.')}</p>}
        </Card>
      </div>

      <div className="flex flex-col gap-5">
        {tontine.rules.hasRotation && (
          <section aria-labelledby="dist">
            <h3 id="dist" className="mb-2 font-display text-[18px] font-semibold">{t('Distribution du tour')}</h3>
            <Card className="p-4">
              <div className="flex items-center gap-3">
                {beneficiary ? <Avatar name={beneficiary.person.fullName} size={44} /> : <span className="size-11 rounded-full bg-ivory-deep" />}
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold tracking-wide text-muted uppercase">{t('Bénéficiaire')}</p>
                  <p className="truncate font-semibold">{beneficiary?.person.fullName ?? t('Non défini')}</p>
                  {beneficiary && beneficiary.status !== 'active' && <p className="text-[13.5px] text-clay-700">{t('Ce membre n’est plus actif : ajustez l’ordre de passage.')}</p>}
                </div>
              </div>
              {s.payout ? (
                <button type="button" onClick={() => openOperation(s.payout!.id)} className="press mt-3 flex w-full items-center gap-2 rounded-[14px] bg-sage-50 px-3 py-3 text-left text-[15px] text-forest hover:bg-sage-100">
                  <CheckCircle2 className="size-5 shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1">
                    {t('{amount} remis le {date}', { amount: formatMoney(s.payout.amount), date: formatDate(s.payout.date) })}
                    {s.payout.method && <span className="text-muted"> · {methodLabel(s.payout.method)}</span>}
                  </span>
                </button>
              ) : (
                <>
                  <dl className="mt-3 divide-y divide-line">
                    <KeyValue label={t('Montant prévu')} value={formatMoney(s.expected)} />
                    <KeyValue label={t('Déjà collecté')} value={formatMoney(s.confirmed)} strong />
                  </dl>
                  {editable && beneficiary && (
                    <Button className="mt-3" block variant={isFuture ? 'secondary' : 'primary'} icon={<Gift className="size-5" aria-hidden />} onClick={() => openPayout(tontine.id, period.id)}>
                      {t('Enregistrer la distribution')}
                    </Button>
                  )}
                  <p className="mt-2 text-[13px] text-muted">{t('Une distribution n’est jamais marquée automatiquement : enregistrez-la quand la somme a été remise.')}</p>
                </>
              )}
            </Card>
          </section>
        )}

        <section aria-labelledby="ops-period">
          <h3 id="ops-period" className="mb-2 font-display text-[18px] font-semibold">{t('Opérations de ce tour')}</h3>
          {periodOps.length === 0 ? (
            <Card className="p-4 text-[15px] text-muted">{t('Aucune opération enregistrée pour le moment.')}</Card>
          ) : (
            <Card className="divide-y divide-line">
              {periodOps.map((o) => (
                <button key={o.id} type="button" onClick={() => openOperation(o.id)} className="press flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-ivory/60">
                  <div className="min-w-0 flex-1">
                    <p className={cx('truncate text-[15px]', o.status === 'voided' && 'text-faint line-through')}>
                      {o.type === 'payout' ? t('Distribution') : view.memberById.get(o.membershipId ?? '')?.person.fullName}
                    </p>
                    <p className="text-[13px] text-muted">
                      {formatDate(o.date)}{o.method ? ` · ${methodLabel(o.method)}` : ''}{o.status === 'to_verify' ? ` · ${t('à vérifier')}` : ''}{o.status === 'voided' ? ` · ${t('annulée')}` : ''}
                    </p>
                  </div>
                  <span className={cx('tabular font-semibold', o.status === 'voided' && 'text-faint line-through', o.type === 'payout' && 'text-clay-700')}>
                    {o.type === 'payout' ? '−' : '+'}{formatMoney(o.amount)}
                  </span>
                </button>
              ))}
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}

function Mini({ label, value, tone }: { label: string; value: number; tone?: 'clay' }) {
  return (
    <div className="min-w-0 px-2 py-3">
      <p className="text-[13px] text-muted">{label}</p>
      {/* Le montant et la devise sur deux lignes : « 160 000 FCFA » ne se coupe jamais au milieu sur 360 px. */}
      <p className={cx('tabular font-display text-[17px] leading-tight font-semibold sm:text-[19px]', tone === 'clay' ? 'text-clay-700' : 'text-ink')}>
        {formatAmount(value)}
        <span className="block font-sans text-[12px] font-medium text-muted sm:ml-1 sm:inline">FCFA</span>
      </p>
    </div>
  );
}
