import { json } from '@/lib/http'

export const dynamic = 'force-dynamic'

const GONE = { ok: false, error: 'This page is out of date. Reload to keep playing.' }

export async function GET() {
  return json(GONE, 410)
}

export async function POST() {
  return json(GONE, 410)
}
