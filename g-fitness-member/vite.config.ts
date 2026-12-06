import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon-32.png', 'favicon-64.png', 'apple-touch-icon-180x180.png', 'logo.png'],
      manifest: {
        name: 'Core Fitness',
        short_name: 'Core Fitness',
        description: 'Core Fitness gym membership, classes, and attendance for members and trainers.',
        theme_color: '#0F0F1A',
        background_color: '#0F0F1A',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Push + notificationclick handling, kept out of the generated worker.
        // See public/push-sw.js for why it is imported rather than inlined.
        importScripts: ['push-sw.js'],
        // Precache the app shell + PWA icons only. Gym/trainer photos run to
        // several MB and would bloat the install for no benefit — the app needs a
        // network connection for its data anyway, so those load normally.
        globPatterns: [
          '**/*.{js,css,html,svg,ico,woff,woff2}',
          'pwa-*.png',
          // Small first-party shortcut art must work in an installed iOS app, even offline.
          'images/quick-actions/*.png',
          'maskable-icon-*.png',
          'apple-touch-icon-*.png',
        ],
        // SPA: serve the cached shell for any navigation so the app still opens
        // offline. Data is not cached by this worker: the app keeps what each
        // screen last read itself, per account, and says it is saved
        // (src/lib/offlineReads.ts) — never a silent stale answer.
        navigateFallback: 'index.html',
        // Never serve a cached response for Supabase — a stale membership status
        // or QR payload would be worse than an honest offline error.
        // ...and never answer for a real file a browser navigates to: the Android
        // package (get-app's download) and /.well-known (the TWA's assetlinks).
        // Serving the app shell for /core-fitness.apk opened the app at an
        // unknown path, which bounced a signed-in member to Today — no download.
        navigateFallbackDenylist: [/^\/api/, /supabase\.co/, /\.apk$/, /^\/\.well-known\//],
        // Public pictures (gym logos, avatars, photos) so an offline screen is
        // not a page of broken images. Public files only — never a signed URL.
        runtimeCaching: [{
          urlPattern: /\/storage\/v1\/object\/public\//,
          handler: 'StaleWhileRevalidate',
          options: {
            cacheName: 'cf-pictures-v1',
            expiration: { maxEntries: 300, maxAgeSeconds: 30 * 86_400 },
            cacheableResponse: { statuses: [0, 200] },
          },
        }],
      },
    }),
  ],
  server: {
    port: 5173,
    // Never slide to the next port: a second copy landed on 5175, and the platform's desktop icon opened it (2026-11-25).
    strictPort: true,
    headers: {
      'X-Frame-Options': 'SAMEORIGIN',
    },
  },
})
