import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Phone, Mail, PencilLine, UserX, UserCheck, HandCoins } from 'lucide-react';
import { useAllBundles, usePeople } from '@/data/hooks';
import { buildView } from '@/features/model';
import { useActions } from '@/features/actions/ActionsProvider';
import { OperationList } from '@/features/OperationList';
import { PageHeader } from '@/ui/PageHeader';
import { Avatar, Card, EmptyState, KeyValue, PageSkeleton, Pill, StatusBadge } from '@/ui/misc';
import { Button, ButtonLink } from '@/ui/Button';
import { Sheet } from '@/ui/Sheet';
import { TextArea, TextField } from '@/ui/Field';
import { useFeedback } from '@/ui/feedback';
import { DomainError, setMembershipStatus, updatePerson } from '@/data/repo';
import { useToday } from '@/lib/useNetwork';
import { memberPeriodStatus } from '@/domain/ledger';
import { compareISO, formatDate } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { membershipLabel } from '@/i18n/labels';
import { t } from '@/i18n';
import type { Person } from '@/domain/types';

export default function MemberProfile() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const people = usePeople();
  const bundles = useAllBundles();
  const today = useToday();
  const { openContribution } = useActions();
  const { confirm, toast } = useFeedback();
  const [editing, setEditing] = useState(false);
  const entry = people?.find((p) => p.person.id === id);

  const rows = useMemo(() => {
    if (!entry || !bundles) return [];
    return entry.memberships
      .map((ms) => {
        const b = bundles.find((x) => x.tontine.id === ms.tontineId);
        if (!b) return null;
        const v = buildView(b, today);
        const periods = b.periods.filter((p) => p.eligible.includes(ms.id));
        const statuses = periods.map((p) => ({ p, s: memberPeriodStatus(p, ms.id, b.ops, today, b.tontine.rules.graceDays) }));
        const paid = statuses.reduce((a, x) => a + x.s.confirmed, 0);
        const due = statuses.filter((x) => compareISO(x.p.dueDate, today) <= 0).reduce((a, x) => a + x.s.remaining, 0);
        const received = b.ops.filter((o) => o.type === 'payout' && o.status === 'confirmed' && o.membershipId === ms.id).reduce((a, o) => a + o.amount, 0);
        const turn = b.periods.find((p) => p.beneficiaryId === ms.id);
        const ops = b.ops.filter((o) => o.membershipId === ms.id);
        return { ms, b, v, statuses, paid, due, received, turn, ops };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => (a.b.tontine.id === params.get('tontine') ? -1 : b.b.tontine.id === params.get('tontine') ? 1 : 0));
  }, [entry, bundles, today, params]);

  if (people === undefined || bundles === undefined) return <PageSkeleton />;
  if (!entry) return <EmptyState title={t('Membre introuvable')} action={<ButtonLink to="/membres">{t('Tous les membres')}</ButtonLink>} />;
  const { person } = entry;
  const backTo = params.get('tontine') ? { to: `/tontines/${params.get('tontine')}?onglet=membres`, label: t('Tontine') } : { to: '/membres', label: t('Membres') };

  async function toggle(msId: string, active: boolean, tontineName: string) {
    if (active) {
      const r = await confirm({
        title: t('Désactiver {name} dans « {tontine} » ?', { name: person.fullName, tontine: tontineName }),
        message: t('Le membre ne sera plus attendu pour les prochains tours. Son historique reste intact et il pourra être réactivé.'),
        confirmLabel: t('Désactiver'),
        tone: 'danger',
        reason: { label: t('Motif'), placeholder: t('Ex. départ du groupe') },
      });
      if (!r) return;
      await setMembershipStatus(msId, 'inactive', r).then(() => toast({ message: t('{name} est désactivé·e.', { name: person.fullName }) }), (e) => toast({ message: e instanceof DomainError ? e.message : t('Action impossible.'), tone: 'error' }));
    } else {
      await setMembershipStatus(msId, 'active').then(() => toast({ message: t('{name} est de nouveau actif·ve.', { name: person.fullName }) }));
    }
  }

  return (
    <div className="animate-fade-in">
      <PageHeader back={backTo} title={person.fullName} action={<Button size="sm" variant="secondary" icon={<PencilLine className="size-4" aria-hidden />} onClick={() => setEditing(true)}>{t('Modifier')}</Button>} />
      <div className="grid grid-cols-1 gap-6 px-5 pb-8 lg:grid-cols-[320px_minmax(0,1fr)] lg:px-0">
        <aside>
          <Card className="p-5">
            <div className="flex items-center gap-4">
              <Avatar name={person.fullName} size={64} />
              <div className="min-w-0">
                <p className="text-[13px] text-muted">{t('Ajouté·e le {date}', { date: formatDate(person.createdAt.slice(0, 10), { withYear: true }) })}</p>
                {person.isDemo && <Pill tone="ochre" className="mt-1">{t('Démo')}</Pill>}
              </div>
            </div>
            <div className="mt-4 flex flex-col gap-2 text-[15px]">
              {person.phone ? (
                <a href={`tel:${person.phone.replace(/\s/g, '')}`} className="press flex h-11 items-center gap-2 rounded-[12px] bg-ivory px-3 font-medium text-forest hover:bg-ivory-deep"><Phone className="size-4" aria-hidden />{person.phone}</a>
              ) : (
                <p className="flex items-center gap-2 text-muted"><Phone className="size-4" aria-hidden />{t('Pas de téléphone')}</p>
              )}
              {person.email && <a href={`mailto:${person.email}`} className="press flex h-11 items-center gap-2 rounded-[12px] bg-ivory px-3 font-medium text-forest hover:bg-ivory-deep"><Mail className="size-4" aria-hidden />{person.email}</a>}
            </div>
            {person.notes && <p className="mt-4 rounded-[12px] bg-ivory p-3 text-[14.5px] whitespace-pre-line text-ink">{person.notes}</p>}
          </Card>
        </aside>

        <div className="flex flex-col gap-6">
          {rows.length === 0 && <Card className="p-5 text-muted">{t('Cette personne ne participe à aucune tontine.')}</Card>}
          {rows.map(({ ms, b, statuses, paid, due, received, turn, ops, v }) => {
            const current = statuses.find((x) => x.p.id === v.current?.id);
            return (
              <section key={ms.id} aria-labelledby={`t-${ms.id}`}>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h2 id={`t-${ms.id}`} className="font-display text-[19px] font-semibold">
                    <Link to={`/tontines/${b.tontine.id}`} className="hover:underline">{b.tontine.name}</Link>
                  </h2>
                  <Pill tone={ms.status === 'active' ? 'green' : 'neutral'}>{membershipLabel(ms.status)}</Pill>
                </div>
                <Card className="p-4">
                  <dl className="divide-y divide-line">
                    <KeyValue label={t('Total versé')} value={formatMoney(paid)} strong />
                    <KeyValue label={t('Reste dû à ce jour')} value={<span className={due > 0 ? 'text-clay-700' : ''}>{formatMoney(due)}</span>} />
                    {b.tontine.rules.hasRotation && <KeyValue label={t('Son tour')} value={turn ? t('Tour {n} · {date}', { n: turn.index + 1, date: formatDate(turn.dueDate) }) : '—'} />}
                    {b.tontine.rules.hasRotation && <KeyValue label={t('Reçu en distribution')} value={formatMoney(received)} />}
                    {current && <KeyValue label={t('Tour en cours')} value={<StatusBadge status={current.s.status} late={current.s.isLate} />} />}
                  </dl>
                  {b.tontine.status !== 'closed' && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {ms.status === 'active' && b.tontine.status === 'active' && current && current.s.remaining > 0 && (
                        <Button size="sm" icon={<HandCoins className="size-4" aria-hidden />} onClick={() => openContribution({ tontineId: b.tontine.id, membershipId: ms.id, periodId: current.p.id })}>{t('Encaisser')}</Button>
                      )}
                      <Button size="sm" variant="secondary" icon={ms.status === 'active' ? <UserX className="size-4" aria-hidden /> : <UserCheck className="size-4" aria-hidden />} onClick={() => toggle(ms.id, ms.status === 'active', b.tontine.name)}>
                        {ms.status === 'active' ? t('Désactiver') : t('Réactiver')}
                      </Button>
                    </div>
                  )}
                </Card>
                <h3 className="mt-4 mb-2 text-[15px] font-semibold text-muted">{t('Historique')}</h3>
                <OperationList ops={ops} view={v} />
              </section>
            );
          })}
        </div>
      </div>
      {editing && <EditPersonSheet person={person} onClose={() => setEditing(false)} />}
    </div>
  );
}

