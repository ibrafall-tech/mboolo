/**
 * Exports CSV et PDF générés localement. Aucun envoi réseau.
 * Le CSV utilise le point-virgule (Excel en français) et un BOM UTF-8 pour les accents.
 */
import { downloadBlob, slugify } from '@/lib/download';
import { formatDate, todayISO } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import { summarizePeriod } from '@/domain/ledger';
import { frequencyLabel, membershipLabel, methodLabel, opStatusLabel, opTypeLabel, typeLabel } from '@/i18n/labels';
import type { TontineView } from './model';

function csvCell(v: string | number | undefined): string {
  const s = v === undefined ? '' : String(v);
  // Neutralise les formules (injection CSV) et échappe les guillemets.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+$/.test(s) ? `'${s}` : s;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCSV(rows: (string | number | undefined)[][]): string {
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n');
}

function save(csv: string, name: string) {
  downloadBlob(csv, `${slugify(name)}-${todayISO()}.csv`, 'text/csv;charset=utf-8');
}

export function exportOperationsCSV(v: TontineView) {
  const { tontine, periods, ops } = v.bundle;
  const rows: (string | number | undefined)[][] = [
    ['Date', 'Type', 'Membre', 'Tour', 'Montant (FCFA)', 'Statut', 'Moyen', 'Référence', 'Commentaire', 'Saisi le', 'Saisi par', 'Motif annulation', 'Remplace', 'Identifiant'],
  ];
  for (const o of [...ops].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const p = periods.find((x) => x.id === o.periodId);
    rows.push([
      o.date, opTypeLabel(o.type), o.membershipId ? v.memberById.get(o.membershipId)?.person.fullName : '', p ? p.index + 1 : '',
      o.amount, opStatusLabel(o.status), o.method ? methodLabel(o.method) : '', o.reference, o.note, o.createdAt, o.createdBy, o.voidReason, o.replacesId, o.id,
    ]);
  }
  save(toCSV(rows), `${tontine.name}-historique`);
}

export function exportMembersCSV(v: TontineView, today = todayISO()) {
  const { tontine, members, periods, ops } = v.bundle;
  const rows: (string | number | undefined)[][] = [['Nom', 'Téléphone', 'E-mail', 'Statut', 'Ajouté le', 'Tour de passage', 'Total versé (FCFA)', 'Reste dû à date (FCFA)', 'Reçu en distribution (FCFA)']];
  for (const m of members) {
    // Total versé : toutes les cotisations confirmées du membre, y compris sur un tour où il n'était pas appelé.
    const paid = ops.filter((o) => o.type === 'contribution' && o.status === 'confirmed' && o.membershipId === m.id).reduce((a, o) => a + o.amount, 0);
    let due = 0;
    for (const p of periods) {
      if (p.dueDate > today) continue;
      const s = summarizePeriod(p, ops, today, tontine.rules.graceDays).members.find((x) => x.membershipId === m.id);
      if (s) due += s.remaining;
    }
    const received = ops.filter((o) => o.type === 'payout' && o.status === 'confirmed' && o.membershipId === m.id).reduce((a, o) => a + o.amount, 0);
    const turn = periods.find((p) => p.beneficiaryId === m.id);
    rows.push([m.person.fullName, m.person.phone, m.person.email, membershipLabel(m.status), m.joinedAt.slice(0, 10), turn ? turn.index + 1 : '', paid, due, received]);
  }
  save(toCSV(rows), `${tontine.name}-membres`);
}

export function exportPeriodsCSV(v: TontineView, today = todayISO()) {
  const { tontine, periods, ops } = v.bundle;
  const rows: (string | number | undefined)[][] = [['Tour', 'Échéance', 'Bénéficiaire', 'Attendu (FCFA)', 'Confirmé (FCFA)', 'À vérifier (FCFA)', 'Reste (FCFA)', 'Payés', 'En retard', 'Distribué (FCFA)']];
  for (const p of periods) {
    const s = summarizePeriod(p, ops, today, tontine.rules.graceDays);
    rows.push([p.index + 1, p.dueDate, p.beneficiaryId ? v.memberById.get(p.beneficiaryId)?.person.fullName : '', s.expected, s.confirmed, s.toVerify, s.remaining, `${s.paidCount}/${s.payingCount}`, s.lateCount, s.payoutDone ? s.payout!.amount : '']);
  }
  save(toCSV(rows), `${tontine.name}-rapport-par-tour`);
}

