import { Hono } from 'hono'

import { CONECTIONS, type Conection } from '../../data/conections'
import { dayIndex } from '../../shared/daily'
import { requireDb } from '../db'
import type { AppContext } from '../env'

/**
 * Today's real Connections board, fetched server-side.
 *
 * The browser never talks to the source: a school filter reads every request a
 * page makes, so the Worker fetches the daily puzzle once and hands it over
 * same-origin, the way the proxy carries sites. One fetch per isolate per day
 * — the module cache holds it — and a failed fetch falls back to Ink's own
 * bank rather than an empty board.
 */
const NYT_TIMEOUT = 8_000
let cached: { day: string; puzzle: Conection; source: 'nyt' | 'bank' } | undefined

/** The source's own calendar day, which rolls over in New York, not in UTC. */
function nytDay(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function isPuzzle(value: unknown): value is Conection {
  if (!value || typeof value !== 'object') return false
  const groups = (value as Conection).groups
  return (
    Array.isArray(groups) &&
    groups.length === 4 &&
    groups.every(
      (group) =>
        group &&
        typeof group.title === 'string' &&
        Array.isArray(group.words) &&
        group.words.length === 4 &&
        group.words.every((word) => typeof word === 'string' && word.length > 0),
    )
  )
}

async function fetchNyt(day: string): Promise<Conection | null> {
  try {
    const response = await fetch(`https://www.nytimes.com/svc/connections/v2/${day}.json`, {
      signal: AbortSignal.timeout(NYT_TIMEOUT),
    })
    if (!response.ok) return null
    const body = (await response.json()) as {
      status?: string
      categories?: { title?: unknown; cards?: { content?: unknown }[] }[]
    }
    if (body.status !== 'OK' || !Array.isArray(body.categories)) return null
    const groups = body.categories.map((category) => ({
      title: String(category.title ?? ''),
      words: (category.cards ?? []).map((card) => String(card.content ?? '').toUpperCase()),
    }))
    // Validated after the cast: isPuzzle checks every field before this
    // object is served or cached.
    const puzzle = { groups } as unknown as Conection
    return isPuzzle(puzzle) ? puzzle : null
  } catch {
    return null
  }
}

/** Ink's own board, for the day the source cannot be reached. */
function bankPuzzle(): Conection {
  return CONECTIONS[Math.max(0, dayIndex()) % CONECTIONS.length]
}

export const conections = new Hono<AppContext>()

conections.use('*', requireDb)

conections.get('/today', async (c) => {
  const day = nytDay()
  if (cached?.day === day) {
    c.header('Cache-Control', 'public, max-age=600')
    return c.json({ source: cached.source, puzzle: cached.puzzle })
  }

  const fetched = await fetchNyt(day)
  const answer = fetched
    ? { day, puzzle: fetched, source: 'nyt' as const }
    : { day, puzzle: bankPuzzle(), source: 'bank' as const }
  cached = answer

  // Five minutes: the board is the same for everyone all day, and a stale
  // read costs nothing — the day's puzzle cannot change once it is up.
  c.header('Cache-Control', 'public, max-age=300')
  return c.json({ source: answer.source, puzzle: answer.puzzle })
})
