import { json, readJson, isStr } from '@/lib/http'
import { state } from '@/lib/store'
import { ownerFromAuth } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(req) {
  const parsed = await readJson(req)
  if (!parsed.ok) return json({ error: 'Invalid JSON' }, 400)
  const b = parsed.value || {}

  const auth = String(req.headers.get('authorization') || '')
  const raw = isStr(b.idToken, 4000) ? b.idToken : (/^Bearer (.+)$/.exec(auth)?.[1] ?? null)
  if (!raw) return json({ error: 'Bad request' }, 400)

  const owner = ownerFromAuth(new Request('http://local', { headers: { authorization: 'Bearer ' + raw } }))
  if (!owner) return json({ error: 'Identity check failed' }, 401)

  const packs = state.purchases[owner] || {}
  if (!Object.keys(packs).length) return json({ error: 'No purchases found' }, 404)
  return json({ token: packs.classic || null, packs })
}
