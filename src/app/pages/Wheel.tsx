import { Check, Copy, Delete, CornerDownLeft } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { dayKey, dayNumber } from '../../shared/daily'
import { rankFor, shareText, wheelFor } from '../../shared/wheel'
import { ChallengeBar } from '../components/ChallengeBar'
import { DailyTabs } from '../components/DailyTabs'
import { Button } from '../components/ui'
import { cx } from '../lib/cx'

/**
 * Wheel: seven letters, one of them the hub. Every word you make has to use the
 * hub, and the day is done when you find the word that uses all seven.
 */
const MIN_LENGTH = 3
const RADIUS = 78

export function Wheel() {
  const day = useMemo(() => dayNumber(), [])
  const board = useMemo(() => wheelFor(), [])
  const storageKey = `ink-wheel:${dayKey()}`

  const [found, setFound] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      const parsed: unknown = raw ? JSON.parse(raw) : null
      if (Array.isArray(parsed)) {
        const allowed = new Set(board.answers)
        return [...new Set(parsed.filter((word): word is string => typeof word === 'string' && allowed.has(word)))]
      }
    } catch {
      // Private mode: the wheel still turns, it just does not survive a reload.
    }
    return []
  })
  const [draft, setDraft] = useState('')
  const [flash, setFlash] = useState<{ text: string; tone: 'good' | 'bad' } | null>(null)
  const [copied, setCopied] = useState(false)
  const flashTimer = useRef<number | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(found))
    } catch {
      // Same as above.
    }
  }, [found, storageKey])

  const say = useCallback((text: string, tone: 'good' | 'bad') => {
    setFlash({ text, tone })
    if (flashTimer.current) window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setFlash(null), 1400)
  }, [])

  const type = useCallback((letter: string) => {
    setDraft((current) => (current.length >= 12 ? current : current + letter.toLowerCase()))
  }, [])

  const submit = useCallback(() => {
    const word = draft.toLowerCase()
    setDraft('')
    if (word.length === 0) return
    if (word.length < MIN_LENGTH) {
      say('Too short', 'bad')
      return
    }
    if (!board.answers.includes(word)) {
      say('Not a word', 'bad')
      return
    }
    if (found.includes(word)) {
      say('Already found', 'bad')
      return
    }
    setFound((current) => [...current, word])
    say(new Set(word).size === 7 ? 'Pangram!' : 'Nice', 'good')
  }, [board.answers, draft, found, say])

  const remove = useCallback(() => setDraft((current) => current.slice(0, -1)), [])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (event.key === 'Enter') {
        event.preventDefault()
        submit()
        return
      }
      if (event.key === 'Backspace') {
        event.preventDefault()
        remove()
        return
      }
      if (/^[a-zA-Z]$/.test(event.key)) type(event.key)
      if (event.key === ' ') event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [remove, submit, type])

  const rank = rankFor(found.length, board.par)
  const sorted = useMemo(
    () => [...found].sort((a, b) => a.length - b.length || a.localeCompare(b)),
    [found],
  )

  function share() {
    void navigator.clipboard?.writeText(shareText(day, found.length, board.par)).then(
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
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Wheel</h1>
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">#{day}</span>
      </div>
      <div className="mt-2">
        <DailyTabs active="wheel" />
      </div>
      <p className="mt-2 text-[13px] text-muted">Every word has to use the letter in the middle.</p>

      <div className="mt-3 flex h-11 items-center justify-center rounded-control border border-line bg-surface">
        <span
          className={cx(
            'text-[20px] font-semibold uppercase tracking-[0.28em]',
            flash ? (flash.tone === 'good' ? 'text-accent' : 'text-danger') : 'text-fg',
          )}
        >
          {flash ? flash.text : draft || <span className="text-[12px] tracking-[0.2em] text-faint">TYPE A WORD</span>}
        </span>
      </div>

      <div className="relative mx-auto mt-4 size-[220px]">
        {board.ring.map((letter, index) => {
          const angle = ((index * 60 - 90) * Math.PI) / 180
          const x = Math.cos(angle) * RADIUS
          const y = Math.sin(angle) * RADIUS
          return (
            <button
              key={letter}
              type="button"
              onClick={() => type(letter)}
              className="absolute left-1/2 top-1/2 grid size-12 place-items-center rounded-full border border-line bg-surface text-[18px] font-semibold uppercase text-fg transition-colors hover:border-line-strong hover:bg-surface-2"
              style={{ transform: `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))` }}
            >
              {letter}
            </button>
          )
        })}
        <button
          type="button"
          onClick={() => type(board.hub)}
          className="absolute left-1/2 top-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-accent text-[20px] font-semibold uppercase text-bg"
        >
          {board.hub}
        </button>
      </div>

      <div className="mt-3 flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={remove}
          aria-label="Delete a letter"
          className="grid size-11 place-items-center rounded-control border border-line bg-surface text-muted transition-colors hover:bg-surface-2 hover:text-fg"
        >
          <Delete className="size-4" />
        </button>
        <button
          type="button"
          onClick={submit}
          aria-label="Enter word"
          className="grid h-11 min-w-[120px] place-items-center rounded-control bg-fg px-5 text-[13px] font-semibold text-bg transition-opacity hover:opacity-90"
        >
          <span className="flex items-center gap-1.5">
            <CornerDownLeft className="size-4" /> Enter
          </span>
        </button>
      </div>

      <div className="mt-4">
        <div className="flex items-baseline justify-between">
          <span className="text-[12.5px] font-semibold text-fg">{rank.label}</span>
          <span className="text-[12px] text-faint">
            {found.length} word{found.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${rank.progress * 100}%` }} />
        </div>
      </div>

      {sorted.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {sorted.map((word) => (
            <span
              key={word}
              className={cx(
                'rounded-full px-2 py-0.5 text-[12px] font-semibold uppercase tracking-[0.06em]',
                new Set(word).size === 7 ? 'bg-accent text-bg' : 'bg-surface-2 text-muted',
              )}
            >
              {word}
            </span>
          ))}
        </div>
      ) : null}

      {found.length === board.answers.length && board.answers.length > 0 ? (
        <div className="mt-5 rounded-tile border border-line bg-surface p-3">
          <p className="text-[15px] font-semibold text-fg">Every one.</p>
          <p className="mt-1 text-[12px] text-faint">All {board.answers.length} words. New wheel at midnight.</p>
          <div className="mt-3">
            <Button variant="secondary" size="sm" onClick={share}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy score'}
            </Button>
          </div>
          <div className="mt-2">
            <ChallengeBar score={found.length} total={board.answers.length} done />
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-col items-end gap-2">
          <Button variant="ghost" size="sm" onClick={share}>
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? 'Copied' : 'Copy score'}
          </Button>
          <ChallengeBar score={found.length} total={board.answers.length} done={false} />
        </div>
      )}
    </main>
  )
}
