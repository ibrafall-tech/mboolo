import { Link } from 'react-router';
import { Users, ScrollText, BarChart3, Bell, DatabaseBackup, Settings, LifeBuoy, ChevronRight, Download, ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/ui/PageHeader';
import { Card, Logo } from '@/ui/misc';
import { Button } from '@/ui/Button';
import { useInstallPrompt } from '@/lib/install';
import { isIOS, isStandalone } from '@/lib/useNetwork';
import { t } from '@/i18n';

const GROUPS = [
  {
    title: 'Suivi',
    items: [
      { to: '/membres', label: 'Membres', hint: 'Toutes les personnes et leurs tontines', Icon: Users },
      { to: '/journal', label: 'Historique des opérations', hint: 'Tout ce qui a été saisi ou corrigé', Icon: ScrollText },
      { to: '/rapports', label: 'Rapports', hint: 'Attendu, reçu, distribué', Icon: BarChart3 },
      { to: '/rappels', label: 'Rappels', hint: 'Échéances proches et retards', Icon: Bell },
    ],
  },
  {
    title: 'Données',
    items: [{ to: '/sauvegarde', label: 'Export et sauvegarde', hint: 'CSV, PDF, sauvegarde et restauration', Icon: DatabaseBackup }],
  },
  {
    title: 'Application',
    items: [
      { to: '/parametres', label: 'Paramètres', hint: 'Profil, rappels, données', Icon: Settings },
      { to: '/aide', label: 'Aide et installation', hint: 'Questions fréquentes, installer sur le téléphone', Icon: LifeBuoy },
      { to: '/aide#confidentialite', label: 'Confidentialité', hint: 'Où sont vos données, ce que fait Mboolo', Icon: ShieldCheck },
    ],
  },
];

export default function More() {
  const install = useInstallPrompt();
  const standalone = isStandalone();
  return (
    <div className="animate-fade-in">
      <PageHeader title={t('Plus')} />
      <div className="flex flex-col gap-6 px-5 pb-8 lg:px-0">
        {!standalone && (install.canPrompt || isIOS()) && (
          <Card className="flex items-center gap-4 p-4">
            <Download className="size-6 shrink-0 text-forest" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{t('Installer Mboolo sur ce téléphone')}</p>
              <p className="text-[14px] text-muted">{t('Accès direct depuis l’écran d’accueil, même sans connexion.')}</p>
            </div>
            {install.canPrompt ? (
              <Button size="sm" onClick={() => void install.prompt()}>{t('Installer')}</Button>
            ) : (
              <Link to="/aide#installer" className="press rounded-full px-2 py-1 font-semibold text-forest underline underline-offset-2">{t('Comment ?')}</Link>
            )}
          </Card>
        )}
        {GROUPS.map((g) => (
          <section key={g.title} aria-labelledby={`g-${g.title}`}>
            <h2 id={`g-${g.title}`} className="eyebrow mb-2">{t(g.title)}</h2>
            <Card className="divide-y divide-line">
              {g.items.map(({ to, label, hint, Icon }) => (
                <Link key={to} to={to} className="press flex items-center gap-3 px-4 py-3.5 hover:bg-ivory/60">
                  <span className="flex size-10 items-center justify-center rounded-[12px] bg-sage-50 text-forest"><Icon className="size-5" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{t(label)}</span>
                    <span className="block truncate text-[14px] text-muted">{t(hint)}</span>
                  </span>
                  <ChevronRight className="size-5 text-faint" aria-hidden />
                </Link>
              ))}
            </Card>
          </section>
        ))}
        <div className="flex flex-col items-center gap-1 pt-4 text-center text-[13px] text-muted">
          <Logo size={22} />
          <p>{t('Version {v}', { v: __APP_VERSION__ })}</p>
        </div>
      </div>
    </div>
  );
}
