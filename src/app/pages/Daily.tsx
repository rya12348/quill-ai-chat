import { Check, Copy } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { dayKey, dayNumber, shareText, tangleFor } from '../../shared/tangle'
import { ChallengeBar, ChallengeNotice } from '../components/ChallengeBar'
import { DailyTabs } from '../components/DailyTabs'
import { Button } from '../components/ui'
import { cx } from '../lib/cx'

/**
 * Ink's daily: five scrambled words, one gold letter each, and a sixth word
 * their gold letters spell once you untangle them.
 *
 * Nothing like the dailies it sits next to. There is no hidden word to guess
 * with colour feedback, no sixteen words to sort into four groups and no chain
 * of one-letter changes to keep alive: every step is an anagram with every
 * letter already in front of you, and the gold thread running through the five
 * is what ties them into one puzzle.
 */
type Progress = { solved: number[]; final: boolean }

export function Daily() {
  const day = useMemo(() => dayNumber(), [])
  const tangle = useMemo(() => tangleFor(), [])
  const storageKey = `ink-tangle:${dayKey()}`
  const total = tangle.words.length

  const [progress, setProgress] = useState<Progress>(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      const parsed: unknown = raw ? JSON.parse(raw) : null
      if (parsed && typeof parsed === 'object') {
        const record = parsed as { solved?: unknown; final?: unknown }
        const seen = new Set<number>()
        if (Array.isArray(record.solved)) {
          for (const value of record.solved) {
            if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < total) seen.add(value)
          }
        }
        return { solved: [...seen], final: record.final === true }
      }
    } catch {
      // Private mode: the tangle still plays, it just does not survive a reload.
    }
    return { solved: [], final: false }
  })
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(progress))
    } catch {
      // Same as above.
    }
  }, [progress, storageKey])

  /** The first word still tangled, so a reload picks up where it left off. */
  const current = useMemo(
    () => tangle.words.findIndex((_, index) => !progress.solved.includes(index)),
    [progress.solved, tangle.words],
  )

  const solveWord = useCallback((index: number) => {
    setProgress((state) =>
      state.solved.includes(index) ? state : { ...state, solved: [...state.solved, index] },
    )
  }, [])

  const solveFinal = useCallback(() => setProgress((state) => ({ ...state, final: true })), [])

  const allWords = total > 0 && progress.solved.length === total
  const complete = allWords && progress.final

  function share() {
    void navigator.clipboard?.writeText(shareText(day, progress.solved.length, total, progress.final)).then(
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
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Tangle</h1>
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">#{day}</span>
      </div>
      <div className="mt-2">
        <DailyTabs active="tangle" />
      </div>
      <ChallengeNotice done={complete} />
      <p className="mt-2 text-[13px] text-muted">
        Five scrambled words. Each one hides a gold letter — the five make the last word.
      </p>

      <div className="mt-3 flex items-center gap-1.5">
        {tangle.words.map((word, index) => {
          const done = progress.solved.includes(index)
          return (
            <span
              key={`${index}:${word.answer}`}
              className={cx(
                'grid size-8 place-items-center rounded-[6px] border text-[13px] font-semibold uppercase',
                done ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-surface text-faint',
              )}
            >
              {done ? word.key : ''}
            </span>
          )
        })}
        <span className="ml-auto text-[12px] text-faint">
          {progress.solved.length}/{total}
        </span>
      </div>

      {complete ? (
        <div className="mt-4 rounded-tile border border-line bg-surface p-3">
          <p className="text-[15px] font-semibold text-fg">Cracked it — {tangle.final.toLowerCase()}.</p>
          <p className="mt-1 text-[12px] text-faint">Five words and the one their gold letters spelled. New tangle at midnight.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={share}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy score'}
            </Button>
            <ChallengeBar score={progress.solved.length} total={total} done={complete} />
          </div>
        </div>
      ) : allWords ? (
        <div className="mt-3 rounded-tile border border-line bg-surface p-3">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">Last one · five gold letters</p>
          <Speller
            letters={tangle.words.map((word) => word.key).join('')}
            answer={tangle.final}
            gold
            onSolve={solveFinal}
          />
        </div>
      ) : current >= 0 ? (
        <div className="mt-3 rounded-tile border border-line bg-surface p-3">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">
            Word {current + 1} of {total} · {tangle.words[current].answer.length} letters
          </p>
          <Speller
            key={current}
            letters={tangle.words[current].tiles}
            answer={tangle.words[current].answer}
            onSolve={() => solveWord(current)}
          />
        </div>
      ) : null}

      {complete ? null : (
        <p className="mt-3 text-[12px] text-faint">Tap the letters in order. Tap a placed letter to take it back.</p>
      )}
    </main>
  )
}

/**
 * One anagram board: the answer slots above, the scrambled tiles below. Tapping
 * a tile fills the next slot; tapping a filled slot puts its letter back.
 */
function Speller({
  letters,
  answer,
  gold = false,
  onSolve,
}: {
  letters: string
  answer: string
  gold?: boolean
  onSolve: () => void
}) {
  const [picked, setPicked] = useState<number[]>([])
  const [wrong, setWrong] = useState(false)
  const spelled = picked.map((index) => letters[index] ?? '').join('')

  useEffect(() => {
    if (spelled.length !== letters.length) return

    if (spelled === answer) {
      const timer = window.setTimeout(onSolve, 260)
      return () => window.clearTimeout(timer)
    }

    setWrong(true)
    const timer = window.setTimeout(() => {
      setWrong(false)
      setPicked([])
    }, 420)
    return () => window.clearTimeout(timer)
  }, [spelled, letters.length, answer, onSolve])

  return (
    <div>
      <div className="mt-3 flex justify-center gap-1.5">
        {Array.from({ length: letters.length }).map((_, slot) => {
          const index = picked[slot]
          const letter = index === undefined ? '' : (letters[index] ?? '')
          return (
            <button
              key={slot}
              type="button"
              disabled={index === undefined}
              onClick={() => setPicked((list) => list.filter((_, at) => at !== slot))}
              aria-label={letter ? `Take back ${letter}` : 'Empty slot'}
              className={cx(
                'grid size-10 place-items-center rounded-[7px] border text-[17px] font-semibold uppercase',
                letter ? 'border-accent bg-accent-soft text-fg' : wrong ? 'border-accent bg-surface-2' : 'border-line bg-surface-2',
              )}
            >
              {letter}
            </button>
          )
        })}
      </div>

      <div className={cx('mt-2 flex flex-wrap justify-center gap-1.5', wrong && 'animate-pulse')}>
        {[...letters].map((letter, index) => {
          const used = picked.includes(index)
          return (
            <button
              key={index}
              type="button"
              disabled={used}
              onClick={() => setPicked((list) => [...list, index])}
              className={cx(
                'size-10 rounded-[7px] border text-[17px] font-semibold uppercase transition-opacity',
                used
                  ? 'border-line bg-surface text-faint opacity-30'
                  : gold
                    ? 'border-accent/50 bg-accent-soft text-fg'
                    : 'border-line bg-surface-2 text-fg',
              )}
            >
              {letter}
            </button>
          )
        })}
      </div>
    </div>
  )
}
