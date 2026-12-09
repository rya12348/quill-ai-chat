import { Check, Copy } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { dayKey, dayNumber } from '../../shared/daily'
import { fakeFor, shareText, type FakeRound } from '../../shared/fake'
import { ChallengeBar, ChallengeNotice } from '../components/ChallengeBar'
import { DailyTabs } from '../components/DailyTabs'
import { Button } from '../components/ui'
import { cx } from '../lib/cx'

/**
 * Real or fake: five rounds of four words, exactly one of which is in the
 * dictionary. The three others are two real headwords spliced together, so all
 * four look equally impossible — and every round ends by telling you what the
 * real one means.
 */
export function RealOrFake() {
  const day = useMemo(() => dayNumber(), [])
  const board = useMemo(() => fakeFor(), [])
  const storageKey = `ink-fake:${dayKey()}`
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
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Real or fake</h1>
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">#{day}</span>
      </div>
      <div className="mt-2">
        <DailyTabs active="fake" />
      </div>
      <ChallengeNotice done={complete} />
      <p className="mt-2 text-[13px] text-muted">Four words that all look made up. One of them is real.</p>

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
            {score === total ? 'Every one.' : score === 0 ? 'All fakes.' : `${score} of ${total}.`}
          </p>
          <p className="mt-1 text-[12px] text-faint">
            {score === total
              ? 'Five obscure words, five right picks. New board at midnight.'
              : 'The real one is a word in the dictionary. New board at midnight.'}
          </p>

          <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Words from today</p>
          <dl className="mt-1.5 space-y-2">
            {board.rounds.map((round, index) => (
              <div key={`${index}:${round.options[round.real]}`}>
                <dt className={cx('text-[12.5px] font-semibold uppercase tracking-[0.1em]', marks[index] ? 'text-fg' : 'text-muted')}>
                  {round.options[round.real]}
                </dt>
                <dd className="mt-0.5 text-[12px] leading-snug text-muted">{round.meaning}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={share}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy score'}
            </Button>
            <ChallengeBar score={score} total={total} done={complete} />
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

      {complete ? null : <p className="mt-3 text-[12px] text-faint">Pick the one word that is really a word.</p>}
    </main>
  )
}

/** One round: tap a word, read what it was, move on. */
function Round({ round, onAnswer }: { round: FakeRound; onAnswer: (choice: number) => void }) {
  const [choice, setChoice] = useState<number | null>(null)

  return (
    <div>
      <div className="mt-3 grid gap-1.5">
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
                'flex h-12 items-center justify-center rounded-control border px-2 text-[17px] font-semibold uppercase tracking-[0.16em] transition-colors',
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
        <div className="mt-3 rounded-control border border-line bg-surface-2 p-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
            {choice === round.real ? 'Right — that one is real' : `It was ${round.options[round.real]}`}
          </p>
          <p className="mt-1 text-[13px] leading-snug text-muted">
            <span className="font-semibold uppercase tracking-[0.08em] text-fg">{round.options[round.real]}</span>{' '}
            {round.meaning}
          </p>
          <Button variant="secondary" size="sm" className="mt-2 w-full" onClick={() => onAnswer(choice)}>
            Next
          </Button>
        </div>
      ) : null}
    </div>
  )
}
