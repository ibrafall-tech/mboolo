import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { LoaderCircle } from 'lucide-react';
import { cx } from '@/lib/cx';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet';
type Size = 'md' | 'lg' | 'sm';

const base =
  'press inline-flex items-center justify-center gap-2 rounded-[14px] font-semibold select-none whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-offset-2';

const variants: Record<Variant, string> = {
  primary: 'bg-forest text-white hover:bg-forest-900 active:bg-forest-950 shadow-[0_1px_0_rgb(255_255_255/0.12)_inset]',
  secondary: 'bg-surface text-forest border border-line-strong hover:border-sage hover:bg-sage-50',
  ghost: 'text-forest hover:bg-sage-50 active:bg-sage-100',
  quiet: 'bg-sage-50 text-forest hover:bg-sage-100 active:bg-sage-200',
  danger: 'bg-clay-700 text-white hover:bg-[#8a4630]',
};

const sizes: Record<Size, string> = {
  sm: 'h-10 px-3.5 text-[15px]',
  md: 'h-12 px-5 text-[16px]',
  lg: 'h-14 px-6 text-[17px]',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', loading, icon, block, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(base, variants[variant], sizes[size], block && 'w-full', className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
});

export function ButtonLink({ variant = 'primary', size = 'md', icon, block, className, children, ...rest }: LinkProps & { variant?: Variant; size?: Size; icon?: ReactNode; block?: boolean }) {
  return (
    <Link className={cx(base, variants[variant], sizes[size], block && 'w-full', className)} {...rest}>
      {icon}
      {children}
    </Link>
  );
}

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx('press inline-flex size-11 items-center justify-center rounded-full text-forest hover:bg-sage-50 active:bg-sage-100 disabled:opacity-40', className)}
      {...rest}
    >
      {children}
    </button>
  );
}
