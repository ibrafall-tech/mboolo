import { Card, EmptyState } from '@/ui/misc';
import { describeActivity, describeChanges, isFinancial } from '@/i18n/activity';
import { formatDateTime } from '@/domain/dates';
import { t } from '@/i18n';
import { cx } from '@/lib/cx';
import type { ActivityEntry } from '@/domain/types';

/** Journal chronologique : chaque entrée indique quoi, qui et quand ; les valeurs avant/après sont consultables. */
export function ActivityList({ entries, tontineName }: { entries: ActivityEntry[]; tontineName?: (id?: string) => string | undefined }) {
  if (entries.length === 0) return <Card><EmptyState title={t('Journal vide')}>{t('Chaque création, modification ou opération sera consignée ici.')}</EmptyState></Card>;
  return (
    <Card>
      <ol className="relative px-4 py-2">
        {entries.map((a) => (
          <li key={a.id} className="relative flex gap-3 py-3 pl-1">
            <span className={cx('relative z-10 mt-1.5 size-2.5 shrink-0 rounded-full ring-4 ring-surface', isFinancial(a) ? 'bg-forest' : a.kind.includes('voided') || a.kind.includes('corrected') ? 'bg-clay' : 'bg-line-strong')} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] leading-snug">{describeActivity(a)}</p>
              <p className="text-[13px] text-muted">
                {formatDateTime(a.at)} · {a.actor}
                {tontineName && a.tontineId ? ` · ${tontineName(a.tontineId) ?? ''}` : ''}
              </p>
              <Changes entry={a} />
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** Détail avant/après d'une modification, en clair (jamais de données techniques brutes). */
function Changes({ entry }: { entry: ActivityEntry }) {
  const lines = describeChanges(entry);
  if (lines.length === 0) return null;
  return (
    <details className="mt-1 text-[13.5px]">
      <summary className="cursor-pointer font-semibold text-forest">{t('Voir le détail')}</summary>
      <dl className="mt-1.5 flex flex-col gap-1 rounded-[10px] bg-ivory px-3 py-2">
        {lines.map((l) => (
          <div key={l.label} className="flex flex-wrap gap-x-2">
            <dt className="text-muted">{l.label}</dt>
            <dd className="tabular">
              <span className="text-muted line-through decoration-line-strong">{l.before}</span>
              <span className="mx-1.5 text-muted" aria-hidden>→</span>
              <span className="sr-only">{t('devient')} </span>
              <span className="font-semibold text-ink">{l.after}</span>
            </dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
