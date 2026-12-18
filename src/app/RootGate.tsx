import { Suspense, useEffect, useState } from 'react';
import { Navigate, Outlet, useLocation, useRouteError } from 'react-router';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/data/db';
import { Button } from '@/ui/Button';
import { LogoSymbol, PageSkeleton } from '@/ui/misc';
import { t } from '@/i18n';
import { isOnboardedThisSession } from './onboarding';

/** Ouvre la base locale ; redirige vers l'accueil de bienvenue lors de la toute première ouverture. */
export function RootGate() {
  const [dbError, setDbError] = useState<string>();
  const location = useLocation();
  useEffect(() => {
    db.open().catch(() => setDbError(t('Le stockage local est indisponible. En navigation privée, certains navigateurs le bloquent.')));
  }, []);
  const state = useLiveQuery(async () => {
    const [onboarded, count] = await Promise.all([db.settings.get('onboarded'), db.tontines.count()]);
    return { onboarded: onboarded?.value === true || count > 0 };
  });

  if (dbError) return <FatalScreen title={t('Impossible d’ouvrir vos données')} message={dbError} />;
  if (state === undefined) return <PageSkeleton />;
  const free = location.pathname === '/bienvenue' || location.pathname === '/tontines/nouvelle';
  if (!state.onboarded && !isOnboardedThisSession() && !free) return <Navigate to="/bienvenue" replace />;
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Outlet />
    </Suspense>
  );
}

function FatalScreen({ title, message }: { title: string; message: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <LogoSymbol className="mb-6 size-14" />
      <h1 className="font-display text-[26px] font-semibold">{title}</h1>
      <p className="mt-2 text-muted">{message}</p>
      <Button className="mt-6" onClick={() => location.reload()}>{t('Réessayer')}</Button>
    </main>
  );
}

export function RouteError() {
  const err = useRouteError();
  // Une nouvelle version déployée peut invalider un morceau de code chargé à la demande.
  const chunk = err instanceof Error && /dynamically imported module|Importing a module script failed/i.test(err.message);
  return (
    <FatalScreen
      title={chunk ? t('Mise à jour nécessaire') : t('Un imprévu est survenu')}
      message={chunk ? t('Une nouvelle version de Mboolo est disponible. Rechargez la page.') : t('Vos données sont intactes sur cet appareil. Rechargez la page pour continuer.')}
    />
  );
}
