import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }

export default defineConfig({
  define: { __BUILT__: JSON.stringify(new Date().toISOString()), __VERSION__: JSON.stringify(pkg.version) },
  build: {
    rollupOptions: {
      output: {
        // The 3D code goes into a folder of its own, so it can be left out of the first download.
        chunkFileNames: (c) => (/^(how-to|workbox)/.test(c.name) ? 'assets/[name]-[hash].js' : 'assets/3d/[name]-[hash].js'),
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      // The new version takes over by itself. src/shell/update.ts decides when the page reloads.
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icon.svg', 'icon-180.png'],
      manifest: {
        name: 'Vigro',
        short_name: 'Vigro',
        description: 'Training log and muscle atlas',
        display: 'standalone',
        start_url: '/',
        background_color: '#050809',
        theme_color: '#050809',
        shortcuts: [
          { name: 'Today', url: '/', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: 'Food', url: '/food', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: 'Clips', url: '/clips', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
        ],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{js,css,html,svg,woff2}', 'art/**/*.webp', 'vigro/*.webp'],
        // The viewer and its meshes are fetched on demand, then kept for offline use.
        importScripts: ['push-sw.js'],
        globIgnores: ['push-sw.js', 'assets/3d/**', 'assets/vision_*', 'atlas/**', 'coach/**', 'face/**'],
        navigateFallback: '/index.html',
        // Signing in leaves the app through these addresses, so the server has to answer them.
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname === '/food/more.json',
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'food-list' },
          },
          {
            // These names change with their content.
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && /\.glb$|^\/assets\/(3d\/|vision_)|^\/coach\/(regions|shapes|hair)|^\/face\//.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'atlas', expiration: { maxEntries: 60 } },
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/(atlas|coach)\//.test(url.pathname),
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
