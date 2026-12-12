import { createHmac } from 'node:crypto'

export const SECRET = process.env.KRILLION_SECRET || 'krillion-local-dev-secret'
export const hmac = (data) => createHmac('sha256', SECRET).update(data).digest('base64url')

/** Stand-in for Firebase: a signed identity token, same shape of check. */
export function ownerFromAuth(req) {
  const auth = String(req.headers.get('authorization') || '')
  const m = /^Bearer (.+)$/.exec(auth)
  if (!m) return null
  const token = m[1]
  const cut = token.lastIndexOf('.')
  if (cut <= 0) return null
  const body = token.slice(0, cut)
  if (hmac(body) !== token.slice(cut + 1)) return null
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
    if (!payload || payload.kind !== 'identity' || typeof payload.owner !== 'string') return null
    if (Date.now() - Number(payload.issuedAt) > 1000 * 60 * 60 * 24 * 30) return null
    return payload.owner
  } catch {
    return null
  }
}

export function packToken(pack, owner) {
  const body = Buffer.from(JSON.stringify({ v: 1, pack, owner, issuedAt: Date.now() })).toString('base64url')
  return 'cs_' + body + '.' + hmac('pack:' + body)
}
