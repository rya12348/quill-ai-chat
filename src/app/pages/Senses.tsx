import { Check, Copy } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { dayKey, dayNumber } from '../../shared/daily'
import { sensesFor, shareText, type SensesRound } from '../../shared/senses'
import { DailyTabs } from '../components/DailyTabs'
import { Button } from '../components/ui'
import { cx } from '../lib/cx'

/**
 * Two senses: five rounds of two definitions that one word answers. The three
 * wrong options each fit one of the two lines, so the answer is the word that
 * survives both.
 */
export function TwoSenses() {
  const day = useMemo(() => dayNumber(), [])
  const board = useMemo(() => sensesFor(), [])
  const storageKey = `ink-senses:${dayKey()}`
  const total = board.rounds.length

  const [picks, setPicks] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      const parsed: unknown = raw ? JSON.parse(raw) : null
      if (Array.isArray(parsed)) {
        return parsed
          .filter((value): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 4)
          .slice(0, total)
      }
    } catch {
      // Private mode: the board still plays, it just does not survive a reload.
    }
    return []
  })
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(picks))
    } catch {
      // Same as above.
    }
  }, [picks, storageKey])

  const marks = picks.map((choice, index) => choice === board.rounds[index]?.real)
  const score = marks.filter(Boolean).length
  const complete = total > 0 && picks.length === total

  const answer = useCallback(
    (choice: number) => {
      setPicks((list) => (list.length >= total ? list : [...list, choice]))
    },
    [total],
  )

  function share() {
    void navigator.clipboard?.writeText(shareText(day, marks)).then(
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
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Two senses</h1>
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">#{day}</span>
      </div>
      <div className="mt-2">
        <DailyTabs active="senses" />
      </div>
      <p className="mt-2 text-[13px] text-muted">One word means both of these. Three of the four only mean one.</p>

      <div className="mt-3 flex items-center gap-1.5">
        {board.rounds.map((round, index) => {
          const settled = index < marks.length
          const right = marks[index] === true
          return (
            <span
              key={`${index}:${round.options[round.real]}`}
              className={cx(
                'grid size-8 place-items-center rounded-[6px] border text-[11px] font-semibold',
                !settled
                  ? 'border-line bg-surface text-faint'
                  : right
                    ? 'border-accent bg-accent-soft text-fg'
                    : 'border-line bg-surface-2 text-muted',
              )}
            >
              {settled ? (right ? '✓' : '✕') : ''}
            </span>
          )
        })}
        <span className="ml-auto text-[12px] text-faint">
          {score}/{picks.length || 0}
        </span>
      </div>

      {complete ? (
        <div className="mt-4 rounded-tile border border-line bg-surface p-3">
          <p className="text-[15px] font-semibold text-fg">
            {score === total ? 'Every one.' : score === 0 ? 'None of them.' : `${score} of ${total}.`}
          </p>
          <p className="mt-1 text-[12px] text-faint">
            {score === total
              ? 'Five words that mean two things at once. New board at midnight.'
              : 'New board at midnight.'}
          </p>

          <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Answers</p>
          <dl className="mt-1.5 space-y-2">
            {board.rounds.map((round, index) => (
              <div key={`${index}:${round.options[round.real]}`}>
                <dt className={cx('text-[12.5px] font-semibold uppercase tracking-[0.1em]', marks[index] ? 'text-fg' : 'text-muted')}>
                  {round.options[round.real]}
                </dt>
                <dd className="mt-0.5 space-y-1">
                  {round.senses.map((sense) => (
                    <p key={sense} className="text-[12px] leading-snug text-muted">
                      {sense}
                    </p>
                  ))}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={share}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy score'}
            </Button>
          </div>
        </div>
      ) : picks.length < total ? (
        <div className="mt-3 rounded-tile border border-line bg-surface p-3">
          <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">
            Round {picks.length + 1} of {total}
          </p>
          <Round key={picks.length} round={board.rounds[picks.length]} onAnswer={answer} />
        </div>
      ) : null}

      {complete ? null : <p className="mt-3 text-[12px] text-faint">Tap the word that means both.</p>}
    </main>
  )
}

/** One round: the two meanings, then four words. */
function Round({ round, onAnswer }: { round: SensesRound; onAnswer: (choice: number) => void }) {
  const [choice, setChoice] = useState<number | null>(null)

  return (
    <div>
      <div className="mt-3 space-y-1.5">
        {round.senses.map((sense, index) => (
          <p
            key={sense}
            className="rounded-control border border-line bg-surface-2 px-2.5 py-2 text-[13px] leading-snug text-muted"
          >
            <span className="mr-1.5 font-semibold text-faint">{index + 1}</span>
            {sense}
          </p>
        ))}
      </div>

      <div className="mt-2.5 grid gap-1.5">
        {round.options.map((option, index) => {
          const settled = choice !== null
          const picked = choice === index
          const isReal = index === round.real
          return (
            <button
              key={option}
              type="button"
              disabled={settled}
              onClick={() => setChoice(index)}
              className={cx(
                'flex h-11 items-center justify-center rounded-control border px-2 text-[16px] font-semibold uppercase tracking-[0.16em] transition-colors',
                !settled
                  ? 'border-line bg-surface text-fg hover:border-line-strong hover:bg-surface-2'
                  : isReal
                    ? 'border-accent bg-accent-soft text-fg'
                    : picked
                      ? 'border-line bg-surface-2 text-faint line-through decoration-line-strong'
                      : 'border-line bg-surface text-faint',
              )}
            >
              {option}
            </button>
          )
        })}
      </div>

      {choice !== null ? (
        <div className="mt-2.5 flex items-center gap-2">
          <p className="text-[12px] text-muted">
            {choice === round.real ? 'Both lines. That is the one.' : `It was ${round.options[round.real]}`}
          </p>
          <Button variant="secondary" size="sm" className="ml-auto" onClick={() => onAnswer(choice)}>
            Next
          </Button>
        </div>
      ) : null}
    </div>
  )
}
