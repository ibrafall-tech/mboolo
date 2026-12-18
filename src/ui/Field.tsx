import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';
import { cx } from '@/lib/cx';
import { formatAmount, parseMoney } from '@/domain/money';

const control =
  'w-full rounded-[14px] border border-line-strong bg-surface px-4 text-ink placeholder:text-faint transition-colors hover:border-sage focus:border-forest focus:outline-none focus:ring-4 focus:ring-sage-100 aria-[invalid=true]:border-clay-700 aria-[invalid=true]:ring-clay-100 disabled:bg-ivory disabled:text-muted';

interface FieldShellProps {
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  children: (ids: { id: string; describedBy?: string }) => ReactNode;
  className?: string;
}

export function FieldShell({ label, hint, error, optional, children, className }: FieldShellProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const describedBy = [hint ? hintId : '', error ? errId : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-[15px] font-semibold text-ink">
        {label}
        {optional && <span className="ml-1.5 font-normal text-muted">(facultatif)</span>}
      </label>
      {children({ id, describedBy })}
      {hint && !error && (
        <p id={hintId} className="text-[14px] text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} role="alert" className="text-[14px] font-medium text-clay-700">
          {error}
        </p>
      )}
    </div>
  );
}

type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> & { label: string; hint?: ReactNode; error?: string; optional?: boolean; wrapClassName?: string };

export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField({ label, hint, error, optional, wrapClassName, className, ...rest }, ref) {
  return (
    <FieldShell label={label} hint={hint} error={error} optional={optional} className={wrapClassName}>
      {({ id, describedBy }) => (
        <input ref={ref} id={id} aria-describedby={describedBy} aria-invalid={!!error} className={cx(control, 'h-12', className)} {...rest} />
      )}
    </FieldShell>
  );
});

export function TextArea({ label, hint, error, optional, className, ...rest }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> & { label: string; hint?: ReactNode; error?: string; optional?: boolean }) {
  return (
    <FieldShell label={label} hint={hint} error={error} optional={optional}>
      {({ id, describedBy }) => (
        <textarea id={id} aria-describedby={describedBy} aria-invalid={!!error} rows={3} className={cx(control, 'py-3 leading-snug', className)} {...rest} />
      )}
    </FieldShell>
  );
}

export function SelectField({ label, hint, error, optional, className, children, ...rest }: Omit<SelectHTMLAttributes<HTMLSelectElement>, 'id'> & { label: string; hint?: ReactNode; error?: string; optional?: boolean }) {
  return (
    <FieldShell label={label} hint={hint} error={error} optional={optional}>
      {({ id, describedBy }) => (
        <div className="relative">
          <select id={id} aria-describedby={describedBy} aria-invalid={!!error} className={cx(control, 'h-12 appearance-none pr-10', className)} {...rest}>
            {children}
          </select>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 size-5 -translate-y-1/2 text-muted" aria-hidden />
        </div>
      )}
    </FieldShell>
  );
}

interface MoneyFieldProps {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  hint?: ReactNode;
  error?: string;
  large?: boolean;
  autoFocus?: boolean;
  placeholder?: string;
}

/** Saisie d'un montant entier en FCFA, avec clavier numérique et séparateurs de milliers. */
export function MoneyField({ label, value, onChange, hint, error, large, autoFocus, placeholder = '0' }: MoneyFieldProps) {
  return (
    <FieldShell label={label} hint={hint} error={error}>
      {({ id, describedBy }) => (
        <div className="relative">
          <input
            id={id}
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            aria-describedby={describedBy}
            aria-invalid={!!error}
            autoFocus={autoFocus}
            placeholder={placeholder}
            value={value === null ? '' : formatAmount(value)}
            onChange={(e) => {
              // Seuls les chiffres comptent : une virgule, un point ou une lettre tapés par erreur sont ignorés
              // au lieu d'effacer le champ. Au-delà du plafond, la saisie précédente est conservée.
              const digits = e.target.value.replace(/\D/g, '');
              if (!digits) return onChange(null);
              const parsed = parseMoney(digits);
              if (parsed !== null) onChange(parsed);
            }}
            className={cx(control, 'tabular pr-20', large ? 'h-16 font-display text-[28px] font-semibold' : 'h-12')}
          />
          <span className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-[15px] font-semibold text-muted">FCFA</span>
        </div>
      )}
    </FieldShell>
  );
}

interface Option<T extends string> {
  value: T;
  label: ReactNode;
  hint?: string;
}

/** Choix exclusif sous forme de pastilles : rapide au pouce, accessible comme un groupe radio. */
export function ChoiceChips<T extends string>({ label, value, onChange, options, className }: { label: string; value: T; onChange: (v: T) => void; options: Option<T>[]; className?: string }) {
  const name = useId();
  return (
    <fieldset className={className}>
      <legend className="mb-2 text-[15px] font-semibold text-ink">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            className={cx(
              'press relative inline-flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-[15px] font-medium',
              'has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-sage-200',
              value === o.value ? 'border-forest bg-forest text-white' : 'border-line-strong bg-surface text-ink hover:border-sage',
            )}
          >
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-start gap-4 py-1">
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="text-[15px] font-semibold text-ink">
          {label}
        </label>
        {hint && <p className="text-[14px] text-muted">{hint}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx('press relative mt-0.5 h-8 w-[52px] shrink-0 rounded-full transition-colors', checked ? 'bg-forest' : 'bg-line-strong')}
      >
        <span className={cx('absolute top-1 left-1 size-6 rounded-full bg-white shadow-soft transition-transform duration-200', checked && 'translate-x-5')} />
      </button>
    </div>
  );
}