function EditPersonSheet({ person, onClose }: { person: Person; onClose: () => void }) {
  const [fullName, setFullName] = useState(person.fullName);
  const [phone, setPhone] = useState(person.phone ?? '');
  const [email, setEmail] = useState(person.email ?? '');
  const [notes, setNotes] = useState(person.notes ?? '');
  const [error, setError] = useState<string>();
  const { toast } = useFeedback();
  async function save() {
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return setError(t('L’adresse e-mail ne semble pas valide.'));
    try {
      await updatePerson(person.id, { fullName, phone, email, notes });
      toast({ message: t('Fiche mise à jour.') });
      onClose();
    } catch (e) {
      setError(e instanceof DomainError ? e.message : t('Échec de l’enregistrement.'));
    }
  }
  return (
    <Sheet open onClose={onClose} title={t('Modifier la fiche')} footer={<Button size="lg" block onClick={save}>{t('Enregistrer')}</Button>}>
      <form className="flex flex-col gap-5 pt-1 pb-2" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
        <TextField label={t('Nom complet')} value={fullName} onChange={(e) => { setFullName(e.target.value); setError(undefined); }} error={error} autoComplete="name" maxLength={80} />
        <TextField label={t('Téléphone')} optional type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} />
        <TextField label={t('E-mail')} optional type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} />
        <TextArea label={t('Notes')} optional value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} />
      </form>
    </Sheet>
  );
}
