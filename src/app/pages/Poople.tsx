import { CornerDownLeft, Trophy } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { ChallengeBar } from '../components/ChallengeBar'
import { isRung, poopleFor, poopleShare, dayNumber } from '../../shared/poople'
import { cx } from '../lib/cx'
import { loadWordList } from '../lib/word-list'

/**
 * Poople, Ink's word ladder: a four-letter word a day, and the walk to POOP —
 * one letter different every rung, every rung a real word. The board is the
 * same for everyone; the score is how few steps the walk took. Copied from
 * the daily ladder the Poople site runs, on Ink's own word list.
 */

type Progress = { path: string[]; done: boolean }

export function Poople() {
  const day = useMemo(() => dayNumber(), [])
  const { word: start, best } = useMemo(() => poopleFor(), [])
  const storageKey = `ink-poople:${day}`

  const [path, setPath] = useState<Progress>({ path: [start], done: false })
  const [typed, setTyped] = useState('')
  const [list, setList] = useState<Set<string> | null>(null)
  const [note, setNote] = useState('')

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) {
        const saved = JSON.parse(raw) as Progress
        if (Array.isArray(saved?.path) && saved.path[0] === start) setPath(saved)
      }
    } catch {
      // A broken record starts the ladder fresh.
    }
    void loadWordList().then(setList)
  }, [storageKey, start])

  const current = path.path[path.path.length - 1]
  const steps = path.path.length - 1
  const won = path.done

  const persist = (next: Progress) => {
    setPath(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // Private mode: the ladder plays but does not survive a reload.
    }
  }

  const say = (message: string) => {
    setNote(message)
    window.setTimeout(() => setNote((currentNote) => (currentNote === message ? '' : currentNote)), 2400)
  }

  const submit = () => {
    const word = typed.toUpperCase()
    setTyped('')
    if (won) return
    if (!list) return
    if (path.path.includes(word)) return say('Already on the ladder.')
    if (!isRung(current, word, list)) return say('One letter different, and a real word.')
    const next: Progress = { path: [...path.path, word], done: word === 'POOP' }
    persist(next)
    if (word === 'POOP') say('You made it.')
  }

  // A keyboard types the next rung: letters, backspace, enter.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'Enter') return submit()
      if (event.key === 'Backspace') return setTyped((currentTyped) => currentTyped.slice(0, -1))
      const letter = event.key.toUpperCase()
      if (/^[A-Z]$/.test(letter)) setTyped((currentTyped) => (currentTyped.length < 4 ? currentTyped + letter : currentTyped))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-3 pb-10 pt-6">
      <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">
        <Link to="/times" className="hover:text-fg">Ink Times</Link> · #{day}
      </p>
      <h1 className="mt-1 font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Poople</h1>
      <p className="mt-1.5 text-[13px] text-muted">
        Walk <strong className="text-fg">{start}</strong> to <strong className="text-fg">POOP</strong>: change exactly one
        letter at a time, and every rung must be a real word. The fewest steps wins the day.
      </p>

      {won ? (
        <div className="mt-4">
          <div className="flex items-center gap-3 rounded-tile border border-line bg-surface p-3.5">
            <Trophy className={cx('size-6 shrink-0', steps === best ? 'text-accent' : 'text-muted')} />
            <div>
              <p className="font-display text-[16px] font-semibold text-fg">
                {steps === best ? 'The shortest path — perfect.' : `${steps} steps. The shortest was ${best}.`}
              </p>
              <p className="mt-0.5 text-[12.5px] text-muted">Come back tomorrow for a new start.</p>
            </div>
          </div>
          <div className="mt-3">
            <ChallengeBar score={steps} total={best} done />
          </div>
          <pre className="mt-3 select-all whitespace-pre-wrap rounded-tile border border-line bg-surface p-3 text-[13px] leading-6 text-muted">
            {poopleShare(day, steps, best, true)}
          </pre>
        </div>
      ) : (
        <>
          {/* The ladder so far, ending at today's typed rung. */}
          <div className="mt-4 flex flex-col items-center gap-1" aria-live="polite">
            {path.path.map((rung) => (
              <div key={rung} className="flex gap-1.5">
                {rung.split('').map((letter, index) => {
                  const previous = path.path[path.path.length - 2]
                  const changed = previous && previous[index] !== letter
                  return (
                    <span
                      key={index}
                      className={cx(
                        'grid size-11 place-items-center rounded-[10px] text-[18px] font-bold uppercase',
                        rung === 'POOP' ? 'bg-accent text-bg' : changed ? 'bg-accent/20 text-accent' : 'bg-surface text-fg',
                      )}
                    >
                      {letter}
                    </span>
                  )
                })}
              </div>
            ))}
            <div className="mt-1 flex gap-1.5">
              {Array.from({ length: 4 }, (_, index) => (
                <span
                  key={index}
                  className={cx(
                    'grid size-11 place-items-center rounded-[10px] border border-dashed border-line-strong text-[18px] font-bold uppercase text-fg',
                    typed[index] && 'border-solid border-fg bg-surface text-fg',
                  )}
                >
                  {typed[index] ?? (typed[index] ? undefined : '')}
                </span>
              ))}
            </div>
          </div>
          <p className="mt-2 h-5 text-center text-[12.5px] font-medium text-muted">{note}</p>

          <button
            type="button"
            onClick={submit}
            disabled={!list || typed.length !== 4}
            className="mx-auto mt-2 flex h-10 items-center gap-1.5 rounded-control bg-fg px-5 text-[13px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <CornerDownLeft className="size-4" /> Add rung
          </button>
          <button
            type="button"
            onClick={() => setTyped((currentTyped) => currentTyped.slice(0, -1))}
            className="mx-auto mt-2 text-[12.5px] font-medium text-muted transition-colors hover:text-fg"
          >
            backspace
          </button>
        </>
      )}
    </main>
  )
}
