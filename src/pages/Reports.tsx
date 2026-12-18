import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { FileText, FileSpreadsheet } from 'lucide-react';
import { useAllBundles } from '@/data/hooks';
import { buildView, type TontineView } from '@/features/model';
import { exportPeriodsCSV, exportReportPDF, exportMembersCSV } from '@/features/exports';
import { useToday } from '@/lib/useNetwork';
import { PageHeader } from '@/ui/PageHeader';
import { Card, EmptyState, KeyValue, PageSkeleton, Pill } from '@/ui/misc';
import { Button } from '@/ui/Button';
import { useFeedback } from '@/ui/feedback';
import { memberPeriodStatus, summarizePeriod } from '@/domain/ledger';
import { compareISO, formatDateShort } from '@/domain/dates';
import { formatAmount, formatMoney } from '@/domain/money';
import { statusLabel } from '@/i18n/labels';
import { t } from '@/i18n';
import { cx } from '@/lib/cx';

export default function Reports() {
  const bundles = useAllBundles();
  const today = useToday();
  const views = useMemo(() => (bundles ?? []).map((b) => buildView(b, today)), [bundles, today]);
  const [sel, setSel] = useState<string>('all');
  if (bundles === undefined) return <PageSkeleton />;
  const v = views.find((x) => x.bundle.tontine.id === sel);

  return (
    <div className="animate-fade-in">
      <PageHeader back={{ to: '/plus', label: t('Plus') }} title={t('Rapports')} subtitle={t('Sommes attendues, reçues et distribuées')} />
      <div className="px-5 pb-10 lg:px-0">
        {views.length === 0 ? (
          <Card><EmptyState title={t('Pas encore de données')}>{t('Les rapports apparaîtront après la création d’une tontine.')}</EmptyState></Card>
        ) : (
          <>
            <div role="group" aria-label={t('Choisir une tontine')} className="scrollbar-none -mx-5 mb-5 flex gap-2 overflow-x-auto px-5 lg:mx-0 lg:flex-wrap lg:px-0">
              {[{ id: 'all', name: t('Vue d’ensemble') }, ...views.map((x) => ({ id: x.bundle.tontine.id, name: x.bundle.tontine.name }))].map((o) => (
                <button key={o.id} type="button" aria-pressed={sel === o.id} onClick={() => setSel(o.id)} className={cx('press h-10 shrink-0 rounded-full border px-4 text-[14.5px] font-semibold', sel === o.id ? 'border-forest bg-forest text-white' : 'border-line-strong bg-surface hover:border-sage')}>
                  {o.name}
                </button>
              ))}
            </div>
            {v ? <TontineReport v={v} today={today} /> : <Overview views={views} />}
          </>
        )}
      </div>
    </div>
  );
}

