import { Delete, Eraser } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { sudokuFor, type Sudoku as Puzzle } from '../../shared/sudoku'
import { dayNumber } from '../../shared/daily'
import { cx } from '../lib/cx'

/**
 * Ink's Sudoku: the same nine-by-nine every reader gets on the same date,
 * generated on the device with a unique solution. Pencil a digit, take it
 * back, and the win is the board with no empty cell and no clash.
 */

const CELLS = 81
const DIGITS = [1, 2, 3, 4, 5, 6, 7, 8, 9]

function neighbors(index: number): number[] {
  const row = Math.floor(index / 9)
  const col = index % 9
  const seen: number[] = []
  for (let d = 0; d < 9; d++) seen.push(row * 9 + d, d * 9 + col)
  const boxRow = Math.floor(row / 3) * 3
  const boxCol = Math.floor(col / 3) * 3
  for (let r = boxRow; r < boxRow + 3; r++) for (let c = boxCol; c < boxCol + 3; c++) seen.push(r * 9 + c)
  return [...new Set(seen)].filter((i) => i !== index)
}

export function Sudoku() {
  const day = useMemo(() => dayNumber(), [])
  const storageKey = `ink-sudoku:${day}`

  // Generation blocks — a backtracking solve — so it runs one frame after the
  // page paints instead of starving the first render.
  const [game, setGame] = useState<Puzzle | null>(null)
  useEffect(() => {
    const frame = requestAnimationFrame(() => setGame(sudokuFor()))
    return () => cancelAnimationFrame(frame)
  }, [])

  const [cells, setCells] = useState<number[]>(() => [])
  const [picked, setPicked] = useState<number | null>(null)
  const [started, setStarted] = useState(false)

  // A saved board resumes; the day's puzzle replaces it at midnight.
  useEffect(() => {
    if (!game) return
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) {
        const saved = JSON.parse(raw) as number[]
        if (Array.isArray(saved) && saved.length === CELLS && saved.every((v) => v >= 0 && v <= 9)) {
          setCells(saved)
          setStarted(true)
          return
        }
      }
    } catch {
      // A broken record draws a fresh grid.
    }
    setCells([...game.puzzle])
  }, [game, storageKey])

  const persist = (next: number[]) => {
    setCells(next)
    setStarted(true)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // Private mode: the grid plays but does not survive a reload.
    }
  }

  const clashes = useMemo(() => {
    const bad = new Set<number>()
    for (const index of [...new Set(cells.flatMap((value, i) => (value ? neighbors(i).filter((n) => cells[n] === value) : [])))]) {
      bad.add(index)
    }
    return bad
  }, [cells])

  const won = !cells.includes(0) && clashes.size === 0

  const write = (digit: number) => {
    if (!game || picked === null || won) return
    if (game.puzzle[picked] !== 0) return
    const next = [...cells]
    next[picked] = cells[picked] === digit ? 0 : digit
    persist(next)
  }

  const clear = () => {
    if (!game || picked === null || won || game.puzzle[picked] !== 0) return
    const next = [...cells]
    next[picked] = 0
    persist(next)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (/^[1-9]$/.test(event.key)) return write(Number(event.key))
      if (event.key === 'Backspace' || event.key === 'Delete') return clear()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const difficulty = ['Easy', 'Medium', 'Hard'][day % 3]

  if (!game) {
    return (
      <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-3 pb-10 pt-6">
        <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">
          <Link to="/times" className="hover:text-fg">Ink Times</Link> · #{day} · {difficulty}
        </p>
        <h1 className="mt-1 font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Sudoku</h1>
        <p className="mt-8 text-center text-[13.5px] text-faint">Setting the grid…</p>
      </main>
    )
  }

  return (
    <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-3 pb-10 pt-6">
      <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">
        <Link to="/times" className="hover:text-fg">Ink Times</Link> · #{day} · {difficulty}
      </p>
      <h1 className="mt-1 font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Sudoku</h1>
      <p className="mt-1.5 text-[13px] text-muted">
        Fill the grid so every row, column and three-by-three box holds one through nine — once each.
      </p>

      <div className="mt-4 grid grid-cols-9 overflow-hidden rounded-tile border border-line bg-surface" role="grid" aria-label="The grid">
        {cells.map((value, index) => {
          const row = Math.floor(index / 9)
          const col = index % 9
          const given = game.puzzle[index] !== 0
          return (
            <button
              key={index}
              type="button"
              role="gridcell"
              aria-pressed={picked === index}
              onClick={() => setPicked(index)}
              className={cx(
                'grid h-[38px] place-items-center border-line text-[15px] font-semibold',
                col % 3 === 2 && col !== 8 && 'border-r',
                row % 3 === 2 && row !== 8 && 'border-b',
                given ? 'text-fg' : 'text-accent',
                clashes.has(index) && 'text-danger',
                picked === index && 'bg-accent/15',
              )}
            >
              {value || ''}
            </button>
          )
        })}
      </div>

      {won ? (
        <p className="mt-4 font-display text-[16px] font-semibold text-fg">Solved. Come back tomorrow for a new grid.</p>
      ) : (
        <div className="mt-4 flex flex-col items-center gap-2">
          <div className="flex gap-1.5">
            {DIGITS.map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => write(digit)}
                className="size-10 rounded-[10px] border border-line bg-surface text-[16px] font-semibold text-fg transition-colors hover:bg-surface-2"
              >
                {digit}
              </button>
            ))}
            <button
              type="button"
              onClick={clear}
              className="grid size-10 place-items-center rounded-[10px] border border-line bg-surface text-fg transition-colors hover:bg-surface-2"
              aria-label="Clear the cell"
            >
              <Delete className="size-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              if (started) persist([...game.puzzle])
            }}
            className="flex h-9 items-center gap-1.5 rounded-control border border-line px-3 text-[12.5px] font-medium text-muted transition-colors hover:bg-surface-2"
          >
            <Eraser className="size-3.5" /> Start over
          </button>
        </div>
      )}
    </main>
  )
}
