import { CONECTIONS, type Conection } from '../data/conections'
import { dayIndex } from './daily'

export type { Conection } from '../data/conections'
export { dayIndex, dayKey, dayNumber } from './daily'

/** The real game's allowance: four wrong guesses and the board is over. */
export const MAX_MISTAKES = 4
export const GROUP_SIZE = 4

/** Today's puzzle, easiest group first, cycling the bank. */
export function conectionFor(index = dayIndex()): Conection {
  const safe = Math.max(0, index)
  return CONECTIONS[safe % CONECTIONS.length]
}

/** All sixteen words of a puzzle, in board order, difficulty unchanged. */
export type BoardWord = { word: string; group: number }

/** A small seeded generator: every reader sees the same board all day. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Fisher–Yates over the sixteen words, seeded by the day and a layout id. */
export function boardFor(puzzle: Conection, seed = dayIndex(), salt = 0): BoardWord[] {
  const words: BoardWord[] = puzzle.groups.flatMap((group, groupIndex) =>
    group.words.map((word) => ({ word, group: groupIndex })),
  )
  const random = mulberry32(seed * 2654435761 + salt * 40503 + 1)
  for (let i = words.length - 1; i > 0; i -= 1) {
    const swap = Math.floor(random() * (i + 1))
    ;[words[i], words[swap]] = [words[swap], words[i]]
  }
  return words
}

/** The four words of one group, from a board. */
export function groupWords(puzzle: Conection, group: number): string[] {
  return [...puzzle.groups[group].words]
}

/**
 * One away: exactly three of the four selected belong to one group. The real
 * game says this after every near miss, and it is what makes a wrong guess
 * feel close instead of just felt.
 */
export function oneAway(selected: BoardWord[]): boolean {
  if (selected.length !== GROUP_SIZE) return false
  const counts = new Map<number, number>()
  for (const tile of selected) counts.set(tile.group, (counts.get(tile.group) ?? 0) + 1)
  return Math.max(...counts.values()) === 3
}

/** The difficulty colors, easiest to hardest, like the real board. */
export const GROUP_COLORS = ['#f9df6d', '#a0c35a', '#b0c4ef', '#ba81c5'] as const

/**
 * The share grid: one row per wrong guess, tiles colored by each word's real
 * group — the same leak the real game ships, so "one away" is visible in the
 * grid — then a row of the day's result.
 */
export function shareText(day: number, guesses: BoardWord[][], won: boolean): string {
  const tiles = (row: BoardWord[]): string =>
    row.map((tile) => tile.group === -1 ? '⬛' : ['🟨', '🟩', '🟦', '🟪'][tile.group]).join('')
  const rows = guesses.map((row) => tiles(row))
  rows.push(won ? '🟨🟩🟦🟪' : '⬛⬛⬛⬛')
  return [`Conections #${day}`, ...rows].join('\n')
}
