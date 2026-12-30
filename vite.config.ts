import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { referenceImageToolPlugin } from './tools/reference-images/server.js'

export default defineConfig({
  devtools: {
    apply: 'serve',
  },
  plugins: [
    react(),
    tailwindcss(),
    referenceImageToolPlugin(process.cwd()),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/app-icon.svg', 'images/goose-reference.svg'],
      manifest: {
        name: 'Foxart Daily',
        short_name: 'Foxart',
        description: 'A daily art practice prompt, kept on your device.',
        theme_color: '#fffaf0',
        background_color: '#fffaf0',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/app-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webp}'],
      },
    }),
  ],
})
