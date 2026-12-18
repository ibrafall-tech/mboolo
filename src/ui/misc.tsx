import type { ReactNode } from 'react';
import { Check, CircleDashed, Clock, AlertCircle, MinusCircle, Search, CircleHelp } from 'lucide-react';
import { cx } from '@/lib/cx';
import { memberStatusLabel } from '@/i18n/labels';
import type { MemberPeriodStatusCode } from '@/domain/types';

/* ---------------- Logo ---------------- */

export function LogoSymbol({ className, inverted }: { className?: string; inverted?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden focusable="false">
      <g transform="rotate(-90 50 50)">
        <circle cx="50" cy="50" r="36" fill="none" stroke={inverted ? '#F7F5EF' : '#244E43'} strokeWidth="14" strokeLinecap="round" pathLength={100} strokeDasharray="11 9" />
      </g>
      <circle cx="50" cy="50" r="10" fill={inverted ? '#D9906F' : '#C77B5C'} />
    </svg>
  );
}

export function Logo({ className, size = 28 }: { className?: string; size?: number }) {
  return (
    <span className={cx('inline-flex items-center gap-2 text-forest', className)}>
      <span className="shrink-0" style={{ width: size, height: size }}>
        <LogoSymbol className="size-full" />
      </span>
      <span className="font-display font-semibold tracking-tight" style={{ fontSize: size * 0.82 }}>
        mboolo
      </span>
    </span>
  );
}

/* ---------------- Avatar ---------------- */

const AVATAR_TONES = ['bg-sage-100 text-forest', 'bg-clay-100 text-clay-700', 'bg-ochre-100 text-ochre-700', 'bg-slate-100 text-slate-700', 'bg-sage-200 text-forest-900'];

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1]![0] : '')).toUpperCase();
}

function hash(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

export function Avatar({ name, size = 40, muted, className }: { name: string; size?: number; muted?: boolean; className?: string }) {
  return (
    <span
      aria-hidden
      className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-semibold', muted ? 'bg-ivory-deep text-faint' : AVATAR_TONES[hash(name) % AVATAR_TONES.length], className)}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {initials(name)}
    </span>
  );
}

/* ---------------- Statuts ---------------- */

const STATUS_STYLE: Record<MemberPeriodStatusCode, { cls: string; Icon: typeof Check }> = {
  paid: { cls: 'bg-sage-100 text-forest', Icon: Check },
  partial: { cls: 'bg-ochre-100 text-ochre-700', Icon: CircleDashed },
  late: { cls: 'bg-clay-100 text-clay-700', Icon: AlertCircle },
  due: { cls: 'bg-ivory-deep text-muted', Icon: Clock },
  to_verify: { cls: 'bg-slate-100 text-slate-700', Icon: Search },
  exempted: { cls: 'bg-ivory-deep text-muted', Icon: MinusCircle },
  not_eligible: { cls: 'bg-ivory-deep text-faint', Icon: CircleHelp },
};

/** Le statut est toujours porté par une icône ET un libellé, jamais par la couleur seule. */
export function StatusBadge({ status, late, className, compact }: { status: MemberPeriodStatusCode; late?: boolean; className?: string; compact?: boolean }) {
  const s = late && status === 'partial' ? { ...STATUS_STYLE.partial, cls: 'bg-clay-100 text-clay-700' } : STATUS_STYLE[status];
  const Icon = s.Icon;
  const cls = compact ? s.cls.replace(/bg-\S+/, '') : s.cls;
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full text-[13px] font-semibold whitespace-nowrap', compact ? 'h-auto' : 'h-7 pr-2.5 pl-2', cls, className)}>
      <Icon className="size-3.5" aria-hidden strokeWidth={2.5} />
      {late && status === 'partial' ? 'Partiel, en retard' : memberStatusLabel(status)}
    </span>
  );
}

