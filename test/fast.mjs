import { createRequire } from 'module'
const { chromium } = createRequire(import.meta.url)('playwright')
const [out = 'shots', W = 1440, H = 900] = process.argv.slice(2)
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const page = await browser.newPage({ viewport: { width: +W, height: +H } })
page.on('pageerror', (e) => console.log('pageerror:', e.message))
await page.goto('http://localhost:4173/?capture', { waitUntil: 'domcontentloaded' })
await page.waitForFunction(() => window.__frame, null, { timeout: 60000 })
const step = async (sec, fps = 10) => { for (let i = 0; i < sec * fps; i++) await page.evaluate((ms) => window.__frame(ms), 1000 / fps) }
// the Teach list reads speed from rAF, which runs on the real clock even in capture mode
await step(4.5)
const y0 = await page.evaluate(() => document.querySelector('.focus').getBoundingClientRect().top + scrollY - innerHeight * 0.6)
await page.evaluate((y) => scrollTo(0, y), y0); await step(1)
for (let i = 0; i < 8; i++) { await page.evaluate(() => scrollBy(0, 70)); await page.waitForTimeout(16); await step(0.1) }
await page.screenshot({ path: `${out}/f1-fast.png` })
await step(2); await page.waitForTimeout(800)
await page.mouse.move(W / 2, H * 0.5); await step(0.6)
await page.screenshot({ path: `${out}/f2-hover.png` })
await page.evaluate(() => document.querySelector('#questions').scrollIntoView()); await step(3)
await page.click('.qa__item:nth-child(3) button'); await step(1.2)
await page.screenshot({ path: `${out}/f3-faq.png` })
await browser.close()
