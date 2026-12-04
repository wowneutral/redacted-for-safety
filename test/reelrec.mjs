import { createRequire } from 'module'
import fs from 'fs'
const { chromium } = createRequire(import.meta.url)('playwright')
const [out, W = 1600, H = 900, fps = 24] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: +W, height: +H } })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.goto(`http://localhost:5174/tools/${process.env.REEL || 'reel'}.html?rec`, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__render, null, { timeout: 60000 })
const dur = await page.evaluate(() => window.__dur)
const N = Math.round(dur * fps)
const start = +(process.env.START || 0)
for (let i = start; i < N; i++) {
  await page.evaluate((t) => window.__render(t), i / fps)
  await page.screenshot({ path: `${out}/f${String(i).padStart(4, '0')}.jpg`, quality: 93, type: 'jpeg' })
  if (i % 48 === 0) console.log('frame', i, '/', N)
}
await browser.close()
