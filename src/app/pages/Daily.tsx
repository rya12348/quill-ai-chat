import { Check, Copy, Flag } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import {
  changedPositions,
  dayKey,
  dayNumber,
  isRung,
  isWord,
  ladderFor,
  shareText,
  starsFor,
  WORD_LENGTH,
} from '../../shared/ladder'
import { Button } from '../components/ui'
import { cx } from '../lib/cx'

const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']

/**
 * Word ladder with the goal in plain sight.
 *
 * Both ends are on the board — the start you were handed and the target you have
 * to reach — and each rung changes exactly one letter of the rung above it. Par
 * is the honest shortest route, measured by the script that built the day, so
 * the score is "how tight was your path", not "did you guess a hidden word".
 */
export function Daily() {
  const day = useMemo(() => dayNumber(), [])
  const ladder = useMemo(() => ladderFor(), [])
  const storageKey = `ink-ladder:${dayKey()}`

  const [rungs, setRungs] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      const parsed: unknown = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed)
        ? parsed.filter((entry): entry is string => typeof entry === 'string' && /^[a-z]{5}$/.test(entry))
        : []
    } catch {
      return []
    }
  })
  const [current, setCurrent] = useState('')
  const [toast, setToast] = useState('')
  const [shake, setShake] = useState(false)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(rungs))
    } catch {
      // Private mode: the ladder still works, it just does not survive a reload.
    }
  }, [rungs, storageKey])

  const solved = rungs.length > 0 && rungs[rungs.length - 1] === ladder.target
  const previous = rungs[rungs.length - 1] ?? ladder.start

  const flash = useCallback((message: string) => {
    setToast(message)
    setShake(true)
    window.setTimeout(() => setShake(false), 450)
    window.setTimeout(() => setToast((shown) => (shown === message ? '' : shown)), 1800)
  }, [])

  const press = useCallback(
    (key: string) => {
      if (solved) return
      if (key === 'enter') {
        if (current.length < WORD_LENGTH) return flash('Five letters')
        if (!isWord(current)) return flash(`${current.toUpperCase()} is not a word`)
        if (!isRung(previous, current)) return flash(`Change one letter of ${previous.toUpperCase()}`)
        setRungs((rows) => [...rows, current])
        setCurrent('')
        return
      }
      if (key === 'backspace') {
        setCurrent((word) => word.slice(0, -1))
        return
      }
      if (/^[a-z]$/.test(key)) setCurrent((word) => (word.length < WORD_LENGTH ? word + key : word))
    },
    [current, flash, previous, solved],
  )

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'Enter') {
        event.preventDefault()
        press('enter')
      } else if (event.key === 'Backspace') {
        event.preventDefault()
        press('backspace')
      } else if (/^[a-zA-Z]$/.test(event.key)) {
        press(event.key.toLowerCase())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press])

  function share() {
    void navigator.clipboard?.writeText(shareText(day, rungs, ladder.par)).then(
      () => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
      },
      () => undefined,
    )
  }

  const stars = starsFor(rungs.length, ladder.par)

  return (
    <main className="mx-auto flex w-full max-w-[400px] flex-col px-3 pb-8 pt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Ink ladder</h1>
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">#{day}</span>
      </div>

      <div className="mt-3 rounded-tile border border-line bg-surface px-3 py-2.5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">The goal</p>
        <p className="mt-1 flex items-center gap-2 text-[15px] font-semibold uppercase tracking-[0.02em] text-fg">
          {ladder.start}
          <span className="text-faint">→</span>
          <span className="text-accent">{ladder.target}</span>
        </p>
        <p className="mt-1 text-[12px] text-muted">
          Change one letter per rung. Par {ladder.par} — beat it for three stars.
        </p>
      </div>

      <div className="relative mt-4">
        {toast ? (
          <div className="pointer-events-none absolute -top-2 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-control bg-fg px-3 py-1.5 text-[12px] font-semibold text-bg shadow-pop">
            {toast}
          </div>
        ) : null}

        <div className={cx('grid gap-1', shake && 'animate-[ink-row-shake_420ms_ease]')} role="list" aria-label="Your ladder">
          <Row word={ladder.start} label="start" tone="muted" />

          {rungs.map((word, index) => (
            <Row
              key={`${word}-${index}`}
              word={word}
              changed={changedPositions(index === 0 ? ladder.start : (rungs[index - 1] ?? ladder.start), word)}
              tone={word === ladder.target ? 'target' : 'rung'}
            />
          ))}

          {solved ? null : (
            <Row
              word={current.padEnd(WORD_LENGTH, ' ')}
              tone="active"
              changed={current.length === WORD_LENGTH ? changedPositions(previous, current) : []}
            />
          )}

          {/* Once you are standing on the target, that row is already the last rung. */}
          {solved ? null : <Row word={ladder.target} label="target" tone="target" />}
        </div>
      </div>

      {solved ? (
        <div className="mt-4 rounded-tile border border-line bg-surface p-3">
          <p className="text-[13px] text-muted">
            Reached <span className="font-semibold uppercase text-fg">{ladder.target}</span> in{' '}
            <span className="font-semibold text-fg">{rungs.length}</span> rung{rungs.length === 1 ? '' : 's'}. Par {ladder.par}.
          </p>
          <p className="mt-1 text-[15px] tracking-[0.1em] text-accent">
            {'★'.repeat(stars)}
            <span className="text-faint">{'☆'.repeat(3 - stars)}</span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={share}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy score'}
            </Button>
            <span className="text-[12px] text-faint">New ladder at midnight.</span>
          </div>
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-1.5 text-[12px] text-faint">
          <Flag className="size-3.5" />
          {rungs.length} rung{rungs.length === 1 ? '' : 's'} so far · save {Math.max(ladder.par - rungs.length, 0)} to hit par
        </p>
      )}

      <div className="mt-4 grid gap-1.5">
        {KEYS.map((row, rowIndex) => (
          <div key={row} className="flex justify-center gap-1.5">
            {rowIndex === 2 ? (
              <button
                type="button"
                onClick={() => press('enter')}
                className="h-11 flex-1 rounded-tile border border-line bg-surface text-[11px] font-semibold uppercase tracking-[0.08em] text-muted active:bg-surface-2 sm:flex-none sm:w-[52px]"
              >
                Enter
              </button>
            ) : null}
            {row.split('').map((letter) => (
              <button
                key={letter}
                type="button"
                onClick={() => press(letter)}
                className="h-11 flex-1 rounded-tile border border-line bg-surface text-[15px] font-semibold uppercase text-fg transition-colors active:scale-[0.97]"
              >
                {letter}
              </button>
            ))}
            {rowIndex === 2 ? (
              <button
                type="button"
                onClick={() => press('backspace')}
                aria-label="Delete"
                className="h-11 flex-1 rounded-tile border border-line bg-surface text-[13px] font-semibold text-muted active:bg-surface-2 sm:flex-none sm:w-[52px]"
              >
                ⌫
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </main>
  )
}

type Tone = 'muted' | 'rung' | 'active' | 'target'

const TONE: Record<Tone, string> = {
  muted: 'border-line bg-transparent text-muted',
  rung: 'border-line bg-surface text-fg',
  active: 'border-line-strong bg-surface text-fg',
  target: 'border-accent/70 bg-accent-soft text-fg',
}

function Row({ word, label, tone, changed = [] }: { word: string; label?: string; tone: Tone; changed?: number[] }) {
  return (
    <div className="flex items-center gap-2" role="listitem">
      <div className="grid flex-1 grid-cols-5 gap-1">
        {word.split('').map((letter, index) => (
          <div
            key={index}
            aria-label={`${letter.trim() || 'empty'}${changed.includes(index) ? ', changed' : ''}`}
            className={cx(
              'grid aspect-square place-items-center rounded-tile border text-[20px] font-semibold uppercase',
              TONE[tone],
              changed.includes(index) && tone !== 'target' && 'border-accent/70',
            )}
          >
            {letter.trim()}
          </div>
        ))}
      </div>
      <span className="w-[38px] shrink-0 text-[10px] font-semibold uppercase tracking-[0.1em] text-faint">{label ?? ''}</span>
    </div>
  )
}
