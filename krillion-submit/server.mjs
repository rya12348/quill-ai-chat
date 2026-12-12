// krillion-submit — the engine behind POST /api/submit, on its own localhost.
//
// One endpoint does the work. Everything else here is the engine looking at
// itself: the tier table, the counters, the receipt verifier.
//
//   POST /api/submit           grade one answer, mint one receipt
//   POST /api/submit/verify    check a receipt the engine issued
//   GET  /api/tiers            the six tiers, the score bands
//   GET  /api/stats            counters since boot
//   GET  /api/health           deck size, date, uptime
//   GET  /                     this page
//
// Port 8792. No dependencies. The deck in ./data is the captured answer sheet
// from the live deployment (383,479 accepted answers), so grading is the real
// one, not a stand-in.

import http from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadDeck } from './lib/bank.mjs'
import { TIERS, TIER_IDS, SCORE_BANDS, dayNumberFor, nextResetISO } from './lib/core.mjs'
import { mintReceipt, readReceipt, receiptRoundFor } from './lib/receipts.mjs'

const ROOT = dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 8792)
const SECRET = process.env.KRILLION_SECRET || 'krillion-local-dev-secret'
const RUN_ID_RE = /^[A-Za-z0-9_-]{16,128}$/
const isStr = (v, max = 128) => typeof v === 'string' && v.length > 0 && v.length <= max

const startedAt = Date.now()
const deck = loadDeck(join(ROOT, 'data'))

const OPEN_DATE = deck.date
const DAY_NUMBER = dayNumberFor(OPEN_DATE)
const RESET_AT = nextResetISO(OPEN_DATE)
const ANSWER_COUNT = deck.prompts().reduce((n, p) => n + p.answers.length, 0)

const stats = {
  requests: 0,
  accepted: 0,
  rejected: 0,
  errors: 0,
  byTier: Object.fromEntries(TIER_IDS.map((t) => [t, 0])),
  last: [],
}

function record(outcome, detail) {
  stats.requests += 1
  if (outcome === 'accepted') stats.accepted += 1
  else if (outcome === 'rejected') stats.rejected += 1
  else stats.errors += 1
  if (detail) {
    stats.last.unshift({ at: new Date().toISOString(), ...detail })
    stats.last.length = Math.min(stats.last.length, 12)
  }
}

const json = (res, status, body) => {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
  })
  res.end(JSON.stringify(body))
}

const readBody = async (req) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw) return { ok: true, value: {} }
  try { return { ok: true, value: JSON.parse(raw) } } catch { return { ok: false } }
}

/* --------------------------------------------------------------- the engine */

function submit(body, opts) {
  if (!isStr(body.playerId)) return { status: 400, body: { error: 'Bad request' }, outcome: 'error' }
  if (!RUN_ID_RE.test(String(body.runId || ''))) return { status: 400, body: { error: 'Bad request' }, outcome: 'error' }
  if (body.date !== OPEN_DATE) return { status: 403, body: { error: 'That puzzle is not open for play' }, outcome: 'error' }

  const prompt = deck.prompt(body.promptId)
  if (!prompt) return { status: 404, body: { error: 'Unknown puzzle' }, outcome: 'error' }
  if (typeof body.answer !== 'string') return { status: 400, body: { error: 'Bad request' }, outcome: 'error' }

  const started = process.hrtime.bigint()
  const hit = deck.resolve(body.promptId, body.answer)
  const accepted = !!hit.accepted
  const score = accepted ? Number(hit.score) || 0 : 0

  const receipt = mintReceipt(
    {
      scope: 'daily',
      game: DAY_NUMBER,
      version: OPEN_DATE,
      round: receiptRoundFor(body.promptId),
      playerId: body.playerId,
      runId: body.runId,
      score,
    },
    SECRET,
  )

  const trace = opts && opts.trace
    ? {
        promptId: body.promptId,
        answer: body.answer,
        matched: hit.answer || null,
        via: hit.via || null,
        tier: hit.tier || null,
        score,
        round: receiptRoundFor(body.promptId),
        micros: Number(process.hrtime.bigint() - started) / 1000,
      }
    : undefined

  if (!accepted) {
    const body_out = { accepted: false, receipt }
    if (trace) body_out.trace = trace
    return {
      status: 200,
      outcome: 'rejected',
      body: body_out,
      detail: { promptId: body.promptId, answer: String(body.answer).slice(0, 40), tier: null, score: 0 },
    }
  }

  const out = { accepted: true, answer: hit.answer, tier: hit.tier, score }
  if (hit.quip) out.quip = hit.quip
  out.receipt = receipt
  if (trace) out.trace = trace

  return {
    status: 200,
    outcome: 'accepted',
    body: out,
    detail: { promptId: body.promptId, answer: hit.answer.slice(0, 40), tier: hit.tier, score },
  }
}

