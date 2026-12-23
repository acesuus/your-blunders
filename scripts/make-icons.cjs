// Regenerates the PNG icons from icon.svg. Needs Playwright: run it only after editing the SVG.
const { chromium } = require('playwright')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const dir = join(__dirname, '../public/icons')
const svg = readFileSync(join(dir, 'icon.svg'), 'utf8')
;(async () => {
  const browser = await chromium.launch()
  // The artwork already sits inside the maskable safe zone (the middle 80%).
  for (const [name, size] of [['apple-touch-icon-180', 180], ['icon-192', 192], ['icon-512', 512], ['maskable-512', 512]]) {
    const page = await browser.newPage({ viewport: { width: size, height: size } })
    await page.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`)
    await page.screenshot({ path: join(dir, `${name}.png`) })
  }
  // Android themed icons use only the shape, so drop the background.
  const mono = await browser.newPage({ viewport: { width: 512, height: 512 } })
  const shape = svg.replace(/<rect[^>]*>/, '').replace(/#(edf0dc|f0604f)/g, '#fff')
  await mono.setContent(`<style>*{margin:0}svg{display:block;width:100vw;height:100vh}</style>${shape}`)
  await mono.screenshot({ path: join(dir, 'monochrome-512.png'), omitBackground: true })
  await browser.close()
})()
