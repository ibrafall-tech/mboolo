import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { X, ArrowUp, ArrowDown, Shuffle, Trash2, Repeat, PiggyBank, SlidersHorizontal, Check, UserPlus } from 'lucide-react';
import { Button, IconButton } from '@/ui/Button';
import { ChoiceChips, MoneyField, SelectField, TextArea, TextField, Toggle } from '@/ui/Field';
import { Avatar, KeyValue } from '@/ui/misc';
import { useFeedback } from '@/ui/feedback';
import { usePeople, useSetting } from '@/data/hooks';
import { createTontine, DomainError, resetAll, setSetting } from '@/data/repo';
import { requestPersistentStorage } from '@/sync/engine';
import { addMonths, dueDateFor, formatDate, isValidISODate, todayISO } from '@/domain/dates';
import { drawOrder } from '@/domain/schedule';
import { formatMoney } from '@/domain/money';
import { frequencyLabel, frequencyUnit, typeHint, typeLabel } from '@/i18n/labels';
import { t, plural } from '@/i18n';
import { cx } from '@/lib/cx';
import { markOnboarded } from '@/app/onboarding';
import type { Frequency, ID, TontineType } from '@/domain/types';

interface DraftMember {
  key: string;
  fullName: string;
  personId?: ID;
}

interface Draft {
  type: TontineType;
  name: string;
  description: string;
  amount: number | null;
  frequency: Frequency;
  startDate: string;
  periods: number;
  hasRotation: boolean;
  goal: number | null;
  allowWithdrawals: boolean;
  graceDays: number;
  members: DraftMember[];
  seed?: number;
}

const DRAFT_KEY = 'mboolo:wizard';

function initialDraft(): Draft {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (raw) return JSON.parse(raw) as Draft;
  } catch {
    /* brouillon illisible : on repart de zéro */
  }
  const today = todayISO();
  return {
    type: 'rotating', name: '', description: '', amount: null, frequency: 'monthly',
    startDate: addMonths(today, 1).slice(0, 8) + '15', periods: 10, hasRotation: true,
    goal: null, allowWithdrawals: false, graceDays: 2, members: [],
  };
}

const TYPE_ICONS = { rotating: Repeat, savings: PiggyBank, custom: SlidersHorizontal };
const TYPE_EXAMPLES: Record<TontineType, string> = {
  rotating: '10 personnes × 10 000 FCFA par mois : chaque mois, l’une d’elles reçoit 100 000 FCFA.',
  savings: '6 personnes mettent 5 000 FCFA chaque semaine pour préparer la Tabaski.',
  custom: 'Cotisation chaque jour au marché, sur 30 jours, avec ou sans bénéficiaire.',
};

