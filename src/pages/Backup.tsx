import { useMemo, useRef, useState } from 'react';
import { DownloadCloud, UploadCloud, FileText, FileSpreadsheet, Users, ShieldAlert } from 'lucide-react';
import { useAllBundles, useSetting } from '@/data/hooks';
import { buildView } from '@/features/model';
import { exportMembersCSV, exportOperationsCSV, exportReportPDF } from '@/features/exports';
import { checkBackup, createBackup, restoreBackup, type BackupCheck } from '@/data/backup';
import { setSetting } from '@/data/repo';
import { downloadBlob } from '@/lib/download';
import { useToday } from '@/lib/useNetwork';
import { PageHeader } from '@/ui/PageHeader';
import { Card, KeyValue, PageSkeleton } from '@/ui/misc';
import { Button } from '@/ui/Button';
import { SelectField } from '@/ui/Field';
import { useFeedback } from '@/ui/feedback';
import { formatDateTime, todayISO } from '@/domain/dates';
import { t } from '@/i18n';

async function downloadBackup() {
  const b = await createBackup();
  downloadBlob(JSON.stringify(b, null, 1), `mboolo-sauvegarde-${todayISO()}.json`, 'application/json');
  await setSetting('lastBackupAt', b.exportedAt);
}

export default function Backup() {
  const bundles = useAllBundles();
  const today = useToday();
  const lastBackup = useSetting<string | null>('lastBackupAt', null);
  const views = useMemo(() => (bundles ?? []).map((b) => buildView(b, today)), [bundles, today]);
  const [sel, setSel] = useState('');
  const [check, setCheck] = useState<BackupCheck | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { toast, confirm } = useFeedback();
  if (bundles === undefined) return <PageSkeleton />;
  const v = views.find((x) => x.bundle.tontine.id === (sel || views[0]?.bundle.tontine.id));

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    if (f.size > 50 * 1024 * 1024) return setCheck({ ok: false, error: t('Fichier trop volumineux.') });
    setCheck(checkBackup(await f.text()));
  }

  async function restore() {
    if (!check?.backup) return;
    const ok = await confirm({
      title: t('Remplacer toutes les données ?'),
      message: t('Les données actuelles de cet appareil seront remplacées par celles de la sauvegarde. Une sauvegarde de l’état actuel sera d’abord téléchargée, par précaution.'),
      confirmLabel: t('Restaurer'),
      tone: 'danger',
    });
    if (!ok) return;
    setBusy('restore');
    try {
      if (views.length > 0) await downloadBackup();
      await restoreBackup(check.backup);
      setCheck(null);
      toast({ message: t('Sauvegarde restaurée.') });
    } catch {
      toast({ message: t('La restauration a échoué. Vos données actuelles n’ont pas été modifiées.'), tone: 'error' });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="animate-fade-in">
      <PageHeader back={{ to: '/plus', label: t('Plus') }} title={t('Export et sauvegarde')} />
      <div className="grid grid-cols-1 gap-6 px-5 pb-10 lg:grid-cols-2 lg:px-0">
        <section aria-labelledby="exp">
          <h2 id="exp" className="mb-2 font-display text-[18px] font-semibold">{t('Exporter une tontine')}</h2>
          <Card className="flex flex-col gap-3 p-4">
            {views.length === 0 ? (
              <p className="text-muted">{t('Aucune tontine à exporter.')}</p>
            ) : (
              <>
                <SelectField label={t('Tontine')} value={v?.bundle.tontine.id} onChange={(e) => setSel(e.target.value)}>
                  {views.map((x) => <option key={x.bundle.tontine.id} value={x.bundle.tontine.id}>{x.bundle.tontine.name}</option>)}
                </SelectField>
                <Button variant="quiet" icon={<FileText className="size-5" aria-hidden />} loading={busy === 'pdf'} onClick={async () => { if (!v) return; setBusy('pdf'); try { await exportReportPDF(v); } catch { toast({ message: t('La génération du PDF a échoué.'), tone: 'error' }); } finally { setBusy(null); } }}>{t('Rapport financier (PDF)')}</Button>
                <Button variant="quiet" icon={<FileSpreadsheet className="size-5" aria-hidden />} onClick={() => v && exportOperationsCSV(v)}>{t('Historique des opérations (CSV)')}</Button>
                <Button variant="quiet" icon={<Users className="size-5" aria-hidden />} onClick={() => v && exportMembersCSV(v)}>{t('Liste des membres (CSV)')}</Button>
                <p className="text-[13.5px] text-muted">{t('Les fichiers CSV s’ouvrent dans Excel, LibreOffice ou Google Sheets.')}</p>
              </>
            )}
          </Card>
        </section>

        <div className="flex flex-col gap-6">
          <section aria-labelledby="save">
            <h2 id="save" className="mb-2 font-display text-[18px] font-semibold">{t('Sauvegarde complète')}</h2>
            <Card className="flex flex-col gap-3 p-4">
              <p className="text-[15px] text-muted">{t('Un fichier contenant toutes vos tontines, membres et opérations. Gardez-le en lieu sûr : il contient des informations personnelles.')}</p>
              <dl><KeyValue label={t('Dernière sauvegarde')} value={lastBackup ? formatDateTime(lastBackup) : t('Jamais')} /></dl>
              <Button icon={<DownloadCloud className="size-5" aria-hidden />} loading={busy === 'save'} disabled={views.length === 0} onClick={async () => { setBusy('save'); try { await downloadBackup(); toast({ message: t('Sauvegarde téléchargée.') }); } finally { setBusy(null); } }}>
                {t('Télécharger une sauvegarde')}
              </Button>
            </Card>
          </section>

          <section aria-labelledby="restore">
            <h2 id="restore" className="mb-2 font-display text-[18px] font-semibold">{t('Restaurer')}</h2>
            <Card className="flex flex-col gap-3 p-4">
              <p className="text-[15px] text-muted">{t('Le fichier est vérifié avant toute modification. Vous verrez son contenu et devrez confirmer.')}</p>
              <input ref={fileRef} type="file" accept="application/json,.json" className="sr-only" onChange={onFile} aria-label={t('Choisir un fichier de sauvegarde')} />
              <Button variant="secondary" icon={<UploadCloud className="size-5" aria-hidden />} onClick={() => fileRef.current?.click()}>{t('Choisir un fichier')}</Button>
              {check && !check.ok && <p role="alert" className="rounded-[12px] bg-clay-100 p-3 text-[14.5px] text-clay-700">{check.error}</p>}
              {check?.ok && check.summary && (
                <div className="rounded-[14px] bg-ivory p-3">
                  <dl className="divide-y divide-line">
                    <KeyValue label={t('Créée le')} value={formatDateTime(check.summary.exportedAt)} />
                    <KeyValue label={t('Tontines')} value={String(check.summary.tontines)} />
                    <KeyValue label={t('Personnes')} value={String(check.summary.people)} />
                    <KeyValue label={t('Opérations')} value={String(check.summary.operations)} />
                  </dl>
                  <p className="mt-2 flex gap-2 text-[14px] text-clay-700"><ShieldAlert className="size-4 shrink-0" aria-hidden />{t('Les données actuelles seront remplacées.')}</p>
                  <Button className="mt-3" block variant="danger" loading={busy === 'restore'} onClick={restore}>{t('Restaurer cette sauvegarde')}</Button>
                </div>
              )}
            </Card>
          </section>
        </div>
      </div>
    </div>
  );
}
