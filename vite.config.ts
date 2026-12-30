import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { referenceImageToolPlugin } from './tools/reference-images/server.js'

export default defineConfig({
  base: process.env.GITHUB_PAGES === 'true' ? '/foxart_daily/' : '/',
  plugins: [
    react(),
    tailwindcss(),
    referenceImageToolPlugin(process.cwd()),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/app-icon.svg', 'icons/apple-touch-icon.png', 'images/goose-reference.svg'],
      manifest: {
        name: 'Foxart Daily',
        short_name: 'Foxart',
        description: 'A daily art practice prompt, kept on your device.',
        theme_color: '#fffaf0',
        background_color: '#fffaf0',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/app-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/app-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) => request.destination === 'image' && url.pathname.includes('/images/'),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'foxart-reference-images',
              expiration: { maxEntries: 100, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
        ],
      },
    }),
  ],
})
