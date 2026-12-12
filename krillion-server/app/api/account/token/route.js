import { json, readJson, isStr } from '@/lib/http'
import { randomBytes } from 'node:crypto'
import { hmac } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

// Local stand-in for Firebase sign-in: a signed identity the other routes trust.
export async function POST(req) {
  const parsed = await readJson(req)
  if (!parsed.ok) return json({ error: 'Invalid JSON' }, 400)
  const b = parsed.value || {}
  const owner = isStr(b.id || b.owner, 120) ? b.id || b.owner : 'local-' + randomBytes(4).toString('hex')
  const body = Buffer.from(JSON.stringify({ kind: 'identity', owner, issuedAt: Date.now() })).toString('base64url')
  return json({ token: body + '.' + hmac(body), owner })
}
