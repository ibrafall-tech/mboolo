import { useMemo } from 'react';
import { Link } from 'react-router';
import { AlertCircle, Gift, Clock, Search, BellOff } from 'lucide-react';
import { useAllBundles, useSetting } from '@/data/hooks';
import { buildView, computeReminders, type Reminder } from '@/features/model';
import { useToday } from '@/lib/useNetwork';
import { PageHeader } from '@/ui/PageHeader';
import { Card, EmptyState, PageSkeleton } from '@/ui/misc';
import { formatDate } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { t, plural } from '@/i18n';

const ICON = { late: AlertCircle, payout: Gift, soon: Clock, verify: Search };

function text(r: Reminder): string {
  switch (r.level) {
    case 'late':
      return plural(Number(r.detail), '{n} cotisation en retard', '{n} cotisations en retard');
    case 'payout':
      return t('Distribution prévue pour {name} — à enregistrer une fois remise', { name: r.detail });
    case 'soon':
      return Number(r.detail) === 0 ? t("Échéance aujourd'hui") : plural(Number(r.detail), 'Échéance demain', 'Échéance dans {n} jours') + (r.date ? ` · ${formatDate(r.date)}` : '');
    case 'verify':
      return t('{amount} de versements à vérifier', { amount: formatMoney(Number(r.detail)) });
  }
}

export default function Reminders() {
  const bundles = useAllBundles();
  const today = useToday();
  const days = useSetting<number>('reminderDays', 3);
  const list = useMemo(() => computeReminders((bundles ?? []).map((b) => buildView(b, today)), today, days ?? 3), [bundles, today, days]);
  if (bundles === undefined) return <PageSkeleton />;
  return (
    <div className="animate-fade-in">
      <PageHeader back={{ to: '/plus', label: t('Plus') }} title={t('Rappels')} subtitle={t('Calculés sur cet appareil à partir de vos tontines.')} />
      <div className="px-5 pb-8 lg:px-0">
        {list.length === 0 ? (
          <Card><EmptyState icon={<BellOff className="size-7" />} title={t('Rien à signaler')}>{t('Aucun retard, aucune échéance proche, aucune distribution en attente.')}</EmptyState></Card>
        ) : (
          <Card className="divide-y divide-line">
            {list.map((r) => {
              const Icon = ICON[r.level];
              return (
                <Link key={r.key} to={`/tontines/${r.tontineId}`} className="press flex items-center gap-3 px-4 py-3.5 hover:bg-ivory/60">
                  <span className={`flex size-10 shrink-0 items-center justify-center rounded-[12px] ${r.level === 'late' || r.level === 'payout' ? 'bg-clay-100 text-clay-700' : r.level === 'verify' ? 'bg-slate-100 text-slate-700' : 'bg-sage-100 text-forest'}`}>
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{text(r)}</span>
                    <span className="block truncate text-[14px] text-muted">{r.title}</span>
                  </span>
                </Link>
              );
            })}
          </Card>
        )}
        <p className="mt-4 text-[14px] text-muted">
          {t('Réglez le délai de rappel et les notifications dans les')} <Link to="/parametres" className="font-semibold text-forest underline underline-offset-2">{t('paramètres')}</Link>.
        </p>
      </div>
    </div>
  );
}
