import { json } from '@/lib/http'
import { state } from '@/lib/store'
import { ownerFromAuth } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET(req) {
  const owner = ownerFromAuth(req)
  if (!owner) return json({ error: 'Sign in with Google.' }, 401)
  return json({ packs: state.purchases[owner] || {} })
}
