import { useState } from 'react';
import { useNavigate } from 'react-router';
import { HandCoins, Repeat, ShieldCheck } from 'lucide-react';
import { Button } from '@/ui/Button';
import { TextField } from '@/ui/Field';
import { LogoSymbol } from '@/ui/misc';
import { useFeedback } from '@/ui/feedback';
import { setSetting } from '@/data/repo';
import { loadDemo } from '@/data/demo';
import { t } from '@/i18n';
import { markOnboarded } from '@/app/onboarding';

export default function Welcome() {
  const navigate = useNavigate();
  const { toast } = useFeedback();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<'demo' | null>(null);

  async function saveName() {
    if (name.trim()) await setSetting('profile', { name: name.trim().slice(0, 40) });
  }

  async function start() {
    await saveName();
    navigate('/tontines/nouvelle?premiere=1');
  }

  async function demo() {
    setBusy('demo');
    try {
      await saveName();
      await loadDemo();
      markOnboarded();
      navigate('/', { replace: true });
    } catch (e) {
      console.error('Démo :', e);
      toast({ message: t('Impossible de charger la démonstration.'), tone: 'error' });
      setBusy(null);
    }
  }

  const points = [
    { Icon: HandCoins, text: t('Notez chaque cotisation en quelques secondes, même partielle.') },
    { Icon: Repeat, text: t('Suivez qui reçoit à chaque tour et ce qu’il reste à collecter.') },
    { Icon: ShieldCheck, text: t('Tout est tracé, rien n’est effacé. Fonctionne sans connexion.') },
  ];

  return (
    <main className="pt-safe pb-safe mx-auto flex min-h-dvh max-w-[480px] flex-col px-6">
      <div className="flex flex-1 flex-col justify-center py-10">
        <div className="mb-8 flex items-center gap-3 animate-rise">
          <LogoSymbol className="size-12" />
          <span className="font-display text-[30px] font-semibold tracking-tight text-forest">mboolo</span>
        </div>
        <h1 className="font-display text-[34px] leading-[1.1] font-semibold text-ink animate-rise sm:text-[40px]">
          {t('Vos tontines, tenues avec soin.')}
        </h1>
        <p className="mt-3 text-[17px] text-muted animate-rise">
          {t('Mbooloo mooy doole — l’union fait la force. Mboolo vous aide à l’organiser.')}
        </p>
        <ul className="mt-8 flex flex-col gap-4">
          {points.map(({ Icon, text }) => (
            <li key={text} className="flex items-start gap-3 animate-rise">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-sage-100 text-forest">
                <Icon className="size-5" aria-hidden />
              </span>
              <span className="pt-2 text-[16px] leading-snug text-ink">{text}</span>
            </li>
          ))}
        </ul>
        <form
          className="mt-9"
          onSubmit={(e) => {
            e.preventDefault();
            void start();
          }}
        >
          <TextField
            label={t('Comment vous appelle-t-on ?')}
            optional
            autoComplete="given-name"
            placeholder={t('Votre prénom')}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            hint={t('Pour vous saluer et signer vos saisies dans l’historique.')}
          />
        </form>
      </div>
      <div className="flex flex-col gap-3 pb-6">
        <Button size="lg" block onClick={start}>{t('Créer ma première tontine')}</Button>
        <Button size="lg" variant="ghost" block loading={busy === 'demo'} onClick={demo}>{t('Découvrir avec un exemple')}</Button>
        <p className="mt-1 text-center text-[13px] text-muted">{t('Vos données restent sur cet appareil. Aucun compte n’est nécessaire.')}</p>
      </div>
    </main>
  );
}
