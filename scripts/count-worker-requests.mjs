// Counts Worker requests that one proxied page load costs: cold, then warm.
//   node scripts/count-worker-requests.mjs [path]                 (production)
//   COUNT_BASE=http://127.0.0.1:5180 node scripts/count-worker-requests.mjs
import { access } from 'node:fs/promises'
const BASE = (process.env.COUNT_BASE || 'https://www.inkbrowser.dpdns.org').replace(/\/$/, '')
const CHROME = [process.env.CHROME_PATH, 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].filter(Boolean)
const chrome = []
for (const c of CHROME) { try { await access(c); chrome.push(c) } catch {} }
const { chromium } = await import('playwright-core')
const browser = await chromium.launch({ headless: true, executablePath: chrome[0] })
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
const target = process.argv[2] || '/proxy?url=https%3A%2F%2Fwww.retrogames.cc%2Fembed%2F26102-fifa-2004-u-rising-sun.html'

async function measure(label, settleMs) {
  const page = await ctx.newPage()
  const hits = []
  const failed = []
  // The frame host serves the proxied page and its files, so both origins count.
  const appOrigin = BASE.replace(/^https?:\/\//, '').replace(/^www\./, '')
  const isWorker = (u) => /^(?:https?:)?\/\/[^/]*/.test(u) && new URL(u).hostname.endsWith(appOrigin) && /\/(?:api|auth)\//.test(new URL(u).pathname)
  // A request Playwright reports is not necessarily one the Worker saw: the
  // browser's disk cache answers many of them, and those cost nothing. Count
  // only what went to the network, which is what Cloudflare bills.
  const urls = new Map()
  const cdp = await ctx.newCDPSession(page)
  await cdp.send('Network.enable')
  cdp.on('Network.requestWillBeSent', (e) => urls.set(e.requestId, e.request.url))
  cdp.on('Network.loadingFailed', (e) => {
    const u = urls.get(e.requestId)
    if (u && isWorker(u)) failed.push(u)
  })
  cdp.on('Network.responseReceived', (e) => {
    const u = e.response.url
    if (!isWorker(u)) return
    if (e.response.fromDiskCache || e.response.fromServiceWorker || e.response.fromPrefetchCache) return
    hits.push(u)
  })
  if (process.env.HDRS) {
    page.on('response', async (r) => {
      if (!/\/api\/web-proxy\/[^/]+\/p\/.*\.(?:css|js)/.test(r.url())) return
      const h = await r.allHeaders().catch(() => ({}))
      console.log('   hdr', new URL(r.url()).pathname.split('/p/')[1].slice(0, 34), '| cc:', h['cache-control'], '| kept:', h['x-ink-kept'], '| vary:', h.vary, '| age:', h.age, '| cf:', h['cf-cache-status'])
    })
  }
  await page.goto(BASE + target, { waitUntil: 'domcontentloaded', timeout: 90000 })
  try {
    const gate = page.getByText(/continue as guest/i).first()
    await gate.waitFor({ state: 'visible', timeout: 6000 })
    await gate.click({ timeout: 4000 })
  } catch {}
  await page.waitForTimeout(settleMs)
  const frames = page.frames().length
  const text = (await Promise.all(page.frames().map((f) => f.evaluate(() => document.body?.innerText || '').catch(() => '')))).join(' ').replace(/\s+/g, ' ').slice(0, 70)
  const c = new Map()
  for (const u of hits) {
    const p = new URL(u).pathname.replace(/^\/api\/web-proxy\/[^/]+/, '/api/web-proxy/T').replace(/\/[0-9a-z]{5,}$/, '/:id')
    c.set(p, (c.get(p) ?? 0) + 1)
  }
  console.log(`\n=== ${label} — ${hits.length} Worker requests, ${frames} frames, failed ${failed.length}`)
  console.log('   text:', text || '(empty)')
  for (const [p, n] of [...c].sort((a, b) => b[1] - a[1]).slice(0, 10)) console.log('  ', n, p.slice(0, 90))
  await page.close()
  return hits.length
}

const cold = await measure('cold', 20000)
const warm = await measure('warm', 12000)
console.log('\nTOTAL cold', cold, '| warm', warm)
await browser.close()
