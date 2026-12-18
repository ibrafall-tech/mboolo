import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { CloudOff, HardDrive, FlaskConical, Trash2 } from 'lucide-react';
import { useOutboxCount, useSetting } from '@/data/hooks';
import { counts, resetAll, setSetting } from '@/data/repo';
import { loadDemo } from '@/data/demo';
import { remoteConfigured, requestPersistentStorage } from '@/sync/engine';
import { askPermission, notificationsSupported } from '@/lib/notify';
import { PageHeader } from '@/ui/PageHeader';
import { Card, KeyValue } from '@/ui/misc';
import { Button } from '@/ui/Button';
import { SelectField, TextField, Toggle } from '@/ui/Field';
import { useFeedback } from '@/ui/feedback';
import { LANGS } from '@/i18n';
import { t, plural } from '@/i18n';
import { markOnboarded } from '@/app/onboarding';

export default function Settings() {
  const profile = useSetting<{ name?: string }>('profile', {});
  const reminderDays = useSetting<number>('reminderDays', 3);
  const notifications = useSetting<boolean>('notifications', false);
  const demo = useSetting<boolean>('demo', false);
  const pending = useOutboxCount();
  const stats = useLiveQuery(() => counts());
  const [name, setName] = useState('');
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState<string>();
  const { toast, confirm } = useFeedback();
  const navigate = useNavigate();

  useEffect(() => {
    if (profile) setName(profile.name ?? '');
  }, [profile]);
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
    navigator.storage?.estimate?.().then((e) => e.usage !== undefined && setUsage(`${Math.max(1, Math.round(e.usage / 1024))} Ko`)).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);

  async function toggleNotifications(on: boolean) {
    if (!on) return setSetting('notifications', false);
    const p = await askPermission();
    if (p === 'granted') {
      await setSetting('notifications', true);
      toast({ message: t('Rappels activés sur cet appareil.') });
    } else {
      toast({ message: t('Les notifications sont bloquées par le navigateur. Vous pouvez les autoriser dans ses réglages.'), tone: 'error' });
    }
  }

  async function reset() {
    const ok = await confirm({
      title: demo ? t('Quitter la démonstration ?') : t('Effacer toutes les données ?'),
      message: demo
        ? t('Les données fictives seront effacées. Vous repartirez avec un espace vide.')
        : t('Toutes les tontines, membres et opérations de cet appareil seront définitivement effacés. Téléchargez une sauvegarde avant si vous voulez les conserver.'),
      confirmLabel: demo ? t('Repartir à zéro') : t('Tout effacer'),
      tone: 'danger',
      ...(demo ? {} : { reason: { label: t('Pour confirmer, écrivez EFFACER'), placeholder: 'EFFACER' } }),
    });
    if (!ok) return;
    if (!demo && ok.toUpperCase() !== 'EFFACER') return toast({ message: t('Confirmation incorrecte : rien n’a été effacé.'), tone: 'error' });
    await resetAll();
    await setSetting('onboarded', false);
    markOnboarded(false);
    toast({ message: t('Espace remis à zéro.') });
    navigate('/bienvenue', { replace: true });
  }

  return (
    <div className="animate-fade-in">
      <PageHeader back={{ to: '/plus', label: t('Plus') }} title={t('Paramètres')} />
      <div className="grid grid-cols-1 gap-6 px-5 pb-10 lg:grid-cols-2 lg:px-0">
        <div className="flex flex-col gap-6">
          <section aria-labelledby="profil">
            <h2 id="profil" className="mb-2 font-display text-[18px] font-semibold">{t('Profil')}</h2>
            <Card className="flex flex-col gap-4 p-4">
              <form className="flex items-end gap-2" onSubmit={async (e) => { e.preventDefault(); await setSetting('profile', { name: name.trim().slice(0, 40) }); toast({ message: t('Profil enregistré.') }); }}>
                <TextField label={t('Votre prénom')} wrapClassName="flex-1" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} hint={t('Utilisé pour la salutation et pour signer vos saisies.')} />
                <Button type="submit" variant="secondary" className="mb-7">{t('Enregistrer')}</Button>
              </form>
              <SelectField label={t('Langue')} value="fr" onChange={() => undefined} hint={t('Le wolof est prévu : l’application est prête à recevoir la traduction.')}>
                {LANGS.map((l) => <option key={l.code} value={l.code} disabled={!l.ready}>{l.label}</option>)}
              </SelectField>
              <KeyValue label={t('Devise')} value="Franc CFA (XOF)" />
            </Card>
          </section>

          <section aria-labelledby="rappels">
            <h2 id="rappels" className="mb-2 font-display text-[18px] font-semibold">{t('Rappels')}</h2>
            <Card className="flex flex-col gap-4 p-4">
              <SelectField label={t('Signaler une échéance')} value={String(reminderDays ?? 3)} onChange={(e) => setSetting('reminderDays', Number(e.target.value))}>
                {[1, 2, 3, 5, 7].map((n) => <option key={n} value={n}>{plural(n, '{n} jour avant', '{n} jours avant')}</option>)}
              </SelectField>
              {notificationsSupported() ? (
                <Toggle label={t('Notification à l’ouverture')} hint={t('Au plus une par jour, quand il y a des retards ou des échéances proches. Aucun SMS ni message n’est envoyé.')} checked={!!notifications} onChange={toggleNotifications} />
              ) : (
                <p className="text-[14px] text-muted">{t('Ce navigateur ne permet pas les notifications. Sur iPhone, installez d’abord Mboolo sur l’écran d’accueil (iOS 16.4 ou plus).')}</p>
              )}
            </Card>
          </section>
        </div>

        <div className="flex flex-col gap-6">
          <section aria-labelledby="sync">
            <h2 id="sync" className="mb-2 font-display text-[18px] font-semibold">{t('Stockage et synchronisation')}</h2>
            <Card className="flex flex-col gap-3 p-4">
              <div className="flex items-start gap-3 rounded-[14px] bg-ivory p-3">
                {remoteConfigured() ? <HardDrive className="mt-0.5 size-5 text-forest" aria-hidden /> : <CloudOff className="mt-0.5 size-5 text-muted" aria-hidden />}
                <p className="text-[14.5px]">
                  {t('Vos données sont enregistrées uniquement sur cet appareil. Aucune synchronisation distante n’est configurée : pensez à télécharger régulièrement une sauvegarde.')}
                </p>
              </div>
              <dl className="divide-y divide-line">
                <KeyValue label={t('Modifications en attente de synchronisation')} value={String(pending)} hint={t('Conservées en file, prêtes pour un futur serveur')} />
                <KeyValue label={t('Protection contre l’effacement automatique')} value={persisted === null ? t('Inconnue') : persisted ? t('Active') : t('Non accordée')} />
                {usage && <KeyValue label={t('Espace utilisé')} value={usage} />}
                {stats && <KeyValue label={t('Contenu')} value={`${stats.tontines} · ${stats.people} · ${stats.operations}`} hint={t('tontines · personnes · opérations')} />}
              </dl>
              {persisted === false && (
                <Button variant="secondary" size="sm" onClick={async () => setPersisted(await requestPersistentStorage())}>{t('Demander la protection')}</Button>
              )}
            </Card>
          </section>

          <section id="donnees" aria-labelledby="data">
            <h2 id="data" className="mb-2 font-display text-[18px] font-semibold">{t('Données')}</h2>
            <Card className="flex flex-col gap-2 p-4">
              {!demo && (stats?.tontines ?? 0) === 0 && (
                <Button variant="secondary" icon={<FlaskConical className="size-5" aria-hidden />} onClick={async () => { await loadDemo(); markOnboarded(); navigate('/'); }}>{t('Charger les données de démonstration')}</Button>
              )}
              <Button variant="secondary" className="text-clay-700! hover:border-clay-700!" icon={<Trash2 className="size-5" aria-hidden />} onClick={reset}>
                {demo ? t('Quitter la démo et repartir à zéro') : t('Effacer toutes les données')}
              </Button>
            </Card>
          </section>
        </div>
      </div>
    </div>
  );
}
