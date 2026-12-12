// Reports what the service worker kept after one game open: the cache names,
// their sizes and the first few keys. Read-only.
//   node scripts/probe-game-cache.mjs "/games?s=174nq8u" "Play"
import { access } from 'node:fs/promises'
const BASE = (process.env.COUNT_BASE || 'https://www.inkbrowser.dpdns.org').replace(/\/$/, '')
const CHROME = [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(Boolean)
const chrome = []
for (const c of CHROME) { try { await access(c); chrome.push(c) } catch {} }
const { chromium } = await import('playwright-core')
const browser = await chromium.launch({ headless: true, executablePath: chrome[0] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const page = await ctx.newPage()
await page.goto(BASE + (process.argv[2] || '/games?s=174nq8u'), { waitUntil: 'domcontentloaded' })
try {
  const gate = page.getByText(/continue as guest/i).first()
  await gate.waitFor({ state: 'visible', timeout: 6000 })
  await gate.click({ timeout: 4000 })
} catch {}
await page.waitForTimeout(3000)
const opened = []
ctx.on('page', (p) => { if (p !== page) opened.push(p) })
try { await page.getByRole('link', { name: 'Play' }).first().click({ timeout: 8000 }) } catch (e) { console.log('click failed', e.message) }
for (const p of opened) await p.close().catch(() => {})
await page.waitForTimeout(12000)
for (const p of ctx.pages()) {
  const report = await p.evaluate(async () => {
    const out = { controlled: Boolean(navigator.serviceWorker?.controller) }
    out.caches = []
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      const keys = await cache.keys()
      out.caches.push({ name, count: keys.length, sample: keys.slice(-6).map((r) => r.url.replace(location.origin, '')) })
    }
    return out
  }).catch(() => null)
  if (report) console.log(p.url().slice(0, 60), JSON.stringify(report, null, 1))
}
await browser.close()
