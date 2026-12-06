import answersRaw from '../data/wordle-answers.txt?raw'
import guessesRaw from '../data/wordle-guesses.txt?raw'
import { LADDERS, TARGET, type Ladder } from '../data/ladders'

export const WORD_LENGTH = 5

/** Six rungs of ink. Spend them all and the ladder is over. */
export const MAX_INK = 6

/** The word every ladder ends at. The game's identity, not a daily surprise. */
export { TARGET }

const parse = (raw: string): string[] =>
  raw
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter((line) => /^[a-z]{5}$/.test(line))

/** Every word the board will accept as a rung. */
const DICTIONARY = new Set<string>([...parse(guessesRaw), ...parse(answersRaw)])

const DAY = 86_400_000

/** 2026-12-06 is ladder #1. */
const EPOCH = Date.UTC(2026, 11, 6)

/** Days since the first ladder, by the reader's own calendar. */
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

/**
 * Today's start word. The target never changes, and `par` is the real shortest
 * ladder from the start, measured by the script that built the day.
 */
export function ladderFor(index = dayIndex()): Ladder {
  const safe = Math.max(0, index)
  return LADDERS[safe % LADDERS.length] ?? { start: 'abode', target: TARGET, par: 4 }
}

export function isWord(word: string): boolean {
  return DICTIONARY.has(word.toLowerCase())
}

/** The positions where two words of the same length differ. */
export function changedPositions(previous: string, next: string): number[] {
  const changed: number[] = []
  for (let index = 0; index < WORD_LENGTH; index += 1) {
    if (previous[index] !== next[index]) changed.push(index)
  }
  return changed
}

/** A rung changes exactly one letter of the word above it. */
export function isRung(previous: string, next: string): boolean {
  return changedPositions(previous, next).length === 1
}

export function starsFor(rungs: number, par: number): number {
  if (rungs <= par) return 3
  if (rungs === par + 1) return 2
  if (rungs === par + 2) return 1
  return 0
}

/** Rungs used, not the route: posting a score cannot hand anyone today's path. */
export function shareText(day: number, rungs: string[], par: number, reached: boolean): string {
  const stars = reached ? starsFor(rungs.length, par) : 0
  const line = `${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`
  const result = reached ? `${rungs.length}/${MAX_INK} rungs · par ${par}` : `out of ink · par ${par}`
  return [`Ink ladder #${day} to ${TARGET.toUpperCase()}`, result, line].join('\n')
}