/* ------------------------------------------------------------------ the page */

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

function page() {
  const uptime = Math.round((Date.now() - startedAt) / 1000)
  const tierRows = TIER_IDS.map((id) => {
    const t = TIERS[id]
    return '<tr><td class="tier-' + id + '">' + esc(t.name) + '</td><td class="num">' + t.score
      + '</td><td class="num">' + (stats.byTier[id] || 0) + '</td><td class="dim">' + esc(t.blurb) + '</td></tr>'
  }).join('')

  const recent = stats.last.length
    ? stats.last.map((r) => '<tr><td class="dim">' + r.at.slice(11, 19) + '</td><td>' + esc(r.promptId)
      + '</td><td>' + esc(r.answer) + '</td><td>' + (r.tier
        ? '<span class="tier-' + r.tier + '">' + esc(TIERS[r.tier].name) + '</span>'
        : '<span class="dim">miss</span>')
      + '</td><td class="num">' + r.score + '</td></tr>').join('')
    : '<tr><td colspan="5" class="dim">No submissions yet.</td></tr>'

  const L = []
  L.push('<!doctype html>')
  L.push('<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">')
  L.push('<title>krillion · the submit engine</title>')
  L.push('<style>')
  L.push(':root{--bg:#040c16;--fg:#dbeaf6;--dim:#7c9bb5;--line:#12324c;--gold:#ffd166}')
  L.push('*{box-sizing:border-box}')
  L.push('body{margin:0;background:var(--bg);color:var(--fg);font:13px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;padding:26px 22px 60px}')
  L.push('.wrap{max-width:1080px;margin:0 auto}')
  L.push('.kicker{font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:var(--dim)}')
  L.push('h1{font-size:26px;margin:4px 0 6px;letter-spacing:-.02em}')
  L.push('.lede{color:var(--dim);margin:0 0 22px}')
  L.push('.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:22px}')
  L.push('.card{border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:#06121f}')
  L.push('.card .k{font-size:9px;letter-spacing:.16em;color:var(--dim);text-transform:uppercase}')
  L.push('.card b{display:block;font-size:20px;margin-top:2px}')
  L.push('h2{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:var(--dim);margin:26px 0 8px;font-weight:600}')
  L.push('table{width:100%;border-collapse:collapse;border:1px solid var(--line);border-radius:10px;overflow:hidden}')
  L.push('th,td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--line);font-size:12px}')
  L.push('th{color:var(--dim);font-weight:500;font-size:10px;letter-spacing:.12em;text-transform:uppercase}')
  L.push('tr:last-child td{border-bottom:0}')
  L.push('.num{text-align:right;font-variant-numeric:tabular-nums}')
  L.push('.dim{color:var(--dim)}')
  L.push('.tier-plankton{color:#9fd8ef}.tier-tooclever{color:#c9a6ff}.tier-schooler{color:#7fd4ff}')
  L.push('.tier-rare{color:#8fe3a1}.tier-deepcut{color:#ffb86b}.tier-krillion{color:var(--gold);font-weight:700}')
  L.push('pre{background:#06121f;border:1px solid var(--line);border-radius:10px;padding:12px 14px;overflow:auto;font-size:12px;margin:0}')
  L.push('code{color:#8fe3ff}')
  L.push('footer{margin-top:26px;color:var(--dim);font-size:11.5px}')
  L.push('@media(max-width:760px){.grid{grid-template-columns:repeat(2,minmax(0,1fr))}}')
  L.push('</style></head><body><div class="wrap">')
  L.push('<div class="kicker">krillion.io · server source</div>')
  L.push('<h1>the engine behind /api/submit</h1>')
  L.push('<p class="lede">Grades one answer against the real answer sheet, then mints the completion receipt. Running on 127.0.0.1:' + PORT + '.</p>')
  L.push('<div class="grid">')
  L.push('<div class="card"><span class="k">requests</span><b>' + stats.requests + '</b></div>')
  L.push('<div class="card"><span class="k">accepted</span><b>' + stats.accepted + '</b></div>')
  L.push('<div class="card"><span class="k">missed</span><b>' + stats.rejected + '</b></div>')
  L.push('<div class="card"><span class="k">uptime</span><b>' + uptime + 's</b></div>')
  L.push('</div>')
  L.push('<h2>The deck it grades against</h2>')
  L.push('<table>')
  L.push('<tr><td>open day</td><td class="num">' + OPEN_DATE + ' · dive #' + DAY_NUMBER + '</td></tr>')
  L.push('<tr><td>resets</td><td class="num">' + RESET_AT + '</td></tr>')
  L.push('<tr><td>prompts</td><td class="num">' + deck.prompts().length + '</td></tr>')
  L.push('<tr><td>accepted answers</td><td class="num">' + ANSWER_COUNT.toLocaleString() + '</td></tr>')
  L.push('</table>')
  L.push('<h2>Tiers</h2>')
  L.push('<table><tr><th>tier</th><th class="num">score</th><th class="num">served</th><th>verdict</th></tr>' + tierRows + '</table>')
  L.push('<h2>Recent submissions</h2>')
  L.push('<table><tr><th>time</th><th>prompt</th><th>answer</th><th>tier</th><th class="num">score</th></tr>' + recent + '</table>')
  L.push('<h2>Call it</h2>')
  L.push('<pre>curl -s -X POST http://127.0.0.1:' + PORT + '/api/submit \\')
  L.push("  -H 'content-type: application/json' \\")
  L.push('  -d \'{"playerId":"local","runId":"run_0123456789abcdef","date":"' + OPEN_DATE + '",')
  L.push('       "promptId":"p1","answer":"Eton wall game"}\'</pre>')
  L.push('<h2>Endpoints</h2>')
  L.push('<table>')
  L.push('<tr><td><code>POST /api/submit</code></td><td class="dim">grade one answer, mint one receipt</td></tr>')
  L.push('<tr><td><code>POST /api/submit/verify</code></td><td class="dim">check a receipt the engine issued</td></tr>')
  L.push('<tr><td><code>GET /api/tiers</code></td><td class="dim">the tier table and the score bands</td></tr>')
  L.push('<tr><td><code>GET /api/stats</code></td><td class="dim">counters since boot</td></tr>')
  L.push('<tr><td><code>GET /api/health</code></td><td class="dim">deck, date, uptime</td></tr>')
  L.push('</table>')
  L.push('<footer>Add <code>?trace=1</code> to a submission to get the decision path back.</footer>')
  L.push('</div></body></html>')
  return L.join('\n')
}

