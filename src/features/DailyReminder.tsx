import { useEffect, useMemo } from 'react';
import { useAllBundles, useSetting } from '@/data/hooks';
import { buildView, computeReminders } from './model';
import { setSetting } from '@/data/repo';
import { showLocalNotification } from '@/lib/notify';
import { useToday } from '@/lib/useNetwork';
import { t, plural } from '@/i18n';

/** Affiche au plus une notification locale par jour, si l'utilisateur l'a activée. */
export function DailyReminder() {
  const enabled = useSetting<boolean>('notifications', false);
  const last = useSetting<string | null>('lastNotifiedOn', null);
  const days = useSetting<number>('reminderDays', 3);
  const bundles = useAllBundles();
  const today = useToday();
  const reminders = useMemo(
    () => (bundles && enabled ? computeReminders(bundles.map((b) => buildView(b, today)), today, days ?? 3) : []),
    [bundles, enabled, today, days],
  );
  useEffect(() => {
    if (!enabled || last === undefined || last === today || reminders.length === 0) return;
    void setSetting('lastNotifiedOn', today);
    const late = reminders.filter((r) => r.level === 'late').length;
    void showLocalNotification(
      t('Mboolo — {n} point(s) à suivre', { n: reminders.length }),
      late ? plural(late, '{n} tontine avec des retards', '{n} tontines avec des retards') : t('Des échéances approchent. Touchez pour voir.'),
    );
  }, [enabled, last, today, reminders]);
  return null;
}
