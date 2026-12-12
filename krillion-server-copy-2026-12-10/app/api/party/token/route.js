import { json } from '@/lib/http'
import { createHash } from 'node:crypto'
import { hmac } from '@/lib/auth'
import { RECEIPT_TTL_MS } from '@/lib/receipts'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const GONE_MSG = 'Complete the verification to join Puffer Party.'

async function partyToken(req) {
  const guest = String(req.headers.get('x-party-guest') || '')
  const guestId = createHash('sha256')
    .update('local:' + new Date().toISOString().slice(0, 10))
    .digest('hex')

  // Stand-in for Turnstile: the header is the solved challenge.
  if (!guest) {
    return json(
      { code: 'party-verification', siteKey: 'local-dev-site-key', guestId, error: GONE_MSG },
      403,
    )
  }

  const body = Buffer.from(
    JSON.stringify({ kind: 'party', guest, guestId, issuedAt: Date.now() }),
  ).toString('base64url')
  return json({ token: body + '.' + hmac(body), guestId, expiresAt: Date.now() + RECEIPT_TTL_MS })
}

export async function GET(req) {
  return partyToken(req)
}

export async function POST(req) {
  return partyToken(req)
}
