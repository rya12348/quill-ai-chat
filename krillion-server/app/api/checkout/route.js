import { json, readJson, isStr } from '@/lib/http'
import { randomBytes } from 'node:crypto'
import { state, save } from '@/lib/store'
import { ownerFromAuth } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// Local stand-in for the Stripe session the live site creates elsewhere.
export async function POST(req) {
  const parsed = await readJson(req)
  if (!parsed.ok) return json({ error: 'Invalid JSON' }, 400)
  const b = parsed.value || {}
  const pack = isStr(b.pack) ? b.pack : 'classic'
  const sessionId = 'cs_local_' + randomBytes(9).toString('hex')
  state.sessions[sessionId] = { pack, owner: ownerFromAuth(req) || b.owner || null, at: Date.now() }
  save()
  return json({ sessionId, pack })
}
