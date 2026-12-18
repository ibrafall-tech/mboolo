import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Plus, ChevronRight } from 'lucide-react';
import { useAllBundles } from '@/data/hooks';
import { buildView, type TontineView } from '@/features/model';
import { useToday } from '@/lib/useNetwork';
import { ButtonLink } from '@/ui/Button';
import { Card, EmptyState, PageSkeleton, Pill, Progress, TurnRing } from '@/ui/misc';
import { formatMoney, percent } from '@/domain/money';
import { formatDateShort } from '@/domain/dates';
import { frequencyLabel, statusLabel, typeLabel } from '@/i18n/labels';
import { t, plural } from '@/i18n';
import { cx } from '@/lib/cx';
import { PageHeader } from '@/ui/PageHeader';

type Filter = 'current' | 'closed';

export default function TontinesList() {
  const bundles = useAllBundles();
  const today = useToday();
  const [filter, setFilter] = useState<Filter>('current');
  const views = useMemo(() => (bundles ?? []).map((b) => buildView(b, today)), [bundles, today]);
  if (bundles === undefined) return <PageSkeleton />;

  const current = views.filter((v) => v.bundle.tontine.status !== 'closed');
  const closed = views.filter((v) => v.bundle.tontine.status === 'closed');
  const shown = filter === 'current' ? current : closed;

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={t('Tontines')}
        subtitle={plural(current.length, '{n} en cours', '{n} en cours')}
        action={<ButtonLink to="/tontines/nouvelle" size="sm" icon={<Plus className="size-5" aria-hidden />}>{t('Nouvelle')}</ButtonLink>}
      />
      {closed.length > 0 && (
        <div role="tablist" aria-label={t('Filtrer')} className="mx-5 mb-4 inline-flex rounded-full bg-ivory-deep p-1 lg:mx-0">
          {(['current', 'closed'] as const).map((f) => (
            <button
              key={f}
              role="tab"
              type="button"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cx('press h-10 rounded-full px-4 text-[15px] font-semibold', filter === f ? 'bg-surface text-forest shadow-soft' : 'text-muted')}
            >
              {f === 'current' ? t('En cours ({n})', { n: current.length }) : t('Terminées ({n})', { n: closed.length })}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 ? (
        <Card className="mx-5 lg:mx-0">
          <EmptyState title={t('Aucune tontine en cours')} action={<ButtonLink to="/tontines/nouvelle" icon={<Plus className="size-5" aria-hidden />}>{t('Créer une tontine')}</ButtonLink>}>
            {t('Une tontine tournante, une épargne collective ou un fonctionnement sur mesure.')}
          </EmptyState>
        </Card>
      ) : (
        <ul className="grid grid-cols-1 gap-3 px-5 md:grid-cols-2 lg:px-0">
          {shown.map((v) => (
            <li key={v.bundle.tontine.id}>
              <TontineRow v={v} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TontineRow({ v }: { v: TontineView }) {
  const { tontine, periods, members } = v.bundle;
  const s = v.currentSummary;
  const activeMembers = members.filter((m) => m.status === 'active').length;
  const done = tontine.rules.hasRotation ? v.payoutsDone : (v.current?.index ?? 0);
  return (
    <Link to={`/tontines/${tontine.id}`} className="press group block rounded-[22px] bg-surface p-4 shadow-soft ring-1 ring-line/70 hover:ring-sage-200">
      <div className="flex items-start gap-3">
        <div className="relative shrink-0">
          <TurnRing done={done} total={periods.length} size={52} />
          <span className="tabular absolute inset-0 flex items-center justify-center text-[12px] font-bold text-forest">
            {done}/{periods.length}
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-[17px] font-semibold text-ink">{tontine.name}</h2>
            {tontine.status !== 'active' && <Pill tone={tontine.status === 'paused' ? 'ochre' : 'neutral'}>{statusLabel(tontine.status)}</Pill>}
            {tontine.isDemo && <Pill tone="ochre">{t('Démo')}</Pill>}
          </div>
          <p className="truncate text-[14px] text-muted">
            {typeLabel(tontine.type)} · {formatMoney(tontine.rules.amount)} · {frequencyLabel(tontine.rules.frequency).toLowerCase()} · {plural(activeMembers, '{n} membre', '{n} membres')}
          </p>
        </div>
        <ChevronRight className="mt-3 size-5 shrink-0 text-faint transition-transform group-hover:translate-x-0.5" aria-hidden />
      </div>
      {tontine.status !== 'closed' && s && v.current && (
        <div className="mt-4">
          <div className="mb-1.5 flex items-baseline justify-between gap-2 text-[14px]">
            <span className="text-muted">{t('Tour {n} · {date}', { n: v.current.index + 1, date: formatDateShort(v.current.dueDate) })}</span>
            <span className="tabular font-semibold text-ink">
              {formatMoney(s.confirmed)} <span className="font-normal text-muted">/ {formatMoney(s.expected)}</span>
            </span>
          </div>
          <Progress value={percent(s.expected - s.remaining, s.expected)} pending={percent(s.toVerify, s.expected)} label={t('Collecte du tour en cours')} />
          {s.lateCount > 0 && <p className="mt-1.5 text-[13.5px] font-semibold text-clay-700">{plural(s.lateCount, '{n} cotisation en retard', '{n} cotisations en retard')}</p>}
        </div>
      )}
      {tontine.status === 'closed' && (
        <p className="mt-3 text-[14px] text-muted">{t('Clôturée · {amount} distribués', { amount: formatMoney(v.balance.payouts) })}</p>
      )}
    </Link>
  );
}
