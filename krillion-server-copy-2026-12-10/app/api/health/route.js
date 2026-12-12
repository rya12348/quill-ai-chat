import { json } from '@/lib/http'
import { deck, DAY_NUMBER, state } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function GET() {
  return json({
    ok: true,
    date: deck.date,
    dayNumber: DAY_NUMBER,
    receipts: state.completions.length,
    answers: deck.prompts().reduce((n, p) => n + p.answers.length, 0),
    rounds: deck.prompts().length,
  })
}
