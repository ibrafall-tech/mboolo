import { useEffect } from 'react';
import { Share, SquarePlus, MoreVertical, Download } from 'lucide-react';
import { PageHeader } from '@/ui/PageHeader';
import { Card } from '@/ui/misc';
import { Button } from '@/ui/Button';
import { useInstallPrompt } from '@/lib/install';
import { isIOS, isStandalone } from '@/lib/useNetwork';
import { t } from '@/i18n';

const FAQ: [string, string][] = [
  ['Comment enregistrer une cotisation ?', 'Touchez le bouton + en bas de l’écran, puis « Une cotisation ». Choisissez le membre : le montant restant est déjà rempli. Vous pouvez aussi toucher « Encaisser » à côté du nom d’un membre dans sa tontine.'],
  ['Un membre a payé seulement une partie ?', 'Saisissez le montant reçu. Mboolo affiche automatiquement ce qu’il reste à verser, et le membre apparaît « Partiellement payé ».'],
  ['Un membre a payé plusieurs mois d’avance ?', 'Saisissez le montant total : Mboolo propose de répartir le surplus sur les tours suivants.'],
  ['J’ai fait une erreur de saisie.', 'Touchez l’opération dans l’historique, puis « Corriger » ou « Annuler ». L’opération d’origine reste visible avec le motif : rien n’est effacé en silence.'],
  ['Que veut dire « À vérifier » ?', 'Un versement annoncé mais pas encore confirmé (par exemple un transfert en attente). Il n’est pas compté comme reçu tant que vous ne l’avez pas vérifié.'],
  ['La distribution se fait-elle automatiquement ?', 'Non. Quand le bénéficiaire a reçu la somme, enregistrez la distribution. Mboolo ne la marque jamais toute seule.'],
  ['Qu’est-ce que le « solde comptable » ?', 'Le calcul : sommes reçues − sommes distribuées − retraits ± ajustements. C’est ce que disent vos saisies, pas forcément l’argent présent dans la caisse.'],
  ['Peut-on changer le montant ou l’ordre en cours de route ?', 'Oui, depuis les réglages de la tontine. Le changement est daté, motivé et ne s’applique qu’aux tours qui n’ont pas commencé.'],
];

