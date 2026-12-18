import { createContext, lazy, Suspense, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { ID } from '@/domain/types';

const QuickSheet = lazy(() => import('./QuickSheet'));
const ContributionSheet = lazy(() => import('./ContributionSheet'));
const PayoutSheet = lazy(() => import('./PayoutSheet'));
const AddMemberSheet = lazy(() => import('./AddMemberSheet'));
const OperationSheet = lazy(() => import('./OperationSheet'));
const WithdrawalSheet = lazy(() => import('./WithdrawalSheet'));

export interface ContributionTarget {
  tontineId?: ID;
  membershipId?: ID;
  periodId?: ID;
}

type Open =
  | { kind: 'quick' }
  | { kind: 'contribution'; target: ContributionTarget }
  | { kind: 'payout'; tontineId?: ID; periodId?: ID }
  | { kind: 'withdrawal'; tontineId: ID }
  | { kind: 'member'; tontineId?: ID }
  | { kind: 'operation'; id: ID }
  | null;

interface ActionsApi {
  openQuick: () => void;
  openContribution: (t: ContributionTarget) => void;
  openPayout: (tontineId?: ID, periodId?: ID) => void;
  openWithdrawal: (tontineId: ID) => void;
  openAddMember: (tontineId?: ID) => void;
  openOperation: (id: ID) => void;
}

const Ctx = createContext<ActionsApi | null>(null);

export function useActions(): ActionsApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('ActionsProvider manquant');
  return v;
}

/** Point d'entrée unique des actions rapides : chaque écran ouvre les mêmes feuilles. */
export function ActionsProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open>(null);
  const close = useCallback(() => setOpen(null), []);

  const api = useMemo<ActionsApi>(
    () => ({
      openQuick: () => setOpen({ kind: 'quick' }),
      openContribution: (target) => setOpen({ kind: 'contribution', target }),
      openPayout: (tontineId, periodId) => setOpen({ kind: 'payout', tontineId, periodId }),
      openWithdrawal: (tontineId) => setOpen({ kind: 'withdrawal', tontineId }),
      openAddMember: (tontineId) => setOpen({ kind: 'member', tontineId }),
      openOperation: (id) => setOpen({ kind: 'operation', id }),
    }),
    [],
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      <Suspense fallback={null}>
        {open?.kind === 'quick' && <QuickSheet onClose={close} />}
        {open?.kind === 'contribution' && <ContributionSheet target={open.target} onClose={close} />}
        {open?.kind === 'payout' && <PayoutSheet tontineId={open.tontineId} periodId={open.periodId} onClose={close} />}
        {open?.kind === 'withdrawal' && <WithdrawalSheet tontineId={open.tontineId} onClose={close} />}
        {open?.kind === 'member' && <AddMemberSheet tontineId={open.tontineId} onClose={close} />}
        {open?.kind === 'operation' && <OperationSheet id={open.id} onClose={close} />}
      </Suspense>
    </Ctx.Provider>
  );
}