function Overview({ views }: { views: TontineView[] }) {
  const sum = (f: (v: TontineView) => number) => views.reduce((a, v) => a + f(v), 0);
  return (
    <div className="flex flex-col gap-6">
      <Card className="px-4">
        <dl className="divide-y divide-line">
          <KeyValue label={t('Cotisations attendues à date')} value={formatMoney(sum((v) => v.totals.expectedToDate))} />
          <KeyValue label={t('Total reçu (confirmé)')} value={formatMoney(sum((v) => v.balance.contributions))} strong />
          {sum((v) => v.totals.paidAhead) > 0 && <KeyValue label={t('dont versé en avance')} value={formatMoney(sum((v) => v.totals.paidAhead))} />}
          {sum((v) => v.totals.surplusToDate) > 0 && <KeyValue label={t('dont excédents versés')} value={formatMoney(sum((v) => v.totals.surplusToDate))} />}
          <KeyValue label={t('Reste à recevoir à date')} value={formatMoney(sum((v) => v.totals.remainingToDate))} />
          <KeyValue label={t('Cotisations en retard')} value={String(sum((v) => v.totals.lateCount))} />
          <KeyValue label={t('Distributions et retraits')} value={formatMoney(sum((v) => v.balance.payouts + v.balance.withdrawals))} />
        </dl>
      </Card>
      <section aria-labelledby="etat-tontines">
        <h2 id="etat-tontines" className="mb-2 font-display text-[18px] font-semibold">{t('État de chaque tontine')}</h2>
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[14.5px]">
            <thead className="border-b border-line text-[13px] text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">{t('Tontine')}</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">{t('Reçu')}</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">{t('Reste à date')}</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">{t('Distribué')}</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">{t('Solde comptable')}</th>
              </tr>
            </thead>
            <tbody className="tabular divide-y divide-line">
              {views.map((v) => (
                <tr key={v.bundle.tontine.id}>
                  <th scope="row" className="px-4 py-3 font-semibold">
                    <Link to={`/tontines/${v.bundle.tontine.id}`} className="hover:underline">{v.bundle.tontine.name}</Link>{' '}
                    {v.bundle.tontine.status !== 'active' && <Pill>{statusLabel(v.bundle.tontine.status)}</Pill>}
                  </th>
                  <td className="px-3 py-3 text-right">{formatAmount(v.balance.contributions)}</td>
                  <td className={cx('px-3 py-3 text-right', v.totals.remainingToDate > 0 && 'text-clay-700')}>{formatAmount(v.totals.remainingToDate)}</td>
                  <td className="px-3 py-3 text-right">{formatAmount(v.balance.payouts + v.balance.withdrawals)}</td>
                  <td className="px-4 py-3 text-right font-semibold">{formatAmount(v.balance.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <p className="mt-2 text-[13px] text-muted">{t('Montants en FCFA.')}</p>
      </section>
    </div>
  );
}

function TontineReport({ v, today }: { v: TontineView; today: string }) {
  const { tontine, periods, ops, members } = v.bundle;
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const rows = periods.map((p) => ({ p, s: summarizePeriod(p, ops, today, tontine.rules.graceDays) }));
  const b = v.balance;
  const memberRows = members.map((m) => {
    let paid = 0;
    let due = 0;
    let late = 0;
    for (const p of periods) {
      const s = memberPeriodStatus(p, m.id, ops, today, tontine.rules.graceDays);
      paid += s.confirmed;
      if (compareISO(p.dueDate, today) <= 0) due += s.remaining;
      if (s.isLate) late++;
    }
    return { m, paid, due, late };
  });

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card className="px-4">
          <dl className="divide-y divide-line">
            <KeyValue label={t('Attendu à date')} value={formatMoney(v.totals.expectedToDate)} />
            <KeyValue label={t('Reçu (confirmé)')} value={formatMoney(b.contributions)} strong />
            {v.totals.paidAhead > 0 && <KeyValue label={t('dont versé en avance')} value={formatMoney(v.totals.paidAhead)} />}
            {v.totals.surplusToDate > 0 && <KeyValue label={t('dont excédents versés')} value={formatMoney(v.totals.surplusToDate)} />}
            <KeyValue label={t('Reste à recevoir')} value={<span className={v.totals.remainingToDate ? 'text-clay-700' : ''}>{formatMoney(v.totals.remainingToDate)}</span>} />
            <KeyValue label={t('En retard')} value={`${v.totals.lateCount} · ${formatMoney(v.totals.lateAmount)}`} />
            <KeyValue label={t('À vérifier (non compté)')} value={formatMoney(b.pendingVerification)} />
          </dl>
        </Card>
        <Card className="p-4">
          <p className="eyebrow">{t('Solde comptable calculé')}</p>
          <p className="tabular mt-1 font-display text-[28px] font-semibold">{formatMoney(b.balance)}</p>
          <p className="tabular mt-2 text-[14px] text-muted">
            {formatMoney(b.contributions)} {t('reçus')} − {formatMoney(b.payouts)} {t('distribués')}
            {b.withdrawals ? ` − ${formatMoney(b.withdrawals)} ${t('retirés')}` : ''}
            {b.adjustments ? ` ${b.adjustments > 0 ? '+' : '−'} ${formatMoney(Math.abs(b.adjustments))} ${t('d’ajustements')}` : ''}
          </p>
          <p className="mt-3 rounded-[12px] bg-ivory p-3 text-[13.5px] text-muted">{t('Ce solde est calculé à partir des opérations enregistrées. Il ne représente pas forcément l’argent physiquement disponible.')}</p>
        </Card>
      </div>

      <section aria-labelledby="graph">
        <h2 id="graph" className="mb-2 font-display text-[18px] font-semibold">{t('Collecte par tour')}</h2>
        <Card className="p-4">
          <BarChart rows={rows.map(({ p, s }) => ({ label: String(p.index + 1), expected: s.expected, got: Math.min(s.confirmed, s.expected), future: compareISO(p.dueDate, today) > 0 }))} />
        </Card>
      </section>

      <section aria-labelledby="par-tour">
        <h2 id="par-tour" className="mb-2 font-display text-[18px] font-semibold">{t('Historique par période')}</h2>
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-left text-[14px]">
            <thead className="border-b border-line text-[13px] text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">{t('Tour')}</th>
                <th scope="col" className="px-3 py-3 font-semibold">{t('Bénéficiaire')}</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">{t('Attendu')}</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">{t('Reçu')}</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">{t('Reste')}</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">{t('Distribué')}</th>
              </tr>
            </thead>
            <tbody className="tabular divide-y divide-line">
              {rows.map(({ p, s }) => (
                <tr key={p.id}>
                  <th scope="row" className="px-4 py-2.5 font-semibold whitespace-nowrap">{p.index + 1} <span className="font-normal text-muted">· {formatDateShort(p.dueDate)}</span></th>
                  <td className="px-3 py-2.5">{p.beneficiaryId ? v.memberById.get(p.beneficiaryId)?.person.fullName : '—'}</td>
                  <td className="px-3 py-2.5 text-right">{formatAmount(s.expected)}</td>
                  <td className="px-3 py-2.5 text-right">{formatAmount(s.confirmed)}</td>
                  <td className={cx('px-3 py-2.5 text-right', s.remaining > 0 && compareISO(p.dueDate, today) <= 0 && 'text-clay-700')}>{formatAmount(s.remaining)}</td>
                  <td className="px-4 py-2.5 text-right">{s.payoutDone ? formatAmount(s.payout!.amount) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <section aria-labelledby="par-membre">
        <h2 id="par-membre" className="mb-2 font-display text-[18px] font-semibold">{t('Historique par membre')}</h2>
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-[14px]">
            <thead className="border-b border-line text-[13px] text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">{t('Membre')}</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">{t('Versé')}</th>
                <th scope="col" className="px-3 py-3 text-right font-semibold">{t('Reste dû')}</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">{t('Retards')}</th>
              </tr>
            </thead>
            <tbody className="tabular divide-y divide-line">
              {memberRows.map(({ m, paid, due, late }) => (
                <tr key={m.id}>
                  <th scope="row" className="px-4 py-2.5 font-medium"><Link to={`/membres/${m.personId}`} className="hover:underline">{m.person.fullName}</Link></th>
                  <td className="px-3 py-2.5 text-right">{formatAmount(paid)}</td>
                  <td className={cx('px-3 py-2.5 text-right', due > 0 && 'text-clay-700')}>{formatAmount(due)}</td>
                  <td className="px-4 py-2.5 text-right">{late}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </section>

      <div className="flex flex-wrap gap-2">
        <Button icon={<FileText className="size-5" aria-hidden />} loading={busy} onClick={async () => { setBusy(true); try { await exportReportPDF(v); } catch { toast({ message: t('La génération du PDF a échoué.'), tone: 'error' }); } finally { setBusy(false); } }}>{t('Rapport PDF')}</Button>
        <Button variant="secondary" icon={<FileSpreadsheet className="size-5" aria-hidden />} onClick={() => exportPeriodsCSV(v)}>{t('Par tour (CSV)')}</Button>
        <Button variant="secondary" icon={<FileSpreadsheet className="size-5" aria-hidden />} onClick={() => exportMembersCSV(v)}>{t('Par membre (CSV)')}</Button>
      </div>
    </div>
  );
}

/** Histogramme simple : attendu (contour) et reçu (plein). Le tableau ci-dessous en donne les valeurs exactes. */
function BarChart({ rows }: { rows: { label: string; expected: number; got: number; future: boolean }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.expected));
  const H = 140;
  const bw = 100 / Math.max(rows.length, 1);
  return (
    <figure>
      <svg viewBox={`0 0 100 ${H / 2 + 12}`} preserveAspectRatio="none" className="h-44 w-full" role="img" aria-label={t('Collecte confirmée par tour, comparée à la collecte attendue')}>
        {rows.map((r, i) => {
          const he = (r.expected / max) * (H / 2);
          const hg = (r.got / max) * (H / 2);
          const x = i * bw + bw * 0.18;
          const w = bw * 0.64;
          return (
            <g key={r.label}>
              <rect x={x} y={H / 2 - he} width={w} height={he} rx={0.8} fill={r.future ? '#F7F5EF' : '#EFEBE1'} stroke="#D8D2C4" strokeWidth={0.2} vectorEffect="non-scaling-stroke" />
              <rect x={x} y={H / 2 - hg} width={w} height={hg} rx={0.8} fill="#244E43" />
            </g>
          );
        })}
        <line x1="0" x2="100" y1={H / 2} y2={H / 2} stroke="#D8D2C4" strokeWidth={0.3} />
      </svg>
      <div className="mt-1 flex text-center text-[11px] text-muted">
        {rows.map((r) => <span key={r.label} style={{ width: `${bw}%` }}>{rows.length > 20 && Number(r.label) % 2 === 0 ? '' : r.label}</span>)}
      </div>
      <figcaption className="mt-2 flex gap-4 text-[13px] text-muted">
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-[3px] bg-forest" />{t('Reçu')}</span>
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-[3px] border border-line-strong bg-ivory-deep" />{t('Attendu')}</span>
      </figcaption>
    </figure>
  );
}