export default function Help() {
  const install = useInstallPrompt();
  useEffect(() => {
    if (location.hash) setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }), 50);
  }, []);
  const standalone = isStandalone();

  return (
    <div className="animate-fade-in">
      <PageHeader back={{ to: '/plus', label: t('Plus') }} title={t('Aide')} />
      <div className="grid grid-cols-1 gap-8 px-5 pb-12 lg:grid-cols-2 lg:px-0">
        <section aria-labelledby="faq">
          <h2 id="faq" className="mb-3 font-display text-[20px] font-semibold">{t('Questions fréquentes')}</h2>
          <Card className="divide-y divide-line">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group px-4 py-1">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-2 font-semibold">
                  {t(q)}
                  <span className="text-[20px] text-muted transition-transform group-open:rotate-45" aria-hidden>+</span>
                </summary>
                <p className="pb-3 text-[15px] text-muted">{t(a)}</p>
              </details>
            ))}
          </Card>
        </section>

        <div className="flex flex-col gap-8">
          <section id="installer" aria-labelledby="install-title" className="scroll-mt-20">
            <h2 id="install-title" className="mb-3 font-display text-[20px] font-semibold">{t('Installer Mboolo sur votre téléphone')}</h2>
            {standalone ? (
              <Card className="p-4 text-[15px]">{t('Mboolo est déjà installée sur cet appareil. ✓')}</Card>
            ) : (
              <div className="flex flex-col gap-4">
                <Card className="p-4">
                  <h3 className="font-semibold">iPhone et iPad (Safari)</h3>
                  <ol className="mt-3 flex flex-col gap-3 text-[15px]">
                    <li className="flex gap-3"><Step n={1} /> <span>{t('Ouvrez Mboolo dans Safari.')}</span></li>
                    <li className="flex gap-3"><Step n={2} /> <span>{t('Touchez le bouton Partager')} <Share className="inline size-4 align-[-2px] text-forest" aria-label={t('Partager')} /> {t('en bas de l’écran (ou en haut sur iPad).')}</span></li>
                    <li className="flex gap-3"><Step n={3} /> <span>{t('Choisissez « Sur l’écran d’accueil »')} <SquarePlus className="inline size-4 align-[-2px] text-forest" aria-hidden />{t(', puis « Ajouter ».')}</span></li>
                  </ol>
                  {isIOS() && <p className="mt-3 text-[13.5px] text-muted">{t('Sur iPhone, utilisez de préférence Safari (depuis iOS 16.4, le bouton Partager de Chrome le permet aussi). Les données de l’app installée sont distinctes de celles de Safari : installez-la avant de commencer, ou utilisez une sauvegarde pour transférer vos données.')}</p>}
                </Card>
                <Card className="p-4">
                  <h3 className="font-semibold">Android (Chrome)</h3>
                  {install.canPrompt ? (
                    <Button className="mt-3" icon={<Download className="size-5" aria-hidden />} onClick={() => void install.prompt()}>{t('Installer maintenant')}</Button>
                  ) : (
                    <ol className="mt-3 flex flex-col gap-3 text-[15px]">
                      <li className="flex gap-3"><Step n={1} /> <span>{t('Touchez le menu')} <MoreVertical className="inline size-4 align-[-2px] text-forest" aria-label={t('menu')} /> {t('en haut à droite de Chrome.')}</span></li>
                      <li className="flex gap-3"><Step n={2} /> <span>{t('Choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».')}</span></li>
                    </ol>
                  )}
                </Card>
              </div>
            )}
          </section>

          <section id="confidentialite" aria-labelledby="privacy" className="scroll-mt-20">
            <h2 id="privacy" className="mb-3 font-display text-[20px] font-semibold">{t('Confidentialité')}</h2>
            <Card className="flex flex-col gap-3 p-4 text-[15px] leading-relaxed">
              <p><strong>{t('Où sont vos données ?')}</strong> {t('Uniquement dans le stockage de ce navigateur, sur cet appareil. Mboolo n’envoie rien à un serveur dans cette version, n’affiche pas de publicité et n’utilise aucun traceur.')}</p>
              <p><strong>{t('Quelles informations ?')}</strong> {t('Le nom des membres est le seul élément obligatoire. Téléphone, e-mail et notes sont facultatifs : ne saisissez que ce qui est utile au groupe.')}</p>
              <p><strong>{t('Vos droits.')}</strong> {t('Vous pouvez exporter toutes les données (sauvegarde ou CSV), modifier une fiche, et tout effacer depuis les paramètres. Si une personne demande que ses informations soient retirées, effacez ses coordonnées de sa fiche ; son nom reste dans l’historique financier tant que la tontine est conservée.')}</p>
              <p><strong>{t('Sauvegardes.')}</strong> {t('Un fichier de sauvegarde contient des informations personnelles : conservez-le en lieu sûr et ne le partagez qu’avec les personnes concernées.')}</p>
              <p className="text-muted">{t('Ce texte décrit le fonctionnement de l’application. Il ne constitue pas un avis juridique ni une attestation de conformité réglementaire.')}</p>
            </Card>
          </section>

          <section aria-labelledby="about">
            <h2 id="about" className="mb-3 font-display text-[20px] font-semibold">{t('Ce que fait Mboolo — et ce qu’elle ne fait pas')}</h2>
            <Card className="flex flex-col gap-3 p-4 text-[15px] leading-relaxed">
              <p>{t('Mboolo est un carnet de tontine : elle vous aide à noter, suivre et expliquer qui a versé quoi, et qui a reçu quoi.')}</p>
              <p>{t('Elle ne détient pas d’argent, ne garantit aucun paiement et n’effectue aucune transaction avec Wave, Orange Money ou une banque. Les moyens de paiement indiqués sont ceux que vous saisissez.')}</p>
              <p className="text-muted">{t('« Mboolo » vient du wolof : l’ensemble, le collectif — comme dans « Mbooloo mooy doole », l’union fait la force.')}</p>
            </Card>
          </section>
        </div>
      </div>
    </div>
  );
}

function Step({ n }: { n: number }) {
  return <span className="tabular flex size-7 shrink-0 items-center justify-center rounded-full bg-sage-100 text-[13px] font-bold text-forest">{n}</span>;
}
