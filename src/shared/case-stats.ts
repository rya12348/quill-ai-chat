import { dayKey } from './daily'

/**
 * Everything the stats panel needs is already on the device: each finished day
 * leaves a record under `ink-case:YYYY-MM-DD`. Reading the history back lets a
 * player see a streak, a win rate and a best time without an account.
 */

export type DayRecord = {
  status: 'solved' | 'failed'
  attempts: boolean[]
  hints: number
  seconds?: number
}

export type CaseStats = {
  played: number
  wins: number
  winRate: number
  streak: number
  maxStreak: number
  perfect: number
  /** Solved runs by number of accusations used: 1, 2, 3. */
  distribution: [number, number, number]
  bestTime: number | null
}

const KEY = 'ink-case:'
const DAY = /^\d{4}-\d{2}-\d{2}$/

export function dayBefore(key: string, step = -1): string {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(year, (month ?? 1) - 1, day ?? 1)
  date.setDate(date.getDate() + step)
  return dayKey(date)
}

/** Finished days only: an untouched sheet is not a played case. */
export function readHistory(): Record<string, DayRecord> {
  const out: Record<string, DayRecord> = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (!key || !key.startsWith(KEY)) continue
      const date = key.slice(KEY.length)
      if (!DAY.test(date)) continue
      const raw = localStorage.getItem(key)
      if (!raw) continue
      const parsed = JSON.parse(raw) as {
        status?: string
        attempts?: unknown
        hints?: unknown
        seconds?: unknown
      }
      if (parsed.status !== 'solved' && parsed.status !== 'failed') continue
      out[date] = {
        status: parsed.status,
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts.filter((v) => typeof v === 'boolean') : [],
        hints: typeof parsed.hints === 'number' ? parsed.hints : 0,
        seconds: typeof parsed.seconds === 'number' ? parsed.seconds : undefined,
      }
    }
  } catch {
    // Private mode: no history, no crash.
  }
  return out
}

/**
 * Today counts if it is solved; if today is still open the run is measured from
 * yesterday, so a player who has not played yet has not lost anything. One
 * missed day inside a run is forgiven: a streak should be something you are
 * proud of, not a hostage.
 */
export function currentStreak(history: Record<string, DayRecord>, today = dayKey()): number {
  if (history[today]?.status === 'failed') return 0
  let cursor = history[today] ? today : dayBefore(today)
  let grace = 1
  let run = 0
  for (let i = 0; i < 500; i++) {
    const record = history[cursor]
    if (record?.status === 'solved') {
      run += 1
      cursor = dayBefore(cursor)
      continue
    }
    if (!record && grace > 0 && run > 0) {
      grace -= 1
      cursor = dayBefore(cursor)
      continue
    }
    break
  }
  return run
}

export function longestStreak(history: Record<string, DayRecord>): number {
  let best = 0
  for (const key of Object.keys(history)) {
    if (history[key].status !== 'solved') continue
    if (history[dayBefore(key)]?.status === 'solved') continue
    let run = 0
    let cursor = key
    while (history[cursor]?.status === 'solved') {
      run += 1
      cursor = dayBefore(cursor, 1)
    }
    best = Math.max(best, run)
  }
  return best
}

export function statsFrom(history: Record<string, DayRecord>, today = dayKey()): CaseStats {
  const records = Object.values(history)
  const solved = records.filter((record) => record.status === 'solved')
  const distribution: [number, number, number] = [0, 0, 0]
  let perfect = 0
  let bestTime: number | null = null
  for (const record of solved) {
    const used = Math.min(3, Math.max(1, record.attempts.length || 1))
    distribution[used - 1] += 1
    if (used === 1 && record.hints === 0) perfect += 1
    if (typeof record.seconds === 'number' && record.seconds > 0) {
      bestTime = bestTime === null ? record.seconds : Math.min(bestTime, record.seconds)
    }
  }
  return {
    played: records.length,
    wins: solved.length,
    winRate: records.length ? Math.round((solved.length / records.length) * 100) : 0,
    streak: currentStreak(history, today),
    maxStreak: longestStreak(history),
    perfect,
    distribution,
    bestTime,
  }
}

export function clock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds))
  const minutes = Math.floor(safe / 60)
  const rest = safe % 60
  return `${minutes}:${String(rest).padStart(2, '0')}`
}
