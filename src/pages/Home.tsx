import { useMemo } from 'react';
import { Link } from 'react-router';
import { Bell, Check, ChevronRight, Plus, Gift, HandCoins, CalendarClock } from 'lucide-react';
import { useAllBundles, useActivity, useSetting } from '@/data/hooks';
import { buildView, agendaItems, computeReminders, type TontineView } from '@/features/model';
import { useActions } from '@/features/actions/ActionsProvider';
import { useToday } from '@/lib/useNetwork';
import { Avatar, Card, EmptyState, PageSkeleton, Progress, SectionTitle, StatusBadge } from '@/ui/misc';
import { ButtonLink, Button } from '@/ui/Button';
import { formatAmount, formatMoney, percent } from '@/domain/money';
import { compareISO, diffDays, formatDateShort, formatWeekday, relativeDay } from '@/domain/dates';
import { describeActivity, isFinancial } from '@/i18n/activity';
import { summarizePeriod } from '@/domain/ledger';
import { t, plural } from '@/i18n';
import { cx } from '@/lib/cx';

function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? t('Bonsoir') : h < 18 ? t('Bonjour') : t('Bonsoir');
}

/** Ordonne les tontines par urgence : retards, puis échéance la plus proche. */
function urgency(v: TontineView, today: string): number {
  if (v.bundle.tontine.status !== 'active') return 1e9;
  const late = v.totals.lateCount > 0 ? -1e6 : 0;
  const d = v.current ? diffDays(v.current.dueDate, today) : 1e6;
  return late + d;
}

