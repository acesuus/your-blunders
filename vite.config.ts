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
        background_color: '#f6fbf4',
        theme_color: '#f6fbf4',
        categories: ['games', 'education'],
        // Reopen the running app instead of starting a second copy.
        launch_handler: { client_mode: 'navigate-existing' },
        shortcuts: [
          { name: 'Solve puzzles', url: './#puzzle', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
          { name: 'Import games', url: './#import', icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] },
        ],
        // Android shows these in its install sheet.
        screenshots: [
          { src: 'screenshots/puzzle.png', sizes: '824x1830', type: 'image/png', form_factor: 'narrow', label: 'Solving a puzzle from your own game' },
          { src: 'screenshots/import.png', sizes: '824x1830', type: 'image/png', form_factor: 'narrow', label: 'Importing games from Lichess or Chess.com' },
          { src: 'screenshots/progress.png', sizes: '824x1830', type: 'image/png', form_factor: 'narrow', label: 'Puzzles due, saved and solved' },
        ],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/monochrome-512.png', sizes: '512x512', type: 'image/png', purpose: 'monochrome' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,wasm,png,svg,txt}'],
        globIgnores: ['screenshots/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // Take control of the first visit, so the engine works offline without a reload.
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})
