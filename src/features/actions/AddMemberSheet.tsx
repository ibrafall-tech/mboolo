import { useEffect, useMemo, useState } from 'react';
import { Sheet } from '@/ui/Sheet';
import { Button } from '@/ui/Button';
import { SelectField, TextField } from '@/ui/Field';
import { useFeedback } from '@/ui/feedback';
import { TontinePicker } from './pickers';
import { useAllBundles, usePeople } from '@/data/hooks';
import { addMember, DomainError } from '@/data/repo';
import { t } from '@/i18n';
import type { ID } from '@/domain/types';

export default function AddMemberSheet({ tontineId: initial, onClose }: { tontineId?: ID; onClose: () => void }) {
  const bundles = useAllBundles();
  const people = usePeople();
  const { toast } = useFeedback();
  const open = useMemo(() => (bundles ?? []).filter((b) => b.tontine.status !== 'closed'), [bundles]);
  const [tontineId, setTontineId] = useState(initial);
  const [existing, setExisting] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!tontineId && open.length === 1) setTontineId(open[0]!.tontine.id);
  }, [open, tontineId]);

  const bundle = bundles?.find((b) => b.tontine.id === tontineId);
  const candidates = (people ?? []).filter((p) => !p.memberships.some((m) => m.tontineId === tontineId));

  async function submit() {
    if (!bundle) return;
    if (!existing && !fullName.trim()) return setError(t('Indiquez le nom du membre.'));
    if (email && !/^\S+@\S+\.\S+$/.test(email)) return setError(t('L’adresse e-mail ne semble pas valide.'));
    setSaving(true);
    try {
      await addMember(bundle.tontine.id, existing ? { fullName: '', personId: existing } : { fullName, phone, email });
      const name = existing ? candidates.find((c) => c.person.id === existing)?.person.fullName : fullName.trim();
      toast({ message: t('{name} a rejoint « {tontine} »', { name: name ?? '', tontine: bundle.tontine.name }) });
      onClose();
    } catch (e) {
      setError(e instanceof DomainError ? e.message : t('L’ajout a échoué.'));
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('Ajouter un membre')}
      description={bundle?.tontine.name}
      footer={bundle ? <Button size="lg" block loading={saving} onClick={submit}>{t('Ajouter')}</Button> : undefined}
    >
      {!bundle ? (
        <TontinePicker bundles={open} onPick={setTontineId} />
      ) : (
        <form className="flex flex-col gap-5 pt-1 pb-2" onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
          {candidates.length > 0 && (
            <SelectField label={t('Personne déjà enregistrée')} optional value={existing} onChange={(e) => { setExisting(e.target.value); setError(undefined); }}>
              <option value="">{t('— Nouvelle personne —')}</option>
              {candidates.map((c) => (
                <option key={c.person.id} value={c.person.id}>{c.person.fullName}</option>
              ))}
            </SelectField>
          )}
          {!existing && (
            <>
              <TextField label={t('Nom complet')} autoComplete="name" value={fullName} onChange={(e) => { setFullName(e.target.value); setError(undefined); }} error={error} maxLength={80} placeholder={t('Ex. Awa Ndiaye')} />
              <TextField label={t('Téléphone')} optional type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="77 000 00 00" maxLength={30} />
              <TextField label={t('E-mail')} optional type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={120} />
            </>
          )}
          {existing && error && <p role="alert" className="text-[14px] font-medium text-clay-700">{error}</p>}
          <p className="rounded-[14px] bg-ivory p-3 text-[14px] text-muted">
            {bundle.tontine.rules.hasRotation
              ? t('Le membre cotisera à partir du tour en cours. Un tour supplémentaire est ajouté en fin de cycle pour qu’il reçoive à son tour. Les tours passés ne changent pas.')
              : t('Le membre cotisera à partir de la période en cours. Les périodes passées ne changent pas.')}
          </p>
        </form>
      )}
    </Sheet>
  );
}
