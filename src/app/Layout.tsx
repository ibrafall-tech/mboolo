import { Suspense, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { CalendarDays, House, Menu, Plus, UsersRound, WifiOff, FlaskConical, RefreshCw, HardDrive } from 'lucide-react';
import { cx } from '@/lib/cx';
import { Logo, PageSkeleton } from '@/ui/misc';
import { useOnline } from '@/lib/useNetwork';
import { useSetting } from '@/data/hooks';
import { useActions } from '@/features/actions/ActionsProvider';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { t } from '@/i18n';
import { DailyReminder } from '@/features/DailyReminder';

const NAV = [
  { to: '/', label: 'Accueil', Icon: House, end: true },
  { to: '/tontines', label: 'Tontines', Icon: UsersRound },
  { to: '/agenda', label: 'Agenda', Icon: CalendarDays },
  { to: '/plus', label: 'Plus', Icon: Menu },
] as const;

function DemoBanner() {
  const demo = useSetting<boolean>('demo', false);
  const navigate = useNavigate();
  if (!demo) return null;
  return (
    <div className="no-print flex items-center gap-2 bg-ochre-100 px-4 py-2 text-[14px] text-ochre-700">
      <FlaskConical className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        <strong className="font-semibold">{t('Démonstration')}</strong> · {t('toutes les données affichées sont fictives.')}
      </p>
      <button type="button" onClick={() => navigate('/parametres#donnees')} className="press shrink-0 rounded-full px-2 py-1 font-semibold underline underline-offset-2">
        {t('Repartir à zéro')}
      </button>
    </div>
  );
}

function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="no-print flex items-center gap-2 bg-forest-950 px-4 py-2 text-[14px] text-white">
      <WifiOff className="size-4 shrink-0 text-sage-200" aria-hidden />
      <p>{t('Hors ligne — tout continue de fonctionner et vos saisies restent sur cet appareil.')}</p>
    </div>
  );
}

function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (reg) setInterval(() => reg.update().catch(() => undefined), 60 * 60 * 1000);
    },
  });
  if (!needRefresh) return null;
  return (
    <div role="status" className="no-print flex items-center gap-3 bg-sage-100 px-4 py-2 text-[14px] text-forest">
      <RefreshCw className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">{t('Une nouvelle version de Mboolo est prête.')}</p>
      <button type="button" className="press rounded-full px-2 py-1 font-semibold underline underline-offset-2" onClick={() => setNeedRefresh(false)}>
        {t('Plus tard')}
      </button>
      <button type="button" className="press rounded-full bg-forest px-3 py-1.5 font-semibold text-white" onClick={() => updateServiceWorker(true)}>
        {t('Mettre à jour')}
      </button>
    </div>
  );
}

export function Layout() {
  const { openQuick, openContribution } = useActions();
  const location = useLocation();
  const [params, setParams] = useSearchParams();

  // Raccourci d'application : /?action=cotisation
  useEffect(() => {
    if (params.get('action') === 'cotisation') {
      openContribution({});
      params.delete('action');
      setParams(params, { replace: true });
    }
  }, [params, setParams, openContribution]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_1fr]">
      <DailyReminder />
      <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-surface focus:p-3">
        {t('Aller au contenu')}
      </a>

      {/* Barre latérale (grand écran) */}
      <aside className="no-print sticky top-0 hidden h-dvh flex-col border-r border-line bg-ivory px-4 pt-7 pb-5 lg:flex">
        <NavLink to="/" className="mb-8 px-2" aria-label="Mboolo, accueil">
          <Logo size={30} />
        </NavLink>
        <button type="button" onClick={openQuick} className="press mb-6 flex h-12 items-center justify-center gap-2 rounded-[14px] bg-forest font-semibold text-white hover:bg-forest-900">
          <Plus className="size-5" aria-hidden />
          {t('Enregistrer')}
        </button>
        <nav aria-label="Navigation principale" className="flex flex-col gap-1">
          {NAV.map(({ to, label, Icon, ...rest }) => (
            <NavLink
              key={to}
              to={to}
              end={'end' in rest}
              className={({ isActive }) =>
                cx('press flex h-11 items-center gap-3 rounded-[12px] px-3 text-[15.5px] font-medium', isActive ? 'bg-sage-100 text-forest' : 'text-muted hover:bg-ivory-deep hover:text-ink')
              }
            >
              <Icon className="size-5" aria-hidden />
              {t(label)}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex items-start gap-2 rounded-[14px] bg-ivory-deep px-3 py-3 text-[13px] text-muted">
          <HardDrive className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{t('Vos données sont enregistrées sur cet appareil.')}</p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <div className="pt-safe sticky top-0 z-30 bg-ivory/95 backdrop-blur-sm lg:static">
          <UpdatePrompt />
          <OfflineBanner />
          <DemoBanner />
        </div>
        <main id="contenu" className="mx-auto w-full max-w-[1120px] flex-1 pb-[calc(96px+env(safe-area-inset-bottom))] lg:px-6 lg:pb-12">
          <Suspense fallback={<PageSkeleton />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      {/* Navigation inférieure (mobile, tablette) */}
      <nav
        aria-label="Navigation principale"
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        <ul className="mx-auto grid h-[68px] max-w-[560px] grid-cols-5 items-center px-1">
          {NAV.slice(0, 2).map((item) => (
            <NavItem key={item.to} {...item} />
          ))}
          <li className="flex justify-center">
            <button
              type="button"
              onClick={openQuick}
              aria-label={t('Enregistrer une opération')}
              className="press -mt-5 flex size-[58px] items-center justify-center rounded-[20px] bg-forest text-white shadow-raise hover:bg-forest-900 active:bg-forest-950"
            >
              <Plus className="size-7" strokeWidth={2.4} aria-hidden />
            </button>
          </li>
          {NAV.slice(2).map((item) => (
            <NavItem key={item.to} {...item} />
          ))}
        </ul>
      </nav>
    </div>
  );
}

function NavItem({ to, label, Icon, ...rest }: (typeof NAV)[number]) {
  return (
    <li>
      <NavLink
        to={to}
        end={'end' in rest}
        className={({ isActive }) =>
          cx('press flex h-[60px] flex-col items-center justify-center gap-1 rounded-[14px] text-[12px] font-semibold', isActive ? 'text-forest' : 'text-muted hover:text-ink')
        }
      >
        {({ isActive }) => (
          <>
            <span className={cx('flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200', isActive && 'bg-sage-100')}>
              <Icon className="size-[22px]" strokeWidth={isActive ? 2.3 : 1.9} aria-hidden />
            </span>
            {t(label)}
          </>
        )}
      </NavLink>
    </li>
  );
}
