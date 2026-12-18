import { Card, EmptyState } from '@/ui/misc';
import { describeActivity, isFinancial } from '@/i18n/activity';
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
              {(a.before !== undefined || a.after !== undefined) && (a.kind.endsWith('corrected') || a.kind.endsWith('updated') || a.kind.endsWith('rules_changed')) && (
                <details className="mt-1 text-[13px] text-muted">
                  <summary className="cursor-pointer font-semibold text-forest">{t('Avant / après')}</summary>
                  <pre className="mt-1 overflow-x-auto rounded-[10px] bg-ivory p-2 text-[12px] whitespace-pre-wrap">{JSON.stringify({ avant: a.before, après: a.after }, null, 1)}</pre>
                </details>
              )}
            </div>
          </li>
        ))}
      </ol>
    </Card>
  );
}
