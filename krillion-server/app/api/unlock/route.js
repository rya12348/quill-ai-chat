import { unlock } from '@/lib/packs'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function POST(req) {
  return unlock(req, 'classic')
}
