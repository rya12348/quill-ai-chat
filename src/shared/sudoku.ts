import { dayIndex } from './daily'

/**
 * A daily sudoku, generated on the device: the same date always produces the
 * same board, so a class can compare notes without the Worker storing a
 * thing. Generation is a seeded shuffle fill plus cells removed while the
 * solution stays unique — the way printed puzzles are made.
 */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Sudoku = {
  /** The full grid with 0 for a blank. */
  puzzle: number[]
  solution: number[]
}

const CELLS = 81
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9]

function neighbors(index: number): number[] {
  const row = Math.floor(index / 9)
  const col = index % 9
  const seen: number[] = []
  for (let d = 0; d < 9; d++) {
    seen.push(row * 9 + d, d * 9 + col)
  }
  const boxRow = Math.floor(row / 3) * 3
  const boxCol = Math.floor(col / 3) * 3
  for (let r = boxRow; r < boxRow + 3; r++) {
    for (let c = boxCol; c < boxCol + 3; c++) {
      seen.push(r * 9 + c)
    }
  }
  return [...new Set(seen)].filter((i) => i !== index)
}

function fillGrid(random: () => number): number[] {
  const grid = Array<number>(CELLS).fill(0)
  const fill = (index: number): boolean => {
    if (index >= CELLS) return true
    const digits = [...DIGITS].sort(() => random() - 0.5)
    for (const digit of digits) {
      if (neighbors(index).some((n) => grid[n] === digit)) continue
      grid[index] = digit
      if (fill(index + 1)) return true
      grid[index] = 0
    }
    return false
  }
  fill(0)
  return grid
}

/** Counts solutions up to `limit`, so uniqueness is checkable. */
function countSolutions(grid: number[], limit: number): number {
  const cells = grid.map((v) => v)
  let found = 0
  const solve = (): void => {
    if (found >= limit) return
    const index = cells.findIndex((v) => v === 0)
    if (index === -1) {
      found++
      return
    }
    for (const digit of DIGITS) {
      if (neighbors(index).some((n) => cells[n] === digit)) continue
      cells[index] = digit
      solve()
      cells[index] = 0
      if (found >= limit) return
    }
  }
  solve()
  return found
}

/** Three blanks a day: easy keeps more clues than the medium and the hard. */
const BLANKS = [38, 46, 54] as const

export function sudokuFor(index = dayIndex()): Sudoku {
  const difficulty = index % 3
  const random = mulberry32(index * 7919 + 13)
  const solution = fillGrid(random)
  const puzzle = [...solution]
  const order = Array.from({ length: CELLS }, (_, i) => i).sort(() => random() - 0.5)
  let removed = 0
  for (const cell of order) {
    if (removed >= BLANKS[difficulty]) break
    const keep = puzzle[cell]
    puzzle[cell] = 0
    if (countSolutions(puzzle, 2) !== 1) puzzle[cell] = keep
    else removed++
  }
  return { puzzle, solution }
}
