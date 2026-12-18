import { useState } from 'react';
import { FileText, FileSpreadsheet, Users, PencilLine, PauseCircle, PlayCircle, Lock, Unlock, Scale } from 'lucide-react';
import type { TontineView } from '@/features/model';
import { exportMembersCSV, exportOperationsCSV, exportPeriodsCSV, exportReportPDF } from '@/features/exports';
import { Card, KeyValue } from '@/ui/misc';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Sheet';
import { MoneyField, SelectField, TextArea, TextField, Toggle } from '@/ui/Field';
import { useFeedback } from '@/ui/feedback';
import { changeRules, closeTontine, DomainError, pauseTontine, recordAdjustment, reopenTontine, resumeTontine, updateTontineInfo } from '@/data/repo';
import { formatDate, formatDateShort, todayISO } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { frequencyLabel, typeLabel } from '@/i18n/labels';
import { t, plural } from '@/i18n';

export default function SettingsTab({ view }: { view: TontineView }) {
  const { tontine } = view.bundle;
  const r = tontine.rules;
  const { confirm, toast } = useFeedback();
  const [sheet, setSheet] = useState<'info' | 'rules' | 'adjust' | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const closed = tontine.status === 'closed';

  const fail = (e: unknown) => toast({ message: e instanceof DomainError ? e.message : t('Action impossible.'), tone: 'error' });

  async function pause() {
    const ok = await confirm({ title: t('Suspendre la tontine ?'), message: t('Aucune nouvelle cotisation ne sera attendue tant qu’elle est suspendue. L’historique reste intact.'), confirmLabel: t('Suspendre') });
    if (ok) await pauseTontine(tontine.id).then(() => toast({ message: t('Tontine suspendue.') }), fail);
  }
  async function resume() {
    const shift = await confirm({
      title: t('Reprendre la tontine'),
      message: t('Les échéances des tours non commencés qui sont déjà passées seront décalées à partir d’aujourd’hui, en gardant la même fréquence.'),
      confirmLabel: t('Reprendre et décaler'),
    });
    if (shift) {
      await resumeTontine(tontine.id, true).then((n) => toast({ message: n ? plural(n, 'Tontine reprise · {n} échéance décalée', 'Tontine reprise · {n} échéances décalées') : t('Tontine reprise.') }), fail);
    }
  }
  async function close() {
    const reason = await confirm({
      title: t('Clôturer « {name} » ?', { name: tontine.name }),
      message: t('Plus aucune opération ne pourra être saisie. Les données restent consultables et exportables. Vous pourrez la rouvrir si besoin.'),
      confirmLabel: t('Clôturer'),
      tone: 'danger',
      reason: { label: t('Motif'), placeholder: t('Ex. cycle terminé') },
    });
    if (reason) await closeTontine(tontine.id, reason).then(() => toast({ message: t('Tontine clôturée.') }), fail);
  }
  async function reopen() {
    const ok = await confirm({ title: t('Rouvrir la tontine ?'), message: t('Elle redeviendra modifiable. Cette réouverture sera notée dans le journal.'), confirmLabel: t('Rouvrir') });
    if (ok) await reopenTontine(tontine.id).then(() => toast({ message: t('Tontine rouverte.') }), fail);
  }

  async function pdf() {
    setPdfBusy(true);
    try {
      await exportReportPDF(view);
    } catch {
      toast({ message: t('La génération du PDF a échoué.'), tone: 'error' });
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 pb-8 lg:grid-cols-2">
      <section aria-labelledby="regles">
        <div className="mb-2 flex items-center justify-between">
          <h3 id="regles" className="font-display text-[18px] font-semibold">{t('Règles')} <span className="font-sans text-[14px] font-normal text-muted">· {t('version {n}', { n: r.version })}</span></h3>
          {!closed && <Button size="sm" variant="ghost" icon={<PencilLine className="size-4" aria-hidden />} onClick={() => setSheet('rules')}>{t('Modifier')}</Button>}
        </div>
        <Card className="px-4">
          <dl className="divide-y divide-line">
            <KeyValue label={t('Fonctionnement')} value={typeLabel(tontine.type)} />
            <KeyValue label={t('Cotisation par membre')} value={formatMoney(r.amount)} strong />
            <KeyValue label={t('Fréquence')} value={frequencyLabel(r.frequency)} />
            <KeyValue label={t('Première échéance')} value={formatDate(r.startDate, { withYear: true })} />
            <KeyValue label={t('Nombre de tours')} value={String(view.bundle.periods.length)} />
            <KeyValue label={t('Tolérance avant retard')} value={plural(r.graceDays, '{n} jour', '{n} jours')} />
            {r.goal ? <KeyValue label={t('Objectif')} value={formatMoney(r.goal)} /> : null}
            {!r.hasRotation && <KeyValue label={t('Retraits')} value={r.allowWithdrawals ? t('Autorisés') : t('Non autorisés')} />}
            {r.hasRotation && <KeyValue label={t('Ordre de passage')} value={r.orderLocked ? t('Verrouillé') : t('Modifiable avec motif')} />}
            <KeyValue label={t('Pénalités de retard')} value={r.penalty.enabled ? t('{amount} (indicatif)', { amount: formatMoney(r.penalty.amount) }) : t('Aucune')} />
          </dl>
        </Card>
        {tontine.ruleHistory.length > 1 && (
          <details className="mt-3 rounded-[16px] bg-surface p-4 ring-1 ring-line">
            <summary className="cursor-pointer font-semibold text-forest">{t('Historique des règles ({n} versions)', { n: tontine.ruleHistory.length })}</summary>
            <ol className="mt-3 flex flex-col gap-3 text-[14px]">
              {[...tontine.ruleHistory].reverse().map((v) => (
                <li key={v.version} className="border-l-2 border-sage-200 pl-3">
                  <p className="font-semibold">{t('Version {n}', { n: v.version })} · {t('dès le tour {n}', { n: v.effectiveFromPeriod + 1 })}</p>
                  <p className="text-muted">{formatMoney(v.amount)} · {formatDateShort(v.changedAt.slice(0, 10))}{v.reason ? ` · ${v.reason}` : ''}</p>
                </li>
              ))}
            </ol>
          </details>
        )}
      </section>

      <div className="flex flex-col gap-6">
        <section aria-labelledby="infos">
          <div className="mb-2 flex items-center justify-between">
            <h3 id="infos" className="font-display text-[18px] font-semibold">{t('Informations')}</h3>
            {!closed && <Button size="sm" variant="ghost" icon={<PencilLine className="size-4" aria-hidden />} onClick={() => setSheet('info')}>{t('Modifier')}</Button>}
          </div>
          <Card className="p-4">
            <p className="font-semibold">{tontine.name}</p>
            <p className="mt-1 text-[15px] text-muted">{tontine.description || t('Aucune description.')}</p>
            <p className="mt-2 text-[13px] text-faint">{t('Créée le {date}', { date: formatDate(tontine.createdAt.slice(0, 10), { withYear: true }) })}</p>
          </Card>
        </section>

        <section aria-labelledby="exports">
          <h3 id="exports" className="mb-2 font-display text-[18px] font-semibold">{t('Exporter')}</h3>
          <Card className="grid grid-cols-1 gap-2 p-3 sm:grid-cols-2">
            <Button variant="quiet" icon={<FileText className="size-5" aria-hidden />} loading={pdfBusy} onClick={pdf}>{t('Rapport PDF')}</Button>
            <Button variant="quiet" icon={<FileSpreadsheet className="size-5" aria-hidden />} onClick={() => exportOperationsCSV(view)}>{t('Historique CSV')}</Button>
            <Button variant="quiet" icon={<Users className="size-5" aria-hidden />} onClick={() => exportMembersCSV(view)}>{t('Membres CSV')}</Button>
            <Button variant="quiet" icon={<FileSpreadsheet className="size-5" aria-hidden />} onClick={() => exportPeriodsCSV(view)}>{t('Rapport par tour CSV')}</Button>
          </Card>
        </section>

        <section aria-labelledby="etat">
          <h3 id="etat" className="mb-2 font-display text-[18px] font-semibold">{t('État de la tontine')}</h3>
          <Card className="flex flex-col gap-2 p-3">
            {tontine.status === 'active' && <Button variant="secondary" icon={<PauseCircle className="size-5" aria-hidden />} onClick={pause}>{t('Suspendre')}</Button>}
            {tontine.status === 'paused' && <Button icon={<PlayCircle className="size-5" aria-hidden />} onClick={resume}>{t('Reprendre')}</Button>}
            {!closed && !r.hasRotation && <Button variant="secondary" icon={<Scale className="size-5" aria-hidden />} onClick={() => setSheet('adjust')}>{t('Ajustement comptable')}</Button>}
            {!closed && <Button variant="secondary" className="text-clay-700! hover:border-clay-700!" icon={<Lock className="size-5" aria-hidden />} onClick={close}>{t('Clôturer la tontine')}</Button>}
            {closed && <Button variant="secondary" icon={<Unlock className="size-5" aria-hidden />} onClick={reopen}>{t('Rouvrir la tontine')}</Button>}
          </Card>
        </section>
      </div>

      {sheet === 'info' && <InfoSheet view={view} onClose={() => setSheet(null)} />}
      {sheet === 'rules' && <RulesSheet view={view} onClose={() => setSheet(null)} />}
      {sheet === 'adjust' && <AdjustSheet view={view} onClose={() => setSheet(null)} />}
    </div>
  );
}

function InfoSheet({ view, onClose }: { view: TontineView; onClose: () => void }) {
  const { tontine } = view.bundle;
  const [name, setName] = useState(tontine.name);
  const [description, setDescription] = useState(tontine.description ?? '');
  const [error, setError] = useState<string>();
  const { toast } = useFeedback();
  async function save() {
    try {
      await updateTontineInfo(tontine.id, { name, description });
      toast({ message: t('Informations mises à jour.') });
      onClose();
    } catch (e) {
      setError(e instanceof DomainError ? e.message : t('Échec de l’enregistrement.'));
    }
  }
  return (
    <Sheet open onClose={onClose} title={t('Modifier les informations')} footer={<Button size="lg" block onClick={save}>{t('Enregistrer')}</Button>}>
      <form className="flex flex-col gap-5 pt-1 pb-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <TextField label={t('Nom')} value={name} onChange={(e) => { setName(e.target.value); setError(undefined); }} error={error} maxLength={80} />
        <TextArea label={t('Description')} optional value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} />
      </form>
    </Sheet>
  );
}

