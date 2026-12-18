import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [
    // Politique de sécurité du contenu, uniquement dans la version de production (le serveur de
    // développement injecte des scripts en ligne). Tout est servi par l'application elle-même :
    // aucun script, police ni appel réseau tiers. À élargir (connect-src) le jour où un backend est branché.
    {
      name: 'mboolo-csp',
      apply: 'build',
      transformIndexHtml: (html: string) =>
        html.replace(
          '<meta charset="UTF-8" />',
          `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'" />`,
        ),
    },
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'icons/*.png', 'robots.txt'],
      manifest: {
        id: '/',
        name: 'Mboolo — vos tontines, simplement',
        short_name: 'Mboolo',
        description: 'Gérez vos tontines : membres, cotisations, bénéficiaires et historique, même hors ligne.',
        lang: 'fr-SN',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        // Pas de verrouillage d'orientation : la mise en page s'adapte aux tablettes en paysage.
        orientation: 'any',
        background_color: '#F7F5EF',
        theme_color: '#F7F5EF',
        categories: ['finance', 'productivity'],
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: '/favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
        shortcuts: [
          { name: 'Enregistrer une cotisation', short_name: 'Cotisation', url: '/?action=cotisation', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
          { name: 'Nouvelle tontine', short_name: 'Nouvelle', url: '/tontines/nouvelle', icons: [{ src: '/icons/icon-192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'],
        // Dépendances optionnelles de jsPDF jamais utilisées (rendu HTML) : exclues du cache.
        globIgnores: ['**/html2canvas-*.js', '**/index.es-*.js', '**/purify.es-*.js'],
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/jspdf') || id.includes('node_modules/fflate')) return 'pdf';
          if (id.includes('node_modules/react') || id.includes('node_modules/scheduler') || id.includes('node_modules/react-router')) return 'react';
          if (id.includes('node_modules/dexie')) return 'dexie';
          return undefined;
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
