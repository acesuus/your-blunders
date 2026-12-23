import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Relative URLs let the same build run at a domain root or under any GitHub Pages subpath.
  base: './',
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: 'Your Blunders',
        short_name: 'Blunders',
        description: 'Turn your own chess mistakes into puzzles.',
        lang: 'en',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#f3f6f2',
        theme_color: '#1c4a36',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,wasm,png,svg,txt}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // Take control of the first visit, so the engine works offline without a reload.
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
