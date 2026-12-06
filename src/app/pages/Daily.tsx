import { Check, Copy, Droplet } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import {
  changedPositions,
  dayKey,
  dayNumber,
  isRung,
  isWord,
  ladderFor,
  MAX_INK,
  shareText,
  starsFor,
  TARGET,
  WORD_LENGTH,
} from '../../shared/ladder'
import { Button } from '../components/ui'
import { cx } from '../lib/cx'

const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']
const GOAL = TARGET.toUpperCase()

/**
 * One destination, six rungs of ink.
 *
 * The word at the end is always the same — SCORE — so the puzzle is not "find
 * today's mystery word" and not a stroll to whatever the calendar picked: it is
 * a budget. Each rung changes exactly one letter of the rung above it, every
 * rung costs ink, and the ladder ends when you either stand on the goal or run
 * dry. Par is the measured shortest route from today's start.
 */
export function Daily() {
  const day = useMemo(() => dayNumber(), [])
  const ladder = useMemo(() => ladderFor(), [])
  const storageKey = `ink-ladder:${dayKey()}`

  const [rungs, setRungs] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      const parsed: unknown = raw ? JSON.parse(raw) : []
      const kept = Array.isArray(parsed)
        ? parsed.filter((entry): entry is string => typeof entry === 'string' && /^[a-z]{5}$/.test(entry))
        : []
      return kept.slice(0, MAX_INK)
    } catch {
      return []
    }
  })
  const [current, setCurrent] = useState('')

  // The keydown listener fires between renders, so the rules are checked against
  // the refs rather than the closures: a guess entered faster than React paints
  // must still be judged against the row it was typed over.
  const rungsRef = useRef(rungs)
  const currentRef = useRef('')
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

  const solved = rungs.length > 0 && rungs[rungs.length - 1] === TARGET
  const outOfInk = !solved && rungs.length >= MAX_INK
  const finished = solved || outOfInk
  const inkLeft = Math.max(MAX_INK - rungs.length, 0)
  const previous = rungs[rungs.length - 1] ?? ladder.start

  const flash = useCallback((message: string) => {
    setToast(message)
    setShake(true)
    window.setTimeout(() => setShake(false), 450)
    window.setTimeout(() => setToast((shown) => (shown === message ? '' : shown)), 1800)
  }, [])

  const setWord = useCallback((next: string) => {
    currentRef.current = next
    setCurrent(next)
  }, [])

  const press = useCallback(
    (key: string) => {
      const rows = rungsRef.current
      const word = currentRef.current
      const above = rows[rows.length - 1] ?? ladder.start
      if (rows[rows.length - 1] === TARGET || rows.length >= MAX_INK) return

      if (key === 'enter') {
        if (word.length < WORD_LENGTH) return flash('Five letters')
        if (!isWord(word)) return flash(`${word.toUpperCase()} is not a word`)
        if (!isRung(above, word)) return flash(`Change one letter of ${above.toUpperCase()}`)
        const nextRows = [...rows, word]
        rungsRef.current = nextRows
        setRungs(nextRows)
        setWord('')
        return
      }
      if (key === 'backspace') {
        setWord(word.slice(0, -1))
        return
      }
      if (/^[a-z]$/.test(key) && word.length < WORD_LENGTH) setWord(word + key)
    },
    [flash, ladder.start, setWord],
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
    void navigator.clipboard?.writeText(shareText(day, rungs, ladder.par, solved)).then(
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
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Every ladder ends at</p>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Par {ladder.par}</p>
        </div>
        <p className="mt-1 flex items-center gap-2 text-[17px] font-semibold uppercase tracking-[0.02em] text-accent">
          {GOAL}
        </p>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">
          Start at <span className="font-semibold uppercase text-fg">{ladder.start}</span>, change one letter per rung,
          and land on {GOAL} before the ink runs out.
        </p>
        <div className="mt-2 flex items-center gap-1.5">
          {Array.from({ length: MAX_INK }).map((_, index) => (
            <Droplet
              key={index}
              aria-hidden
              className={cx('size-3.5', index < inkLeft ? 'text-accent' : 'text-line-strong/50')}
            />
          ))}
          <span className="ml-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">
            {inkLeft} ink left
          </span>
        </div>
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
              tone={word === TARGET ? 'target' : 'rung'}
            />
          ))}

          {finished ? null : (
            <Row
              word={current.padEnd(WORD_LENGTH, ' ')}
              tone="active"
              changed={current.length === WORD_LENGTH ? changedPositions(previous, current) : []}
            />
          )}

          {solved ? null : <Row word={GOAL.toLowerCase()} label="goal" tone="target" />}
        </div>
      </div>

      {finished ? (
        <div className="mt-4 rounded-tile border border-line bg-surface p-3">
          {solved ? (
            <p className="text-[13px] text-muted">
              On the goal in <span className="font-semibold text-fg">{rungs.length}</span> rung
              {rungs.length === 1 ? '' : 's'}, {inkLeft} ink to spare. Par {ladder.par}.
            </p>
          ) : (
            <p className="text-[13px] text-muted">
              Out of ink. You stopped at <span className="font-semibold uppercase text-fg">{previous}</span> — the goal
              was <span className="font-semibold uppercase text-fg">{GOAL}</span>.
            </p>
          )}
          <p className="mt-1 text-[15px] tracking-[0.1em] text-accent">
            {solved ? '★'.repeat(stars) : ''}
            <span className="text-faint">{'☆'.repeat(solved ? 3 - stars : 3)}</span>
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={share}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy score'}
            </Button>
            <span className="text-[12px] text-faint">New start word at midnight.</span>
          </div>
        </div>
      ) : null}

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
