import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/**
 * Parcours ajoutés lors de l'audit de mise en production :
 * modifications de règles, exports complets, sauvegarde/restauration, montants jamais tronqués.
 */
test.skip(({ browserName }) => browserName !== 'chromium', 'Parcours d’audit exécutés sous Chromium (Android et desktop)');

async function loadDemo(page: Page) {
  await page.goto('/');
  await expect(page).toHaveURL(/bienvenue/);
  await page.getByRole('button', { name: 'Découvrir avec un exemple' }).click();
  await expect(page.getByText('toutes les données affichées sont fictives.')).toBeVisible({ timeout: 45_000 });
}

async function openTontine(page: Page, name: RegExp) {
  await page.goto('/tontines');
  await page.getByRole('link', { name }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('modifier les règles crée une version tracée et lisible', async ({ page }) => {
  await loadDemo(page);
  await openTontine(page, /Collègues du bureau/);
  await page.getByRole('tab', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: 'Modifier' }).first().click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('Cotisation par membre').fill('25000');
  await sheet.getByLabel('Motif de la modification').fill('Décision de l’assemblée');
  await sheet.getByRole('button', { name: 'Enregistrer la nouvelle version' }).click();
  await expect(page.getByText(/Règles mises à jour/)).toBeVisible();
  await expect(page.getByText(/version 2/)).toBeVisible();

  // Le journal montre l'avant/après en clair, sans données techniques.
  await page.getByRole('tab', { name: 'Historique' }).click();
  await page.getByRole('button', { name: 'Journal des modifications' }).click();
  await page.getByText('Voir le détail').first().click();
  await expect(page.getByText(/25\s000\sFCFA/).first()).toBeVisible();
  await expect(page.locator('pre')).toHaveCount(0);
});

test('exports PDF et CSV complets et lisibles', async ({ page }) => {
  await loadDemo(page);
  await openTontine(page, /Épargne Tabaski/);
  await page.getByRole('tab', { name: 'Réglages' }).click();

  const grab = async (name: string) => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name }).click()]);
    return { name: d.suggestedFilename(), body: readFileSync((await d.path())!) };
  };

  const pdf = await grab('Rapport PDF');
  expect(pdf.name).toMatch(/^epargne-tabaski-rapport-\d{4}-\d{2}-\d{2}\.pdf$/);
  expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');

  const members = await grab('Membres CSV');
  const mcsv = members.body.toString('utf-8');
  expect(mcsv.charCodeAt(0)).toBe(0xfeff);
  expect(mcsv).toContain('Nom;Téléphone;E-mail;Statut');
  // Chaque ligne a le même nombre de colonnes.
  const cols = mcsv.slice(1).split('\r\n').map((l) => l.split(';').length);
  expect(new Set(cols).size).toBe(1);

  const periods = await grab('Rapport par tour CSV');
  const pcsv = periods.body.toString('utf-8');
  expect(pcsv).toContain('Tour;Échéance;Bénéficiaire;Attendu (FCFA)');
  // Montants entiers, sans séparateur de milliers ni décimales : exploitables dans un tableur.
  const firstRow = pcsv.split('\r\n')[1]!.split(';');
  expect(firstRow[3]).toMatch(/^\d+$/);

  const history = await grab('Historique CSV');
  expect(history.body.toString('utf-8')).toContain('Cotisation');
});

test('sauvegarde puis restauration après remise à zéro', async ({ page }) => {
  await loadDemo(page);
  await page.goto('/sauvegarde');
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Télécharger une sauvegarde/ }).click()]);
  const file = (await d.path())!;
  const json = JSON.parse(readFileSync(file, 'utf-8'));
  expect(json.app).toBe('mboolo');
  expect(json.data.tontines).toHaveLength(4);

  // Un fichier altéré est refusé sans rien modifier.
  await page.getByLabel('Choisir un fichier de sauvegarde').setInputFiles({ name: 'abime.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...json, data: { ...json.data, operations: [{ ...json.data.operations[0], amount: 12.5 }] } })) });
  await expect(page.getByRole('alert')).toContainText('montant non entier');

  // Le vrai fichier est accepté, résumé puis restauré.
  await page.getByLabel('Choisir un fichier de sauvegarde').setInputFiles(file);
  await expect(page.getByText('Les données actuelles seront remplacées.')).toBeVisible();
  await page.getByRole('button', { name: 'Restaurer cette sauvegarde' }).click();
  const [safety] = await Promise.all([page.waitForEvent('download'), page.getByRole('dialog').getByRole('button', { name: 'Restaurer' }).click()]);
  expect(safety.suggestedFilename()).toMatch(/mboolo-sauvegarde/);
  await expect(page.getByText('Sauvegarde restaurée.')).toBeVisible();
  await page.goto('/tontines');
  await expect(page.getByRole('link', { name: /Épargne Tabaski/ }).first()).toBeVisible();
});

test('aucun montant tronqué ni coupé sur un petit écran', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await loadDemo(page);
  const detail = await page.getByRole('link', { name: /Collègues du bureau/ }).first().getAttribute('href');
  for (const r of ['/tontines', detail!, `${detail}?onglet=membres`, `${detail}?onglet=rotation`, '/rapports', '/agenda']) {
    await page.goto(r);
    await expect(page.locator('h1').first()).toBeVisible();
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll('main p, main span')]
        .filter((e) => /FCFA/.test(e.textContent ?? '') && (e.textContent ?? '').length < 80)
        .filter((e) => !e.closest('.overflow-x-auto'))
        .filter((e) => {
          const el = e as HTMLElement;
          return el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible';
        })
        .map((e) => e.textContent),
    );
    expect(clipped, r).toEqual([]);
  }
});

test('le service worker est actif dès la page d’accueil, avant toute saisie', async ({ page, context }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/bienvenue/);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  // L'app installée depuis cet écran doit pouvoir démarrer hors ligne.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Créer ma première tontine' })).toBeVisible();
  await context.setOffline(false);
});
