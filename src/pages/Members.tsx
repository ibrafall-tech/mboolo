import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Search, ChevronRight, UserPlus } from 'lucide-react';
import { usePeople } from '@/data/hooks';
import { useActions } from '@/features/actions/ActionsProvider';
import { PageHeader } from '@/ui/PageHeader';
import { Avatar, Card, EmptyState, PageSkeleton } from '@/ui/misc';
import { Button } from '@/ui/Button';
import { t, plural } from '@/i18n';

export default function Members() {
  const people = usePeople();
  const { openAddMember } = useActions();
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (people ?? []).filter((p) => !n || p.person.fullName.toLowerCase().includes(n) || (p.person.phone ?? '').replace(/\s/g, '').includes(n.replace(/\s/g, '')));
  }, [people, q]);
  if (people === undefined) return <PageSkeleton />;

  return (
    <div className="animate-fade-in">
      <PageHeader
        back={{ to: '/plus', label: t('Plus') }}
        title={t('Membres')}
        subtitle={plural(people.length, '{n} personne enregistrée', '{n} personnes enregistrées')}
        action={people.length > 0 ? <Button size="sm" icon={<UserPlus className="size-4" aria-hidden />} onClick={() => openAddMember()}>{t('Ajouter')}</Button> : undefined}
      />
      <div className="px-5 lg:px-0">
        {people.length === 0 ? (
          <Card><EmptyState title={t('Aucun membre pour le moment')}>{t('Les membres s’ajoutent lors de la création d’une tontine ou depuis sa page.')}</EmptyState></Card>
        ) : (
          <>
            <div className="relative mb-4">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted" aria-hidden />
              <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Rechercher par nom ou téléphone')} aria-label={t('Rechercher un membre')} className="h-12 w-full rounded-[14px] border border-line-strong bg-surface pr-4 pl-11 focus:border-forest focus:ring-4 focus:ring-sage-100 focus:outline-none" />
            </div>
            <Card className="divide-y divide-line">
              {list.map(({ person, memberships }) => (
                <Link key={person.id} to={`/membres/${person.id}`} className="press flex items-center gap-3 px-4 py-3 hover:bg-ivory/60">
                  <Avatar name={person.fullName} muted={memberships.every((m) => m.status !== 'active')} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{person.fullName}</p>
                    <p className="truncate text-[13.5px] text-muted">{memberships.map((m) => m.tontine.name).join(' · ') || t('Aucune tontine')}</p>
                  </div>
                  <ChevronRight className="size-5 text-faint" aria-hidden />
                </Link>
              ))}
              {list.length === 0 && <p className="p-5 text-center text-muted">{t('Aucun membre ne correspond à « {q} ».', { q })}</p>}
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
