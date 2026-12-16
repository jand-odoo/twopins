import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'

// Every build gets a version (commit + time). The app compares it with /version.json, which is
// never cached, to know for sure when a newer version is live (see src/data/live.ts).
const commit = (() => { try { return execSync('git rev-parse --short HEAD').toString().trim() } catch { return 'dev' } })()
const version = `${commit}-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}`

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { chunkSizeWarningLimit: 1300 },
  // /api goes to the Pages Functions running under `npm run dev:api` (wrangler).
  server: { host: true, proxy: { '/api': { target: 'http://127.0.0.1:8788', ws: true } } },
  preview: { host: true },
  plugins: [
    react(),
    { name: 'version-file', apply: 'build', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version }) }) } },
    VitePWA({
      registerType: 'autoUpdate',
      // Behind Cloudflare Access the manifest must be fetched with the login cookie.
      useCredentials: true,
      includeAssets: ['favicon.ico', 'favicon.svg', 'apple-touch-icon-180x180.png', 'fonts/*.woff2', 'places/*.webp'],
      manifest: {
        name: 'Two Pins',
        short_name: 'Two Pins',
        description: 'Our date places in Hong Kong',
        lang: 'en',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        background_color: '#f7f7f9',
        theme_color: '#f7f7f9',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,woff2,webp}'],
        importScripts: ['push-sw.js'], // notifications (public/push-sw.js)
        runtimeCaching: [
          {
            // Our photos never change once saved (a new cover gets a new id): keep them on the phone.
            // Only real 200s are kept, so a login redirect is never cached.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/api/photos/'),
            handler: 'CacheFirst',
            options: { cacheName: 'photos', expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 365 }, cacheableResponse: { statuses: [200] } },
          },
          {
            // Map tiles, style and fonts: show cached map instantly, refresh in background.
            urlPattern: ({ url }) => url.hostname === 'tiles.openfreemap.org',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'map', expiration: { maxEntries: 3000, maxAgeSeconds: 60 * 60 * 24 * 30 }, cacheableResponse: { statuses: [0, 200] } },
          },
        ],
      },
    }),
  ],
})
