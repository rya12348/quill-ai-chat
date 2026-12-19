import { Hono } from 'hono'

import type { StrandsDay } from '../../shared/strands'
import type { AppContext } from '../env'
import { nyDay } from './nordle'

/**
 * Today's real Strands, fetched server-side.
 *
 * The Times publishes each day's puzzle at `/svc/strands/v2/<date>.json`, the
 * same kind of endpoint Wordle uses: the board letters, the theme words and
 * their coordinates, the spangram, the clue, and every word the day accepts.
 * The page asks Ink for it and the Worker fetches it, so the puzzle is the
 * real one and the browser never talks to the source itself.
 *
 * The day is decided here, in the source's own calendar, not by the reader's
 * clock. A day the source has not published yet is a 404, never a guess: the
 * board says there is no Strands for that day rather than serving yesterday's.
 */

const SOURCE_TIMEOUT = 8000

/** Seconds until the source's next puzzle day begins in New York. */
function secondsUntilNyMidnight(): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date())
  const pick = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0)
  const elapsed = (pick('hour') % 24) * 3600 + pick('minute') * 60 + pick('second')
  return Math.max(60, 24 * 3600 - elapsed)
}

/** A published puzzle never changes: 30 days for a past day, until midnight for today. */
function puzzleCacheHeader(day: string): string {
  const maxAge = day < nyDay() ? 30 * 24 * 3600 : secondsUntilNyMidnight()
  return `public, max-age=${maxAge}`
}

/** One entry per isolate is enough: a day's puzzle cannot change within a day. */
const cache = new Map<string, StrandsDay>()

type SourceBody = {
  status?: unknown
  id?: unknown
  printDate?: unknown
  themeWords?: unknown
  spangram?: unknown
  clue?: unknown
  startingBoard?: unknown
  solutions?: unknown
  themeCoords?: unknown
  spangramCoords?: unknown
}

function pairsOf(value: unknown): [number, number][] | null {
  if (!Array.isArray(value)) return null
  const pairs: [number, number][] = []
  for (const pair of value) {
    if (!Array.isArray(pair) || pair.length !== 2) return null
    const [a, b] = pair
    if (!Number.isInteger(a) || !Number.isInteger(b)) return null
    pairs.push([a as number, b as number])
  }
  return pairs
}

/** The source's JSON, checked field by field, or null when it is not a puzzle. */
function readPuzzle(body: SourceBody, day: string): StrandsDay | null {
  if (body.status !== 'OK') return null
  if (String(body.printDate ?? '') !== day) return null
  const id = Number(body.id)
  if (!Number.isInteger(id)) return null
  const clue = String(body.clue ?? '')
  const spangram = String(body.spangram ?? '').toUpperCase()
  if (!/^[A-Z]+$/.test(spangram)) return null
  if (!Array.isArray(body.themeWords)) return null
  const themeWords = body.themeWords.map((word) => String(word).toUpperCase())
  if (!themeWords.every((word) => /^[A-Z]+$/.test(word))) return null
  if (!Array.isArray(body.startingBoard) || body.startingBoard.length !== 8) return null
  const board = body.startingBoard.map((row) => String(row).toUpperCase())
  if (!board.every((row) => /^[A-Z]{6}$/.test(row))) return null
  if (!Array.isArray(body.solutions)) return null
  const solutions = body.solutions.map((word) => String(word).toUpperCase())
  if (!solutions.every((word) => /^[A-Z]+$/.test(word))) return null
  if (!body.themeCoords || typeof body.themeCoords !== 'object') return null
  const themeCoords: Record<string, [number, number][]> = {}
  for (const word of themeWords) {
    const pairs = pairsOf((body.themeCoords as Record<string, unknown>)[word])
    if (!pairs) return null
    themeCoords[word] = pairs
  }
  const spangramCoords = pairsOf(body.spangramCoords)
  if (!spangramCoords) return null
  return {
    day,
    id,
    clue,
    spangram,
    themeWords,
    board: board.flatMap((row) => [...row]),
    solutions,
    themeCoords,
    spangramCoords,
    source: 'nyt',
  }
}

async function fetchStrands(day: string): Promise<StrandsDay | null> {
  try {
    const response = await fetch(`https://www.nytimes.com/svc/strands/v2/${day}.json`, {
      signal: AbortSignal.timeout(SOURCE_TIMEOUT),
      headers: { accept: 'application/json' },
    })
    if (!response.ok) return null
    return readPuzzle((await response.json()) as SourceBody, day)
  } catch {
    return null
  }
}

/** The first day the source has a Strands for. */
const FIRST_DAY = '2024-03-04'

/** From this day on the source has published a puzzle every day. */
const STEADY_DAY = '2025-01-01'

/** Every number the source has published, as day + number, in date order. */
let index: { date: string; id: number }[] | null = null
let indexAt = 0

