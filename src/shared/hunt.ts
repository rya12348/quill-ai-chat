import { HUNTS, SIZE, type Hunt, type HuntWord } from '../data/hunts'

export { SIZE }
export type { Hunt, HuntWord }

export type Cell = { row: number; col: number }

const DAY = 86_400_000

/** 2026-12-06 is hunt #1. */
const EPOCH = Date.UTC(2026, 11, 6)

/** Days since the first hunt, by the reader's own calendar. */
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

/** Today's grid: four game names hidden in nine by nine letters. */
export function huntFor(index = dayIndex()): Hunt {
  const safe = Math.max(0, index)
  return HUNTS[safe % HUNTS.length] ?? { grid: Array.from({ length: SIZE }, () => 'A'.repeat(SIZE)), words: [] }
}

/**
 * The cells on a straight line between two taps — across, down or diagonal, any
 * of the eight directions. Anything else is not a word search line.
 */
export function cellsBetween(start: Cell, end: Cell): Cell[] | null {
  const rowStep = Math.sign(end.row - start.row)
  const colStep = Math.sign(end.col - start.col)
  const steps = Math.max(Math.abs(end.row - start.row), Math.abs(end.col - start.col))
  if (steps === 0) return null

  const straight = start.row === end.row || start.col === end.col || Math.abs(end.row - start.row) === Math.abs(end.col - start.col)
  if (!straight) return null

  return Array.from({ length: steps + 1 }, (_, index) => ({
    row: start.row + rowStep * index,
    col: start.col + colStep * index,
  }))
}

/** Every cell a word occupies, from its first letter to its last. */
export function cellsOf(word: HuntWord): Cell[] {
  return Array.from({ length: word.word.length }, (_, index) => ({
    row: word.row + word.dr * index,
    col: word.col + word.dc * index,
  }))
}

/** The word a selection traces, in either direction, or nothing. */
export function wordIn(hunt: Hunt, cells: Cell[]): HuntWord | undefined {
  const key = (cell: Cell) => `${cell.row}:${cell.col}`
  return hunt.words.find((word) => {
    const path = cellsOf(word).map(key).join('|')
    const picked = cells.map(key).join('|')
    return path === picked || path === [...cells].reverse().map(key).join('|')
  })
}

export function shareText(day: number, found: number, total: number): string {
  return [`Ink hunt #${day}`, `${found}/${total} found`].join('\n')
}
