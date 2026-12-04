import { createRequire } from 'module'
const { chromium } = createRequire(import.meta.url)('playwright')
const [out, ...ts] = process.argv.slice(2)
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
page.on('console', (m) => { if (m.type() === 'error') console.log('console:', m.text().slice(0, 400)) })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.goto(`http://localhost:5174/tools/${process.env.REEL || 'reel'}.html?rec`, { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__render, null, { timeout: 60000 })
for (const t of ts) {
  const s = Date.now()
  await page.evaluate((t) => window.__render(t), +t)
  await page.screenshot({ path: `${out}/r-${(+t).toFixed(1).padStart(5, '0')}.jpg`, quality: 88, type: 'jpeg' })
  console.log(t, Date.now() - s, 'ms')
}
await browser.close()
