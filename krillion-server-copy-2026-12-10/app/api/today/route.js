import { json } from '@/lib/http'
import { deck, DAY_NUMBER, RESETS_AT } from '@/lib/store'

export const dynamic = 'force-dynamic'

export async function GET() {
  return json({
    date: deck.date,
    dayNumber: DAY_NUMBER,
    resetsAt: RESETS_AT,
    prompts: deck.prompts().map((p) => ({ id: p.id, text: p.text })),
  })
}
