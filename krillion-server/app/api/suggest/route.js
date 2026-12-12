import { json, readJson, isStr } from '@/lib/http'
import { state, save } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function POST(req) {
  const parsed = await readJson(req)
  if (!parsed.ok) return json({ error: 'Invalid JSON' }, 400)
  const b = parsed.value || {}
  if (!isStr(b.playerId) || typeof b.text !== 'string') return json({ error: 'Bad request' }, 400)
  const text = b.text.trim()
  if (text.length < 3 || text.length > 500) return json({ error: 'Bad request' }, 400)

  const today = new Date().toISOString().slice(0, 10)
  const mine = state.suggestions.filter((s) => s.playerId === b.playerId && s.day === today)
  if (mine.length >= 5) return json({ ok: false, reason: 'throttled' })

  state.suggestions.push({ playerId: b.playerId, text, day: today, at: Date.now() })
  save()
  return json({ ok: true })
}
