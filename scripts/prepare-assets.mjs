// Copies the engine and the licence texts into public/ so nothing is loaded from a CDN.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const mod = (...p) => join(root, 'node_modules', ...p)
const ENGINE = 'stockfish-19-lite-single'

for (const dir of ['engine', 'licenses']) {
  rmSync(join(root, 'public', dir), { recursive: true, force: true })
  mkdirSync(join(root, 'public', dir), { recursive: true })
}
for (const ext of ['js', 'wasm']) {
  cpSync(mod('stockfish', 'bin', `${ENGINE}.${ext}`), join(root, 'public/engine', `${ENGINE}.${ext}`))
}
cpSync(join(root, 'LICENSE'), join(root, 'public/licenses/GPL-3.0.txt'))

const shipped = [
  ['stockfish', 'Copying.txt', 'https://github.com/nmrugg/stockfish.js'],
  ['@lichess-org/chessground', 'LICENSE', 'https://github.com/lichess-org/chessground'],
  ['chess.js', 'LICENSE', 'https://github.com/jhlywa/chess.js'],
  ['idb', 'LICENSE', 'https://github.com/jakearchibald/idb'],
  ['@material-symbols/svg-400', 'LICENSE', 'https://github.com/marella/material-symbols'],
  ['ionicons', 'LICENSE', 'https://github.com/ionic-team/ionicons'],
  ['vite-plugin-pwa', 'LICENSE', 'https://github.com/vite-pwa/vite-plugin-pwa'],
  ['workbox-window', 'LICENSE', 'https://github.com/googlechrome/workbox'],
]
const text = shipped.map(([name, file, source]) => {
  const pkg = JSON.parse(readFileSync(mod(name, 'package.json'), 'utf8'))
  const gpl = /^GPL/.test(pkg.license)
  const body = gpl ? 'Full licence text: see GPL-3.0.txt next to this file.' : readFileSync(mod(name, file), 'utf8').trim()
  return `${name} ${pkg.version}\nLicence: ${pkg.license}\nSource: ${source}\n\n${body}\n`
})
// The GPL requires telling users where this app's own source is.
if (process.env.VITE_SOURCE_URL) text.unshift(`Your Blunders\nLicence: GPL-3.0-or-later\nSource: ${process.env.VITE_SOURCE_URL}\n`)
writeFileSync(join(root, 'public/licenses/THIRD-PARTY.txt'), text.join(`\n${'='.repeat(72)}\n\n`))