function RulesSheet({ view, onClose }: { view: TontineView; onClose: () => void }) {
  const { tontine, periods } = view.bundle;
  const r = tontine.rules;
  const [amount, setAmount] = useState<number | null>(r.amount);
  const [from, setFrom] = useState(String(view.current?.index ?? 0));
  const [grace, setGrace] = useState(String(r.graceDays));
  const [withdrawals, setWithdrawals] = useState(r.allowWithdrawals);
  const [locked, setLocked] = useState(r.orderLocked);
  const [penalty, setPenalty] = useState(r.penalty.enabled);
  const [penaltyAmount, setPenaltyAmount] = useState<number | null>(r.penalty.amount || null);
  const [goal, setGoal] = useState<number | null>(r.goal ?? null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const { toast } = useFeedback();

  async function save() {
    if (!amount) return setError(t('Indiquez le montant de la cotisation.'));
    if (!reason.trim()) return setError(t('Indiquez le motif de la modification.'));
    setSaving(true);
    try {
      const n = await changeRules(
        tontine.id,
        {
          amount,
          graceDays: Math.max(0, Math.min(60, Number(grace) || 0)),
          allowWithdrawals: withdrawals,
          orderLocked: locked,
          penalty: { enabled: penalty, amount: penalty ? (penaltyAmount ?? 0) : 0 },
          goal: goal ?? undefined,
        },
        reason,
        Number(from),
      );
      toast({ message: amount !== r.amount ? plural(n, 'Règles mises à jour · {n} tour ajusté', 'Règles mises à jour · {n} tours ajustés') : t('Règles mises à jour.') });
      onClose();
    } catch (e) {
      setError(e instanceof DomainError ? e.message : t('Échec de l’enregistrement.'));
      setSaving(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={t('Modifier les règles')} description={t('Une nouvelle version des règles est créée. Les tours déjà commencés ne changent pas.')} footer={<Button size="lg" block loading={saving} onClick={save}>{t('Enregistrer la nouvelle version')}</Button>}>
      <form className="flex flex-col gap-5 pt-1 pb-2" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
        <MoneyField label={t('Cotisation par membre')} value={amount} onChange={setAmount} />
        {amount !== r.amount && (
          <SelectField label={t('Appliquer à partir du')} value={from} onChange={(e) => setFrom(e.target.value)} hint={t('Seuls les tours sans aucune opération seront ajustés.')}>
            {periods.map((p) => (
              <option key={p.id} value={p.index}>{t('Tour {n} — {date}', { n: p.index + 1, date: formatDateShort(p.dueDate) })}</option>
            ))}
          </SelectField>
        )}
        <TextField label={t('Tolérance avant retard (jours)')} type="number" inputMode="numeric" min={0} max={60} value={grace} onChange={(e) => setGrace(e.target.value)} />
        {!r.hasRotation && <MoneyField label={t('Objectif de collecte')} value={goal} onChange={setGoal} />}
        {!r.hasRotation && <Toggle label={t('Autoriser les retraits')} checked={withdrawals} onChange={setWithdrawals} />}
        {r.hasRotation && <Toggle label={t('Verrouiller l’ordre de passage')} hint={t('Empêche toute modification de l’ordre.')} checked={locked} onChange={setLocked} />}
        <Toggle label={t('Pénalité de retard (indicative)')} hint={t('Affichée à titre d’information. Aucun frais n’est appliqué automatiquement.')} checked={penalty} onChange={setPenalty} />
        {penalty && <MoneyField label={t('Montant de la pénalité')} value={penaltyAmount} onChange={setPenaltyAmount} />}
        <TextField label={t('Motif de la modification')} value={reason} onChange={(e) => { setReason(e.target.value); setError(undefined); }} error={error} placeholder={t('Ex. décision de la réunion de janvier')} maxLength={200} />
      </form>
    </Sheet>
  );
}

function AdjustSheet({ view, onClose }: { view: TontineView; onClose: () => void }) {
  const [amount, setAmount] = useState<number | null>(null);
  const [direction, setDirection] = useState<'+' | '-'>('-');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string>();
  const { toast } = useFeedback();
  async function save() {
    if (!amount) return setError(t('Indiquez le montant.'));
    try {
      await recordAdjustment(view.bundle.tontine.id, direction === '-' ? -amount : amount, todayISO(), note);
      toast({ message: t('Ajustement enregistré.') });
      onClose();
    } catch (e) {
      setError(e instanceof DomainError ? e.message : t('Échec de l’enregistrement.'));
    }
  }
  return (
    <Sheet open onClose={onClose} title={t('Ajustement comptable')} description={t('Pour constater un écart (frais de transfert, erreur de caisse…). Toujours motivé et tracé.')} footer={<Button size="lg" block onClick={save}>{t('Enregistrer')}</Button>}>
      <form className="flex flex-col gap-5 pt-1 pb-2" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
        <SelectField label={t('Sens')} value={direction} onChange={(e) => setDirection(e.target.value as '+' | '-')}>
          <option value="-">{t('Diminue le solde')}</option>
          <option value="+">{t('Augmente le solde')}</option>
        </SelectField>
        <MoneyField label={t('Montant')} value={amount} onChange={setAmount} />
        <TextField label={t('Motif')} value={note} onChange={(e) => { setNote(e.target.value); setError(undefined); }} error={error} maxLength={300} />
      </form>
    </Sheet>
  );
}
