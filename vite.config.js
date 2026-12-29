import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // The same build can be served at a domain root or a subdirectory.
  base: './',
  preview: { host: '0.0.0.0' },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
          if (id.includes('node_modules/lucide-react/')) return 'icons';
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      scope: './',
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webp,woff,woff2}'],
        globIgnores: ['**/icon-*.png', '**/node_modules/**', 'workbox-*.js'],
        clientsClaim: true,
        skipWaiting: false,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
      },
      manifest: {
        name: 'App on the Clocktower · Grimorio de mesa',
        short_name: 'App on the Clocktower',
        description: 'Grimorio en español para narrar partidas, preparar la bolsa y crear guiones sin conexión.',
        id: './',
        scope: './',
        start_url: './',
        display: 'standalone',
        lang: 'es',
        dir: 'ltr',
        theme_color: '#090f1d',
        background_color: '#090f1d',
        categories: ['entertainment', 'utilities'],
        icons: [
          { src: 'clock-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'clock-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'clock-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
