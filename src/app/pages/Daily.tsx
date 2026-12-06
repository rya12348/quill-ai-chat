import { Check, Copy } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import {
  answerFor,
  carriedPositions,
  dayKey,
  dayNumber,
  gradeGuess,
  isWord,
  MAX_GUESSES,
  shareText,
  WORD_LENGTH,
  type Grade,
} from '../../shared/wordle'
import { Button } from '../components/ui'
import { cx } from '../lib/cx'

const TILE: Record<Grade, string> = {
  correct: 'border-[#4a8a52] bg-[#4a8a52] text-white',
  present: 'border-[#b08d2a] bg-[#b08d2a] text-white',
  absent: 'border-[#57544d] bg-[#57544d] text-white',
}

const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm']

/**
 * Word, six tries, five letters.
 *
 * The board and the keyboard are the whole page: anything else belongs under
 * them. The answer comes from the date, so every reader gets the same word
 * without a server, and the day's guesses live in `localStorage` so a reload
 * cannot buy a fresh six.
 */
export function Daily() {
  const day = useMemo(() => dayNumber(), [])
  const answer = useMemo(() => answerFor(), [])
  const storageKey = `ink-word:${dayKey()}`

  const [guesses, setGuesses] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      const parsed: unknown = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed)
        ? parsed.filter((entry): entry is string => typeof entry === 'string' && /^[a-z]{5}$/.test(entry)).slice(0, MAX_GUESSES)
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
      localStorage.setItem(storageKey, JSON.stringify(guesses))
    } catch {
      // Private mode: the board still works, it just does not survive a reload.
    }
  }, [guesses, storageKey])

  const solved = guesses.length > 0 && guesses[guesses.length - 1] === answer
  const finished = solved || guesses.length >= MAX_GUESSES

  const flash = useCallback((message: string) => {
    setToast(message)
    setShake(true)
    window.setTimeout(() => setShake(false), 450)
    window.setTimeout(() => setToast((shown) => (shown === message ? '' : shown)), 1600)
  }, [])

  const press = useCallback(
    (key: string) => {
      if (finished) return
      if (key === 'enter') {
        if (current.length < WORD_LENGTH) return flash('Not enough letters')
        if (!isWord(current)) return flash('Not in the word list')
        // The answer itself always lands: a rule that could refuse the winning
        // row would leave the board with nothing to press.
        const previous = guesses[guesses.length - 1]
        if (previous && current !== answer && carriedPositions(previous, current).length === 0) {
          return flash(`Keep a letter of ${previous.toUpperCase()} in the same spot`)
        }
        setGuesses((rows) => [...rows, current])
        setCurrent('')
        return
      }
      if (key === 'backspace') {
        setCurrent((word) => word.slice(0, -1))
        return
      }
      if (/^[a-z]$/.test(key)) setCurrent((word) => (word.length < WORD_LENGTH ? word + key : word))
    },
    [answer, current, finished, flash, guesses],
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

  /** The best grade each letter has earnt, so the keyboard never downgrades a green. */
  const keyboard = useMemo(() => {
    const best: Record<string, Grade> = {}
    const rank: Record<Grade, number> = { absent: 1, present: 2, correct: 3 }
    for (const guess of guesses) {
      gradeGuess(answer, guess).forEach((grade, index) => {
        const letter = guess[index] ?? ''
        if (!letter) return
        const known = best[letter]
        if (!known || rank[grade] > rank[known]) best[letter] = grade
      })
    }
    return best
  }, [answer, guesses])

  function share() {
    void navigator.clipboard?.writeText(shareText(day, guesses, answer, solved)).then(
      () => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
      },
      () => undefined,
    )
  }

  const rows = Array.from({ length: MAX_GUESSES }).map((_, rowIndex) => {
    const guess = guesses[rowIndex]
    if (guess) return { letters: guess.split(''), grades: gradeGuess(answer, guess) }
    if (rowIndex === guesses.length && !finished) {
      return { letters: current.padEnd(WORD_LENGTH, ' ').split(''), grades: null }
    }
    return { letters: Array.from({ length: WORD_LENGTH }).map(() => ' '), grades: null }
  })

  return (
    <main className="mx-auto flex w-full max-w-[420px] flex-col px-3 pb-8 pt-6">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Ink word</h1>
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">#{day}</span>
      </div>
      <p className="mt-1 text-[13px] text-muted">
        Six tries, five letters, green is right. Every row keeps a letter of the row above it in the same spot.
      </p>

      <div className="relative mt-4">
        {toast ? (
          <div className="pointer-events-none absolute -top-1 left-1/2 z-10 -translate-x-1/2 rounded-control bg-fg px-3 py-1.5 text-[12px] font-semibold text-bg shadow-pop">
            {toast}
          </div>
        ) : null}

        {guesses.length > 0 && !finished ? (
          <p className="mb-1.5 text-center text-[12px] text-faint">
            Keep a letter of{' '}
            <span className="font-semibold uppercase tracking-[0.04em] text-muted">{guesses[guesses.length - 1]}</span>{' '}
            in the same spot.
          </p>
        ) : null}

        <div className={cx('grid gap-1.5', shake && 'animate-[ink-row-shake_420ms_ease]')} role="grid" aria-label="Your guesses">
          {rows.map((row, rowIndex) => (
            <div key={rowIndex} className="grid grid-cols-5 gap-1.5" role="row">
              {row.letters.map((letter, index) => {
                const grade = row.grades ? row.grades[index] : undefined
                const filled = letter.trim() !== ''
                const word = guesses[rowIndex]
                const above = guesses[rowIndex - 1]
                const carried = Boolean(word && above && carriedPositions(above, word).includes(index))
                return (
                  <div
                    key={index}
                    role="gridcell"
                    aria-label={grade ? `${letter}: ${grade}${carried ? ', kept' : ''}` : letter.trim() || 'empty'}
                    className={cx(
                      'relative grid aspect-square place-items-center rounded-tile border text-[22px] font-semibold uppercase transition-[background-color,border-color,color] duration-300',
                      grade ? TILE[grade] : filled ? 'border-line-strong bg-surface text-fg' : 'border-line bg-transparent text-fg',
                      filled && !grade && 'animate-[ink-tile-pop_140ms_ease]',
                    )}
                    style={grade ? { transitionDelay: `${index * 130}ms` } : undefined}
                  >
                    {filled ? letter : ''}
                    {carried ? (
                      <span className="absolute bottom-[3px] left-1/2 h-[2px] w-3 -translate-x-1/2 rounded-full bg-accent" />
                    ) : null}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      {finished ? (
        <div className="mt-4 rounded-tile border border-line bg-surface p-3">
          <p className="text-[13px] text-muted">
            {solved ? `Got it in ${guesses.length}.` : 'Out of tries.'} The word was{' '}
            <span className="font-semibold uppercase text-fg">{answer}</span>
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={share}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy score'}
            </Button>
            <span className="text-[12px] text-faint">New word at midnight.</span>
          </div>
        </div>
      ) : null}

      <div className="mt-5 grid gap-1.5">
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
                className={cx(
                  'h-11 flex-1 rounded-tile border text-[15px] font-semibold uppercase transition-colors active:scale-[0.97]',
                  keyboard[letter] ? TILE[keyboard[letter]] : 'border-line bg-surface text-fg',
                )}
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
