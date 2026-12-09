import { Check, Copy, Shuffle } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { dayKey, dayNumber } from '../../shared/daily'
import { joinFor, shareText } from '../../shared/join'
import { ChallengeBar, ChallengeNotice } from '../components/ChallengeBar'
import { DailyTabs } from '../components/DailyTabs'
import { Button } from '../components/ui'
import { cx } from '../lib/cx'

/**
 * Join: sixteen words, four groups of four, and the reason they belong together
 * is never on the screen. Four misses and the board gives up.
 */
const MISSES_ALLOWED = 4

const GROUP_COLORS = ['#f0c454', '#8ccf7e', '#8fb6f0', '#c99ad9']

type Progress = { solved: number[]; misses: number; lost: boolean }

export function Join() {
  const day = useMemo(() => dayNumber(), [])
  const board = useMemo(() => joinFor(), [])
  const storageKey = `ink-join:${dayKey()}`
  const total = board.groups.length

  const [progress, setProgress] = useState<Progress>(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      const parsed: unknown = raw ? JSON.parse(raw) : null
      if (parsed && typeof parsed === 'object') {
        const record = parsed as { solved?: unknown; misses?: unknown; lost?: unknown }
        const solved = Array.isArray(record.solved)
          ? record.solved.filter(
              (value): value is number =>
                typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < total,
            )
          : []
        const misses =
          typeof record.misses === 'number' && record.misses >= 0 ? Math.min(record.misses, MISSES_ALLOWED) : 0
        return { solved: [...new Set(solved)], misses, lost: record.lost === true }
      }
    } catch {
      // Private mode: the board still plays, it just does not survive a reload.
    }
    return { solved: [], misses: 0, lost: false }
  })
  const [order, setOrder] = useState<string[]>(() => board.tiles)
  const [picked, setPicked] = useState<string[]>([])
  const [flash, setFlash] = useState<'wrong' | 'one' | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(progress))
    } catch {
      // Same as above.
    }
  }, [progress, storageKey])

  const solved = useMemo(() => new Set(progress.solved), [progress.solved])
  const solvedWords = useMemo(() => {
    const out = new Set<string>()
    board.groups.forEach((group, index) => {
      if (solved.has(index)) group.words.forEach((word) => out.add(word))
    })
    return out
  }, [board.groups, solved])

  const remaining = order.filter((word) => !solvedWords.has(word))
  const done = progress.lost || progress.solved.length === total

  const tap = useCallback(
    (word: string) => {
      if (done) return
      setFlash(null)
      setPicked((list) => {
        if (list.includes(word)) return list.filter((entry) => entry !== word)
        if (list.length >= 4) return list
        return [...list, word]
      })
    },
    [done],
  )

  const shuffleBoard = useCallback(() => {
    setOrder((current) => {
      const next = [...current]
      for (let index = next.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(Math.random() * (index + 1))
        ;[next[index], next[swap]] = [next[swap], next[index]]
      }
      return next
    })
  }, [])

  const submit = useCallback(() => {
    if (picked.length !== 4 || done) return
    const key = [...picked].sort().join('|')

    const match = board.groups.findIndex(
      (group, index) => !solved.has(index) && [...group.words].sort().join('|') === key,
    )

    if (match >= 0) {
      setProgress((state) => ({ ...state, solved: [...state.solved, match] }))
      setPicked([])
      setFlash(null)
      return
    }

    const oneAway = board.groups.some(
      (group, index) => !solved.has(index) && picked.filter((word) => group.words.includes(word)).length === 3,
    )
    setFlash(oneAway ? 'one' : 'wrong')
    setPicked([])

    setProgress((state) => {
      const misses = state.misses + 1
      return { ...state, misses, lost: misses >= MISSES_ALLOWED }
    })
  }, [board.groups, done, picked, solved])

  function share() {
    void navigator.clipboard?.writeText(shareText(day, progress.solved.length, progress.lost)).then(
      () => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
      },
      () => undefined,
    )
  }

  return (
    <main className="mx-auto flex w-full max-w-[440px] flex-col px-3 pb-8 pt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Join</h1>
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">#{day}</span>
      </div>
      <div className="mt-2">
        <DailyTabs active="join" />
      </div>
      <ChallengeNotice done={done} />
      <p className="mt-2 text-[13px] text-muted">Sixteen words, four groups of four. Tap four, then submit.</p>

      <div className="mt-3 flex items-center gap-1.5">
        {Array.from({ length: MISSES_ALLOWED }).map((_, index) => (
          <span
            key={index}
            className={cx(
              'size-2 rounded-full',
              index < MISSES_ALLOWED - progress.misses ? 'bg-line-strong' : 'bg-danger/70',
            )}
          />
        ))}
        <span className="ml-auto text-[12px] text-faint">
          {progress.solved.length}/{total}
        </span>
      </div>

      <div className="mt-2 space-y-1.5">
        {board.groups.map((group, index) =>
          solved.has(index) ? (
            <div
              key={group.label}
              className="rounded-control px-2.5 py-2"
              style={{ background: GROUP_COLORS[index % GROUP_COLORS.length] }}
            >
              <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#1b1a17]">{group.label}</p>
              <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#1b1a17]/80">
                {group.words.join(' · ')}
              </p>
            </div>
          ) : null,
        )}
      </div>

      <div className={cx('mt-3 grid grid-cols-4 gap-1.5', flash && 'animate-pulse')}>
        {remaining.map((word) => {
          const active = picked.includes(word)
          return (
            <button
              key={word}
              type="button"
              onClick={() => tap(word)}
              disabled={done}
              aria-pressed={active}
              className={cx(
                'grid h-16 place-items-center rounded-control border px-1 text-center text-[11.5px] font-semibold uppercase leading-[1.15] tracking-[0.02em] break-words transition-colors',
                active
                  ? 'border-fg bg-fg text-bg'
                  : 'border-line bg-surface text-fg hover:border-line-strong hover:bg-surface-2',
              )}
            >
              {word}
            </button>
          )
        })}
      </div>

      {done ? (
        <div className="mt-4 rounded-tile border border-line bg-surface p-3">
          <p className="text-[15px] font-semibold text-fg">
            {progress.lost ? `${progress.solved.length} of ${total}.` : 'All four.'}
          </p>
          <p className="mt-1 text-[12px] text-faint">
            {progress.lost ? 'The board got away. Here is what was left.' : 'New board at midnight.'}
          </p>

          <div className="mt-3 space-y-2">
            {board.groups.map((group, index) =>
              solved.has(index) ? null : (
                <div key={group.label}>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-muted">{group.label}</p>
                  <p className="text-[12px] uppercase tracking-[0.06em] text-faint">{group.words.join(' · ')}</p>
                </div>
              ),
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={share}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy score'}
            </Button>
            <ChallengeBar score={progress.lost ? 0 : total - progress.misses} total={total} done={done} />
          </div>
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={shuffleBoard}
            aria-label="Shuffle the board"
            className="grid size-10 shrink-0 place-items-center rounded-control border border-line bg-surface text-muted transition-colors hover:bg-surface-2 hover:text-fg"
          >
            <Shuffle className="size-4" />
          </button>
          <Button variant="secondary" size="md" className="flex-1" disabled={picked.length !== 4} onClick={submit}>
            Submit
          </Button>
          <span className="w-[76px] text-right text-[12px] text-faint">
            {flash === 'one' ? 'One away' : flash === 'wrong' ? 'Not a group' : `${picked.length}/4`}
          </span>
        </div>
      )}
    </main>
  )
}
