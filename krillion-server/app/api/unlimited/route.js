import { json } from '@/lib/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  return json({ error: 'Not found' }, 404)
}

export async function POST() {
  return json({ error: 'Not found' }, 404)
}
