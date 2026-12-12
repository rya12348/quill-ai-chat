import { json } from '@/lib/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  return json({ announcement: null, expiresAt: new Date(Date.now() + 86400000).toISOString() })
}
