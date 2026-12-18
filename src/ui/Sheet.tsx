import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './Button';
import { cx } from '@/lib/cx';

interface SheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Largeur maximale sur grand écran. */
  size?: 'md' | 'lg';
}

/**
 * Feuille inférieure sur mobile, fenêtre centrée sur grand écran.
 * Repose sur <dialog> natif : piège du focus, touche Échap et inertie du fond gérés par le navigateur.
 * La hauteur suit le clavier virtuel (visualViewport) pour que les champs restent visibles.
 */
export function Sheet({ open, onClose, title, description, children, footer, size = 'md' }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Le focus initial va au titre : évite d'ouvrir le clavier dès l'ouverture sur mobile.
      d.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
    } else if (!open && d.open) d.close();
  }, [open]);

  useEffect(() => {
    const vv = window.visualViewport;
    const d = ref.current;
    if (!vv || !d || !open) return;
    const sync = () => {
      const bottom = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      d.style.setProperty('--kb', `${bottom}px`);
      d.style.setProperty('--vvh', `${vv.height}px`);
    };
    sync();
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
    };
  }, [open]);

  const onFocusIn = (e: React.FocusEvent) => {
    const el = e.target as HTMLElement;
    if (el.matches('input, textarea, select')) setTimeout(() => el.scrollIntoView({ block: 'center', behavior: 'smooth' }), 280);
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      onFocus={onFocusIn}
      className={cx(
        'm-0 mt-auto w-full max-w-none bg-transparent p-0 backdrop:bg-forest-950/35 backdrop:animate-fade-in',
        'sm:m-auto sm:max-w-[min(92vw,560px)]',
        size === 'lg' && 'sm:max-w-[min(92vw,720px)]',
        'open:flex',
      )}
      style={{ marginBottom: 'var(--kb, 0px)' }}
    >
      {open && (
        <div
          className="flex max-h-[calc(min(var(--vvh,100dvh),100dvh)-12px)] w-full animate-sheet flex-col rounded-t-[26px] bg-surface shadow-raise sm:max-h-[86dvh] sm:animate-rise sm:rounded-[24px]"
        >
          <div className="flex justify-center pt-2 sm:hidden" aria-hidden>
            <span className="h-1.5 w-10 rounded-full bg-line-strong" />
          </div>
          <header className="flex items-start gap-3 px-5 pt-3 pb-2 sm:px-6 sm:pt-5">
            <div className="min-w-0 flex-1">
              <h2 id={titleId} tabIndex={-1} data-autofocus className="font-display text-[22px] leading-tight font-semibold text-ink outline-none">
                {title}
              </h2>
              {description && <div className="mt-1 text-[15px] text-muted">{description}</div>}
            </div>
            <IconButton label="Fermer" onClick={onClose} className="-mt-1 -mr-2">
              <X className="size-5" aria-hidden />
            </IconButton>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 sm:px-6">{children}</div>
          {footer && (
            <footer className="border-t border-line bg-surface px-5 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:rounded-b-[24px] sm:px-6 sm:pb-5">
              {footer}
            </footer>
          )}
        </div>
      )}
    </dialog>
  );
}
