import { json, readJson, isStr } from '@/lib/http'

export const dynamic = 'force-dynamic'

export async function POST(req) {
  const parsed = await readJson(req)
  if (!parsed.ok) return json({ error: 'Invalid JSON' }, 400)
  const b = parsed.value || {}
  if (!isStr(b.id) || !isStr(b.playerId) || !isStr(b.choice)) return json({ error: 'Bad request' }, 400)
  return json({ error: 'No open poll' }, 404)
}
