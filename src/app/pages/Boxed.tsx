import { Delete, CornerDownLeft } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { boxedCheck, boxedCovered, boxedFor, boxedSideOf, dayNumber } from '../../shared/boxed'
import { cx } from '../lib/cx'
import { loadWordList } from '../lib/word-list'

/**
 * Ink's Boxed: twelve letters on four sides of a box. Type words of four
 * letters or more whose letters never step twice on the same side; each word
 * starts where the last one ended; use all twelve letters and the box is
 * yours. The board is the same for everyone all day.
 */

type Progress = { chain: string[] }

export function Boxed() {
  const day = useMemo(() => dayNumber(), [])
  const puzzle = useMemo(() => boxedFor(), [])
  const storageKey = `ink-boxed:${day}`

  const [chain, setChain] = useState<Progress>({ chain: [] })
  const [typed, setTyped] = useState('')
  const [list, setList] = useState<Set<string> | null>(null)
  const [note, setNote] = useState('')

  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) setChain(JSON.parse(raw) as Progress)
    } catch {
      // A broken record opens an empty box.
    }
    void loadWordList().then(setList)
  }, [storageKey])

  const covered = useMemo(() => boxedCovered(chain.chain), [chain])
  const done = covered.size === 12
  const start = chain.chain.length ? chain.chain[chain.chain.length - 1].slice(-1) : ''

  const say = (message: string) => {
    setNote(message)
    window.setTimeout(() => setNote((current) => (current === message ? '' : current)), 2400)
  }

  const persist = (next: Progress) => {
    setChain(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // Private mode: the box plays but does not survive a reload.
    }
  }

  const press = (letter: string) => {
    if (done) return
    if (typed.length === 0 && start && letter !== start) return say(`Start with “${start}”.`)
    const side = boxedSideOf(puzzle, letter)
    const previous = typed[typed.length - 1]
    if (previous && boxedSideOf(puzzle, previous) === side) return say('Consecutive letters cannot share a side.')
    setTyped((current) => current + letter)
  }

  const submit = () => {
    const word = typed.toUpperCase()
    if (!list || !word) return
    const check = boxedCheck(puzzle, word, chain.chain)
    if (!check.ok) return say(check.reason)
    if (!list.has(word)) return say('Not in the word list.')
    persist({ chain: [...chain.chain, word] })
    setTyped('')
    say('Good word.')
  }

  // A keyboard types into the box: letters, backspace, enter.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'Enter') return submit()
      if (event.key === 'Backspace') return setTyped((current) => current.slice(0, -1))
      const letter = event.key.toUpperCase()
      if (/^[A-Z]$/.test(letter) && boxedSideOf(puzzle, letter) !== -1) press(letter)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // The box: each side drawn where it sits — top, right, bottom, left.
  const sideClass = [
    'col-span-3 h-[58px]',
    'row-span-2 w-[58px] h-auto',
    'col-span-3 h-[58px]',
    'row-span-2 w-[58px] h-auto',
  ]

  return (
    <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-3 pb-10 pt-6">
      <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">
        <Link to="/times" className="hover:text-fg">Ink Times</Link> · #{day}
      </p>
      <h1 className="mt-1 font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Boxed</h1>
      <p className="mt-1.5 text-[13px] text-muted">
        Build words around the box: four letters or more, never two letters from the same side in a
        row, and each word starts where the last one ended. Spend all twelve letters to finish.
      </p>

      <div className="mt-4 grid grid-cols-3 grid-rows-3 gap-1.5" aria-label="The box">
        {puzzle.sides.map((side, index) => (
          <div
            key={index}
            className={cx('flex items-center justify-center gap-1.5', sideClass[index], index % 2 === 1 && 'flex-col')}
          >
            {side.map((letter) => {
              const spent = covered.has(letter)
              return (
                <button
                  key={letter}
                  type="button"
                  onClick={() => press(letter)}
                  className={cx(
                    'grid size-[52px] place-items-center rounded-[12px] text-[19px] font-bold uppercase transition-colors',
                    spent ? 'bg-accent/25 text-accent' : 'bg-surface text-fg',
                  )}
                >
                  {letter}
                </button>
              )
            })}
          </div>
        ))}
      </div>

      <div className="mt-4 grid min-h-[42px] place-items-center rounded-tile border border-line bg-surface px-3 py-2" aria-live="polite">
        <span className="text-[16px] font-semibold uppercase tracking-[0.2em] text-fg">{typed}</span>
      </div>
      <p className="mt-1.5 h-5 text-[12.5px] font-medium text-muted">
        {done ? 'All twelve letters. The box is yours.' : note}
      </p>

      {!done && (
        <div className="mt-2 flex justify-center gap-2">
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
      )}

      {chain.chain.length > 0 && (
        <div className="mt-5">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
            Your chain · {covered.size} of 12 letters
          </h2>
          <p className="mt-1.5 text-[14px] font-semibold text-fg">{chain.chain.join(' → ')}</p>
        </div>
      )}
    </main>
  )
}
