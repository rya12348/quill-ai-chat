import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowLeft, Play } from 'lucide-react'

import { dayKey, dayNumber } from '../../shared/daily'
import { adsOffHere, sponsoredOfferPath } from '../../shared/ads'
import { NativeAdCard } from '../components/AdUnit'
import { cx } from '../lib/cx'
// The mascot from poople.io, inlined as a data URI so no cache between here
// and the reader can swap an HTML shell in for the PNG file.
import poopleMark from '../assets/poople.png?inline'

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
  /** Optional tile mark, served from /apps — Poople carries the mascot. */
  icon?: string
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
    key: 'poople',
    name: 'Poople',
    line: 'Walk a four-letter word to POOP, one letter at a time.',
    to: '/times/poople',
    icon: '/apps/poople.png',
    played: (raw) => (JSON.parse(raw) as { done?: boolean } | null)?.done === true,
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
    key: 'strands',
    name: 'Strands',
    line: 'Trace the theme\u2019s words across a board of letters.',
    to: '/strands',
    played: (raw) => {
      const value = JSON.parse(raw) as { found?: { result?: string }[] }
      const found = Array.isArray(value?.found) ? value.found : []
      return found.filter((entry) => entry.result === 'theme' || entry.result === 'spangram').length >= 6
    },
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

  // The shelf's tiles open the same gate the Arcade's do: the Play press is a
  // link to Ink's own sponsored redirect — a first-party page no blocker can
  // pick out of the layout — and the game starts either way, in this tab.
  const navigate = useNavigate()
  const [gate, setGate] = useState<Game | null>(null)
  const [offer] = useState(() => sponsoredOfferPath())
  const off = adsOffHere()

  if (gate) {
    return (
      <main className="fixed inset-0 z-50 flex flex-col bg-bg" aria-label="Game">
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-2">
          <button
            type="button"
            onClick={() => setGate(null)}
            className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-[13px] font-medium text-muted transition-colors hover:bg-surface hover:text-fg"
          >
            <ArrowLeft className="size-4" />
            Ink Times
          </button>
          <span className="min-w-0 truncate text-[13.5px] font-medium text-fg">{gate.name}</span>
        </div>
        <div className="grid min-h-0 flex-1 place-items-center overflow-y-auto px-4 py-6">
          <div className="w-full max-w-[380px] overflow-hidden rounded-card border border-line bg-surface p-5 text-center shadow-card">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-accent">Today on Ink</p>
            <h2 className="mt-1 font-display text-[24px] font-semibold tracking-[-0.02em] text-fg">{gate.name}</h2>
            <p className="mt-1 text-[13px] leading-snug text-muted">{gate.line}</p>
            {off ? (
              <button
                type="button"
                onClick={() => {
                  setGate(null)
                  navigate(gate.to)
                }}
                className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-fg text-[14px] font-semibold text-bg transition-opacity hover:opacity-90"
              >
                <Play className="size-4" />
                Play
              </button>
            ) : (
              <a
                href={offer}
                target="_blank"
                rel="noopener noreferrer sponsored"
                onClick={() => {
                  setGate(null)
                  navigate(gate.to)
                }}
                className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-fg text-[14px] font-semibold text-bg transition-opacity hover:opacity-90"
              >
                <Play className="size-4" />
                Play
              </a>
            )}
          </div>
        </div>
      </main>
    )
  }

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
              onClick={(event) => {
                event.preventDefault()
                setGate(game)
              }}
              className="flex items-center gap-3 rounded-tile border border-line bg-surface p-3.5 transition-colors hover:bg-surface-2"
            >
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 font-display text-[16px] font-semibold text-fg">
                  {game.icon && <img src={game.key === 'poople' ? poopleMark : game.icon} alt="" width={22} height={22} className="shrink-0" />}
                  {game.name}
                </p>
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
      <NativeAdCard />
    </main>
  )
}
