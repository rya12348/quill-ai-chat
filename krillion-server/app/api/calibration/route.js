import { json } from '@/lib/http'

export const dynamic = 'force-dynamic'

const closed = () => ({
  accepting: false,
  closesAt: 1789559700000,
  serverNow: Date.now(),
  enabled: false,
})

export async function GET() {
  return json(closed(), 404)
}

export async function POST() {
  return json(closed(), 404)
}
