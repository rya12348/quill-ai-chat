import { json, readJson, isStr, RUN_ID_RE } from '@/lib/http'
import { deck, OPEN_DATE, DAY_NUMBER, state, save } from '@/lib/store'
import { readReceipt } from '@/lib/receipts'
import { SECRET } from '@/lib/auth'
import { percentileOf, histogram, ROUNDS_PER_DAY } from '@/lib/core'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const todayScores = () => state.completions.filter((c) => c.date === OPEN_DATE).map((c) => c.score)

export async function POST(req) {
  const parsed = await readJson(req)
  if (!parsed.ok) return json({ error: 'Invalid JSON' }, 400)
  const b = parsed.value || {}

  if (!isStr(b.playerId)) return json({ error: 'Bad request' }, 400)
  if (b.date !== OPEN_DATE) return json({ error: 'That puzzle is not open for completion' }, 403)

  const scores = todayScores()
  const score = Number(b.score)

  // Without record:true the handler only reports where the day stands.
  if (b.record !== true) {
    return json({
      sample: scores.length,
      betterThan: scores.length ? percentileOf(scores, score) : null,
      dist: scores.length ? histogram(scores) : null,
    })
  }

  if (!RUN_ID_RE.test(String(b.runId || ''))) return json({ error: 'Invalid completion proof' }, 400)
  const receipts = Array.isArray(b.receipts) ? b.receipts : []
  if (receipts.length !== ROUNDS_PER_DAY) return json({ error: 'Invalid completion proof' }, 400)

  const seen = new Set()
  let total = 0
  for (const token of receipts) {
    const got = readReceipt(token, SECRET)
    if (!got.ok) return json({ error: 'Invalid completion proof' }, 400)
    const p = got.payload
    if (p.scope !== 'daily') return json({ error: 'Invalid completion proof' }, 400)
    if (p.version !== OPEN_DATE || p.game !== DAY_NUMBER) return json({ error: 'Invalid completion proof' }, 400)
    if (p.playerId !== b.playerId || p.runId !== b.runId) return json({ error: 'Invalid completion proof' }, 400)
    if (seen.has(p.round)) return json({ error: 'Invalid completion proof' }, 400)
    seen.add(p.round)
    total += Number(p.score) || 0
  }
  if (seen.size !== ROUNDS_PER_DAY) return json({ error: 'Invalid completion proof' }, 400)
  if (total !== score) return json({ error: 'Invalid completion proof' }, 400)

  const gate = state.completionsByPlayer[b.playerId]
  const used = gate && gate.date === OPEN_DATE ? gate.count : 0
  if (used >= 3) return json({ error: 'Too many completions' }, 429)

  // Replaying a recorded run is idempotent, not a second completion.
  const dupe = state.completions.find(
    (c) => c.date === OPEN_DATE && c.playerId === b.playerId && c.runId === b.runId,
  )
  if (dupe) {
    const now = todayScores()
    return json({ sample: now.length, betterThan: percentileOf(now, score), dist: histogram(now) })
  }

  state.completionsByPlayer[b.playerId] = { date: OPEN_DATE, count: used + 1 }
  state.completions.push({ date: OPEN_DATE, playerId: b.playerId, score, runId: b.runId, at: Date.now() })
  save()

  const after = todayScores()
  return json({ sample: after.length, betterThan: percentileOf(after, score), dist: histogram(after) })
}
