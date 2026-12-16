import { Flame, Trophy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'

import { cx } from '../lib/cx'
import { getPlayerStats, onPlayerStats, type PlayerStats } from '../lib/player'

type LeaderRow = { name: string | null; value: number }

type Boards = { plays: LeaderRow[]; seconds: LeaderRow[]; streaks: LeaderRow[] }

const EMPTY: Boards = { plays: [], seconds: [], streaks: [] }

/** Seconds as something a shelf of numbers reads at a glance. */
function clock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds))
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  if (hours >= 1) return `${hours}h ${minutes}m`
  if (safe >= 60) return `${minutes}m`
  return `${safe}s`
}

function Board({
  title,
  rows,
  render,
  mine,
}: {
  title: React.ReactNode
  rows: LeaderRow[]
  render: (value: number) => string
  mine: number
}) {
  const medal = (rank: number) => (rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `${rank}`)
  return (
    <section className="rounded-tile border border-line bg-surface p-3">
      <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">{title}</h2>
      {rows.length === 0 ? (
        <p className="mt-2 text-[12.5px] text-faint">Nobody is on the board yet.</p>
      ) : (
        <ol className="mt-1.5 flex flex-col">
          {rows.map((row, index) => {
            const isMine = row.value === mine && mine > 0
            return (
              <li
                key={index}
                className={cx(
                  'flex items-center gap-2 rounded-[7px] px-1.5 py-[5px] text-[13px]',
                  isMine ? 'bg-accent/10' : index % 2 === 1 ? 'bg-surface-2/50' : '',
                )}
              >
                <span className="w-6 shrink-0 text-center text-[12px] text-faint tabular-nums">{medal(index + 1)}</span>
                <span className="min-w-0 flex-1 truncate text-fg">{row.name || 'A student'}</span>
                <span className="shrink-0 font-medium text-muted tabular-nums">{render(row.value)}</span>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}

/**
 * The three boards — most plays, most time here, longest streak — and your
 * own card above them, with the one editable thing a row can hold: a name.
 */
export function Leaderboard() {
  const [boards, setBoards] = useState<Boards>(EMPTY)
  const [stats, setStats] = useState<PlayerStats>(getPlayerStats())
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)

  useEffect(() => onPlayerStats(setStats), [])

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const [boardResponse, meResponse] = await Promise.all([
          fetch('/api/player/leaderboard', { credentials: 'same-origin' }),
          fetch('/api/player/me', { credentials: 'same-origin' }),
        ])
        if (!boardResponse.ok || !meResponse.ok) return
        const body = (await boardResponse.json()) as Partial<Boards>
        const me = (await meResponse.json()) as Partial<PlayerStats>
        if (cancelled) return
        setBoards({
          plays: Array.isArray(body.plays) ? body.plays : [],
          seconds: Array.isArray(body.seconds) ? body.seconds : [],
          streaks: Array.isArray(body.streaks) ? body.streaks : [],
        })
        setStats((current) => ({ ...current, ...me }))
      } catch {
        // Offline: the last boards stay up rather than the page going blank.
      }
    }
    void load()
    const timer = window.setInterval(() => void load(), 300_000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [])

  const saveName = async () => {
    const name = draft.trim()
    if (!name) return
    try {
      const response = await fetch('/api/player/name', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name }),
      })
      if (!response.ok) return
      const body = (await response.json()) as { name?: string }
      if (typeof body.name === 'string') {
        setStats((current) => ({ ...current, name: body.name as string }))
        setSaved('That name is on the boards now.')
        setEditing(false)
      }
    } catch {
      // Offline: the draft stays in the field for another try.
    }
  }

  const streak = stats.currentStreak

  return (
    <main className="mx-auto w-full max-w-[520px] flex-1 overflow-y-auto px-3 pb-16 pt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Leaderboard</h1>
        <span className="text-[12px] font-medium text-faint">This browser only — no account needed</span>
      </div>

      {/* Your own card: the streak is the point, the numbers are the context. */}
      <div className="mt-3 flex items-center gap-3 rounded-tile border border-line bg-surface p-3.5 shadow-card">
        <div className="grid size-11 shrink-0 place-items-center rounded-[10px] bg-accent/12">
          <Flame className={cx('size-6', streak > 0 ? 'text-accent' : 'text-faint')} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[17px] font-semibold text-fg">
            {streak > 0 ? `${streak}-day streak` : 'No streak yet'}
          </p>
          <p className="mt-0.5 text-[12px] text-muted">
            {streak > 0
              ? `Best ${stats.bestStreak} · ${clock(stats.totalSeconds)} here · ${stats.totalPlays} plays`
              : 'Come back tomorrow after today counts, and it becomes 2.'}
          </p>
        </div>
        <Link
          to="/"
          className="shrink-0 rounded-control border border-line px-3 py-1.5 text-[12.5px] font-medium text-fg transition-colors hover:bg-surface-2"
        >
          Play
        </Link>
      </div>

      {/* The name a board row shows. Nobody else chose it, so it names nobody
          but the person who typed it. */}
      <div className="mt-2 flex items-center justify-between gap-2 rounded-control border border-line bg-surface/60 px-3 py-2">
        {editing ? (
          <>
            <input
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value)
                setSaved(null)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void saveName()
              }}
              maxLength={24}
              autoFocus
              placeholder="Pick a nickname"
              aria-label="Pick a nickname"
              className="h-8 min-w-0 flex-1 rounded-[7px] border border-line-strong bg-bg px-2 text-[13px] text-fg placeholder:text-faint focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
            <button
              type="button"
              onClick={() => void saveName()}
              className="h-8 shrink-0 rounded-control bg-fg px-3 text-[12.5px] font-semibold text-bg transition-opacity hover:opacity-90"
            >
              Save
            </button>
          </>
        ) : (
          <>
            <span className="min-w-0 truncate text-[13px] text-fg">
              {saved ?? (
                <>
                  On the boards as <span className="font-semibold">{stats.name || 'A student'}</span>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={() => {
                setDraft(stats.name ?? '')
                setEditing(true)
              }}
              className="h-8 shrink-0 rounded-control border border-line px-3 text-[12.5px] font-medium text-fg transition-colors hover:bg-surface-2"
            >
              {stats.name ? 'Change' : 'Pick a name'}
            </button>
          </>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-3">
        <Board title="Most plays" rows={boards.plays} render={(value) => `${value.toLocaleString()}`} mine={stats.totalPlays} />
        <Board title="Most time here" rows={boards.seconds} render={clock} mine={stats.totalSeconds} />
        <Board
          title={
            <span className="inline-flex items-center gap-1.5">
              <Trophy className="size-3" /> Longest streak
            </span>
          }
          rows={boards.streaks}
          render={(value) => `${value.toLocaleString()}d`}
          mine={stats.bestStreak}
        />
      </div>
    </main>
  )
}
