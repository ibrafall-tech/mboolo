import { lazy } from 'react';
import { createBrowserRouter, RouterProvider } from 'react-router';
import { Layout } from './Layout';
import { RootGate, RouteError } from './RootGate';
import { FeedbackProvider } from '@/ui/feedback';
import { ActionsProvider } from '@/features/actions/ActionsProvider';
import Home from '@/pages/Home';

const Welcome = lazy(() => import('@/pages/Welcome'));
const TontinesList = lazy(() => import('@/pages/TontinesList'));
const TontineDetail = lazy(() => import('@/pages/tontine/TontineDetail'));
const Wizard = lazy(() => import('@/pages/wizard/Wizard'));
const Members = lazy(() => import('@/pages/Members'));
const MemberProfile = lazy(() => import('@/pages/MemberProfile'));
const Agenda = lazy(() => import('@/pages/Agenda'));
const Journal = lazy(() => import('@/pages/Journal'));
const Reports = lazy(() => import('@/pages/Reports'));
const More = lazy(() => import('@/pages/More'));
const Backup = lazy(() => import('@/pages/Backup'));
const Reminders = lazy(() => import('@/pages/Reminders'));
const Settings = lazy(() => import('@/pages/Settings'));
const Help = lazy(() => import('@/pages/Help'));
const NotFound = lazy(() => import('@/pages/NotFound'));

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <FeedbackProvider>
      <ActionsProvider>{children}</ActionsProvider>
    </FeedbackProvider>
  );
}

const router = createBrowserRouter([
  {
    element: <Providers><RootGate /></Providers>,
    errorElement: <RouteError />,
    children: [
      { path: '/bienvenue', element: <Welcome /> },
      { path: '/tontines/nouvelle', element: <Wizard /> },
      {
        element: <Layout />,
        children: [
          { index: true, element: <Home /> },
          { path: 'tontines', element: <TontinesList /> },
          { path: 'tontines/:id', element: <TontineDetail /> },
          { path: 'membres', element: <Members /> },
          { path: 'membres/:id', element: <MemberProfile /> },
          { path: 'agenda', element: <Agenda /> },
          { path: 'journal', element: <Journal /> },
          { path: 'rapports', element: <Reports /> },
          { path: 'plus', element: <More /> },
          { path: 'sauvegarde', element: <Backup /> },
          { path: 'rappels', element: <Reminders /> },
          { path: 'parametres', element: <Settings /> },
          { path: 'aide', element: <Help /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
]);

export function App() {
  return <RouterProvider router={router} />;
}
