import { json } from '@/lib/http'
import { deck, OPEN_DATE } from '@/lib/store'
import { isValidDateString } from '@/lib/core'

export const dynamic = 'force-dynamic'

export async function GET(req) {
  const date = new URL(req.url).searchParams.get('date')
  if (!isValidDateString(date)) return json({ error: 'Bad date' }, 400)
  if (date !== OPEN_DATE) return json({ error: 'That answer sheet is not publicly available.' }, 403)
  return json(deck.reveal())
}