export default function Wizard() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const first = params.get('premiere') === '1';
  const { toast, confirm } = useFeedback();
  const people = usePeople();
  const demo = useSetting<boolean>('demo', false);
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [draft]);

  const rotation = draft.type === 'rotating' || (draft.type === 'custom' && draft.hasRotation);
  const steps = useMemo(
    () => [t('Fonctionnement'), t('Cotisation'), t('Membres'), ...(rotation ? [t('Ordre')] : []), t('Récapitulatif')],
    [rotation],
  );
  const stepKey = steps[step];

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '' }));
  };

  // Avec un bénéficiaire par tour, le cycle compte un tour par membre : personne n'est oublié et aucun tour n'est orphelin.
  const periodsCount = rotation ? draft.members.length : draft.periods;
  const order = draft.members;

  function validate(): boolean {
    const e: Record<string, string> = {};
    if (stepKey === t('Cotisation')) {
      if (!draft.name.trim()) e.name = t('Donnez un nom à la tontine, par exemple « Tontine de la famille ».');
      if (!draft.amount || draft.amount <= 0) e.amount = t('Indiquez le montant que chaque membre verse.');
      if (!isValidISODate(draft.startDate)) e.startDate = t('Choisissez une date valide.');
      if (!rotation && (!draft.periods || draft.periods < 1 || draft.periods > 520)) e.periods = t('Entre 1 et 520 périodes.');
    }
    if (stepKey === t('Membres') && draft.members.length < 2) e.members = t('Ajoutez au moins deux membres.');
    setErrors(e);
    return Object.values(e).every((v) => !v);
  }

  const next = () => {
    if (!validate()) return;
    setStep((s) => Math.min(steps.length - 1, s + 1));
  };
  const back = () => setStep((s) => Math.max(0, s - 1));

  async function quit() {
    const dirty = draft.name || draft.members.length > 0;
    if (dirty) {
      const ok = await confirm({ title: t('Abandonner la création ?'), message: t('Les informations saisies seront perdues.'), confirmLabel: t('Abandonner'), tone: 'danger' });
      if (!ok) return;
    }
    sessionStorage.removeItem(DRAFT_KEY);
    navigate(first ? '/bienvenue' : '/tontines');
  }

  function addMember(name: string, personId?: ID) {
    const fullName = name.trim().replace(/\s+/g, ' ');
    if (!fullName) return;
    if (draft.members.some((m) => m.fullName.toLowerCase() === fullName.toLowerCase())) {
      setErrors((e) => ({ ...e, members: t('{name} est déjà dans la liste.', { name: fullName }) }));
      return;
    }
    set('members', [...draft.members, { key: crypto.randomUUID?.() ?? String(Date.now()), fullName, personId }]);
    set('seed', undefined);
    setNewName('');
    nameInput.current?.focus();
  }

  function move(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= order.length) return;
    const m = [...order];
    [m[i], m[j]] = [m[j]!, m[i]!];
    setDraft((x) => ({ ...x, members: m, seed: undefined }));
  }

  function draw() {
    const seed = Math.floor(Math.random() * 1_000_000);
    setDraft((x) => ({ ...x, members: drawOrder(x.members, seed), seed }));
  }

  async function create() {
    setSaving(true);
    try {
      const id = await createTontine({
        name: draft.name,
        description: draft.description,
        type: draft.type,
        rules: {
          amount: draft.amount!,
          frequency: draft.frequency,
          startDate: draft.startDate,
          periodsCount: periodsCount,
          hasRotation: rotation,
          graceDays: draft.graceDays,
          goal: draft.type === 'savings' ? (draft.goal ?? undefined) : undefined,
          allowWithdrawals: !rotation && draft.allowWithdrawals,
          penalty: { enabled: false, amount: 0 },
          orderLocked: false,
        },
        members: draft.members.map((m) => ({ fullName: m.fullName, personId: m.personId })),
        drawnSeed: draft.seed,
        isDemo: !!demo,
      });
      await setSetting('onboarded', true);
      markOnboarded();
      void requestPersistentStorage();
      sessionStorage.removeItem(DRAFT_KEY);
      toast({ message: t('« {name} » est prête.', { name: draft.name.trim() }) });
      navigate(`/tontines/${id}`, { replace: true });
    } catch (e) {
      toast({ message: e instanceof DomainError ? e.message : t('La création a échoué. Rien n’a été enregistré.'), tone: 'error' });
      setSaving(false);
    }
  }

  const expectedTotal = (draft.amount ?? 0) * draft.members.length;
  const unit = frequencyUnit(draft.frequency);
  const existing = (people ?? []).filter((p) => !draft.members.some((m) => m.personId === p.person.id));

  return (
    <div className="pt-safe flex min-h-dvh flex-col bg-ivory">
      <header className="sticky top-0 z-20 border-b border-line bg-ivory/95 pt-[env(safe-area-inset-top)] backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-[640px] items-center gap-2 px-3">
          <IconButton label={t('Fermer l’assistant')} onClick={quit}>
            <X className="size-5" aria-hidden />
          </IconButton>
          <p className="flex-1 text-center text-[15px] font-semibold">{first ? t('Votre première tontine') : t('Nouvelle tontine')}</p>
          <span className="tabular w-11 text-center text-[13px] text-muted">{step + 1}/{steps.length}</span>
        </div>
        <ol className="mx-auto flex max-w-[640px] gap-1.5 px-5 pb-3" aria-label={t('Étapes')}>
          {steps.map((s, i) => (
            <li key={s} className="flex-1" aria-current={i === step ? 'step' : undefined}>
              <span className={cx('block h-1.5 rounded-full transition-colors duration-200', i <= step ? 'bg-forest' : 'bg-line-strong')} />
              <span className={cx('mt-1.5 hidden text-[12px] font-semibold sm:block', i === step ? 'text-forest' : 'text-muted')}>{s}</span>
            </li>
          ))}
        </ol>
      </header>

      <main className="mx-auto w-full max-w-[640px] flex-1 px-5 pt-6 pb-32">
        <p className="eyebrow">{t('Étape {n} sur {total}', { n: step + 1, total: steps.length })}</p>
        <h1 ref={headingRef} tabIndex={-1} className="mt-1 mb-6 font-display text-[28px] leading-tight font-semibold outline-none">
          {stepKey === t('Fonctionnement') && t('Comment fonctionne votre tontine ?')}
          {stepKey === t('Cotisation') && t('Les bases de la tontine')}
          {stepKey === t('Membres') && t('Qui participe ?')}
          {stepKey === t('Ordre') && t('Dans quel ordre reçoit-on ?')}
          {stepKey === t('Récapitulatif') && t('Tout est-il correct ?')}
        </h1>

        {stepKey === t('Fonctionnement') && demo && (
          <div className="mb-5 rounded-[16px] bg-ochre-100 p-4 text-[15px] text-ochre-700">
            <p>{t('Vous êtes en mode démonstration : cette tontine sera marquée comme fictive. Pour gérer une vraie tontine, repartez d’abord d’un espace vide.')}</p>
            <Button
              size="sm"
              variant="secondary"
              className="mt-3"
              onClick={async () => {
                await resetAll();
                await setSetting('onboarded', true);
                toast({ message: t('Démonstration effacée. Votre espace est vide.') });
              }}
            >
              {t('Effacer la démo et continuer')}
            </Button>
          </div>
        )}
        {stepKey === t('Fonctionnement') && (
          <fieldset className="animate-rise">
            <legend className="sr-only">{t('Type de tontine')}</legend>
            <div className="flex flex-col gap-3">
              {(['rotating', 'savings', 'custom'] as const).map((type) => {
                const Icon = TYPE_ICONS[type];
                const sel = draft.type === type;
                return (
                  <label key={type} className={cx('press relative flex cursor-pointer gap-4 rounded-[20px] border-2 bg-surface p-4 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-sage-200', sel ? 'border-forest' : 'border-transparent ring-1 ring-line hover:ring-sage-200')}>
                    <input type="radio" name="type" className="sr-only" checked={sel} onChange={() => setDraft((d) => ({ ...d, type, hasRotation: type !== 'savings', allowWithdrawals: type === 'savings' }))} />
                    <span className={cx('flex size-12 shrink-0 items-center justify-center rounded-[14px]', sel ? 'bg-forest text-white' : 'bg-sage-50 text-forest')}>
                      <Icon className="size-6" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1 pr-5">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[17px] font-semibold">
                        {typeLabel(type)}
                        {type === 'rotating' && <span className="rounded-full bg-clay-100 px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap text-clay-700">{t('La plus courante')}</span>}
                      </span>
                      <span className="mt-0.5 block text-[15px] text-muted">{typeHint(type)}</span>
                      <span className="mt-2 block text-[14px] text-ink/80 italic">{t(TYPE_EXAMPLES[type])}</span>
                    </span>
                    {sel && <Check className="absolute top-4 right-4 size-5 text-forest" aria-hidden />}
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        {stepKey === t('Cotisation') && (
          <div className="flex flex-col gap-5 animate-rise">
            <TextField label={t('Nom de la tontine')} value={draft.name} onChange={(e) => set('name', e.target.value)} error={errors.name} placeholder={t('Ex. Tontine de la famille Diop')} maxLength={80} autoComplete="off" />
            <MoneyField label={t('Cotisation par membre')} value={draft.amount} onChange={(v) => set('amount', v)} error={errors.amount} hint={t('Le montant que chaque membre verse à chaque échéance.')} large />
            <ChoiceChips
              label={t('Fréquence')}
              value={draft.frequency}
              onChange={(v) => set('frequency', v)}
              options={(draft.type === 'custom' ? (['daily', 'weekly', 'biweekly', 'monthly'] as const) : (['weekly', 'biweekly', 'monthly'] as const)).map((f) => ({ value: f, label: frequencyLabel(f) }))}
            />
            <TextField label={t('Date de la première échéance')} type="date" value={draft.startDate} onChange={(e) => set('startDate', e.target.value)} error={errors.startDate} hint={draft.frequency === 'monthly' && isValidISODate(draft.startDate) ? t('Les échéances suivantes tomberont le {d} de chaque mois.', { d: Number(draft.startDate.slice(8)) }) : undefined} />
            {!rotation && (
              <TextField label={t('Nombre de périodes')} type="number" inputMode="numeric" min={1} max={520} value={String(draft.periods)} onChange={(e) => set('periods', Number(e.target.value))} error={errors.periods} hint={t('Par exemple 12 pour une année de cotisations mensuelles.')} />
            )}
            {rotation && <p className="rounded-[14px] bg-sage-50 p-3 text-[14.5px] text-forest">{t('Le cycle comptera autant de tours que de membres : chacun reçoit une fois.')}</p>}
            {draft.type === 'savings' && (
              <>
                <MoneyField label={t('Objectif de collecte')} value={draft.goal} onChange={(v) => set('goal', v)} hint={t('Facultatif. Pour suivre la progression du groupe.')} />
                <Toggle label={t('Autoriser les retraits')} hint={t('Selon les règles décidées par le groupe.')} checked={draft.allowWithdrawals} onChange={(v) => set('allowWithdrawals', v)} />
              </>
            )}
            {draft.type === 'custom' && (
              <>
                <Toggle label={t('Un bénéficiaire à chaque période')} hint={t('Chaque période, un membre reçoit la collecte.')} checked={draft.hasRotation} onChange={(v) => set('hasRotation', v)} />
                {!draft.hasRotation && <Toggle label={t('Autoriser les retraits')} checked={draft.allowWithdrawals} onChange={(v) => set('allowWithdrawals', v)} />}
              </>
            )}
            <details className="rounded-[16px] bg-surface p-4 ring-1 ring-line">
              <summary className="cursor-pointer font-semibold text-forest">{t('Options avancées')}</summary>
              <div className="mt-4 flex flex-col gap-5">
                <SelectField label={t('Tolérance avant de compter un retard')} value={String(draft.graceDays)} onChange={(e) => set('graceDays', Number(e.target.value))}>
                  {[0, 1, 2, 3, 5, 7].map((n) => <option key={n} value={n}>{n === 0 ? t('Aucune') : plural(n, '{n} jour', '{n} jours')}</option>)}
                </SelectField>
                <TextArea label={t('Description')} optional value={draft.description} onChange={(e) => set('description', e.target.value)} maxLength={500} />
                <p className="text-[14px] text-muted">{t('Aucune pénalité ni aucun frais n’est appliqué. Vous pourrez en indiquer plus tard dans les réglages, à titre informatif.')}</p>
              </div>
            </details>
          </div>
        )}

        {stepKey === t('Membres') && (
          <div className="animate-rise">
            <form onSubmit={(e) => { e.preventDefault(); addMember(newName); }} className="flex items-end gap-2">
              <TextField ref={nameInput} label={t('Nom du membre')} wrapClassName="flex-1" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder={t('Ex. Awa Ndiaye')} autoComplete="off" enterKeyHint="done" maxLength={80} error={errors.members} />
              <Button type="submit" className={errors.members ? 'mb-7' : ''} icon={<UserPlus className="size-5" aria-hidden />} aria-label={t('Ajouter ce membre')}>
                <span className="hidden sm:inline">{t('Ajouter')}</span>
              </Button>
            </form>
            {existing.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-[14px] font-semibold text-muted">{t('Déjà enregistrés')}</p>
                <div className="flex flex-wrap gap-2">
                  {existing.slice(0, 8).map((p) => (
                    <button key={p.person.id} type="button" onClick={() => addMember(p.person.fullName, p.person.id)} className="press inline-flex h-10 items-center gap-1.5 rounded-full border border-line-strong bg-surface pr-3 pl-1.5 text-[14px] font-medium hover:border-sage">
                      <Avatar name={p.person.fullName} size={28} /> {p.person.fullName}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <p className="mt-6 mb-2 text-[15px] font-semibold" aria-live="polite">{plural(draft.members.length, '{n} membre', '{n} membres')}</p>
            {draft.members.length === 0 ? (
              <p className="rounded-[16px] border border-dashed border-line-strong p-5 text-center text-[15px] text-muted">{t('Ajoutez les participants un par un. Le téléphone et les autres détails pourront être complétés plus tard.')}</p>
            ) : (
              <ul className="divide-y divide-line rounded-[18px] bg-surface ring-1 ring-line">
                {draft.members.map((m) => (
                  <li key={m.key} className="flex items-center gap-3 py-2 pr-1 pl-3">
                    <Avatar name={m.fullName} size={36} />
                    <span className="min-w-0 flex-1 truncate font-medium">{m.fullName}</span>
                    <IconButton label={t('Retirer {name}', { name: m.fullName })} onClick={() => set('members', draft.members.filter((x) => x.key !== m.key))}>
                      <Trash2 className="size-[18px] text-muted" aria-hidden />
                    </IconButton>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {stepKey === t('Ordre') && (
          <div className="animate-rise">
            <p className="mb-4 text-[15px] text-muted">{t('Le premier de la liste reçoit au premier tour. Utilisez les flèches, ou laissez le hasard décider : le tirage sera enregistré.')}</p>
            <Button variant="quiet" size="sm" icon={<Shuffle className="size-4" aria-hidden />} onClick={draw} className="mb-3">{t('Tirer au sort')}</Button>
            {draft.seed !== undefined && <p className="mb-3 text-[13.5px] text-muted">{t('Ordre tiré au sort (graine {seed}).', { seed: draft.seed })}</p>}
            <ol className="divide-y divide-line rounded-[18px] bg-surface ring-1 ring-line">
              {order.map((m, i) => (
                <li key={m.key} className="flex items-center gap-3 py-2 pr-1 pl-3">
                  <span className="tabular flex size-8 shrink-0 items-center justify-center rounded-full bg-sage-50 text-[13px] font-bold text-forest">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{m.fullName}</span>
                    {isValidISODate(draft.startDate) && <span className="block text-[13px] text-muted">{formatDate(dueDateFor(draft.startDate, draft.frequency, i), { withYear: true })}</span>}
                  </span>
                  <IconButton label={t('Monter {name}', { name: m.fullName })} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="size-5" aria-hidden /></IconButton>
                  <IconButton label={t('Descendre {name}', { name: m.fullName })} disabled={i === order.length - 1} onClick={() => move(i, 1)}><ArrowDown className="size-5" aria-hidden /></IconButton>
                </li>
              ))}
            </ol>
          </div>
        )}

        {stepKey === t('Récapitulatif') && (
          <div className="flex flex-col gap-5 animate-rise">
            <section className="rounded-[20px] bg-surface p-5 ring-1 ring-line">
              <p className="eyebrow">{typeLabel(draft.type)}</p>
              <h2 className="mt-1 font-display text-[22px] font-semibold">{draft.name}</h2>
              <dl className="mt-3 divide-y divide-line">
                <KeyValue label={t('Cotisation')} value={`${formatMoney(draft.amount ?? 0)} / ${unit}`} strong />
                <KeyValue label={t('Membres')} value={String(draft.members.length)} />
                <KeyValue label={rotation ? t('Nombre de tours') : t('Nombre de périodes')} value={String(periodsCount)} />
                <KeyValue label={t('Première échéance')} value={formatDate(draft.startDate, { withYear: true })} />
                <KeyValue label={t('Dernière échéance')} value={formatDate(dueDateFor(draft.startDate, draft.frequency, periodsCount - 1), { withYear: true })} />
                <KeyValue label={t('Collecte attendue par période')} value={formatMoney(expectedTotal)} strong />
                {draft.type === 'savings' && draft.goal ? <KeyValue label={t('Objectif')} value={formatMoney(draft.goal)} /> : null}
              </dl>
            </section>
            <section className="rounded-[20px] bg-forest p-5 text-white">
              <p className="text-[13px] font-semibold tracking-wide text-sage-200 uppercase">{t('Aperçu de la première période')}</p>
              <p className="mt-2 font-display text-[20px] font-semibold">{rotation ? t('Tour 1 sur {n}', { n: periodsCount }) : t('Période 1 sur {n}', { n: periodsCount })} · {formatDate(draft.startDate, { withYear: true })}</p>
              <p className="mt-2 text-[15px] text-white/85">{t('{n} membres versent chacun {amount}, soit {total} attendus.', { n: draft.members.length, amount: formatMoney(draft.amount ?? 0), total: formatMoney(expectedTotal) })}</p>
              {rotation && order[0] && <p className="mt-2 text-[15px]">{t('Bénéficiaire')} : <strong>{order[0].fullName}</strong></p>}
            </section>
            <p className="text-[14px] text-muted">{t('Vous pourrez ajouter des membres, ajuster l’ordre ou modifier le montant plus tard : chaque changement sera tracé, sans toucher aux périodes déjà commencées.')}</p>
          </div>
        )}
      </main>

      <footer className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 px-5 pt-3 pb-[max(14px,env(safe-area-inset-bottom))] backdrop-blur-md">
        <div className="mx-auto flex max-w-[640px] gap-3">
          {step > 0 && <Button variant="secondary" size="lg" onClick={back}>{t('Retour')}</Button>}
          {stepKey === t('Récapitulatif') ? (
            <Button size="lg" block loading={saving} onClick={create}>{t('Créer la tontine')}</Button>
          ) : (
            <Button size="lg" block onClick={next}>{t('Continuer')}</Button>
          )}
        </div>
      </footer>
    </div>
  );
}
