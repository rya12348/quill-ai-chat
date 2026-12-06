import { Check, Copy, Play } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'

import { dayKey, isCorrect, MAX_GUESSES, puzzleFor, shareText } from '../../shared/daily-puzzle'
import { CATALOG, gamePath, gameThumbUrl } from '../../shared/games'
import { Button } from '../components/ui'
import { cx } from '../lib/cx'

/**
 * The daily game.
 *
 * One game from the shelf, six guesses, one hint earned per wrong answer. The
 * answer is a tile, so the reward for solving it is a game rather than a pat on
 * the head — and the share text is squares only, so posting a score cannot spoil
 * the day for whoever reads it.
 *
 * The guess box sits directly under the title: the hints and the empty slots are
 * the atmosphere, not the controls, and anything below the fold reads as a page
 * with nowhere to type.
 *
 * State lives in `localStorage` under the day's date: no account, no server, and
 * a reload cannot be used to take a second run at the same puzzle.
 */
export function Daily() {
  const navigate = useNavigate()
  const puzzle = useMemo(() => puzzleFor(), [])
  const titles = useMemo(() => CATALOG.map((game) => game.title), [])
  const storageKey = `ink-daily:${dayKey()}`

  const [guesses, setGuesses] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey)
      const parsed: unknown = raw ? JSON.parse(raw) : []
      return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === 'string') : []
    } catch {
      return []
    }
  })
  const [value, setValue] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(guesses))
    } catch {
      // Private mode: the puzzle still works, it just does not survive a reload.
    }
  }, [guesses, storageKey])

  const solved = guesses.length > 0 && isCorrect(guesses[guesses.length - 1] ?? '', puzzle.game)
  const finished = solved || guesses.length >= MAX_GUESSES
  const hints = puzzle.hints.slice(0, Math.min(guesses.length, puzzle.hints.length))
  const coverStage = hints.filter((hint) => hint.label === 'Cover').length
  const left = MAX_GUESSES - guesses.length

  function submit(event: FormEvent) {
    event.preventDefault()
    if (finished) return
    const guess = value.trim()
    if (!guess) return
    setGuesses((current) => [...current, guess])
    setValue('')
  }

  function share() {
    void navigator.clipboard?.writeText(shareText(puzzle.day, guesses, solved)).then(
      () => {
        setCopied(true)
        window.setTimeout(() => setCopied(false), 1800)
      },
      () => undefined,
    )
  }

  return (
    <main className="mx-auto w-full max-w-[560px] px-4 pb-20 pt-8">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em] text-fg">Ink daily</h1>
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">#{puzzle.day}</span>
      </div>
      <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
        Name the game. Six guesses, one hint per miss. The answer is a game you can play today.
      </p>

      {finished ? (
        <div className="mt-5 rounded-tile border border-line bg-surface p-4">
          <p className="text-[13px] text-muted">{solved ? 'Solved.' : 'Out of guesses.'} The game was</p>
          <p className="font-display mt-0.5 text-[20px] font-semibold text-fg">{puzzle.game.title}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" onClick={() => navigate(gamePath(puzzle.game))}>
              <Play className="size-3.5" />
              Play it
            </Button>
            <Button variant="secondary" size="sm" onClick={share}>
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy score'}
            </Button>
          </div>
          <p className="mt-3 text-[12px] leading-relaxed text-faint">A new game tomorrow. Same link, no account.</p>
        </div>
      ) : (
        <form className="mt-5" onSubmit={submit}>
          <div className="flex gap-2">
            <input
              value={value}
              onChange={(event) => setValue(event.target.value)}
              placeholder="Type the game's name"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="go"
              autoFocus
              list="ink-daily-games"
              aria-label="Guess the game"
              className="h-11 min-w-0 flex-1 rounded-control border border-line bg-surface px-3 text-[15px] text-fg outline-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-accent/40"
            />
            <Button type="submit" size="sm" disabled={!value.trim()}>
              Guess
            </Button>
          </div>
          <datalist id="ink-daily-games">
            {titles.map((title) => (
              <option key={title} value={title} />
            ))}
          </datalist>
          <p className="mt-2 text-[12px] text-faint">
            {left} guess{left === 1 ? '' : 'es'} left. Close enough counts — spelling does not have to be exact.
          </p>
        </form>
      )}

      {/* The cover is the last two hints, so it stays hidden until the guesses have earnt it. */}
      <div className="mt-6 overflow-hidden rounded-tile border border-line bg-surface">
        {coverStage === 0 ? (
          <div className="grid h-[132px] place-items-center text-[12px] uppercase tracking-[0.16em] text-faint">
            cover hidden
          </div>
        ) : (
          <img
            src={gameThumbUrl(puzzle.game)}
            alt={coverStage === 2 ? puzzle.game.title : 'The cover, blurred'}
            className={cx('h-[132px] w-full object-cover transition-[filter] duration-500', coverStage === 1 && 'blur-[14px]')}
            style={{ objectPosition: 'center 30%' }}
          />
        )}
      </div>

      <ul className="mt-4 space-y-2">
        {puzzle.hints.map((hint, index) => (
          <li
            key={`${hint.label}-${index}`}
            className={cx(
              'flex items-center justify-between rounded-control border px-3 py-2 text-[13px]',
              index < hints.length ? 'border-line bg-surface text-fg' : 'border-dashed border-line/60 text-faint',
            )}
          >
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">{hint.label}</span>
            <span className={cx('font-medium', index < hints.length ? 'text-fg' : 'text-faint')}>
              {index < hints.length ? (hint.label === 'Cover' ? 'revealed' : hint.value) : 'locked'}
            </span>
          </li>
        ))}
      </ul>

      <ol className="mt-6 space-y-1.5">
        {Array.from({ length: MAX_GUESSES }).map((_, index) => {
          const guess = guesses[index]
          const won = guess ? isCorrect(guess, puzzle.game) : false
          return (
            <li
              key={index}
              className={cx(
                'flex h-9 items-center rounded-control border px-3 text-[13.5px]',
                guess ? (won ? 'border-accent/40 bg-accent/10 font-medium text-fg' : 'border-line bg-surface text-muted') : 'border-dashed border-line/60 text-faint',
              )}
            >
              {guess ?? '—'}
            </li>
          )
        })}
      </ol>
    </main>
  )
}