export function Pill({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'green' | 'clay' | 'ochre' | 'slate'; className?: string }) {
  const tones = {
    neutral: 'bg-ivory-deep text-muted',
    green: 'bg-sage-100 text-forest',
    clay: 'bg-clay-100 text-clay-700',
    ochre: 'bg-ochre-100 text-ochre-700',
    slate: 'bg-slate-100 text-slate-700',
  };
  return <span className={cx('inline-flex h-6 items-center rounded-full px-2.5 text-[12.5px] font-semibold whitespace-nowrap', tones[tone], className)}>{children}</span>;
}

/* ---------------- Progression ---------------- */

/** Barre de progression à deux niveaux : confirmé (plein) et à vérifier (hachuré). */
export function Progress({ value, pending = 0, label, className, tone = 'forest' }: { value: number; pending?: number; label: string; className?: string; tone?: 'forest' | 'light' }) {
  const v = Math.max(0, Math.min(100, value));
  const p = Math.max(0, Math.min(100 - v, pending));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v)}
      className={cx('relative h-2.5 w-full overflow-hidden rounded-full', tone === 'light' ? 'bg-white/20' : 'bg-ivory-deep', className)}
    >
      <div className={cx('absolute inset-y-0 left-0 rounded-full transition-[width] duration-500', tone === 'light' ? 'bg-white' : 'bg-forest')} style={{ width: `${v}%` }} />
      {p > 0 && (
        <div
          className="absolute inset-y-0 rounded-r-full bg-[repeating-linear-gradient(135deg,#477A65_0_3px,transparent_3px_6px)] opacity-60"
          style={{ left: `${v}%`, width: `${p}%` }}
        />
      )}
    </div>
  );
}

/** Anneau de progression de la rotation (tour n sur N). */
export function TurnRing({ done, total, size = 56, light }: { done: number; total: number; size?: number; light?: boolean }) {
  const r = 22;
  const c = 2 * Math.PI * r;
  const ratio = total > 0 ? done / total : 0;
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden>
      <circle cx="28" cy="28" r={r} fill="none" stroke={light ? 'rgb(255 255 255 / 0.2)' : '#EFEBE1'} strokeWidth="6" />
      <circle
        cx="28" cy="28" r={r} fill="none" stroke={light ? '#fff' : '#244E43'} strokeWidth="6" strokeLinecap="round"
        strokeDasharray={`${c * ratio} ${c}`} transform="rotate(-90 28 28)" className="transition-[stroke-dasharray] duration-500"
      />
    </svg>
  );
}

/* ---------------- Mise en page ---------------- */

export function SectionTitle({ children, action, id }: { children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <h2 id={id} className="font-display text-[20px] leading-tight font-semibold text-ink">
        {children}
      </h2>
      {action}
    </div>
  );
}

export function Card({ children, className, as: As = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'section' | 'article' }) {
  return <As className={cx('rounded-[20px] bg-surface shadow-soft ring-1 ring-line/70', className)}>{children}</As>;
}

export function EmptyState({ title, children, action, icon }: { title: string; children?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center animate-rise">
      <div className="mb-4 flex size-16 items-center justify-center rounded-full bg-sage-50 text-sage">{icon ?? <LogoSymbol className="size-9 opacity-80" />}</div>
      <h3 className="font-display text-[19px] font-semibold text-ink">{title}</h3>
      {children && <div className="mt-1.5 max-w-sm text-[15px] text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('animate-pulse rounded-[14px] bg-ivory-deep', className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-4 px-5 pt-6" aria-busy="true" aria-label="Chargement">
      <Skeleton className="h-8 w-2/3" />
      <Skeleton className="h-40 w-full rounded-[24px]" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
    </div>
  );
}

export function KeyValue({ label, value, strong, hint }: { label: ReactNode; value: ReactNode; strong?: boolean; hint?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="text-[15px] text-muted">
        {label}
        {hint && <span className="block text-[13px] text-faint">{hint}</span>}
      </dt>
      <dd className={cx('tabular text-right text-[15px] whitespace-nowrap', strong ? 'font-semibold text-ink' : 'text-ink')}>{value}</dd>
    </div>
  );
}
