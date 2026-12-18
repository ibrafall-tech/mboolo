import { useState } from 'react';
import { useActivity, useAllBundles } from '@/data/hooks';
import { ActivityList } from '@/features/ActivityList';
import { PageHeader } from '@/ui/PageHeader';
import { PageSkeleton } from '@/ui/misc';
import { isFinancial } from '@/i18n/activity';
import { t } from '@/i18n';
import { cx } from '@/lib/cx';

export default function Journal() {
  const [limit, setLimit] = useState(100);
  const [onlyMoney, setOnlyMoney] = useState(false);
  const activity = useActivity(undefined, limit);
  const bundles = useAllBundles();
  if (activity === undefined) return <PageSkeleton />;
  const names = new Map((bundles ?? []).map((b) => [b.tontine.id, b.tontine.name]));
  const list = onlyMoney ? activity.filter(isFinancial) : activity;
  return (
    <div className="animate-fade-in">
      <PageHeader back={{ to: '/plus', label: t('Plus') }} title={t('Historique des opérations')} subtitle={t('Tout ce qui a été saisi, modifié ou annulé, avec qui et quand.')} />
      <div className="px-5 pb-8 lg:px-0">
        <div role="group" aria-label={t('Filtrer')} className="mb-4 flex gap-2">
          {[false, true].map((v) => (
            <button key={String(v)} type="button" aria-pressed={onlyMoney === v} onClick={() => setOnlyMoney(v)} className={cx('press h-10 rounded-full border px-4 text-[14.5px] font-semibold', onlyMoney === v ? 'border-forest bg-forest text-white' : 'border-line-strong bg-surface hover:border-sage')}>
              {v ? t('Opérations financières') : t('Tout')}
            </button>
          ))}
        </div>
        <ActivityList entries={list} tontineName={(id) => (id ? names.get(id) : undefined)} />
        {activity.length >= limit && (
          <button type="button" onClick={() => setLimit((l) => l + 200)} className="press mt-4 w-full rounded-[14px] py-3 font-semibold text-forest hover:bg-sage-50">
            {t('Afficher plus')}
          </button>
        )}
      </div>
    </div>
  );
}
