import { HandCoins, Gift, ArrowDownToLine, Scale } from 'lucide-react';
import type { TontineView } from './model';
import { useActions } from './actions/ActionsProvider';
import { Card, EmptyState } from '@/ui/misc';
import { formatDate, formatMonthYear } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { methodLabel } from '@/i18n/labels';
import { t } from '@/i18n';
import { cx } from '@/lib/cx';
import type { Operation } from '@/domain/types';

const ICONS = { contribution: HandCoins, payout: Gift, withdrawal: ArrowDownToLine, adjustment: Scale };

/** Liste des opérations groupées par mois ; les annulées restent visibles, barrées. */
export function OperationList({ ops, view, nameOf, subtitleOf }: { ops: Operation[]; view?: TontineView; nameOf?: (o: Operation) => string; subtitleOf?: (o: Operation) => string }) {
  const { openOperation } = useActions();
  if (ops.length === 0) return <Card><EmptyState title={t('Aucune opération')}>{t('Les cotisations, distributions et corrections apparaîtront ici.')}</EmptyState></Card>;
  const sorted = [...ops].sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1));
  const groups = new Map<string, Operation[]>();
  for (const o of sorted) {
    const k = o.date.slice(0, 7);
    groups.set(k, [...(groups.get(k) ?? []), o]);
  }
  const label = (o: Operation) => {
    if (nameOf) return nameOf(o);
    const who = o.membershipId ? view?.memberById.get(o.membershipId)?.person.fullName : undefined;
    if (o.type === 'payout') return t('Distribution à {name}', { name: who ?? '' });
    if (o.type === 'withdrawal') return who ? t('Retrait · {name}', { name: who }) : t('Retrait');
    if (o.type === 'adjustment') return t('Ajustement · {note}', { note: o.note ?? '' });
    return who ?? t('Cotisation');
  };
  const period = (o: Operation) => (o.periodId ? view?.bundle.periods.find((p) => p.id === o.periodId) : undefined);
  return (
    <div className="flex flex-col gap-5">
      {[...groups.entries()].map(([month, list]) => (
        <section key={month} aria-label={formatMonthYear(`${month}-01`)}>
          <h3 className="eyebrow mb-2 first-letter:uppercase">{formatMonthYear(`${month}-01`)}</h3>
          <Card className="divide-y divide-line">
            {list.map((o) => {
              const Icon = ICONS[o.type];
              const out = o.type !== 'contribution' && !(o.type === 'adjustment' && o.amount > 0);
              const p = period(o);
              return (
                <button key={o.id} type="button" onClick={() => openOperation(o.id)} className="press flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-ivory/60">
                  <span className={cx('flex size-10 shrink-0 items-center justify-center rounded-[12px]', o.status === 'voided' ? 'bg-ivory-deep text-faint' : out ? 'bg-clay-100 text-clay-700' : 'bg-sage-100 text-forest')}>
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block truncate font-semibold', o.status === 'voided' && 'text-faint line-through')}>{label(o)}</span>
                    <span className="block truncate text-[13.5px] text-muted">
                      {formatDate(o.date)}
                      {subtitleOf ? ` · ${subtitleOf(o)}` : p ? ` · ${t('tour {n}', { n: p.index + 1 })}` : ''}
                      {o.method ? ` · ${methodLabel(o.method)}` : ''}
                      {o.status === 'to_verify' && <strong className="font-semibold text-slate-700"> · {t('à vérifier')}</strong>}
                      {o.status === 'voided' && ` · ${t('annulée')}`}
                      {o.replacesId && o.status !== 'voided' && ` · ${t('rectifiée')}`}
                    </span>
                  </span>
                  <span className={cx('tabular shrink-0 font-semibold', o.status === 'voided' ? 'text-faint line-through' : out ? 'text-clay-700' : 'text-forest')}>
                    {out ? '−' : '+'}{formatMoney(Math.abs(o.amount))}
                  </span>
                </button>
              );
            })}
          </Card>
        </section>
      ))}
    </div>
  );
}
