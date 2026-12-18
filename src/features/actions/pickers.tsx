import { useMemo, useState } from 'react';
import { ChevronRight, Search } from 'lucide-react';
import { Avatar, StatusBadge } from '@/ui/misc';
import { formatMoney } from '@/domain/money';
import { typeLabel } from '@/i18n/labels';
import { t } from '@/i18n';
import type { TontineBundle, MemberView } from '@/data/hooks';
import type { MemberPeriodStatus } from '@/domain/types';
import { LogoSymbol } from '@/ui/misc';

export function TontinePicker({ bundles, onPick }: { bundles: TontineBundle[]; onPick: (id: string) => void }) {
  return (
    <div>
      <p className="mb-3 text-[15px] text-muted">{t('Pour quelle tontine ?')}</p>
      <ul className="flex flex-col gap-2 pb-2">
        {bundles.map((b) => (
          <li key={b.tontine.id}>
            <button type="button" onClick={() => onPick(b.tontine.id)} className="press flex w-full items-center gap-3 rounded-[16px] bg-ivory px-4 py-3 text-left hover:bg-ivory-deep">
              <span className="flex size-10 items-center justify-center rounded-[12px] bg-surface">
                <LogoSymbol className="size-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{b.tontine.name}</span>
                <span className="block text-[14px] text-muted">
                  {typeLabel(b.tontine.type)} · {formatMoney(b.tontine.rules.amount)}
                </span>
              </span>
              <ChevronRight className="size-5 text-muted" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Liste des membres avec leur statut pour la période : un toucher suffit à choisir. */
export function MemberPicker({ members, statuses, onPick }: { members: MemberView[]; statuses: Map<string, MemberPeriodStatus>; onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const sorted = useMemo(() => {
    const order = { late: 0, partial: 1, due: 2, to_verify: 3, paid: 4, exempted: 5, not_eligible: 6 };
    return members
      .filter((m) => m.status === 'active' || statuses.has(m.id))
      .filter((m) => m.person.fullName.toLowerCase().includes(q.trim().toLowerCase()))
      .sort((a, b) => order[statuses.get(a.id)?.status ?? 'not_eligible'] - order[statuses.get(b.id)?.status ?? 'not_eligible']);
  }, [members, statuses, q]);

  return (
    <div>
      <p className="mb-3 text-[15px] text-muted">{t('Qui a versé ?')}</p>
      {members.length > 7 && (
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Rechercher un membre')}
            aria-label={t('Rechercher un membre')}
            className="h-12 w-full rounded-[14px] border border-line-strong bg-surface pr-4 pl-11 focus:border-forest focus:ring-4 focus:ring-sage-100 focus:outline-none"
          />
        </div>
      )}
      <ul className="flex flex-col pb-2">
        {sorted.map((m) => {
          const s = statuses.get(m.id);
          return (
            <li key={m.id}>
              <button type="button" onClick={() => onPick(m.id)} className="press flex w-full items-center gap-3 rounded-[14px] px-2 py-2.5 text-left hover:bg-ivory">
                <Avatar name={m.person.fullName} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{m.person.fullName}</span>
                  {s && s.remaining > 0 && <span className="tabular block text-[14px] text-muted">{t('Reste {amount}', { amount: formatMoney(s.remaining) })}</span>}
                </span>
                {s && <StatusBadge status={s.status} late={s.isLate} />}
              </button>
            </li>
          );
        })}
        {sorted.length === 0 && <li className="py-6 text-center text-muted">{t('Aucun membre ne correspond.')}</li>}
      </ul>
    </div>
  );
}
