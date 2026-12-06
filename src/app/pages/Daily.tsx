import { Check, Copy, Play } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'

import { CATALOG, gamePath } from '../../shared/games'
import {
  cellsBetween,
  cellsOf,
  dayKey,
  dayNumber,
  huntFor,
  shareText,
  SIZE,
  wordIn,
  type Cell,
} from '../../shared/hunt'
import { Button } from '../components/ui'
import { cx } from '../lib/cx'

/**
 * Ink's daily: a word search where the hidden words are games you can actually
 * play.
 *
 * Tap the first letter, tap the last, and the line between them is checked. No
 * typing, no hidden answer to deduce and no chain to keep alive — the words are
 * listed, so the goal is on screen, and the grid is the puzzle. Finding one
 * matters beyond the score: the game is right there behind a Play button.
 */
export function Daily() {
  const navigate = useNavigate()
  const day = useMemo(() => dayNumber(), [])
  const hunt = useMemo(() => huntFor(), [])
  const storageKey = `ink-hunt:${dayKey()}`

  const [found, setFound] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      const parsed: unknown = raw ? JSON.parse(raw) : []
      const known = new Set(hunt.words.map((word) => word.word))
      return Array.isArray(parsed)
        ? parsed.filter((entry): entry is string => typeof entry === 'string' && known.has(entry))
        : []
    } catch {
      return []
    }
  })
  const [start, setStart] = useState<Cell | null>(null)
  const [hover, setHover] = useState<Cell[]>([])
  const [wrong, setWrong] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(found))
    } catch {
      // Private mode: the hunt still works, it just does not survive a reload.
    }
  }, [found, storageKey])

  const total = hunt.words.length
  const complete = total > 0 && found.length === total

  const foundCells = useMemo(() => {
    const set = new Set<string>()
    for (const word of hunt.words) {
      if (!found.includes(word.word)) continue
      for (const cell of cellsOf(word)) set.add(`${cell.row}:${cell.col}`)
    }
    return set
  }, [found, hunt.words])

  const tap = useCallback(
    (cell: Cell) => {
      if (!start) {
        setStart(cell)
        setHover([cell])
        return
      }

      const cells = cellsBetween(start, cell)
      if (!cells) {
        setStart(cell)
        setHover([cell])
        return
      }

      const word = wordIn(hunt, cells)
      if (word && !found.includes(word.word)) {
        setFound((list) => [...list, word.word])
        setStart(null)
        setHover([])
        return
      }

      setWrong(true)
      window.setTimeout(() => setWrong(false), 400)
      setStart(cell)
      setHover([cell])
    },
    [found, hunt, start],
  )

  function share() {
    void navigator.clipboard?.writeText(shareText(day, found.length, total)).then(
      () => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
      },
      () => undefined,
    )
  }

  return (
    <main className="mx-auto flex w-full max-w-[420px] flex-col px-3 pb-8 pt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Ink hunt</h1>
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">#{day}</span>
      </div>
      <p className="mt-1 text-[13px] text-muted">
        Four games are hidden in the grid. Tap the first letter, then the last.
      </p>

      <div className="mt-3 flex flex-wrap gap-1.5">
        {hunt.words.map((word) => {
          const done = found.includes(word.word)
          return (
            <span
              key={word.word}
              className={cx(
                'rounded-control border px-2 py-1 text-[12px] font-semibold uppercase tracking-[0.06em]',
                done ? 'border-accent/50 bg-accent-soft text-fg line-through decoration-accent/60' : 'border-line bg-surface text-muted',
              )}
            >
              {word.word}
            </span>
          )
        })}
        <span className="ml-auto self-center text-[12px] text-faint">
          {found.length}/{total}
        </span>
      </div>

      <div
        className={cx('mt-3 grid gap-1', wrong && 'animate-[ink-row-shake_400ms_ease]')}
        style={{ gridTemplateColumns: `repeat(${SIZE}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: SIZE }).map((_, row) =>
          Array.from({ length: SIZE }).map((__, col) => {
            const key = `${row}:${col}`
            const letter = hunt.grid[row]?.[col] ?? ''
            const done = foundCells.has(key)
            const picked = hover.some((cell) => cell.row === row && cell.col === col)
            return (
              <button
                key={key}
                type="button"
                onClick={() => tap({ row, col })}
                aria-label={letter}
                className={cx(
                  'grid aspect-square place-items-center rounded-[6px] border text-[13px] font-semibold uppercase transition-colors',
                  done
                    ? 'border-accent/50 bg-accent-soft text-fg'
                    : picked
                      ? 'border-accent bg-accent/20 text-fg'
                      : 'border-line bg-surface text-muted',
                )}
              >
                {letter}
              </button>
            )
          }),
        )}
      </div>

      {complete ? (
        <div className="mt-4 rounded-tile border border-line bg-surface p-3">
          <p className="text-[13px] text-muted">All four found. Play any of them:</p>
          <div className="mt-2 flex flex-col gap-1.5">
            {hunt.words.map((word) => {
              const game = CATALOG.find((entry) => entry.slug === word.slug)
              return (
                <button
                  key={word.word}
                  type="button"
                  onClick={() => game && navigate(gamePath(game))}
                  className="flex items-center justify-between rounded-control border border-line bg-surface-2 px-2.5 py-1.5 text-left text-[13px] text-fg"
                >
                  <span>{word.title}</span>
                  <Play className="size-3.5 text-accent" />
                </button>
              )
            })}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={share}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy score'}
            </Button>
            <span className="text-[12px] text-faint">New grid at midnight.</span>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-[12px] text-faint">
          {total - found.length} left. Every word is a game on Ink.
        </p>
      )}
    </main>
  )
}
