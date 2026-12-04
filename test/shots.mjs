// Stills of each part of the page, stepped on the capture clock.
// usage: node test/shots.mjs <outdir> [width] [height] [query]
import { createRequire } from 'module'
const { chromium } = createRequire(import.meta.url)('playwright')
const [out = 'shots', W = 1440, H = 900, q = ''] = process.argv.slice(2)
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: +W, height: +H } })
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('console:', m.text().slice(0, 300)) })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.goto(`http://localhost:4173/?capture${q}`, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__frame, null, { timeout: 60000 })
const step = async (sec, fps = 10) => { for (let i = 0; i < sec * fps; i++) await page.evaluate((ms) => window.__frame(ms), 1000 / fps) }
await step(4.5)
await page.screenshot({ path: `${out}/00-hero.png` })
const sections = ['.lede', '#reel', '.why', '.focus', '.record', '.team', '.prices', '.mission', '.faq', '.contact']
let i = 1
for (const s of sections) {
  await page.evaluate((s) => { const el = document.querySelector(s); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - (s === '#reel' ? -window.innerHeight * 1.3 : window.innerHeight * 0.12)) }, s)
  // sweep the pointer across so the relief shows up
  for (let k = 0; k < 14; k++) { await page.mouse.move(W * (0.15 + 0.05 * k), H * (0.3 + 0.03 * Math.sin(k))); await step(0.1) }
  await step(2.6)
  await page.screenshot({ path: `${out}/${String(i++).padStart(2, '0')}-${s.replace(/[.#]/g, '')}.png` })
}
await browser.close()
