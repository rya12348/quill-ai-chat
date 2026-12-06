import { TANGLES, type Tangle, type TangleWord } from '../data/tangles'

export type { Tangle, TangleWord }

const DAY = 86_400_000

/** 2026-12-06 is tangle #1. */
const EPOCH = Date.UTC(2026, 11, 6)

/** Days since the first tangle, by the reader's own calendar. */
export function dayIndex(now = new Date()): number {
  const midnight = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.max(0, Math.floor((midnight - EPOCH) / DAY))
}

export const dayNumber = (now = new Date()): number => dayIndex(now) + 1

export function dayKey(now = new Date()): string {
  const month = `${now.getMonth() + 1}`.padStart(2, '0')
  const day = `${now.getDate()}`.padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

/** Today's five words and the word their gold letters spell. */
export function tangleFor(index = dayIndex()): Tangle {
  const safe = Math.max(0, index)
  return TANGLES[safe % TANGLES.length] ?? { words: [], final: '' }
}

export function shareText(day: number, solved: number, total: number, final: boolean): string {
  const row = Array.from({ length: total }, (_, index) => (index < solved ? '🟨' : '⬛')).join('')
  return [`Tangle #${day}`, row, `${final ? '🟩' : '⬛'} last`].join('\n')
}
