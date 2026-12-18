import { defineConfig, devices } from '@playwright/test';

/**
 * Tests de bout en bout sur la version de production (build + preview),
 * pour vérifier aussi le service worker et le fonctionnement hors ligne.
 * Avec BASE_URL, les mêmes parcours sont joués sur un déploiement distant
 * (ex. BASE_URL=https://mboolo.vercel.app npm run test:e2e) sans serveur local.
 */
const remote = process.env.BASE_URL;
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  expect: { timeout: 8_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: remote ?? 'http://localhost:4173',
    locale: 'fr-FR',
    timezoneId: 'Africa/Dakar',
    trace: 'retain-on-failure',
  },
  webServer: remote
    ? undefined
    : {
        command: 'npm run build && npx vite preview --port 4173 --strictPort',
        url: 'http://localhost:4173',
        reuseExistingServer: true,
        timeout: 180_000,
      },
  projects: [
    { name: 'android', use: { ...devices['Pixel 7'] } },
    { name: 'iphone', use: { ...devices['iPhone 13'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
  ],
});
