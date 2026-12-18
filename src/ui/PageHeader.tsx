import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';

export function PageHeader({ title, subtitle, action, back }: { title: string; subtitle?: ReactNode; action?: ReactNode; back?: { to: string; label: string } }) {
  return (
    <header className="flex items-end justify-between gap-3 px-5 pt-6 pb-5 lg:px-0 lg:pt-10">
      <div className="min-w-0">
        {back && (
          <Link to={back.to} className="press -ml-2 mb-2 inline-flex h-10 items-center gap-1.5 rounded-full px-2 text-[15px] font-semibold text-forest hover:bg-sage-50">
            <ArrowLeft className="size-5" aria-hidden />
            {back.label}
          </Link>
        )}
        <h1 className="font-display text-[30px] leading-tight font-semibold text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-[15px] text-muted">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