export default function Home() {
  const bundles = useAllBundles();
  const profile = useSetting<{ name?: string }>('profile', {});
  const reminderDays = useSetting<number>('reminderDays', 3);
  const activity = useActivity(undefined, 40);
  const today = useToday();
  const { openContribution, openPayout, openOperation } = useActions();

  const views = useMemo(() => (bundles ?? []).map((b) => buildView(b, today)), [bundles, today]);
  const active = useMemo(() => views.filter((v) => v.bundle.tontine.status === 'active').sort((a, b) => urgency(a, today) - urgency(b, today)), [views, today]);

  if (bundles === undefined) return <PageSkeleton />;

  const name = profile?.name;
  const header = (
    <header className="flex items-start justify-between gap-3 px-5 pt-6 pb-4 lg:px-0 lg:pt-10">
      <div>
        <p className="text-[15px] text-muted first-letter:uppercase">{formatWeekday(today)}</p>
        <h1 className="font-display text-[30px] leading-tight font-semibold text-ink">
          {greeting()}
          {name ? `, ${name}` : ''}
        </h1>
      </div>
      <RemindersBell views={views} today={today} days={reminderDays ?? 3} />
    </header>
  );

  if (views.filter((v) => v.bundle.tontine.status !== 'closed').length === 0) {
    return (
      <div>
        {header}
        <Card className="mx-5 lg:mx-0">
          <EmptyState
            title={views.length ? t('Aucune tontine en cours') : t('Créons votre première tontine')}
            action={<ButtonLink to="/tontines/nouvelle" icon={<Plus className="size-5" aria-hidden />}>{t('Nouvelle tontine')}</ButtonLink>}
          >
            {t('En quelques étapes : le fonctionnement, les membres, le montant et l’ordre de passage.')}
          </EmptyState>
        </Card>
      </div>
    );
  }

  const totalReceived = active.reduce((a, v) => a + v.totals.confirmed, 0);
  const totalRemaining = active.reduce((a, v) => a + v.totals.remainingToDate, 0);

  // Cotisations à suivre : retards, partiels du tour en cours, versements à vérifier.
  const followUps = active.flatMap((v) =>
    v.bundle.periods
      .filter((p) => compareISO(p.dueDate, today) < 0 || p.id === v.current?.id)
      .flatMap((p) =>
        summarizePeriod(p, v.bundle.ops, today, v.bundle.tontine.rules.graceDays)
          .members.filter((m) => m.isLate || m.status === 'to_verify' || (m.status === 'partial' && p.id === v.current?.id))
          .map((m) => ({ v, period: p, m })),
      ),
  );
  const followUpsSorted = followUps.sort((a, b) => Number(b.m.isLate) - Number(a.m.isLate) || compareISO(a.period.dueDate, b.period.dueDate));

  const upcoming = agendaItems(active, today).filter((i) => compareISO(i.date, today) >= 0 && !i.done).slice(0, 4);
  const recent = (activity ?? []).filter(isFinancial).slice(0, 5);

  return (
    <div className="animate-fade-in">
      {header}

      {/* 1. Ce qui demande une action : la tontine la plus urgente d'abord */}
      <section aria-label={t('Tontines en cours')} className="mb-7">
        <div className="scrollbar-none flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 lg:grid lg:grid-cols-2 lg:overflow-visible lg:px-0">
          {active.map((v, i) => (
            <FocusCard key={v.bundle.tontine.id} v={v} today={today} primary={i === 0} onCollect={() => openContribution({ tontineId: v.bundle.tontine.id })} onPayout={() => openPayout(v.bundle.tontine.id, v.nextPayout?.id)} single={active.length === 1} />
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-7 px-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:px-0">
        <div className="flex flex-col gap-7">
          {/* 2. Aperçu financier */}
          <section aria-labelledby="apercu">
            <h2 id="apercu" className="sr-only">{t('Aperçu')}</h2>
            <Card className="grid grid-cols-3 divide-x divide-line">
              <Stat label={plural(active.length, 'Tontine active', 'Tontines actives')} value={String(active.length)} />
              <Stat label={t('Total reçu')} value={formatAmount(totalReceived)} unit="FCFA" />
              <Stat label={t('Reste à recevoir')} value={formatAmount(totalRemaining)} unit="FCFA" tone={totalRemaining > 0 ? 'clay' : undefined} />
            </Card>
          </section>

          {/* 3. Cotisations à suivre */}
          <section aria-labelledby="suivre">
            <SectionTitle id="suivre">{t('Cotisations à suivre')}</SectionTitle>
            {followUpsSorted.length === 0 ? (
              <Card className="flex items-center gap-3 p-4 text-[15px] text-muted">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sage-100 text-forest"><Check className="size-5" aria-hidden /></span>
                {t('Tout le monde est à jour. Rien à relancer pour le moment.')}
              </Card>
            ) : (
              <Card as="section" className="divide-y divide-line">
                {followUpsSorted.slice(0, 6).map(({ v, period, m }) => {
                  const mv = v.memberById.get(m.membershipId);
                  if (!mv) return null;
                  return (
                    <div key={`${period.id}:${m.membershipId}`} className="flex items-center gap-3 px-4 py-3">
                      <span className="hidden sm:block"><Avatar name={mv.person.fullName} /></span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{mv.person.fullName}</p>
                        <p className="flex flex-wrap items-center gap-x-2">
                          <StatusBadge status={m.status} late={m.isLate} compact />
                          <span className="tabular text-[13.5px] whitespace-nowrap text-muted">{m.status === 'to_verify' ? formatMoney(m.toVerify) : t('reste {amount}', { amount: formatMoney(m.remaining) })}</span>
                        </p>
                        <p className="truncate text-[13.5px] text-muted">
                          {v.bundle.tontine.name} · {v.bundle.tontine.rules.hasRotation ? t('tour {n}', { n: period.index + 1 }) : t('période {n}', { n: period.index + 1 })}
                        </p>
                      </div>
                      {m.status === 'to_verify' ? (
                        <Button size="sm" variant="quiet" onClick={() => { const op = v.bundle.ops.find((o) => o.periodId === period.id && o.membershipId === m.membershipId && o.status === 'to_verify'); if (op) openOperation(op.id); }}>
                          {t('Vérifier')}
                        </Button>
                      ) : (
                        <Button size="sm" variant="quiet" onClick={() => openContribution({ tontineId: v.bundle.tontine.id, membershipId: m.membershipId, periodId: period.id })}>
                          {t('Encaisser')}
                        </Button>
                      )}
                    </div>
                  );
                })}
                {followUpsSorted.length > 6 && (
                  <p className="px-4 py-3 text-[14px] text-muted">{t('et {n} autres — voir chaque tontine', { n: followUpsSorted.length - 6 })}</p>
                )}
              </Card>
            )}
          </section>
        </div>

        <div className="flex flex-col gap-7">
          {/* 4. Prochaines échéances */}
          <section aria-labelledby="echeances">
            <SectionTitle id="echeances" action={<Link to="/agenda" className="press rounded-full px-2 py-1 text-[15px] font-semibold text-forest">{t('Agenda')}</Link>}>
              {t('Prochaines échéances')}
            </SectionTitle>
            {upcoming.length === 0 ? (
              <Card className="p-4 text-[15px] text-muted">{t('Aucune échéance à venir.')}</Card>
            ) : (
              <Card className="divide-y divide-line">
                {upcoming.map((i) => (
                  <Link key={i.key} to={`/tontines/${i.tontineId}?periode=${i.turn - 1}`} className="press flex items-center gap-3 px-4 py-3 hover:bg-ivory/60">
                    <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-[12px]', i.kind === 'payout' ? 'bg-clay-100 text-clay-700' : 'bg-sage-100 text-forest')}>
                      {i.kind === 'payout' ? <Gift className="size-5" aria-hidden /> : <HandCoins className="size-5" aria-hidden />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="leading-snug font-semibold break-words">
                        {i.kind === 'payout' ? t('Distribution à {name}', { name: i.title }) : i.rotation ? t('Cotisations · tour {n}', { n: i.turn }) : t('Cotisations · période {n}', { n: i.turn })}
                      </p>
                      <p className="truncate text-[14px] text-muted">{i.tontineName}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[14px] font-semibold text-ink">{relativeDay(i.date, today)}</p>
                      <p className="tabular text-[13px] text-muted">{formatMoney(i.amount)}</p>
                    </div>
                  </Link>
                ))}
              </Card>
            )}
          </section>

          {/* 5. Dernières opérations */}
          <section aria-labelledby="recent">
            <SectionTitle id="recent" action={<Link to="/journal" className="press rounded-full px-2 py-1 text-[15px] font-semibold text-forest">{t('Tout voir')}</Link>}>
              {t('Dernières opérations')}
            </SectionTitle>
            {recent.length === 0 ? (
              <Card className="p-4 text-[15px] text-muted">{t('Les cotisations et distributions enregistrées apparaîtront ici.')}</Card>
            ) : (
              <Card className="divide-y divide-line">
                {recent.map((a) => (
                  <div key={a.id} className="flex items-start gap-3 px-4 py-3">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-sage" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] leading-snug">{describeActivity(a)}</p>
                      <p className="text-[13px] text-muted">{relativeDay(a.at.slice(0, 10), today)} · {views.find((v) => v.bundle.tontine.id === a.tontineId)?.bundle.tontine.name}</p>
                    </div>
                  </div>
                ))}
              </Card>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, unit, tone }: { label: string; value: string; unit?: string; tone?: 'clay' }) {
  return (
    <div className="min-w-0 px-3 py-4 sm:px-4">
      <p className="text-[13px] leading-tight text-muted">{label}</p>
      <p className={cx('tabular mt-1 font-display text-[18px] leading-tight font-semibold sm:text-[21px]', tone === 'clay' ? 'text-clay-700' : 'text-ink')}>
        {value}
        {unit && <span className="block font-sans text-[12px] font-medium text-muted sm:ml-1 sm:inline">{unit}</span>}
      </p>
    </div>
  );
}

function FocusCard({ v, today, onCollect, onPayout, single, primary }: { v: TontineView; today: string; onCollect: () => void; onPayout: () => void; single: boolean; primary: boolean }) {
  const { tontine, periods } = v.bundle;
  const s = v.currentSummary;
  const c = v.current;
  const beneficiary = v.nextPayout?.beneficiaryId ? v.memberById.get(v.nextPayout.beneficiaryId)?.person.fullName : undefined;
  const payoutDue = v.nextPayout && compareISO(v.nextPayout.dueDate, today) <= 0;
  const dueIn = c ? diffDays(c.dueDate, today) : 0;
  // La tontine la plus urgente est mise en avant (fond vert) ; les autres restent sobres.
  const k = primary
    ? { card: 'bg-forest text-white shadow-raise', eyebrow: 'text-sage-200', soft: 'text-white/85', faint: 'text-white/60', chip: 'bg-white/10', accent: 'text-clay-200', late: 'text-clay-200', btn: 'bg-white text-forest hover:bg-ivory', btn2: 'bg-white/15 text-white hover:bg-white/25', ring: '#fff', link: 'focus-visible:outline-white' }
    : { card: 'bg-surface text-ink shadow-soft ring-1 ring-line/70', eyebrow: 'text-muted', soft: 'text-muted', faint: 'text-faint', chip: 'bg-ivory', accent: 'text-clay-700', late: 'text-clay-700', btn: 'bg-forest text-white hover:bg-forest-900', btn2: 'bg-clay-100 text-clay-700 hover:bg-clay-200', ring: '#244E43', link: '' };

  return (
    <article
      className={cx(
        'relative flex shrink-0 snap-center flex-col overflow-hidden rounded-[26px] p-5',
        k.card,
        single ? 'w-full' : 'w-[86%] max-w-[420px] sm:w-[400px] lg:w-auto lg:max-w-none',
      )}
    >
      <svg className={cx('pointer-events-none absolute -top-16 -right-16 size-56', primary ? 'opacity-[0.07]' : 'opacity-[0.04]')} viewBox="0 0 100 100" aria-hidden>
        <g transform="rotate(-90 50 50)">
          <circle cx="50" cy="50" r="36" fill="none" stroke={k.ring} strokeWidth="14" strokeLinecap="round" pathLength={100} strokeDasharray="11 9" />
        </g>
      </svg>
      <Link to={`/tontines/${tontine.id}`} className={cx('group relative -m-1 mb-3 flex items-center gap-2 rounded-[12px] p-1', k.link)}>
        <div className="min-w-0 flex-1">
          <p className={cx('text-[13px] font-semibold tracking-wide uppercase', k.eyebrow)}>
            {tontine.rules.hasRotation && c ? t('Tour {n} sur {total}', { n: c.index + 1, total: periods.length }) : c ? t('Période {n} sur {total}', { n: c.index + 1, total: periods.length }) : ''}
          </p>
          <h2 className="truncate font-display text-[22px] leading-tight font-semibold">{tontine.name}</h2>
        </div>
        <ChevronRight className="size-5 opacity-70 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>

      {c && s && (
        <>
          <p className={cx('relative flex items-center gap-1.5 text-[15px]', k.soft)}>
            <CalendarClock className="size-4" aria-hidden />
            {t('Échéance')} {formatDateShort(c.dueDate)}
            <span className={k.faint}>· {dueIn === 0 ? t("aujourd'hui") : dueIn > 0 ? t('dans {n} j', { n: dueIn }) : t('passée')}</span>
          </p>
          <div className="relative mt-4">
            <p className="tabular font-display text-[30px] leading-none font-semibold">
              {formatMoney(s.confirmed)}
              <span className={cx('ml-1.5 align-baseline font-sans text-[15px] font-medium', k.soft)}>/ {formatMoney(s.expected)}</span>
            </p>
            <Progress className="mt-3" tone={primary ? 'light' : 'forest'} value={percent(s.expected - s.remaining, s.expected)} pending={percent(s.toVerify, s.expected)} label={t('Collecte confirmée')} />
            <p className={cx('mt-2 text-[14.5px]', k.soft)}>
              {s.remaining > 0 ? t('Il reste {amount} à recevoir', { amount: formatMoney(s.remaining) }) : t('Collecte complète pour ce tour')}
              {s.lateCount > 0 && <span className={cx('ml-1 font-semibold', k.late)}>· {plural(s.lateCount, '{n} en retard', '{n} en retard')}</span>}
            </p>
          </div>
        </>
      )}

      {beneficiary && (
        <p className={cx('relative mt-4 flex items-center gap-2 rounded-[14px] px-3 py-2.5 text-[15px]', k.chip)}>
          <Gift className={cx('size-4 shrink-0', k.accent)} aria-hidden />
          <span className="min-w-0 truncate">
            {t('Prochain bénéficiaire')} : <strong className="font-semibold">{beneficiary}</strong>
          </span>
        </p>
      )}
      {!tontine.rules.hasRotation && tontine.rules.goal ? (
        <p className={cx('relative mt-4 rounded-[14px] px-3 py-2.5 text-[15px]', k.chip)}>
          {t('Objectif')} : {formatMoney(tontine.rules.goal)} · {percent(v.balance.balance, tontine.rules.goal)} %
        </p>
      ) : null}

      <div className="relative mt-auto flex gap-2 pt-5">
        <button type="button" onClick={onCollect} className={cx('press flex h-12 flex-1 items-center justify-center gap-2 rounded-[14px] font-semibold', k.btn)}>
          <HandCoins className="size-5" aria-hidden />
          {t('Encaisser')}
        </button>
        {payoutDue && (
          <button type="button" onClick={onPayout} className={cx('press flex h-12 flex-1 items-center justify-center gap-2 rounded-[14px] font-semibold', k.btn2)}>
            <Gift className="size-5" aria-hidden />
            {t('Distribuer')}
          </button>
        )}
      </div>
    </article>
  );
}

function RemindersBell({ views, today, days }: { views: TontineView[]; today: string; days: number }) {
  const n = computeReminders(views, today, days).length;
  return (
    <Link to="/rappels" aria-label={n ? t('Rappels ({n})', { n }) : t('Rappels')} className="press relative flex size-11 items-center justify-center rounded-full bg-surface text-forest shadow-soft ring-1 ring-line hover:bg-sage-50">
      <Bell className="size-5" aria-hidden />
      {n > 0 && (
        <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-clay-700 px-1 text-[11px] font-bold text-white">{n}</span>
      )}
    </Link>
  );
}
