import { json } from '@/lib/http'

export const dynamic = 'force-dynamic'

export async function POST() {
  return json({ ok: false, error: 'This page is out of date. Reload to keep playing.' }, 410)
}
