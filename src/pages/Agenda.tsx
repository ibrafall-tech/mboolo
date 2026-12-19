import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ChevronLeft, ChevronRight, Gift, HandCoins, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAllBundles } from '@/data/hooks';
import { agendaItems, buildView, type AgendaItem } from '@/features/model';
import { useToday } from '@/lib/useNetwork';
import { PageHeader } from '@/ui/PageHeader';
import { Card, EmptyState, PageSkeleton } from '@/ui/misc';
import { IconButton, ButtonLink } from '@/ui/Button';
import { addMonths, compareISO, formatMonthYear, formatWeekday, relativeDay } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { t } from '@/i18n';
import { cx } from '@/lib/cx';

type Mode = 'month' | 'timeline';
const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const WEEKDAY_NAMES = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

export default function Agenda() {
  const bundles = useAllBundles();
  const today = useToday();
  const [mode, setMode] = useState<Mode>('timeline');
  const [month, setMonth] = useState(today.slice(0, 7) + '-01');
  const [selected, setSelected] = useState(today);
  const [showPast, setShowPast] = useState(false);
  const items = useMemo(() => agendaItems((bundles ?? []).map((b) => buildView(b, today)), today), [bundles, today]);
  if (bundles === undefined) return <PageSkeleton />;

  const byDay = new Map<string, AgendaItem[]>();
  for (const i of items) byDay.set(i.date, [...(byDay.get(i.date) ?? []), i]);

  return (
    <div className="animate-fade-in">
      <PageHeader title={t('Agenda')} subtitle={t('Échéances, distributions et retards')} />
      <div className="px-5 lg:px-0">
        <div role="tablist" aria-label={t('Affichage')} className="mb-5 inline-flex rounded-full bg-ivory-deep p-1">
          {(['timeline', 'month'] as const).map((m) => (
            <button key={m} role="tab" type="button" aria-selected={mode === m} onClick={() => setMode(m)} className={cx('press h-10 rounded-full px-4 text-[15px] font-semibold', mode === m ? 'bg-surface text-forest shadow-soft' : 'text-muted')}>
              {m === 'timeline' ? t('Chronologie') : t('Mois')}
            </button>
          ))}
        </div>

        {items.length === 0 ? (
          <Card><EmptyState title={t('Rien de prévu')} action={<ButtonLink to="/tontines/nouvelle">{t('Nouvelle tontine')}</ButtonLink>}>{t('Les échéances de vos tontines en cours apparaîtront ici.')}</EmptyState></Card>
        ) : mode === 'timeline' ? (
          <Timeline items={items} today={today} showPast={showPast} onShowPast={() => setShowPast(true)} />
        ) : (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,420px)_1fr]">
            <Card className="p-4">
              <div className="mb-3 flex items-center justify-between">
                <IconButton label={t('Mois précédent')} onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft className="size-5" aria-hidden /></IconButton>
                <h2 className="font-display text-[18px] font-semibold first-letter:uppercase" aria-live="polite">{formatMonthYear(month)}</h2>
                <IconButton label={t('Mois suivant')} onClick={() => setMonth(addMonths(month, 1))}><ChevronRight className="size-5" aria-hidden /></IconButton>
              </div>
              <MonthGrid month={month} today={today} selected={selected} onSelect={setSelected} byDay={byDay} />
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted">
                <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-forest" />{t('Cotisations')}</span>
                <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-clay" />{t('Distribution')}</span>
                <span className="flex items-center gap-1.5"><span className="size-2 rounded-full ring-2 ring-clay-700" />{t('Retard')}</span>
              </div>
            </Card>
            <section aria-live="polite">
              <h2 className="mb-2 font-display text-[18px] font-semibold first-letter:uppercase">{formatWeekday(selected)}</h2>
              {(byDay.get(selected) ?? []).length === 0 ? (
                <Card className="p-4 text-muted">{t('Aucun événement ce jour-là.')}</Card>
              ) : (
                <Card className="divide-y divide-line">{byDay.get(selected)!.map((i) => <Row key={i.key} i={i} today={today} />)}</Card>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function Timeline({ items, today, showPast, onShowPast }: { items: AgendaItem[]; today: string; showPast: boolean; onShowPast: () => void }) {
  // Les retards restent visibles même s'ils sont passés.
  const late = items.filter((i) => compareISO(i.date, today) < 0 && (i.kind === 'late' || (i.kind === 'payout' && !i.done)));
  const list = items.filter((i) => (showPast ? true : compareISO(i.date, today) >= 0));
  const groups = new Map<string, AgendaItem[]>();
  for (const i of list) groups.set(i.date.slice(0, 7), [...(groups.get(i.date.slice(0, 7)) ?? []), i]);
  return (
    <div className="flex flex-col gap-6 pb-8">
      {!showPast && late.length > 0 && (
        <section aria-labelledby="late">
          <h2 id="late" className="eyebrow mb-2 text-clay-700">{t('À régulariser')}</h2>
          <Card className="divide-y divide-line">{late.map((i) => <Row key={i.key} i={i} today={today} />)}</Card>
        </section>
      )}
      {!showPast && (
        <button type="button" onClick={onShowPast} className="press self-start rounded-full px-1 text-[15px] font-semibold text-forest underline underline-offset-2">
          {t('Afficher aussi les périodes passées')}
        </button>
      )}
      {[...groups.entries()].map(([m, list]) => (
        <section key={m} aria-label={formatMonthYear(`${m}-01`)}>
          <h2 className="eyebrow mb-2 first-letter:uppercase">{formatMonthYear(`${m}-01`)}</h2>
          <Card className="divide-y divide-line">{list.map((i) => <Row key={i.key} i={i} today={today} />)}</Card>
        </section>
      ))}
    </div>
  );
}

function Row({ i, today }: { i: AgendaItem; today: string }) {
  const Icon = i.done ? CheckCircle2 : i.kind === 'payout' ? Gift : i.kind === 'late' ? AlertCircle : HandCoins;
  return (
    <Link to={`/tontines/${i.tontineId}?periode=${i.turn - 1}`} className="press flex items-center gap-3 px-4 py-3 hover:bg-ivory/60">
      <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-[12px]', i.done ? 'bg-sage-50 text-sage' : i.kind === 'payout' ? 'bg-clay-100 text-clay-700' : i.kind === 'late' ? 'bg-clay-100 text-clay-700' : 'bg-sage-100 text-forest')}>
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className={cx('leading-snug font-semibold break-words', i.done && 'text-muted')}>
          {i.kind === 'payout' ? (i.done ? t('Distribué à {name}', { name: i.title }) : t('Distribution à {name}', { name: i.title })) : (i.rotation ? t('Cotisations · tour {n}', { n: i.turn }) : t('Cotisations · période {n}', { n: i.turn }))}
          {i.kind === 'late' && <span className="font-semibold text-clay-700"> · {t('retards')}</span>}
        </p>
        <p className="text-[13.5px] leading-snug break-words text-muted">{i.tontineName}{i.detail ? ` · ${t('{d} payés', { d: i.detail })}` : ''}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[14px] font-semibold">{relativeDay(i.date, today)}</p>
        <p className="tabular text-[13px] text-muted">{formatMoney(i.amount)}</p>
      </div>
    </Link>
  );
}

function MonthGrid({ month, today, selected, onSelect, byDay }: { month: string; today: string; selected: string; onSelect: (d: string) => void; byDay: Map<string, AgendaItem[]> }) {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const first = new Date(Date.UTC(y, m - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => `${month.slice(0, 8)}${String(i + 1).padStart(2, '0')}`)];
  return (
    <div role="grid" aria-label={formatMonthYear(month)}>
      <div role="row" className="mb-1 grid grid-cols-7 text-center text-[12px] font-semibold text-muted">
        {WEEKDAYS.map((d, i) => <span key={i} role="columnheader" aria-label={WEEKDAY_NAMES[i]}>{d}</span>)}
      </div>
      <div role="row" className="grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          if (!d) return <span key={`e${i}`} />;
          const ev = byDay.get(d) ?? [];
          const hasDue = ev.some((e) => e.kind !== 'payout');
          const hasPayout = ev.some((e) => e.kind === 'payout');
          const hasLate = ev.some((e) => e.kind === 'late');
          const isSel = d === selected;
          return (
            <button
              key={d}
              role="gridcell"
              type="button"
              aria-selected={isSel}
              aria-label={`${formatWeekday(d)}${ev.length ? `, ${ev.length} ${t('événement(s)')}` : ''}`}
              onClick={() => onSelect(d)}
              className={cx('press relative flex aspect-square min-h-11 flex-col items-center justify-center rounded-[12px] text-[15px]', isSel ? 'bg-forest font-semibold text-white' : d === today ? 'bg-sage-100 font-semibold text-forest' : 'hover:bg-ivory')}
            >
              {Number(d.slice(8))}
              {ev.length > 0 && (
                <span className="absolute bottom-1.5 flex gap-0.5" aria-hidden>
                  {hasDue && <span className={cx('size-1.5 rounded-full', isSel ? 'bg-white' : hasLate ? 'bg-clay-700' : 'bg-forest')} />}
                  {hasPayout && <span className={cx('size-1.5 rounded-full', isSel ? 'bg-clay-200' : 'bg-clay')} />}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
