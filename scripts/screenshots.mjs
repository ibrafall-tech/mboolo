/**
 * Génère les captures d'écran du README à partir du jeu de démonstration (données fictives).
 * Usage : node scripts/screenshots.mjs [url]   (par défaut : la production)
 * Sortie : docs/screenshots/*.png
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = process.argv[2] ?? 'https://mboolo-sn.vercel.app';
const OUT = 'docs/screenshots';
mkdirSync(OUT, { recursive: true });

// Interface du navigateur en français (format des dates des champs natifs).
const browser = await chromium.launch({ args: ['--lang=fr-FR'] });

async function session(viewport, scale) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: scale,
    isMobile: viewport.width < 768,
    hasTouch: viewport.width < 768,
    locale: 'fr-FR',
    timezoneId: 'Africa/Dakar',
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  await page.goto(`${BASE}/`);
  await page.waitForURL(/bienvenue/);
  return { context, page };
}

async function loadDemo(page) {
  await page.getByRole('button', { name: 'Découvrir avec un exemple' }).click();
  await page.getByText('toutes les données affichées sont fictives.').waitFor({ timeout: 45_000 });
}

async function settle(page) {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(600);
}

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

/** Fait défiler pour amener un élément sous l'en-tête (le défilement initial de la page est neutralisé). */
async function scrollTo(page, locator, offset = 76) {
  await locator.waitFor();
  await locator.evaluate((el, off) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - off), offset);
  await page.waitForTimeout(400);
}

// --- Mobile ---
const mobile = await session({ width: 390, height: 844 }, 2);
const m = mobile.page;
await settle(m);
await shot(m, '01-bienvenue');

await loadDemo(m);
await m.goto(`${BASE}/`);
await settle(m);
await shot(m, '02-accueil');

await m.goto(`${BASE}/tontines`);
await m.getByRole('link', { name: /Collègues du bureau/ }).first().click();
await m.getByRole('heading', { level: 1 }).waitFor();
const detail = m.url().replace(/\?.*$/, '');
await settle(m);
await shot(m, '03-tontine');

await m.getByRole('button', { name: /^Encaisser la cotisation de/ }).first().click();
const sheet = m.getByRole('dialog');
await sheet.getByLabel('Montant reçu').fill('12000');
await settle(m);
await shot(m, '04-cotisation-partielle');
await m.keyboard.press('Escape');

await m.goto(`${detail}?onglet=rotation`);
await settle(m);
await scrollTo(m, m.getByRole('tablist'));
await shot(m, '05-beneficiaires');

await m.goto(`${BASE}/rapports`);
await settle(m);
await shot(m, '06-rapports');

await m.goto(`${BASE}/agenda`);
await settle(m);
await shot(m, '07-agenda');

await m.goto(`${BASE}/aide`);
await settle(m);
await scrollTo(m, m.getByRole('heading', { name: 'Installer Mboolo sur votre téléphone' }), 24);
await shot(m, '08-installation');
await mobile.context.close();

// --- Grand écran ---
const desktop = await session({ width: 1440, height: 900 }, 1);
await loadDemo(desktop.page);
await desktop.page.goto(`${BASE}/`);
await settle(desktop.page);
await shot(desktop.page, '09-ordinateur');
await desktop.context.close();

await browser.close();
console.log(`Captures enregistrées dans ${OUT}/ depuis ${BASE}`);
