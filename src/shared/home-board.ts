import { dayBefore } from './case-stats'
import { dayKey } from './daily'

/**
 * The home page's streak and leaderboard.
 *
 * A streak is the run of days this browser started a game on. It is kept on the
 * device, so the home page shows it at once and without a request. The Worker
 * keeps the same run per device so the leaderboard can show it beside a name.
 */

/** One row of "who played the most today", as the Worker sends it. */
export type HomePlayer = {
  name: string
  /** Games and apps started today. */
  plays: number
  /** Seconds spent in a game today. */
  seconds: number
  /** Days in a row this player opened something. */
  streak: number
}

/** "40s", "12m", "1h 20m": a time short enough for a leaderboard row. */
export function clockTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  if (total < 60) return `${total}s`
  const minutes = Math.round(total / 60)
  if (minutes < 60) return `${minutes}m`
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

const DAYS_KEY = 'ink:home:days'

/** A year is enough history for a streak, and it keeps the value short. */
const KEEP = 400

const DAY = /^\d{4}-\d{2}-\d{2}$/

/** The days this browser started a game, as YYYY-MM-DD, newest last. */
export function readDays(): string[] {
  try {
    const raw = localStorage.getItem(DAYS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is string => typeof entry === 'string' && DAY.test(entry))
  } catch {
    return []
  }
}

function writeDays(days: string[]): void {
  try {
    const sorted = [...new Set(days)].sort().slice(-KEEP)
    localStorage.setItem(DAYS_KEY, JSON.stringify(sorted))
  } catch {
    // Private mode: the streak lasts for this visit.
  }
}

/** Count back from today, or from yesterday when today has no start yet. */
function runOf(days: string[], today: string): number {
  const set = new Set(days)
  let cursor = set.has(today) ? today : dayBefore(today)
  let streak = 0
  while (set.has(cursor)) {
    streak += 1
    cursor = dayBefore(cursor)
  }
  return streak
}

/** Record a start today. Returns the new run of days. */
export function markPlayed(now = new Date()): number {
  const today = dayKey(now)
  const days = readDays()
  if (!days.includes(today)) writeDays([...days, today])
  return runOf(days.includes(today) ? days : [...days, today], today)
}

/** The streak on this device, and whether today is already part of it. */
export function homeStreak(now = new Date()): { streak: number; playedToday: boolean } {
  const today = dayKey(now)
  const days = readDays()
  return { streak: runOf(days, today), playedToday: days.includes(today) }
}
