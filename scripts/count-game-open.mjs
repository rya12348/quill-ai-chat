// Counts the Worker requests one open of a game or a proxied site costs, cold
// then warm, optionally clicking a control after the page settles (a game's
// gate sits between the shelf and the play).
//   node scripts/count-game-open.mjs "/games?s=0e45sdm" "Play"
//   node scripts/count-game-open.mjs "/proxy?url=https%3A%2F%2Fwww.coolmathgames.com%2F"
import { access } from 'node:fs/promises'
const BASE = (process.env.COUNT_BASE || 'https://www.inkbrowser.dpdns.org').replace(/\/$/, '')
const CHROME = [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(Boolean)
const chrome = []
for (const c of CHROME) { try { await access(c); chrome.push(c) } catch {} }
const { chromium } = await import('playwright-core')
const browser = await chromium.launch({ headless: true, executablePath: chrome[0] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const target = process.argv[2]
const click = process.argv[3]

async function measure(label, settleMs) {
  const page = await ctx.newPage()
  const hits = []
  const appOrigin = BASE.replace(/^https?:\/\//, '').replace(/^www\./, '')
  const isWorker = (u) => {
    try {
      const url = new URL(u)
      return url.hostname.endsWith(appOrigin) && /\/(?:api|auth)\//.test(url.pathname)
    } catch { return false }
  }
  const urls = new Map()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  cdp.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url))
  cdp.on('Network.responseReceived', (e) => {
    const u = e.response.url
    if (!isWorker(u)) return
    if (e.response.fromDiskCache || e.response.fromServiceWorker || e.response.fromPrefetchCache) return
    hits.push(u)
  })
  await page.goto(BASE + target, { waitUntil: 'domcontentloaded', timeout: 90000 })
  try {
    const gate = page.getByText(/continue as guest/i).first()
    await gate.waitFor({ state: 'visible', timeout: 6000 })
    await gate.click({ timeout: 4000 })
  } catch {}
  await page.waitForTimeout(4000)
  if (click) {
    const opened = []
    ctx.on('page', (p) => { if (p !== page) opened.push(p) })
    try {
      await page.getByRole('link', { name: click }).first().click({ timeout: 8000 })
    } catch {
      try { await page.getByText(click, { exact: false }).first().click({ timeout: 6000 }) } catch {}
    }
    for (const p of opened) await p.close().catch(() => {})
  }
  await page.waitForTimeout(settleMs)
  const frames = page.frames().length
  const text = (await Promise.all(page.frames().map((f) => f.evaluate(() => document.body?.innerText || '').catch(() => '')))).join(' ').replace(/\s+/g, ' ').slice(0, 70)
  const c = new Map()
  for (const u of hits) {
    const p = new URL(u).pathname
      .replace(/^\/api\/web-proxy\/[0-9a-f]+/, '/api/web-proxy/T')
      .replace(/^\/api\/poki-game\/[0-9a-f]+/, '/api/poki-game/T')
      .replace(/\/[0-9a-z]{5,}$/, '/:id')
    c.set(p, (c.get(p) ?? 0) + 1)
  }
  console.log(`\n=== ${label} — ${hits.length} Worker requests, ${frames} frames`)
  console.log('   text:', text || '(empty)')
  for (const [p, n] of [...c].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log('  ', n, p.slice(0, 100))
  await page.close()
  return hits.length
}

const cold = await measure('cold', 15000)
const warm = await measure('warm', 10000)
console.log('\nTOTAL cold', cold, '| warm', warm)
await browser.close()
