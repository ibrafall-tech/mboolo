import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { Sheet } from './Sheet';
import { Button } from './Button';
import { TextField } from './Field';
import { cx } from '@/lib/cx';

/* ---------------- Toasts ---------------- */

interface ToastInput {
  message: string;
  tone?: 'success' | 'error' | 'info';
  action?: { label: string; onClick: () => void };
  duration?: number;
}
interface ToastItem extends ToastInput {
  id: number;
}

interface ConfirmInput {
  title: string;
  message?: ReactNode;
  confirmLabel: string;
  tone?: 'primary' | 'danger';
  /** Demande un motif obligatoire (annulations, corrections, changements d'ordre). */
  reason?: { label: string; placeholder?: string; defaultValue?: string };
}

interface FeedbackApi {
  toast: (t: ToastInput) => void;
  confirm: (c: ConfirmInput) => Promise<string | false>;
}

const Ctx = createContext<FeedbackApi | null>(null);

export function useFeedback(): FeedbackApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('FeedbackProvider manquant');
  return v;
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const [confirmState, setConfirmState] = useState<(ConfirmInput & { resolve: (v: string | false) => void }) | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string>();

  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);

  // Les feuilles sont des <dialog> modaux, rendus dans la « top layer » du navigateur : sans précaution,
  // un message affiché pendant qu'une feuille est ouverte (correction, annulation…) serait caché dessous.
  // La zone des messages est donc elle-même placée dans la top layer (API Popover), au-dessus de tout.
  const region = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = region.current;
    if (!el || !('showPopover' in el)) return;
    try {
      if (el.matches(':popover-open')) el.hidePopover();
      if (toasts.length > 0) el.showPopover();
    } catch {
      /* navigateur sans prise en charge complète : la zone reste affichée normalement */
    }
  }, [toasts]);

  const toast = useCallback(
    (t: ToastInput) => {
      const id = ++seq.current;
      setToasts((ts) => [...ts.slice(-2), { ...t, id }]);
      setTimeout(() => dismiss(id), t.duration ?? (t.action ? 6000 : 3200));
      if (t.tone !== 'error' && 'vibrate' in navigator) navigator.vibrate?.(12);
    },
    [dismiss],
  );

  const confirm = useCallback(
    (c: ConfirmInput) =>
      new Promise<string | false>((resolve) => {
        setReason(c.reason?.defaultValue ?? '');
        setReasonError(undefined);
        setConfirmState({ ...c, resolve });
      }),
    [],
  );

  const close = (v: string | false) => {
    confirmState?.resolve(v);
    setConfirmState(null);
  };

  const accept = () => {
    if (confirmState?.reason) {
      if (!reason.trim()) {
        setReasonError('Ce motif est nécessaire pour garder une trace claire.');
        return;
      }
      close(reason.trim());
    } else close('ok');
  };

  return (
    <Ctx.Provider value={{ toast, confirm }}>
      {children}
      <div
        ref={region}
        popover="manual"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-auto bottom-[calc(84px+env(safe-area-inset-bottom))] z-50 m-0 flex h-auto w-full flex-col items-center gap-2 overflow-visible border-0 bg-transparent p-0 px-4 text-inherit lg:bottom-6"
      >
        {toasts.map((t) => {
          const Icon = t.tone === 'error' ? AlertTriangle : t.tone === 'info' ? Info : CheckCircle2;
          return (
            <div
              key={t.id}
              role={t.tone === 'error' ? 'alert' : 'status'}
              className={cx(
                'pointer-events-auto flex w-full max-w-md animate-rise items-center gap-3 rounded-[16px] py-3 pr-2 pl-4 text-[15px] shadow-raise',
                t.tone === 'error' ? 'bg-clay-700 text-white' : 'bg-forest-950 text-white',
              )}
            >
              <Icon className={cx('size-5 shrink-0', t.tone !== 'error' && 'text-sage-200', t.tone === 'success' || !t.tone ? 'animate-pop' : '')} aria-hidden />
              <span className="min-w-0 flex-1">{t.message}</span>
              {t.action && (
                <button
                  type="button"
                  className="press h-10 rounded-[10px] px-3 font-semibold text-clay-200 hover:bg-white/10"
                  onClick={() => {
                    t.action!.onClick();
                    dismiss(t.id);
                  }}
                >
                  {t.action.label}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <Sheet
        open={!!confirmState}
        onClose={() => close(false)}
        title={confirmState?.title ?? ''}
        description={confirmState?.message}
        footer={
          <div className="flex gap-3">
            <Button variant="secondary" block onClick={() => close(false)}>
              Retour
            </Button>
            <Button variant={confirmState?.tone === 'danger' ? 'danger' : 'primary'} block onClick={accept}>
              {confirmState?.confirmLabel}
            </Button>
          </div>
        }
      >
        {confirmState?.reason && (
          <form
            className="pt-2"
            onSubmit={(e) => {
              e.preventDefault();
              accept();
            }}
          >
            <TextField
              label={confirmState.reason.label}
              placeholder={confirmState.reason.placeholder}
              value={reason}
              error={reasonError}
              onChange={(e) => {
                setReason(e.target.value);
                setReasonError(undefined);
              }}
              maxLength={200}
            />
          </form>
        )}
      </Sheet>
    </Ctx.Provider>
  );
}
