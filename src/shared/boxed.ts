import { BOXED } from '../data/boxed'
import { dayIndex } from './daily'

export type { BoxedPuzzle } from '../data/boxed'
export { dayIndex, dayKey, dayNumber } from './daily'

/** Today's four sides, in the order the box draws them: top, right, bottom, left. */
export function boxedFor(index = dayIndex()): BoxedDaily {
  return BOXED[Math.max(0, index) % BOXED.length]
}

export type BoxedDaily = {
  sides: [string[], string[], string[], string[]]
  solution: string[]
}

export const BOXED_MIN = 4

export function boxedSideOf(puzzle: BoxedDaily, letter: string): number {
  return puzzle.sides.findIndex((side) => side.includes(letter))
}

/**
 * The rules the real box enforces, answered one at a time so the page can say
 * exactly which one a word broke: length, sides, the chain, and coverage.
 * `covered` is what the player has already spent before this word.
 */
export function boxedCheck(
  puzzle: BoxedDaily,
  word: string,
  chain: string[],
): { ok: true } | { ok: false; reason: string } {
  if (word.length < BOXED_MIN) return { ok: false, reason: `Too short — ${BOXED_MIN} letters or more.` }
  for (let i = 0; i < word.length - 1; i++) {
    const a = boxedSideOf(puzzle, word[i])
    const b = boxedSideOf(puzzle, word[i + 1])
    if (a === -1 || b === -1) return { ok: false, reason: 'That letter is not on the box.' }
    if (a === b) return { ok: false, reason: 'Consecutive letters cannot share a side.' }
  }
  const last = chain[chain.length - 1]
  const start = last ? last[last.length - 1] : ''
  if (start && word[0] !== start) return { ok: false, reason: `The next word must start with “${start}”.` }
  return { ok: true }
}

/** The twelve letters a chain has spent so far. */
export function boxedCovered(chain: string[]): Set<string> {
  return new Set(chain.join('').split(''))
}
