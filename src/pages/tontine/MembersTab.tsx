import { Link } from 'react-router';
import { UserPlus, ChevronRight } from 'lucide-react';
import type { TontineView } from '@/features/model';
import { useActions } from '@/features/actions/ActionsProvider';
import { Avatar, Card, Pill } from '@/ui/misc';
import { Button } from '@/ui/Button';
import { memberPeriodStatus } from '@/domain/ledger';
import { compareISO } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { membershipLabel } from '@/i18n/labels';
import { t } from '@/i18n';

export default function MembersTab({ view, today }: { view: TontineView; today: string }) {
  const { tontine, members, periods, ops } = view.bundle;
  const { openAddMember } = useActions();

  const stats = (id: string) => {
    let paid = 0;
    let late = 0;
    for (const p of periods) {
      if (compareISO(p.dueDate, today) > 0 && p.id !== view.current?.id) continue;
      const s = memberPeriodStatus(p, id, ops, today, tontine.rules.graceDays);
      paid += s.confirmed;
      if (s.isLate) late += 1;
    }
    const turn = periods.find((p) => p.beneficiaryId === id);
    return { paid, late, turn };
  };

  const sorted = [...members].sort((a, b) => Number(a.status !== 'active') - Number(b.status !== 'active'));

  return (
    <div className="pb-6">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[15px] text-muted">{t('Touchez un membre pour voir sa fiche et son historique.')}</p>
        {tontine.status !== 'closed' && (
          <Button size="sm" icon={<UserPlus className="size-4" aria-hidden />} onClick={() => openAddMember(tontine.id)}>
            {t('Ajouter')}
          </Button>
        )}
      </div>
      <Card className="divide-y divide-line">
        {sorted.map((m) => {
          const s = stats(m.id);
          return (
            <Link key={m.id} to={`/membres/${m.personId}?tontine=${tontine.id}`} className="press flex items-center gap-3 px-4 py-3 hover:bg-ivory/60">
              <Avatar name={m.person.fullName} muted={m.status !== 'active'} />
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2">
                  <span className="truncate font-semibold">{m.person.fullName}</span>
                  {m.status !== 'active' && <Pill>{membershipLabel(m.status)}</Pill>}
                </p>
                <p className="tabular truncate text-[13.5px] text-muted">
                  {t('{amount} versés', { amount: formatMoney(s.paid) })}
                  {s.turn && tontine.rules.hasRotation ? ` · ${t('tour {n}', { n: s.turn.index + 1 })}` : ''}
                  {s.late > 0 ? ` · ` : ''}
                  {s.late > 0 && <span className="font-semibold text-clay-700">{t('{n} en retard', { n: s.late })}</span>}
                </p>
              </div>
              <ChevronRight className="size-5 text-faint" aria-hidden />
            </Link>
          );
        })}
      </Card>
    </div>
  );
}