/** Rapport PDF imprimable d'une tontine (jsPDF chargé à la demande). */
export async function exportReportPDF(v: TontineView, today = todayISO()) {
  const { jsPDF } = await import('jspdf');
  const { tontine, periods, ops, members } = v.bundle;
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 48;
  let y = M;
  // Les polices standard de jsPDF (WinAnsi) ne contiennent ni l'espace fine insécable ni le signe
  // moins typographique (U+2212) : sans remplacement, un solde négatif s'imprimerait illisible.
  const money = (n: number) => formatMoney(n).replace(/[\u202F\u00A0]/g, ' ').replace(/\u2212/g, '-');
  const green: [number, number, number] = [36, 78, 67];

  const ensure = (h: number) => {
    if (y + h > H - M) {
      doc.addPage();
      y = M;
    }
  };

  // En-tête
  doc.setFillColor(...green);
  doc.circle(M + 9, y + 2, 9, 'F');
  doc.setFillColor(199, 123, 92);
  doc.circle(M + 9, y + 2, 3, 'F');
  doc.setTextColor(...green);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('mboolo', M + 26, y + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(95, 101, 93);
  doc.text(`Rapport généré le ${formatDate(today, { withYear: true })}`, W - M, y + 6, { align: 'right' });
  y += 40;

  doc.setTextColor(34, 42, 37);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(tontine.name, M, y);
  y += 18;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(95, 101, 93);
  doc.text(
    `${typeLabel(tontine.type)} · ${money(tontine.rules.amount)} ${frequencyLabel(tontine.rules.frequency).toLowerCase()} · ${members.filter((m) => m.status === 'active').length} membres actifs · ${periods.length} tours`,
    M, y,
  );
  y += 14;
  if (tontine.isDemo) {
    doc.setTextColor(127, 90, 16);
    doc.text('DONNÉES DE DÉMONSTRATION — FICTIVES', M, y);
    y += 14;
  }
  y += 12;

  // Synthèse
  const b = v.balance;
  const totals = v.totals;
  const summary: [string, string][] = [
    ['Cotisations attendues à date', money(totals.expectedToDate)],
    ['Cotisations reçues (confirmées)', money(b.contributions)],
    ['Reste à recevoir à date', money(totals.remainingToDate)],
    ['Cotisations en retard', `${totals.lateCount} (${money(totals.lateAmount)})`],
    ['Versements à vérifier (non comptés)', money(b.pendingVerification)],
    ['Distributions effectuées', money(b.payouts)],
    ['Retraits', money(b.withdrawals)],
    ['Ajustements', money(b.adjustments)],
    ['Solde comptable calculé', money(b.balance)],
  ];
  doc.setDrawColor(233, 229, 219);
  for (const [k, val] of summary) {
    ensure(20);
    doc.setTextColor(95, 101, 93);
    doc.setFont('helvetica', k.startsWith('Solde') ? 'bold' : 'normal');
    doc.text(k, M, y);
    doc.setTextColor(34, 42, 37);
    doc.text(val, W - M, y, { align: 'right' });
    y += 6;
    doc.line(M, y, W - M, y);
    y += 14;
  }
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8.5);
  doc.setTextColor(95, 101, 93);
  doc.text("Le solde comptable est calculé à partir des opérations enregistrées ; il ne représente pas l'argent physiquement disponible.", M, y);
  y += 26;

  // Tableau par tour
  const cols = [
    { h: 'Tour', w: 34, a: 'left' as const },
    { h: 'Échéance', w: 70, a: 'left' as const },
    { h: 'Bénéficiaire', w: 120, a: 'left' as const },
    { h: 'Attendu', w: 70, a: 'right' as const },
    { h: 'Reçu', w: 70, a: 'right' as const },
    { h: 'Reste', w: 64, a: 'right' as const },
    { h: 'Distribué', w: 71, a: 'right' as const },
  ];
  const drawHeader = () => {
    doc.setFillColor(240, 245, 241);
    doc.rect(M, y - 12, W - 2 * M, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(36, 78, 67);
    let x = M + 4;
    for (const c of cols) {
      doc.text(c.h, c.a === 'right' ? x + c.w - 8 : x, y, { align: c.a });
      x += c.w;
    }
    y += 18;
  };
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(34, 42, 37);
  doc.text('Détail par tour', M, y);
  y += 22;
  drawHeader();
  doc.setFont('helvetica', 'normal');
  for (const p of periods) {
    if (y + 16 > H - M) {
      doc.addPage();
      y = M + 12;
      drawHeader();
      doc.setFont('helvetica', 'normal');
    }
    const s = summarizePeriod(p, ops, today, tontine.rules.graceDays);
    const cells = [
      String(p.index + 1), formatDate(p.dueDate, { withYear: true }),
      p.beneficiaryId ? (v.memberById.get(p.beneficiaryId)?.person.fullName ?? '') : '—',
      money(s.expected), money(s.confirmed), money(s.remaining), s.payoutDone ? money(s.payout!.amount) : '—',
    ];
    doc.setFontSize(9);
    doc.setTextColor(34, 42, 37);
    let x = M + 4;
    cols.forEach((c, i) => {
      const txt = doc.splitTextToSize(cells[i]!, c.w - 8)[0] as string;
      doc.text(txt, c.a === 'right' ? x + c.w - 8 : x, y, { align: c.a });
      x += c.w;
    });
    y += 6;
    doc.setDrawColor(239, 235, 225);
    doc.line(M, y, W - M, y);
    y += 12;
  }

  // Pied de page
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(138, 143, 134);
    doc.text("Mboolo est un outil de suivi : il n'effectue ni ne garantit aucun paiement.", M, H - 24);
    doc.text(`${i} / ${pages}`, W - M, H - 24, { align: 'right' });
  }
  doc.save(`${slugify(tontine.name)}-rapport-${today}.pdf`);
}
