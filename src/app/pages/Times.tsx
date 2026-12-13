import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { dayKey, dayNumber } from '../../shared/daily'
import { cx } from '../lib/cx'

/**
 * Ink Times: the games page, the way a paper has one.
 *
 * The dailies were scattered across two shelves — the Daily tabs and Nordle's
 * own route — so the page that says "this is the games desk" did not exist.
 * Every game is one tile: name, one line on how it plays, and whether it is
 * already done today, read from the same keys the games themselves write.
 * No request is made; the page is a front page, not a service.
 */
type Game = {
  key: string
  name: string
  line: string
  to: string
  played: (raw: string) => boolean
}

const GAMES: Game[] = [
  {
    key: 'nordle',
    name: 'Nordle',
    line: 'Guess the five-letter word in six tries.',
    to: '/nordle',
    played: (raw) => Boolean(raw),
  },
  {
    key: 'conections',
    name: 'Conections',
    line: 'Sort sixteen words into four hidden groups.',
    to: '/daily/conections',
    played: (raw) => {
      const value = JSON.parse(raw) as { guesses?: unknown[] }
      return Array.isArray(value?.guesses) && value.guesses.length > 0
    },
  },
  {
    key: 'bee',
    name: 'Bee',
    line: 'Make words from seven letters — the center one always.',
    to: '/times/bee',
    played: (raw) => {
      const value = JSON.parse(raw) as { found?: unknown[] }
      return Array.isArray(value?.found) && value.found.length > 0
    },
  },
  {
    key: 'boxed',
    name: 'Boxed',
    line: 'Chain words around a box until all twelve letters are spent.',
    to: '/times/boxed',
    played: (raw) => {
      const value = JSON.parse(raw) as { chain?: unknown[] }
      return Array.isArray(value?.chain) && value.chain.length > 0
    },
  },
  {
    key: 'sudoku',
    name: 'Sudoku',
    line: 'A nine-by-nine with one solution, easy to hard by the day.',
    to: '/times/sudoku',
    played: (raw) => {
      const value = JSON.parse(raw) as number[]
      return Array.isArray(value) && !value.includes(0)
    },
  },
  {
    key: 'tangle',
    name: 'Tangle',
    line: 'Untangle five words that spell a sixth.',
    to: '/daily',
    played: (raw) => (JSON.parse(raw) as { final?: boolean } | null)?.final === true,
  },
  {
    key: 'case',
    name: 'Case File',
    line: 'One mystery a day, three accusations, no second case.',
    to: '/daily/case',
    played: (raw) => {
      const value = JSON.parse(raw) as { status?: string }
      return value?.status === 'solved' || value?.status === 'failed'
    },
  },
  {
    key: 'fake',
    name: 'Real or Fake',
    line: 'Five headlines, five guesses: which news is true?',
    to: '/daily/fake',
    played: (raw) => Array.isArray(JSON.parse(raw)),
  },
  {
    key: 'join',
    name: 'Join',
    line: 'Walk four words into the fifth, one letter at a time.',
    to: '/daily/join',
    played: (raw) => {
      const value = JSON.parse(raw) as { solved?: unknown[]; lost?: boolean }
      return value?.lost === true || (Array.isArray(value?.solved) && value.solved.length >= 4)
    },
  },
  {
    key: 'wheel',
    name: 'Wheel',
    line: 'Spin for the word, hang it letter by letter.',
    to: '/daily/wheel',
    played: (raw) => Array.isArray(JSON.parse(raw)),
  },
]

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function Times() {
  const day = useMemo(() => dayNumber(), [])
  const [, setTick] = useState(0)

  // The tiles re-read their keys once on mount — a game finished in another
  // tab should not need a reload to show up here.
  useEffect(() => {
    const timer = window.setTimeout(() => setTick((n) => n + 1), 400)
    return () => window.clearTimeout(timer)
  }, [])

  const date = new Date()
  const masthead = date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })

  return (
    <main className="mx-auto w-full max-w-[560px] flex-1 overflow-y-auto px-3 pb-16 pt-6">
      <header className="border-b border-line pb-4 text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-faint">{masthead} · No. {day}</p>
        <h1 className="mt-1 font-display text-[30px] font-semibold tracking-[-0.02em] text-fg">Ink Times</h1>
        <p className="mt-1 text-[13px] text-muted">Every game on Ink, one a day, all free.</p>
      </header>

      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {GAMES.map((game) => {
          // Nordle keeps its records under `nordle.<date>`; the rest under
          // `ink-<game>:<date>`. Either way the day's key is what the game
          // itself wrote, and the tile only reads it.
          const storageKey = game.key === 'nordle' ? `nordle.${dayKey()}` : `ink-${game.key}:${dayKey()}`
          const raw = read(storageKey)
          const done = raw ? game.played(raw) : false
          return (
            <Link
              key={game.key}
              to={game.to}
              className="flex items-center gap-3 rounded-tile border border-line bg-surface p-3.5 transition-colors hover:bg-surface-2"
            >
              <div className="min-w-0 flex-1">
                <p className="font-display text-[16px] font-semibold text-fg">{game.name}</p>
                <p className="mt-0.5 text-[12.5px] leading-snug text-muted">{game.line}</p>
              </div>
              <span
                className={cx(
                  'shrink-0 rounded-control px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]',
                  done ? 'bg-accent/15 text-accent' : 'text-faint',
                )}
              >
                {done ? '✓ Done' : 'Play'}
              </span>
            </Link>
          )
        })}
      </div>
    </main>
  )
}