function addDays(day: string, count: number): string {
  const at = new Date(`${day}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + count)
  return at.toISOString().slice(0, 10)
}

/** The source's number for one day, or -1 when it has no puzzle then. */
async function idOf(day: string): Promise<number | null> {
  try {
    const response = await fetch(`https://www.nytimes.com/svc/strands/v2/${day}.json`, {
      signal: AbortSignal.timeout(SOURCE_TIMEOUT),
      headers: { accept: 'application/json' },
    })
    if (response.status === 404) return -1
    if (!response.ok) return null
    const body = (await response.json()) as { status?: unknown; id?: unknown }
    if (body.status !== 'OK') return null
    const id = Number(body.id)
    return Number.isInteger(id) ? id : null
  } catch {
    return null
  }
}

/**
 * The day a puzzle number belongs to. The source's numbers do not follow the
 * calendar, so they are read from the source one day at a time and sorted.
 */
async function resolveId(wanted: number): Promise<{ date: string } | null> {
  const now = nyDay()
  if (!index || Date.now() - indexAt > 3600_000) {
    const found: { date: string; id: number }[] = []
    // The first year is read in bigger batches: those are the slow days.
    for (let day = FIRST_DAY; day <= now && day < STEADY_DAY; day = addDays(day, 4)) {
      const days = [0, 1, 2, 3].map((step) => addDays(day, step)).filter((each) => each <= now)
      const ids = await Promise.all(days.map(idOf))
      days.forEach((each, at) => {
        const id = ids[at]
        if (id !== null && id > 0) found.push({ date: each, id })
      })
    }
    for (let day = STEADY_DAY > now ? now : STEADY_DAY; day <= now; day = addDays(day, 1)) {
      const id = await idOf(day)
      if (id !== null && id > 0) found.push({ date: day, id })
    }
    // A short list would make every past number look like it does not exist,
    // so a list that came back clipped is not kept: the next ask tries again.
    if (found.length >= 900) {
      found.sort((x, y) => x.id - y.id)
      index = found
      indexAt = Date.now()
    }
  }
  if (!index) return null
  const hit = index.find((entry) => entry.id === wanted)
  if (hit) return { date: hit.date }
  // Beyond the numbers already read, only an answer close to today is worth
  // asking for: anything else is a puzzle that does not exist.
  const first = index[0]
  const last = index[index.length - 1]
  if (wanted < first.id) return null
  if (wanted <= last.id || wanted > last.id + 14) return null
  let day = addDays(last.date, 1)
  for (let step = 0; step < 14; step += 1, day = addDays(day, 1)) {
    if (day > now) break
    const id = await idOf(day)
    if (id === null) return null
    if (id === wanted) return { date: day }
  }
  return null
}

export const strands = new Hono<AppContext>()

/**
 * `?date=YYYY-MM-DD` asks for a particular day, which is how unlimited play
 * reaches a past puzzle; `?id=1223` asks for a puzzle by the source's own
 * number, which is how the picker finds one without guessing a date.
 * Without either, the answer is the source's own today.
 */
strands.get('/today', async (c) => {
  const askedId = c.req.query('id')
  const askedDate = c.req.query('date')
  const byId = askedId && /^\d{1,5}$/.test(askedId) ? Number(askedId) : null
  if (byId === null && askedDate && !/^\d{4}-\d{2}-\d{2}$/.test(askedDate)) {
    c.header('Cache-Control', 'no-store')
    return c.body(null, 400)
  }

  // A puzzle number is not a date: the source numbers its puzzles its own way,
  // so the day is found by asking the source, and nothing is guessed here.
  if (byId !== null) {
    const dated = await resolveId(byId)
    if (!dated) {
      c.header('Cache-Control', 'no-store')
      return c.body(null, 404)
    }
    if (dated.date < FIRST_DAY || dated.date > nyDay()) {
      c.header('Cache-Control', 'no-store')
      return c.body(null, 404)
    }
    const puzzle = await fetchStrands(dated.date)
    if (!puzzle || puzzle.id !== byId) {
      c.header('Cache-Control', 'no-store')
      return c.json({ error: 'the source could not be read' }, 503)
    }
    cache.set(dated.date, puzzle)
    c.header('Cache-Control', puzzleCacheHeader(dated.date))
    return c.json(puzzle)
  }

  const day = askedDate || nyDay()

  if (day < FIRST_DAY || day > nyDay()) {
    c.header('Cache-Control', 'no-store')
    return c.body(null, 404)
  }

  const hit = cache.get(day)
  if (hit) {
    c.header('Cache-Control', puzzleCacheHeader(day))
    return c.json(hit)
  }

  const puzzle = await fetchStrands(day)
  if (!puzzle) {
    // Never invent a board: a made-up puzzle would be a different game.
    c.header('Cache-Control', 'no-store')
    return c.json({ error: 'the source could not be read' }, 503)
  }
  cache.set(day, puzzle)
  if (cache.size > 8) cache.delete(cache.keys().next().value as string)
  c.header('Cache-Control', puzzleCacheHeader(day))
  return c.json(puzzle)
})