/* ------------------------------------------------------------------ server */

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const path = url.pathname

  if (path === '/api/submit' && req.method === 'POST') {
    const parsed = await readBody(req)
    if (!parsed.ok) {
      record('error')
      return json(res, 400, { error: 'Invalid JSON' })
    }
    const result = submit(parsed.value || {}, { trace: url.searchParams.get('trace') === '1' })
    record(result.outcome, result.detail)
    if (result.outcome === 'accepted' && result.body.tier) stats.byTier[result.body.tier] += 1
    return json(res, result.status, result.body)
  }

  if (path === '/api/submit/verify' && req.method === 'POST') {
    const parsed = await readBody(req)
    if (!parsed.ok) return json(res, 400, { error: 'Invalid JSON' })
    const check = readReceipt(parsed.value && parsed.value.receipt, SECRET)
    return json(res, check.ok ? 200 : 400, check)
  }

  if (path === '/api/tiers') {
    return json(res, 200, {
      tiers: TIER_IDS.map((id) => ({ id, score: TIERS[id].score, name: TIERS[id].name, blurb: TIERS[id].blurb })),
      scoreBands: SCORE_BANDS,
      roundsPerDay: 7,
      maxDayScore: 700,
    })
  }

  if (path === '/api/stats') {
    return json(res, 200, { ...stats, uptimeSeconds: Math.round((Date.now() - startedAt) / 1000) })
  }

  if (path === '/api/health') {
    return json(res, 200, {
      ok: true,
      date: OPEN_DATE,
      dayNumber: DAY_NUMBER,
      resetsAt: RESET_AT,
      prompts: deck.prompts().length,
      answers: ANSWER_COUNT,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    })
  }

  if (path === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
    return res.end(page())
  }

  json(res, 404, { error: 'Not found' })
})

server.listen(PORT, '127.0.0.1', () => {
  console.log('krillion submit engine  http://127.0.0.1:' + PORT)
  console.log('deck ' + OPEN_DATE + ' · ' + deck.prompts().length + ' prompts · dive #' + DAY_NUMBER)
})
