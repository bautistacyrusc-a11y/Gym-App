import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg', 'icon-180.png'],
      manifest: {
        name: 'Vigro',
        short_name: 'Vigro',
        description: 'Training log and muscle atlas',
        display: 'standalone',
        start_url: '/',
        background_color: '#050809',
        theme_color: '#050809',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}', 'art/**/*.webp', 'vigro/*.webp'],
        // The viewer and its meshes are fetched on demand, then kept for offline use.
        globIgnores: ['**/Viewer-*.js', 'atlas/**'],
        navigateFallback: '/index.html',
        // Signing in leaves the app through these addresses, so the server has to answer them.
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && (url.pathname.endsWith('.glb') || /\/Viewer-.*\.js$/.test(url.pathname)),
            handler: 'CacheFirst',
            options: { cacheName: 'atlas', expiration: { maxEntries: 8 } },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/atlas/'),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'atlas-info' },
          },
        ],
      },
    }),
  ],
  test: {
    projects: [
      { extends: true, test: { name: 'unit', include: ['tests/unit/**/*.test.ts'], environment: 'node' } },
      {
        extends: true,
        test: {
          name: 'db',
          setupFiles: ['fake-indexeddb/auto'],
          globalSetup: ['tests/db/server.ts'],
          include: ['tests/db/**/*.test.ts'],
          environment: 'node',
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
})
