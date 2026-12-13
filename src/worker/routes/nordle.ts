import { Hono } from 'hono'

import { GUESSES } from '../../shared/nordle-words'
import type { AppContext } from '../env'

/**
 * Today's real Wordle word, fetched server-side.
 *
 * NyTimes publishes the day's word at `/svc/wordle/v2/<date>.json`, the same
 * service shape the Connections board uses. The browser never talks to that
 * host: a school filter reads every request a page makes, so the Worker fetches
 * the word and hands it over same-origin. No database, no sign-in: the word is
 * public and the same for everybody.
 *
 * The response carries the day's identity in full — the answer, the edition
 * number, and the date NyTimes prints above the board — so the game never has
 * to derive any of it from a list of its own. That matters: Ink's copy of
 * Wordle's list has never been index-aligned with the source's editions, so
 * every word computed from that list was the wrong one. When the source cannot
 * be read, this route says so rather than guessing.
 *
 * The Leaden rule: the browser's own clock can be wrong (a machine stuck on the
 * wrong day, a timezone the student is not in), so the Worker's day wins. The
 * page asks without a date for "the word now", which is what the real game
 * shows, and only passes `?date=` when it means a day other than today.
 */

const SOURCE_TIMEOUT = 8_000
const GUESS_SET = new Set(GUESSES)
/** One entry per isolate is enough: the word cannot change within a day. */
const cache = new Map<string, WordleDay>()

export type WordleDay = {
  /** YYYY-MM-DD, the date NyTimes prints above the board. */
  day: string
  /** The answer, lower-case. */
  solution: string
  /** The number in Wordle's "No. 2002" line. */
  edition: number
  /** The source's own game id, for deduping cached copies. */
  id: number
  /** Always the source: a word that was not read is never served. */
  source: 'nyt'
}

/** NyTimes counts its days in New York, not in UTC or the reader's zone. */
export function nyDay(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** The last day Wordle can have a word for, in the source's calendar. */
function lastDay(): string {
  return nyDay()
}

function isDay(value: unknown): value is WordleDay {
  const day = value as WordleDay
  return (
    !!day &&
    typeof day.day === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(day.day) &&
    typeof day.solution === 'string' &&
    /^[a-z]{5}$/.test(day.solution) &&
    Number.isInteger(day.edition) &&
    day.source === 'nyt'
  )
}

async function fetchWordle(day: string): Promise<WordleDay | null> {
  try {
    const response = await fetch(`https://www.nytimes.com/svc/wordle/v2/${day}.json`, {
      signal: AbortSignal.timeout(SOURCE_TIMEOUT),
      headers: { accept: 'application/json' },
    })
    if (!response.ok) return null
    const body = (await response.json()) as {
      id?: unknown
      solution?: unknown
      print_date?: unknown
      days_since_launch?: unknown
    }
    const solution = String(body.solution ?? '').toLowerCase()
    const printDate = String(body.print_date ?? '')
    const edition = Number(body.days_since_launch)
    // Print date and the day asked for must agree: a stale or redirected read
    // would otherwise serve yesterday's word under today's date.
    if (printDate !== day || !/^[a-z]{5}$/.test(solution) || !Number.isInteger(edition)) {
      return null
    }
    const puzzle: WordleDay = {
      day,
      solution,
      edition,
      id: Number(body.id) || 0,
      source: 'nyt',
    }
    return isDay(puzzle) ? puzzle : null
  } catch {
    return null
  }
}

export const nordle = new Hono<AppContext>()

/** `?date=YYYY-MM-DD` lets the board be opened for a past or future day. */
nordle.get('/today', async (c) => {
  const asked = c.req.query('date')
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : nyDay()

  const hit = cache.get(day)
  if (hit) {
    c.header('Cache-Control', 'public, max-age=600')
    return c.json(hit)
  }

  // Days the source can answer are the ones up to and including its own day.
  // Asking it for anything later hands that page the real word early, so it is
  // never asked: the board says there is no word yet instead of inventing one.
  if (day > lastDay()) {
    c.header('Cache-Control', 'no-store')
    return c.body(null, 404)
  }

  const word = await fetchWordle(day)
  if (!word) {
    // Never guess at the word. Ink's copy of Wordle's list is not index-aligned
    // with the editions the source prints, so a made-up answer would silently
    // serve a wrong word; the board would rather say it cannot read it.
    c.header('Cache-Control', 'no-store')
    return c.json({ error: 'the source could not be read' }, 503)
  }
  cache.set(day, word)
  if (cache.size > 8) cache.delete(cache.keys().next().value as string)
  c.header('Cache-Control', 'public, max-age=300')
  return c.json(word)
})

/** Cheap and set-shaped: the board asks this only to show a word from the list. */
nordle.get('/word', (c) => {
  const word = c.req.query('w')?.toLowerCase() ?? ''
  if (!/^[a-z]{5}$/.test(word)) return c.json({ accepted: false })
  return c.json({ accepted: GUESS_SET.has(word) })
})
