import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const money = (s: string) => new RegExp(s.replace(/ /g, '\\s'));

async function todayInPage(page: Page): Promise<string> {
  return page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
}

async function loadDemo(page: Page) {
  await page.goto('/');
  await expect(page).toHaveURL(/bienvenue/);
  await page.getByRole('button', { name: 'Découvrir avec un exemple' }).click();
  // Le WebKit de Playwright sous Windows a un IndexedDB très lent (≈15 ms par écriture) : délai élargi.
  await expect(page.getByText('toutes les données affichées sont fictives.')).toBeVisible({ timeout: 45_000 });
}

test.describe('Parcours essentiel', () => {
  test('créer une tontine, encaisser, paiement partiel, distribuer, historique, export', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/bienvenue/);
    await page.getByLabel('Comment vous appelle-t-on ?').fill('Fatou');
    await page.getByRole('button', { name: 'Créer ma première tontine' }).click();

    // Étape 1 : fonctionnement (tournante par défaut)
    await expect(page.getByRole('heading', { name: 'Comment fonctionne votre tontine ?' })).toBeVisible();
    await page.getByRole('button', { name: 'Continuer' }).click();

    // Étape 2 : validation puis saisie
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(page.getByText('Donnez un nom à la tontine')).toBeVisible();
    await page.getByLabel('Nom de la tontine').fill('Tontine du quartier');
    await page.getByLabel('Cotisation par membre').fill('10000');
    await page.getByLabel('Date de la première échéance').fill(await todayInPage(page));
    await page.getByRole('button', { name: 'Continuer' }).click();

    // Étape 3 : membres
    const nameInput = page.getByLabel('Nom du membre');
    for (const n of ['Awa Diallo', 'Binta Sow', 'Coumba Ndiaye']) {
      await nameInput.fill(n);
      await nameInput.press('Enter');
    }
    await expect(page.getByText('3 membres')).toBeVisible();
    await page.getByRole('button', { name: 'Continuer' }).click();

    // Étape 4 : ordre, étape 5 : récapitulatif
    await expect(page.getByRole('heading', { name: 'Dans quel ordre reçoit-on ?' })).toBeVisible();
    await page.getByRole('button', { name: 'Continuer' }).click();
    await expect(page.getByText(money('30 000 FCFA')).first()).toBeVisible();
    await page.getByRole('button', { name: 'Créer la tontine' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Tontine du quartier' })).toBeVisible();
    await expect(page.getByText('Tour 1 sur 3').first()).toBeVisible();
    await expect(page.getByText('Prochain bénéficiaire').first()).toBeVisible();

    // Cotisation complète depuis la liste des membres
    await page.getByRole('button', { name: 'Encaisser la cotisation de Awa Diallo' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByLabel('Montant reçu')).toHaveValue(money('10 000'));
    await sheet.getByRole('button', { name: /Enregistrer 10\s000/ }).click();
    await expect(page.getByText('Cotisation de Awa enregistrée', { exact: false })).toBeVisible();

    // Paiement partiel
    await page.getByRole('button', { name: 'Encaisser la cotisation de Binta Sow' }).click();
    await sheet.getByLabel('Montant reçu').fill('4000');
    await expect(sheet.getByText(/il restera 6\s000/)).toBeVisible();
    await sheet.getByRole('button', { name: /Enregistrer 4\s000/ }).click();
    await expect(page.getByText(/Il reste 16\s000\sFCFA à recevoir/).first()).toBeVisible();
    await expect(page.getByText('Partiellement payé').first()).toBeVisible();

    // Distribution au bénéficiaire du tour
    await page.getByRole('button', { name: 'Distribuer' }).first().click();
    await expect(sheet.getByLabel('Montant effectivement remis')).toHaveValue(money('14 000'));
    await sheet.getByRole('button', { name: /Enregistrer 14\s000/ }).click();
    await expect(page.getByText(/Distribution à .+ enregistrée/)).toBeVisible();

    // Historique
    await page.getByRole('tab', { name: 'Historique' }).click();
    await expect(page.getByText(/Distribution à /).first()).toBeVisible();
    await expect(page.getByText(/\+4\s000/)).toBeVisible();

    // Export CSV
    await page.getByRole('tab', { name: 'Réglages' }).click();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Historique CSV' }).click()]);
    expect(download.suggestedFilename()).toMatch(/tontine-du-quartier-historique-.*\.csv$/);
    const csv = readFileSync((await download.path())!, 'utf-8');
    expect(csv).toContain('Cotisation');
    expect(csv).toContain('Distribution');

    // Persistance après rechargement
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: 'Tontine du quartier' })).toBeVisible();
  });

  test('annuler et corriger une opération en gardant la trace', async ({ page }) => {
    await loadDemo(page);
    await page.goto('/tontines');
    await page.getByRole('link', { name: /Collègues du bureau/ }).first().click();
    await page.getByRole('tab', { name: 'Historique' }).click();
    await page.locator('section button').filter({ hasText: /\+/ }).first().click();
    const sheet = page.getByRole('dialog');
    await sheet.getByRole('button', { name: 'Corriger' }).click();
    await sheet.getByLabel('Montant corrigé').fill('15000');
    await sheet.getByLabel('Motif de la correction').fill('Erreur de saisie');
    await sheet.getByRole('button', { name: 'Enregistrer la correction' }).click();
    await expect(page.getByText('Opération rectifiée')).toBeVisible();
    await expect(sheet.getByText('Rectification')).toBeVisible();
    await sheet.getByRole('button', { name: 'Voir l’opération d’origine' }).click();
    await expect(sheet.getByText('Annulée').first()).toBeVisible();
    await expect(sheet.getByText(/Rectifiée : Erreur de saisie/)).toBeVisible();
  });
});

