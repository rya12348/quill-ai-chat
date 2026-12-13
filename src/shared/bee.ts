import { BEE } from '../data/bee'
import { dayIndex } from './daily'

export type { BeeBoard } from '../data/bee'
export { dayIndex, dayKey, dayNumber } from './daily'

/** Today's seven letters; the first is the center every word must hold. */
export function beeFor(index = dayIndex()): { center: string; letters: string[] } {
  const board = BEE[Math.max(0, index) % BEE.length]
  return { center: board.center, letters: [board.center, ...board.others] }
}

/** Points for one accepted word: a nickel for four letters, length for more, seven for a pangram. */
export function beePoints(word: string, pangram: boolean): number {
  return pangram ? word.length + 7 : word.length === 4 ? 1 : word.length
}

/**
 * The ranks, cut at a share of the board's maximum score — the real game's
 * ladder, so a rank means the same on an easy board and a rich one.
 */
const RANKS: [string, number][] = [
  ['Beginner', 0],
  ['Good', 0.2],
  ['Solid', 0.4],
  ['Great', 0.55],
  ['Amazing', 0.7],
  ['Genius', 0.9],
]

export function beeRank(score: number, max: number): string {
  if (max <= 0) return RANKS[0][0]
  let name = RANKS[0][0]
  for (const [candidate, cut] of RANKS) if (score >= cut * max) name = candidate
  return name
}
