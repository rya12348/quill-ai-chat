import { json, readJson, isStr } from '@/lib/http'

export const dynamic = 'force-dynamic'

export async function POST(req) {
  const parsed = await readJson(req)
  if (!parsed.ok) return json({ error: 'Invalid JSON' }, 400)
  const b = parsed.value || {}
  const text = b.text ?? b.message
  if (!isStr(b.playerId) || typeof text !== 'string' || text.trim().length < 2) {
    return json({ error: 'Bad request' }, 400)
  }
  return json({ ok: true })
}
