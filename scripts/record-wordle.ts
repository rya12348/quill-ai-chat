/**
 * Records what the real Wordle actually answered, one row per day.
 *
 * Nordle shows the same word as Wordle because it fetches the same endpoint;
 * this table is what lets it keep doing that after the fact. Run nightly, it
 * reads the day's real word and stores it, so the archive is a record of the
 * source rather than an inference from a list. Nothing here is guessed: a day
 * the source will not answer is left missing.
 *
 *   tsx scripts/record-wordle.ts            # from the last recorded day to today
 *   tsx scripts/record-wordle.ts --backfill 400
 */
import { appendFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import { nyDay } from '../src/worker/routes/nordle'

const out = join(process.cwd(), 'data', 'wordle-days.jsonl')
const endpoint = 'https://www.nytimes.com/svc/wordle/v2'

const args = process.argv.slice(2)
const backfillAt = args.indexOf('--backfill')
const backfill = backfillAt >= 0 ? Number(args[backfillAt + 1]) || 0 : 0

/** Days already recorded, so a rerun only reads what is new. */
const recorded = new Map<string, string>()
if (existsSync(out)) {
  for (const line of readFileSync(out, 'utf8').split('\n')) {
    if (!line.trim()) continue
    try {
      const row = JSON.parse(line) as { day: string; solution: string }
      recorded.set(row.day, row.solution)
    } catch {
      // A half-written last line is re-read below.
    }
  }
}

const today = nyDay()
const days = []
if (backfill > 0) {
  for (let i = backfill - 1; i >= 0; i -= 1) {
    const d = new Date(Date.now() - i * 86_400_000)
    days.push(nyDay(d))
  }
} else {
  // Everything between the newest recorded day and today, inclusive.
  const newest = [...recorded.keys()].sort().at(-1)
  const from = newest ? Date.parse(newest + 'T17:00:00Z') : Date.now()
  for (let t = from; t <= Date.now() + 86_400_000; t += 86_400_000) {
    const day = nyDay(new Date(t))
    if (day <= today) days.push(day)
  }
}

mkdirSync(join(process.cwd(), 'data'), { recursive: true })
let added = 0
const missed = []
for (const day of [...new Set(days)]) {
  if (recorded.has(day)) continue
  try {
    const response = await fetch(`${endpoint}/${day}.json`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    })
    const body = response.ok ? await response.json() : null
    const solution = String(body?.solution ?? '').toLowerCase()
    if (!/^[a-z]{5}$/.test(solution) || body?.print_date !== day) {
      missed.push(day)
      continue
    }
    const row = {
      day,
      solution,
      edition: Number(body.days_since_launch),
      id: Number(body.id) || 0,
      readAt: new Date().toISOString(),
    }
    appendFileSync(out, JSON.stringify(row) + '\n')
    recorded.set(day, solution)
    added += 1
  } catch {
    missed.push(day)
  }
}

console.log(`recorded ${added} day(s); ${recorded.size} in ${out}`)
if (missed.length) console.log('not answered by the source:', missed.join(' '))
