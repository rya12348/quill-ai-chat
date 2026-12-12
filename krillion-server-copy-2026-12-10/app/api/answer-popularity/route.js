import { json } from '@/lib/http'
import { deck, OPEN_DATE } from '@/lib/store'
import { isValidDateString } from '@/lib/core'

export const dynamic = 'force-dynamic'

export async function GET(req) {
  const date = new URL(req.url).searchParams.get('date')
  if (!isValidDateString(date)) return json({ error: 'Bad date' }, 400)
  if (date !== OPEN_DATE) return json({ error: 'Popularity is not available for this day' }, 403)
  const sheet = deck.popularitySheet()
  if (!sheet) return json({ error: 'Popularity unavailable' }, 503)
  return json(sheet)
}
