import { useState } from 'react';
import type { TontineView } from '@/features/model';
import { OperationList } from '@/features/OperationList';
import { ActivityList } from '@/features/ActivityList';
import { useActivity } from '@/data/hooks';
import { cx } from '@/lib/cx';
import { t } from '@/i18n';

type Filter = 'all' | 'contribution' | 'payout' | 'voided' | 'log';

export default function HistoryTab({ view }: { view: TontineView }) {
  const [filter, setFilter] = useState<Filter>('all');
  const activity = useActivity(view.bundle.tontine.id, 500);
  const ops = view.bundle.ops.filter((o) =>
    filter === 'all' ? true : filter === 'voided' ? o.status === 'voided' : filter === 'contribution' ? o.type === 'contribution' : filter === 'payout' ? o.type === 'payout' || o.type === 'withdrawal' : true,
  );
  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: t('Toutes') },
    { key: 'contribution', label: t('Cotisations') },
    { key: 'payout', label: view.bundle.tontine.rules.hasRotation ? t('Distributions') : t('Retraits') },
    { key: 'voided', label: t('Annulées') },
    { key: 'log', label: t('Journal des modifications') },
  ];
  return (
    <div className="pb-6">
      <div role="group" aria-label={t('Filtrer l’historique')} className="scrollbar-none -mx-5 mb-4 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:px-0">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={cx('press h-10 shrink-0 rounded-full border px-4 text-[14.5px] font-semibold', filter === f.key ? 'border-forest bg-forest text-white' : 'border-line-strong bg-surface text-ink hover:border-sage')}
          >
            {f.label}
          </button>
        ))}
      </div>
      {filter === 'log' ? <ActivityList entries={activity ?? []} /> : <OperationList ops={ops} view={view} />}
    </div>
  );
}
