// Génère les icônes PNG (application, PWA, maskable, Apple) à partir du symbole SVG.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const icon = (size, { pad = 0.18, radius = 0.22 } = {}) => `
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="${radius * 100}" fill="#244E43"/>
  <g transform="translate(${pad * 100} ${pad * 100}) scale(${1 - 2 * pad})">
    <g transform="rotate(-90 50 50)"><circle cx="50" cy="50" r="36" fill="none" stroke="#F7F5EF" stroke-width="14" stroke-linecap="round" pathLength="100" stroke-dasharray="11 9"/></g>
    <circle cx="50" cy="50" r="10" fill="#D9906F"/>
  </g>
</svg>`;

const targets = [
  ['public/icons/icon-192.png', 192, { pad: 0.16, radius: 0.22 }],
  ['public/icons/icon-512.png', 512, { pad: 0.16, radius: 0.22 }],
  ['public/icons/maskable-512.png', 512, { pad: 0.26, radius: 0 }],
  ['public/apple-touch-icon.png', 180, { pad: 0.18, radius: 0 }],
  ['public/icons/favicon-32.png', 32, { pad: 0.1, radius: 0.22 }],
];

mkdirSync('public/icons', { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [file, size, opts] of targets) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${icon(size, opts)}</body></html>`);
  await page.locator('svg').screenshot({ path: file, omitBackground: true });
  console.log('✓', file);
}
await browser.close();
