import { json, readJson, isStr, RUN_ID_RE } from '@/lib/http'
import { deck, OPEN_DATE, DAY_NUMBER } from '@/lib/store'
import { mintReceipt, receiptRoundFor } from '@/lib/receipts'
import { SECRET } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(req) {
  const parsed = await readJson(req)
  if (!parsed.ok) return json({ error: 'Invalid JSON' }, 400)
  const b = parsed.value || {}

  if (!isStr(b.playerId)) return json({ error: 'Bad request' }, 400)
  if (!RUN_ID_RE.test(String(b.runId || ''))) return json({ error: 'Bad request' }, 400)
  if (b.date !== OPEN_DATE) return json({ error: 'That puzzle is not open for play' }, 403)

  const prompt = deck.prompt(b.promptId)
  if (!prompt) return json({ error: 'Unknown puzzle' }, 404)
  if (typeof b.answer !== 'string') return json({ error: 'Bad request' }, 400)

  const hit = deck.resolve(b.promptId, b.answer)
  const accepted = !!hit.accepted
  const score = accepted ? Number(hit.score) || 0 : 0

  const receipt = mintReceipt(
    {
      scope: 'daily',
      game: DAY_NUMBER,
      version: OPEN_DATE,
      round: receiptRoundFor(b.promptId),
      playerId: b.playerId,
      runId: b.runId,
      score,
    },
    SECRET,
  )

  if (!accepted) return json({ accepted: false, receipt })

  const out = { accepted: true, answer: hit.answer, tier: hit.tier, score }
  if (hit.quip) out.quip = hit.quip
  out.receipt = receipt
  return json(out)
}
