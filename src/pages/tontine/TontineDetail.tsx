import { useMemo } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { HandCoins, Gift, PauseCircle, Lock } from 'lucide-react';
import { useBundle } from '@/data/hooks';
import { buildView } from '@/features/model';
import { useActions } from '@/features/actions/ActionsProvider';
import { useToday } from '@/lib/useNetwork';
import { PageHeader } from '@/ui/PageHeader';
import { ButtonLink } from '@/ui/Button';
import { EmptyState, PageSkeleton, Pill, Progress } from '@/ui/misc';
import { formatMoney, percent } from '@/domain/money';
import { compareISO, formatDate } from '@/domain/dates';
import { frequencyLabel, statusLabel, typeLabel } from '@/i18n/labels';
import { t, plural } from '@/i18n';
import { cx } from '@/lib/cx';
import PeriodTab from './PeriodTab';
import RotationTab from './RotationTab';
import MembersTab from './MembersTab';
import HistoryTab from './HistoryTab';
import SettingsTab from './SettingsTab';

type Tab = 'tour' | 'rotation' | 'membres' | 'historique' | 'reglages';

export default function TontineDetail() {
  const { id } = useParams();
  const bundle = useBundle(id);
  const today = useToday();
  const [params, setParams] = useSearchParams();
  const { openContribution, openPayout, openWithdrawal } = useActions();
  const view = useMemo(() => (bundle ? buildView(bundle, today) : undefined), [bundle, today]);

  if (bundle === undefined) return <PageSkeleton />;
  if (bundle === null || !view) {
    return (
      <EmptyState title={t('Tontine introuvable')} action={<ButtonLink to="/tontines">{t('Voir mes tontines')}</ButtonLink>}>
        {t('Elle a peut-être été supprimée de cet appareil lors d’une restauration.')}
      </EmptyState>
    );
  }

  const { tontine, periods, members } = bundle;
  const rotation = tontine.rules.hasRotation;
  const tabs: { key: Tab; label: string }[] = [
    { key: 'tour', label: rotation ? t('Tour en cours') : t('Période') },
    ...(rotation ? [{ key: 'rotation' as Tab, label: t('Bénéficiaires') }] : []),
    { key: 'membres', label: t('Membres') },
    { key: 'historique', label: t('Historique') },
    { key: 'reglages', label: t('Réglages') },
  ];
  const tab = (tabs.find((x) => x.key === params.get('onglet'))?.key ?? 'tour') as Tab;
  const setTab = (k: Tab) => {
    params.set('onglet', k);
    params.delete('periode');
    setParams(params, { replace: true });
  };

  const s = view.currentSummary;
  const activeCount = members.filter((m) => m.status === 'active').length;
  const closed = tontine.status === 'closed';
  const paused = tontine.status === 'paused';
  const beneficiary = view.nextPayout?.beneficiaryId ? view.memberById.get(view.nextPayout.beneficiaryId) : undefined;
  const payoutDue = view.nextPayout && compareISO(view.nextPayout.dueDate, today) <= 0;

  return (
    <div className="animate-fade-in">
      <PageHeader
        back={{ to: '/tontines', label: t('Tontines') }}
        title={tontine.name}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {typeLabel(tontine.type)} · {formatMoney(tontine.rules.amount)} {frequencyLabel(tontine.rules.frequency).toLowerCase()} · {plural(activeCount, '{n} membre', '{n} membres')}
            {tontine.status !== 'active' && <Pill tone={paused ? 'ochre' : 'neutral'}>{statusLabel(tontine.status)}</Pill>}
            {tontine.isDemo && <Pill tone="ochre">{t('Démo')}</Pill>}
          </span>
        }
      />

      {/* Synthèse : où en est-on ? */}
      <section aria-label={t('Synthèse')} className="mx-5 mb-5 rounded-[24px] bg-surface p-5 shadow-soft ring-1 ring-line/70 lg:mx-0">
        {closed ? (
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 size-5 text-muted" aria-hidden />
            <div>
              <p className="font-semibold">{t('Tontine clôturée')}{tontine.closedAt ? ` · ${formatDate(tontine.closedAt.slice(0, 10))}` : ''}</p>
              <p className="tabular text-[15px] text-muted">
                {t('{received} reçus · {paid} distribués', { received: formatMoney(view.balance.contributions), paid: formatMoney(view.balance.payouts + view.balance.withdrawals) })}
              </p>
            </div>
          </div>
        ) : (
          <>
            {paused && (
              <p className="mb-4 flex items-center gap-2 rounded-[14px] bg-ochre-100 px-3 py-2 text-[14.5px] text-ochre-700">
                <PauseCircle className="size-4 shrink-0" aria-hidden />
                {t('Tontine suspendue : aucune nouvelle cotisation n’est attendue. Reprenez-la depuis les réglages.')}
              </p>
            )}
            <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
              <div>
                {view.current && (
                  <p className="eyebrow">
                    {rotation ? t('Tour {n} sur {total}', { n: view.current.index + 1, total: periods.length }) : t('Période {n} sur {total}', { n: view.current.index + 1, total: periods.length })} · {t('échéance le {date}', { date: formatDate(view.current.dueDate) })}
                  </p>
                )}
                {s && (
                  <>
                    <p className="tabular mt-2 font-display text-[30px] leading-none font-semibold text-ink">
                      {formatMoney(s.confirmed)}
                      <span className="ml-1.5 font-sans text-[15px] font-medium text-muted">{t('confirmés sur {amount}', { amount: formatMoney(s.expected) })}</span>
                    </p>
                    <Progress className="mt-3" value={percent(s.expected - s.remaining, s.expected)} pending={percent(s.toVerify, s.expected)} label={t('Collecte confirmée')} />
                    <p className="mt-2 text-[15px] text-muted">
                      {s.remaining > 0 ? t('Il reste {amount} à recevoir', { amount: formatMoney(s.remaining) }) : t('Collecte complète')}
                      {s.toVerify > 0 && ` · ${t('{amount} à vérifier', { amount: formatMoney(s.toVerify) })}`}
                    </p>
                  </>
                )}
                {rotation && beneficiary && (
                  <p className="mt-3 text-[15px]">
                    <Gift className="mr-1.5 inline size-4 align-[-2px] text-clay-700" aria-hidden />
                    {t('Prochain bénéficiaire')} : <strong className="font-semibold">{beneficiary.person.fullName}</strong>
                    <span className="text-muted"> · {t('tour {n}', { n: view.nextPayout!.index + 1 })}</span>
                  </p>
                )}
                {!rotation && (
                  <p className="mt-3 text-[15px]">
                    {t('Solde comptable')} : <strong className="tabular font-semibold">{formatMoney(view.balance.balance)}</strong>
                    {tontine.rules.goal ? <span className="text-muted"> · {t('objectif {amount}', { amount: formatMoney(tontine.rules.goal) })}</span> : null}
                  </p>
                )}
              </div>
              {tontine.status === 'active' && (
                <div className="flex gap-2 md:flex-col">
                  <button type="button" onClick={() => openContribution({ tontineId: tontine.id })} className="press flex h-12 flex-1 md:flex-none items-center justify-center gap-2 rounded-[14px] bg-forest px-5 font-semibold text-white hover:bg-forest-900">
                    <HandCoins className="size-5" aria-hidden /> {t('Encaisser')}
                  </button>
                  {rotation && view.nextPayout && (
                    <button type="button" onClick={() => openPayout(tontine.id, view.nextPayout?.id)} className={cx('press flex h-12 flex-1 md:flex-none items-center justify-center gap-2 rounded-[14px] px-5 font-semibold', payoutDue ? 'bg-clay-100 text-clay-700 hover:bg-clay-200' : 'bg-sage-50 text-forest hover:bg-sage-100')}>
                      <Gift className="size-5" aria-hidden /> {t('Distribuer')}
                    </button>
                  )}
                  {!rotation && tontine.rules.allowWithdrawals && (
                    <button type="button" onClick={() => openWithdrawal(tontine.id)} className="press flex h-12 flex-1 md:flex-none items-center justify-center gap-2 rounded-[14px] bg-sage-50 px-5 font-semibold text-forest hover:bg-sage-100">
                      <Gift className="size-5" aria-hidden /> {t('Retrait')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </section>

      {/* Onglets */}
      <div className="mb-4">
        <div role="tablist" aria-label={t('Sections de la tontine')} className="scrollbar-none flex gap-1 overflow-x-auto border-b border-line px-5 lg:px-0">
          {tabs.map((x) => (
            <button
              key={x.key}
              id={`tab-${x.key}`}
              role="tab"
              type="button"
              aria-selected={tab === x.key}
              aria-controls={`panel-${x.key}`}
              onClick={() => setTab(x.key)}
              className={cx(
                'press relative h-12 shrink-0 px-3 text-[15px] font-semibold whitespace-nowrap',
                tab === x.key ? 'text-forest after:absolute after:inset-x-2 after:bottom-0 after:h-[3px] after:rounded-full after:bg-forest' : 'text-muted hover:text-ink',
              )}
            >
              {x.label}
            </button>
          ))}
        </div>
      </div>

      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="px-5 lg:px-0">
        {tab === 'tour' && <PeriodTab view={view} today={today} />}
        {tab === 'rotation' && <RotationTab view={view} today={today} />}
        {tab === 'membres' && <MembersTab view={view} today={today} />}
        {tab === 'historique' && <HistoryTab view={view} />}
        {tab === 'reglages' && <SettingsTab view={view} />}
      </div>
    </div>
  );
}