test.describe('PWA et hors ligne', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'Service worker testé sous Chromium');

  test('manifeste, service worker, fonctionnement hors ligne', async ({ page, context }) => {
    const manifest = await (await page.request.get('/manifest.webmanifest')).json();
    expect(manifest.name).toContain('Mboolo');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
    expect(manifest.lang).toBe('fr-SN');

    await loadDemo(page);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    // Recharge pour que la page soit contrôlée par le service worker.
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByText('Hors ligne', { exact: false })).toBeVisible();
    await expect(page.getByRole('heading', { name: /Bonjour|Bonsoir/ })).toBeVisible();

    // Une saisie hors ligne est enregistrée localement.
    await page.goto('/tontines');
    await page.getByRole('link', { name: /Collègues du bureau/ }).first().click();
    await page.getByRole('button', { name: /^Encaisser la cotisation de/ }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: /^Enregistrer/ }).click();
    await expect(page.getByRole('status').filter({ hasText: /Cotisation de .+ enregistrée/ })).toBeVisible();
    await context.setOffline(false);
  });
});

test.describe('Affichage responsive', () => {
  test.skip(({ browserName }) => browserName !== 'chromium');
  const widths = [360, 375, 390, 414, 430, 768, 1024, 1280, 1440];
  const routes = ['/', '/tontines', '/agenda', '/plus', '/rapports', '/journal', '/membres', '/sauvegarde', '/parametres', '/aide', '/rappels'];

  test('aucun débordement horizontal et titres présents', async ({ page }) => {
    await loadDemo(page);
    const detail = await page.getByRole('link', { name: /Tontine de la famille Diop/ }).first().getAttribute('href');
    for (const w of widths) {
      await page.setViewportSize({ width: w, height: 860 });
      for (const r of [...routes, detail!, `${detail}?onglet=rotation`, `${detail}?onglet=reglages`]) {
        await page.goto(r);
        await expect(page.locator('h1').first()).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow, `${r} à ${w}px`).toBeLessThanOrEqual(0);
      }
    }
  });

  test('chaque bouton et lien a un nom accessible', async ({ page }) => {
    await loadDemo(page);
    for (const r of ['/', '/tontines', '/agenda', '/plus']) {
      await page.goto(r);
      await expect(page.locator('h1').first()).toBeVisible();
      const unnamed = await page.evaluate(() =>
        [...document.querySelectorAll('button, a[href], [role="tab"]')]
          .filter((el) => (el as HTMLElement).offsetParent !== null)
          .filter((el) => !(el.getAttribute('aria-label') || el.textContent?.trim() || el.getAttribute('title')))
          .map((el) => el.outerHTML.slice(0, 80)),
      );
      expect(unnamed, r).toEqual([]);
    }
  });
});
