import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

// The mascot from poople.io, inlined as a data URI: a request for a PNG file
// can pick up a stale shell from a cache between here and the reader, and a
// broken image on the word Poople is not a good look.
import poopleMark from '../assets/poople.png?inline'

import { isRung, poopleFor, poopleShare, dayNumber } from '../../shared/poople'
import { cx } from '../lib/cx'
import { loadWordList } from '../lib/word-list'

/**
 * Poople, copied from the daily word ladder at poople.io — the same board,
 * the same input, the same tells.
 *
 * The real page has no submit button: letters type into the bottom row of
 * boxes, and the keyboard's Enter commits them — a Wordle keyboard with an
 * ⌫ key, physical keys doing the same. A box flips brown when its letter
 * matches the POOP letter sitting in that column, which is the only
 * highlight the real game gives you. A wrong rung wiggles and says which
 * rule it broke — "Not in word list" or "Not one letter different" — for a
 * second, then the row clears. Reaching POOP says Congratulations! and
 * offers Copy results.
 */

type Progress = { path: string[]; done: boolean }

const POOP = 'POOP'
const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']

/** The two refusals the real ladder gives, in its own words. */
type Reject = 'Not in word list' | 'Not one letter different'

export function Poople() {
  const day = useMemo(() => dayNumber(), [])
  const { word: start, best } = useMemo(() => poopleFor(), [])
  const storageKey = `ink-poople:${day}`

  const [path, setPath] = useState<Progress>({ path: [start], done: false })
  const [typed, setTyped] = useState('')
  const [list, setList] = useState<Set<string> | null>(null)
  const [reject, setReject] = useState('')
  const [wiggling, setWiggling] = useState(false)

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

  const flash = useCallback((message: Reject) => {
    setReject(message)
    setWiggling(true)
    // The real board stops wiggling quickly and drops the message after a second.
    window.setTimeout(() => setWiggling(false), 250)
    window.setTimeout(() => setReject(''), 1000)
  }, [])

  const commit = useCallback(() => {
    const word = typed.toUpperCase()
    if (!list || !word) return
    setTyped('')
    if (word.length !== 4) return
    if (!list.has(word)) return flash('Not in word list')
    if (!isRung(current, word, list)) return flash('Not one letter different')
    persist({ path: [...path.path, word], done: word === POOP })
  }, [current, flash, list, path.path, persist, typed])

  // The keyboard: letters into the bottom row, Enter commits, ⌫ deletes.
  const press = useCallback(
    (key: string) => {
      if (won) return
      if (key === 'Enter') return commit()
      if (key === 'Backspace') return setTyped((currentTyped) => currentTyped.slice(0, -1))
      if (/^[A-Z]$/.test(key)) setTyped((currentTyped) => (currentTyped.length < 4 ? currentTyped + key : currentTyped))
    },
    [commit, won],
  )

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'Enter') return press('Enter')
      if (event.key === 'Backspace') return press('Backspace')
      const letter = event.key.toUpperCase()
      if (/^[A-Z]$/.test(letter)) press(letter)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const copyResults = async () => {
    try {
      await navigator.clipboard?.writeText(poopleShare(day, steps, best, current === POOP))
    } catch {
      // A clipboard that refuses is not worth an error row.
    }
  }

  /** One box of the ladder: brown when the letter matches POOP's column. */
  const box = (letter: string, column: number) => {
    const matches = letter !== '' && letter.toLowerCase() === POOP[column].toLowerCase()
    return (
      <span
        key={column}
        className={cx(
          'poople-box grid size-[60px] place-items-center border-2 text-[26px] font-bold uppercase',
          matches && 'poople-box-highlight',
        )}
      >
        {letter}
      </span>
    )
  }

  return (
    <main className="poople mx-auto flex w-full max-w-[480px] flex-1 flex-col items-center px-3 pb-10 pt-6 text-center">
      <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">
        <Link to="/times" className="hover:text-fg">Ink Times</Link> · #{day}
      </p>
      <h1 className="mt-1 flex items-center justify-center gap-2 font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">
        <img src={poopleMark} alt="" width={26} height={26} />
        Poople
      </h1>
      <p className="mt-1.5 max-w-[420px] text-[13px] text-muted">
        Walk <strong className="text-fg">{start}</strong> to <strong className="text-fg">{POOP}</strong>. Each word must be
        exactly one letter different from the last, and the fewest steps wins the day.
      </p>

      {/* The ladder: every word so far, then the row being typed. */}
      <div className={cx('mt-5 flex flex-col items-center gap-1.5', wiggling && 'animate-[shake_0.25s_ease-in-out]')} aria-live="polite">
        {path.path.map((rung, index) => (
          <div key={index} className="flex gap-1.5">
            {rung.split('').map((letter, column) => box(letter, column))}
          </div>
        ))}
        {!won && (
          <div className="flex gap-1.5">
            {Array.from({ length: 4 }, (_, column) => box(typed[column] ?? '', column))}
          </div>
        )}
      </div>

      <p className="mt-2 h-5 text-[12.5px] font-medium" style={{ color: 'var(--pp-error)' }} role="alert">
        {reject}
      </p>

      {won ? (
        <div className="mt-3 flex flex-col items-center gap-3">
          <p className="font-display text-[18px] font-semibold text-fg">Congratulations!</p>
          <p className="text-[13px] text-muted">
            {steps === best ? 'The shortest path.' : `You took ${steps} steps; the shortest is ${best}.`}
          </p>
          <button
            type="button"
            onClick={() => void copyResults()}
            className="h-10 rounded-control border-2 border-line-strong px-5 text-[13px] font-semibold text-fg transition-colors hover:bg-surface-2"
          >
            Copy results
          </button>
          <pre className="select-all whitespace-pre-wrap rounded-tile border border-line bg-surface p-3 text-left text-[13px] leading-6 text-muted">
            {poopleShare(day, steps, best, current === POOP)}
          </pre>
        </div>
      ) : (
        <div className="mt-3 flex w-full max-w-[440px] flex-col items-center gap-1.5" role="group" aria-label="Keyboard">
          {KEY_ROWS.map((row, rowIndex) => (
            <div key={rowIndex} className="flex w-full justify-center gap-1">
              {rowIndex === 2 && (
                <button
                  type="button"
                  onClick={() => press('Enter')}
                  className="grid h-[52px] flex-[1.6] place-items-center rounded-[6px] bg-surface-2 text-[11px] font-bold uppercase text-fg transition-colors hover:bg-raised"
                >
                  Enter
                </button>
              )}
              {row.split('').map((letter) => (
                <button
                  key={letter}
                  type="button"
                  onClick={() => press(letter.toUpperCase())}
                  className="grid h-[52px] flex-1 place-items-center rounded-[6px] bg-surface-2 text-[15px] font-semibold uppercase text-fg transition-colors hover:bg-raised"
                >
                  {letter}
                </button>
              ))}
              {rowIndex === 2 && (
                <button
                  type="button"
                  onClick={() => press('Backspace')}
                  className="grid h-[52px] flex-[1.6] place-items-center rounded-[6px] bg-surface-2 text-[14px] font-bold text-fg transition-colors hover:bg-raised"
                  aria-label="Backspace"
                >
                  ⌫
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  )
}
