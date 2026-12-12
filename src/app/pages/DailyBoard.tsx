import { Check, PencilLine, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { DAILY_TOTAL, doneToday, deviceId, nameFor, streakLabel, writeName, type DailyBoard } from '../../shared/daily-board'
import { dayKey, dayNumber } from '../../shared/daily'
import { DailyTabs } from '../components/DailyTabs'
import { Button } from '../components/ui'
import { api } from '../lib/api'
import { cx } from '../lib/cx'

/**
 * The daily board.
 *
 * Five dailies a day, one row a browser: the name, today's count and the streak
 * sit side by side in the list, so nothing is hidden behind a tap. A new device
 * gets a made name of its own ("Amber Otter 47") the first time the board opens,
 * and the name can be changed from here.
 */
export function DailyBoard() {
  const day = useMemo(() => dayNumber(), [])
  const device = useMemo(() => deviceId(), [])
  const today = useMemo(() => dayKey(), [])

  const [name, setName] = useState(() => nameFor(device))
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(false)
  const [board, setBoard] = useState<DailyBoard | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  const send = useCallback(
    async (nextName: string) => {
      setBusy(true)
      try {
        const next = await api<DailyBoard>('/daily-board', {
          method: 'POST',
          json: { device, name: nextName, day: today, done: doneToday() },
        })
        setBoard(next)
        setNote(null)
        return true
      } catch {
        setNote('The board could not be reached. Your streak is still saved on this device.')
        return false
      } finally {
        setBusy(false)
      }
    },
    [device, today],
  )

  useEffect(() => {
    void send(name)
    // The board asks once, when it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const done = doneToday()
  const you = board?.you ?? null
  const streak = you?.streak ?? 0

  async function save() {
    const clean = draft.trim()
    if (clean.length < 2) return
    writeName(clean)
    setName(clean)
    setEditing(false)
    await send(clean)
  }

  return (
    <main className="mx-auto flex w-full max-w-[460px] flex-col px-3 pb-8 pt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Board</h1>
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">#{day}</span>
      </div>
      <div className="mt-2">
        <DailyTabs active="board" />
      </div>

      <section className="mt-3 rounded-tile border border-line bg-surface p-3">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">Your streak</p>
          <span className="text-[12px] text-faint">{done}/{DAILY_TOTAL} today</span>
        </div>
        <p className="font-display mt-1 text-[26px] leading-none tabular-nums text-fg">
          {streak > 0 ? `${streak} ${streak === 1 ? 'day' : 'days'}` : 'None yet'}
        </p>
        <p className="mt-1 text-[12px] text-muted">
          {streak > 0
            ? `You are on ${streakLabel(streak)}. Finish any daily today to keep it.`
            : 'Finish any daily today to start one. Days in a row count.'}
        </p>
      </section>

      <section className="mt-2 flex items-center gap-2 rounded-tile border border-line bg-surface px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Playing as</p>
          {editing ? (
            <input
              autoFocus
              value={draft}
              maxLength={18}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void save()
                if (event.key === 'Escape') setEditing(false)
              }}
              className="mt-1 h-9 w-full rounded-[7px] border border-line bg-surface-2 px-2 text-[14px] text-fg"
              placeholder="Your name"
            />
          ) : (
            <p className="truncate text-[14px] font-semibold text-fg">{name}</p>
          )}
        </div>
        {editing ? (
          <Button size="sm" onClick={() => void save()} disabled={busy || draft.trim().length < 2}>
            <Check className="size-3.5" />
            Save
          </Button>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setDraft(name)
              setEditing(true)
            }}
          >
            <PencilLine className="size-3.5" />
            Change
          </Button>
        )}
      </section>

      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">Everyone today</p>
        <button
          type="button"
          onClick={() => void send(name)}
          disabled={busy}
          className="flex items-center gap-1 text-[12px] font-semibold text-muted disabled:opacity-50"
        >
          <RefreshCw className={cx('size-3.5', busy && 'animate-spin')} />
          Refresh
        </button>
      </div>

      <ol className="mt-2 overflow-hidden rounded-tile border border-line bg-surface">
        {board && board.rows.length > 0 ? (
          board.rows.map((row) => (
            <li
              key={`${row.rank}:${row.name}`}
              className={cx(
                'flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0',
                row.you && 'bg-surface-2',
              )}
            >
              <span className="w-6 shrink-0 text-[12px] font-semibold tabular-nums text-faint">{row.rank}</span>
              <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-fg">
                {row.name}
                {row.you ? <span className="ml-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">you</span> : null}
              </span>
              <span className="shrink-0 text-[12px] tabular-nums text-muted">{row.done}/{DAILY_TOTAL}</span>
              <span className="w-[86px] shrink-0 text-right text-[12px] font-semibold tabular-nums text-fg">
                {row.streak > 0 ? `${row.streak}-day` : '—'}
              </span>
            </li>
          ))
        ) : (
          <li className="px-3 py-4 text-center text-[13px] text-muted">
            {board ? 'Nobody has finished a daily today. You can be first.' : 'Loading the board…'}
          </li>
        )}
      </ol>

      {you && board && !board.rows.some((row) => row.you) ? (
        <p className="mt-2 text-[12px] text-muted">
          Your row: {you.rank}. {you.name} · {you.done}/{DAILY_TOTAL} today · {streakLabel(you.streak)}.
        </p>
      ) : null}

      <p className="mt-2 text-[12px] text-faint">
        Two numbers side by side: dailies finished today, and days in a row. The list is open to everyone — tap a name to
        see nothing more, because nothing is hidden.
      </p>
      {note ? <p className="mt-2 text-[12px] text-muted">{note}</p> : null}
    </main>
  )
}
