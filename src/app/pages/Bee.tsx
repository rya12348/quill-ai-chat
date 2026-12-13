import { Delete, CornerDownLeft } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { beeFor, beePoints, beeRank, dayNumber } from '../../shared/bee'
import { cx } from '../lib/cx'
import { loadWordList } from '../lib/word-list'

/**
 * Ink's Bee: seven letters, one of them the center, and every word you find
 * must use it. Words score a point for four letters and their length for
 * longer ones, a pangram pays seven, and the rank climbs as the day's
 * possible points come in. The board is the same for everyone all day.
 */

type Progress = { found: string[] }

export function Bee() {
  const day = useMemo(() => dayNumber(), [])
  const { center, letters } = useMemo(() => beeFor(), [])
  const allowed = useMemo(() => new Set(letters), [letters])
  const storageKey = `ink-bee:${day}`

  const [found, setFound] = useState<Progress>({ found: [] })
  const [typed, setTyped] = useState('')
  const [list, setList] = useState<Set<string> | null>(null)
  const [max, setMax] = useState(0)
  const [note, setNote] = useState('')

  // The word list is one lazy chunk the page loads once and keeps.
  useEffect(() => {
    let cancelled = false
    void loadWordList().then((words) => {
      if (cancelled) return
      setList(words)
      // The day's maximum is every word on this board, from the same list.
      let total = 0
      for (const word of words) {
        if (word.length < 4 || ![...word].every((l) => allowed.has(l)) || !word.includes(center)) continue
        total += beePoints(word, new Set(word).size === letters.length)
      }
      setMax(total)
      try {
        const raw = localStorage.getItem(storageKey)
        if (raw) setFound(JSON.parse(raw) as Progress)
      } catch {
        // A broken record plays as an empty hive.
      }
    })
    return () => {
      cancelled = true
    }
  }, [allowed, center, letters.length, storageKey])

  const score = useMemo(
    () => found.found.reduce((sum, word) => sum + beePoints(word, new Set(word).size === letters.length), 0),
    [found, letters.length],
  )
  const rank = beeRank(score, max)

  const say = (message: string) => {
    setNote(message)
    window.setTimeout(() => setNote((current) => (current === message ? '' : current)), 2400)
  }

  const submit = () => {
    const word = typed.toUpperCase()
    setTyped('')
    if (!list) return
    if (word.length < 4) return say('Too short — four letters or more.')
    if (!word.includes(center)) return say('Missing the center letter.')
    if (![...word].every((l) => allowed.has(l))) return say('That letter is not on the board.')
    if (found.found.includes(word)) return say('Already found.')
    if (!list.has(word)) return say('Not in the word list.')
    const pangram = new Set(word).size === letters.length
    setFound((state) => {
      const next = { found: [...state.found, word] }
      try {
        localStorage.setItem(`ink-bee:${day}`, JSON.stringify(next))
      } catch {
        // Private mode: the hive fills but does not survive a reload.
      }
      return next
    })
    say(pangram ? 'Pangram!' : 'Good word.')
  }

  // A keyboard types into the hive: letters, backspace, enter.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'Enter') return submit()
      if (event.key === 'Backspace') return setTyped((current) => current.slice(0, -1))
      const letter = event.key.toUpperCase()
      if (/^[A-Z]$/.test(letter)) setTyped((current) => (current.length < 15 ? current + letter : current))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-3 pb-10 pt-6">
      <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">
        <Link to="/times" className="hover:text-fg">Ink Times</Link> · #{day}
      </p>
      <h1 className="mt-1 font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Bee</h1>
      <p className="mt-1.5 text-[13px] text-muted">
        Make words of four letters or more from the seven. Every word needs the center letter. Longer
        words score their length; a word using all seven scores it plus seven.
      </p>

      <div className="mt-3 flex items-baseline justify-between gap-3">
        <p className="text-[14px] font-semibold text-fg">
          {score} <span className="text-[12px] font-medium text-muted">points · {rank}</span>
        </p>
        <p className="text-[12px] text-faint">{found.found.length} found</p>
      </div>

      <div
        className="mt-2 grid min-h-[42px] place-items-center rounded-tile border border-line bg-surface px-3 py-2"
        aria-live="polite"
      >
        <span className="text-[16px] font-semibold uppercase tracking-[0.2em] text-fg">{typed}</span>
      </div>
      <p className="mt-1.5 h-5 text-[12.5px] font-medium text-muted">{note}</p>

      {/* Seven tiles in a flower; the center glows. */}
      <div className="mx-auto mt-3 grid size-[210px] grid-cols-3 grid-rows-3 place-items-center" aria-label="The seven letters">
        {letters.map((letter, index) => {
          const isCenter = index === 0
          const position = [
            'col-start-2 row-start-1',
            'col-start-1 row-start-2',
            'col-start-2 row-start-2',
            'col-start-3 row-start-2',
            'col-start-1 row-start-3',
            'col-start-2 row-start-3',
            'col-start-3 row-start-3',
          ][index]
          return (
            <button
              key={letter}
              type="button"
              onClick={() => setTyped((current) => (current.length < 15 ? current + letter : current))}
              className={cx(
                'size-[62px] rounded-[14px] text-[20px] font-bold uppercase transition-transform active:scale-95',
                position,
                isCenter ? 'bg-accent text-bg' : 'bg-surface text-fg',
              )}
            >
              {letter}
            </button>
          )
        })}
      </div>

      <div className="mt-4 flex justify-center gap-2">
        <button
          type="button"
          onClick={() => setTyped((current) => current.slice(0, -1))}
          className="flex h-10 items-center gap-1.5 rounded-control border border-line px-4 text-[13px] font-medium text-fg transition-colors hover:bg-surface-2"
          aria-label="Delete a letter"
        >
          <Delete className="size-4" /> Delete
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={!list}
          className="flex h-10 items-center gap-1.5 rounded-control bg-fg px-5 text-[13px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          <CornerDownLeft className="size-4" /> Enter
        </button>
      </div>

      {found.found.length > 0 && (
        <div className="mt-5">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Found</h2>
          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[13.5px] text-muted">
            {found.found
              .slice()
              .reverse()
              .map((word) => (
                <span key={word} className={cx('font-medium', new Set(word).size === letters.length && 'text-accent')}>
                  {word}
                </span>
              ))}
          </p>
        </div>
      )}
    </main>
  )
}
