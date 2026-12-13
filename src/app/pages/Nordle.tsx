import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'

import {
  MAX_GUESSES,
  WORD_LENGTH,
  dateKey,
  hardModeProblem,
  isAcceptable,
  keyboardState,
  scoreForBoard,
  shareText,
  type Mark,
  type ScoredGuess,
  type WordleDay,
} from '../../shared/nordle'

/**
 * Nordle — Wordle, on Ink.
 *
 * The rules are Wordle's and so is the day's word: `/nordle` asks
 * `/api/nordle/today` for it, and the Worker fetches the day's real Wordle from
 * the source (see `src/worker/routes/nordle.ts`). Nothing in this bundle
 * decides what the answer is, so the board cannot drift from the game it
 * copies; when the source cannot be read the board says so rather than
 * inventing a word.
 *
 * Six guesses, five letters: green means that letter in that place, yellow
 * means that letter somewhere else, grey means it is not in the word at all,
 * and a letter can only be scored as many times as the answer contains it.
 *
 * Progress is kept in localStorage under the day's date, so a reload mid-game
 * picks up where it left off and tomorrow's board starts empty.
 */

const STORAGE_PREFIX = 'nordle.'
const HARD_PREFIX = 'nordle.hard'
const SEEN_PREFIX = 'nordle.seen'

const KB_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'BACK'],
] as const

type Saved = { guesses: string[]; status: 'playing' | 'won' | 'lost' }
type Stats = { played: number; wins: number; streak: number; maxStreak: number; lastDay: string | null; dist: number[] }

const EMPTY_STATS: Stats = { played: 0, wins: 0, streak: 0, maxStreak: 0, lastDay: null, dist: [0, 0, 0, 0, 0, 0] }

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? ({ ...fallback, ...JSON.parse(raw) } as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* private mode: the game still plays, it just forgets */
  }
}

/** The four numbers Wordle keeps, and the six-bar guess distribution. */
function recordResult(status: 'won' | 'lost', rows: number, today: string): Stats {
  const stats = readJson<Stats>(`nordle.stats`, EMPTY_STATS)
  if (stats.lastDay === today) return stats
  const yesterday = dateKey(new Date(Date.now() - 86_400_000))
  const kept = stats.lastDay === yesterday ? stats.streak : 0
  const next: Stats = {
    played: stats.played + 1,
    wins: stats.wins + (status === 'won' ? 1 : 0),
    streak: status === 'won' ? kept + 1 : 0,
    maxStreak: Math.max(stats.maxStreak, status === 'won' ? kept + 1 : 0),
    lastDay: today,
    dist: stats.dist.slice(),
  }
  if (status === 'won') next.dist[Math.min(rows, MAX_GUESSES) - 1] += 1
  writeJson('nordle.stats', next)
  return next
}

export default function Nordle() {
  // The day is fixed for the life of the page, so the board cannot shift under
  // a player who keeps the tab open past midnight.
  const [day, setDay] = useState<WordleDay | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  // The word comes from /api/nordle/today, never from this bundle: the Worker
  // fetches the day's real Wordle once and hands the answer, edition and date
  // over same-origin, so Nordle cannot drift from the game it copies.
  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    fetch('/api/nordle/today', { headers: { accept: 'application/json' } })
      .then(async (response) => {
        if (response.status === 404) throw new Error('not published')
        if (!response.ok) throw new Error(`nordle ${response.status}`)
        return (await response.json()) as WordleDay
      })
      .then((word) => {
        if (!cancelled && /^[a-z]{5}$/.test(word.solution)) setDay(word)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setLoadError(
          String((error as Error)?.message).includes('not published')
            ? 'There is no Nordle for that day yet.'
            : 'Could not read today\u2019s word.',
        )
      })
    return () => {
      cancelled = true
    }
  }, [attempt])

  const answer = day?.solution ?? ''
  const edition = day?.edition ?? 0
  const storageKey = `${STORAGE_PREFIX}${day?.day ?? 'loading'}`

  const [hardMode, setHardMode] = useState(() => localStorage.getItem(HARD_PREFIX) === '1')
  const [guesses, setGuesses] = useState<string[]>([])
  // Restored once the day is known, since the day is part of the key.
  const restored = useRef(false)
  useEffect(() => {
    if (!day || restored.current) return
    restored.current = true
    const saved = readJson<Saved>(`${STORAGE_PREFIX}${day.day}`, { guesses: [], status: 'playing' })
    setGuesses(saved.guesses.slice(0, MAX_GUESSES).map((g) => g.toLowerCase()))
  }, [day])
  const [draft, setDraft] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [dialog, setDialog] = useState<null | 'help' | 'stats' | 'end' | 'settings'>(() =>
    localStorage.getItem(SEEN_PREFIX) ? null : 'help',
  )
  // Where Close on the stats panel returns to: the board, or the result it was
  // opened from once the day's game is over.
  const [returnTo, setReturnTo] = useState<'board' | 'end'>('board')
  // `null` means every row has finished turning; a number is the row whose turn
  // is running, and the rows at or below it keep their colours hidden for now.
  const [revealedRows, setRevealedRows] = useState<number | null>(null)
  // The row Wordle shakes when a guess cannot be played.
  const [shakeRow, setShakeRow] = useState<number | null>(null)
  const [stats, setStats] = useState<Stats>(EMPTY_STATS)
  const toastTimer = useRef<number | null>(null)
  const flipTimer = useRef<number | null>(null)
  const shakeTimer = useRef<number | null>(null)

  const scored: ScoredGuess[] = useMemo(
    () => (answer ? guesses.map((g) => scoreForBoard(g, answer)) : []),
    [guesses, answer],
  )
  const won = guesses.length > 0 && guesses[guesses.length - 1].toLowerCase() === answer
  const lost = !won && guesses.length >= MAX_GUESSES
  const finished = won || lost
  const keyboard = useMemo(() => keyboardState(scored), [scored])

  // Persist every accepted guess; the saved status is only for the stats.
  useEffect(() => {
    writeJson(storageKey, {
      guesses,
      status: won ? 'won' : lost ? 'lost' : 'playing',
    })
  }, [guesses, storageKey, won, lost])

  // Record the result once, when the board ends.
  useEffect(() => {
    if (!finished || !day) return
    const next = recordResult(won ? 'won' : 'lost', guesses.length, day.day)
    setStats(next)
    const t = window.setTimeout(() => setDialog('end'), 1600)
    return () => window.clearTimeout(t)
  }, [finished, won, day, guesses.length])

  useEffect(() => {
    setStats(readJson<Stats>('nordle.stats', EMPTY_STATS))
  }, [])

  const flash = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 1800)
  }, [])

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
      if (flipTimer.current) window.clearTimeout(flipTimer.current)
      if (shakeTimer.current) window.clearTimeout(shakeTimer.current)
    },
    [],
  )

  /** Wordle shakes the row a guess could not be played in. */
  const refuse = useCallback(
    (message: string, row: number) => {
      flash(message)
      setShakeRow(row)
      if (shakeTimer.current) window.clearTimeout(shakeTimer.current)
      shakeTimer.current = window.setTimeout(() => setShakeRow(null), 600)
    },
    [flash],
  )

  const submit = useCallback(() => {
    // Before the word lands there is nothing to score a guess against.
    if (!answer) return
    // Wordle ignores Enter while a row is still turning over.
    if (finished || revealedRows !== null) return
    if (draft.length < WORD_LENGTH) return refuse('Not enough letters', guesses.length)
    if (!isAcceptable(draft)) return refuse('Not in word list', guesses.length)
    if (hardMode) {
      const problem = hardModeProblem(draft, scored)
      if (problem) return refuse(problem, guesses.length)
    }
    const row = guesses.length
    setGuesses((g) => [...g, draft])
    setDraft('')
    // A row turns over one tile at a time, 250ms each: the whole board is only
    // coloured in once the last tile has come back round.
    setRevealedRows(row)
    flipTimer.current = window.setTimeout(() => setRevealedRows(null), WORD_LENGTH * 250)
  }, [answer, draft, finished, revealedRows, guesses.length, hardMode, scored, flash, refuse])

  const press = useCallback(
    (key: string) => {
      // The first-run card is the only dialog that lets a guess through, so the
      // player can start typing over it; everything else owns the keyboard.
      if (dialog === 'help' && key !== 'ENTER') return
      if (dialog && dialog !== 'help') return
      if (key === 'ENTER') return submit()
      if (key === 'BACK') return setDraft((d) => d.slice(0, -1))
      if (!/^[A-Z]$/.test(key)) return
      setDraft((d) => (d.length >= WORD_LENGTH || finished ? d : d + key.toLowerCase()))
    },
    [dialog, submit, finished],
  )

  // A physical keyboard types into the board, as on the real thing.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const key = e.key
      if (key === 'Enter') {
        e.preventDefault()
        press('ENTER')
      } else if (key === 'Backspace') {
        e.preventDefault()
        press('BACK')
      } else if (/^[a-zA-Z]$/.test(key)) {
        e.preventDefault()
        press(key.toUpperCase())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [press])

  const closeDialog = useCallback(() => {
    setDialog((current) => {
      if (current === 'help') localStorage.setItem(SEEN_PREFIX, '1')
      // Closing stats goes back to whatever opened it, not always the board.
      if (current === 'stats' && returnTo === 'end') return 'end'
      return null
    })
  }, [returnTo])

  const onShare = useCallback(async () => {
    const text = shareText(scored, edition, {
      hard: hardMode,
      url: `${window.location.origin}/nordle`,
    })
    try {
      await navigator.clipboard.writeText(text)
      flash('Copied to clipboard')
    } catch {
      flash('Could not copy')
    }
  }, [scored, edition, hardMode, day, flash])

  return (
    <div className="nd-root">
      <header className="nd-header">
        <div className="nd-header-left">
          <button type="button" className="nd-icon-btn" aria-label="How to play" title="How to play" onClick={() => setDialog('help')}>
            <QuestionIcon />
          </button>
        </div>
        <h1 className="nd-header-title">
          <Link to="/nordle">Nordle</Link>
        </h1>
        <div className="nd-header-right">
          <button
            type="button"
            className="nd-icon-btn"
            aria-label="Statistics"
            title="Statistics"
            onClick={() => {
              setReturnTo('board')
              setDialog('stats')
            }}
          >
            <ChartIcon />
          </button>
          <button
            type="button"
            className="nd-icon-btn"
            aria-label={`Hard mode ${hardMode ? 'on' : 'off'}`}
            title={`Hard mode ${hardMode ? 'on' : 'off'}`}
            aria-pressed={hardMode}
            onClick={() => {
              const next = !hardMode
              setHardMode(next)
              localStorage.setItem(HARD_PREFIX, next ? '1' : '0')
            }}
          >
            <BoltIcon on={hardMode} />
          </button>
          <button type="button" className="nd-icon-btn" aria-label="Settings" title="Settings" onClick={() => setDialog('settings')}>
            <GearIcon />
          </button>
        </div>
      </header>

      <main className="nd-main">
        <p className="nd-edition">
          {day ? `No. ${edition}` : 'Loading today\u2019s word\u2026'}
          {hardMode ? ' · Hard mode' : ''}
        </p>

        <div className="nd-board" role="grid" aria-label={`Nordle board, ${guesses.length} of ${MAX_GUESSES} guesses used`}>
          {Array.from({ length: MAX_GUESSES }, (_, row) => {
            const guess = guesses[row]
            const rows: string[] = guess ? [...guess] : row === guesses.length ? [...draft] : []
            const marks = guess ? scored[row].marks : null
            return (
              <div
                key={row}
                role="row"
                className={[
                  'nd-row',
                  // Wordle's Row carries the win bounce and the invalid shake.
                  revealedRows !== null && row >= revealedRows ? 'nd-row--reveal' : '',
                  shakeRow === row ? 'nd-row--invalid' : '',
                  row === guesses.length - 1 && won ? 'nd-row--winning' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                {Array.from({ length: WORD_LENGTH }, (_, col) => {
                  const letter = rows[col] ?? ''
                  const mark: Mark | null = marks ? marks[col] : null
                  // The colour is kept off a tile until its turn comes round (see
                  // `.nd-row--reveal` in nordle.css): it turns edge-on plain,
                  // changes colour out of sight, and turns back coloured.
                  const flipping = Boolean(marks) && revealedRows !== null && row >= revealedRows
                  const delay = `${col * 0.25}s`
                  return (
                    <div
                      key={col}
                      role="gridcell"
                      aria-label={`${letter ? letter.toUpperCase() : 'empty'}${mark ? `, ${mark}` : ''}`}
                      className={[
                        'nd-tile',
                        letter ? 'nd-tile--filled' : '',
                        flipping ? 'nd-tile--flip-in' : '',                        !flipping && mark ? `nd-tile--revealed nd-tile--${mark}` : '',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      style={flipping ? { animationDelay: delay } : undefined}
                    >
                      {letter.toUpperCase()}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>

        {loadError ? (
          <div className="nd-load-error" role="alert">
            <span>{loadError}</span>
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          </div>
        ) : null}
      </main>

      <div className="nd-keyboard" aria-label="Keyboard">
        {KB_ROWS.map((keys, i) => (
          <div className="nd-keyboard-row" key={i}>
            {keys.map((key) => {
              const state = keyboard[key]
              const label = key === 'BACK' ? 'Back' : key === 'ENTER' ? 'Enter' : key
              return (
                <button
                  type="button"
                  key={key}
                  className={[
                    'nd-key',
                    key === 'ENTER' || key === 'BACK' ? 'nd-key--wide' : '',
                    state === 'correct' ? 'nd-key--correct' : '',
                    state === 'present' ? 'nd-key--present' : '',
                    state === 'absent' ? 'nd-key--spent' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => press(key)}
                  aria-label={key === 'BACK' ? 'Backspace' : label}
                >
                  {key === 'BACK' ? <BackspaceIcon /> : label}
                </button>
              )
            })}
          </div>
        ))}
      </div>

      {toast ? (
        <div className="nd-toast-wrap" role="status" aria-live="polite">
          <div className="nd-toast">{toast}</div>
        </div>
      ) : null}

      <footer className="nd-footer">
        <span>
          {day ? `Nordle ${edition} · ${day.day}` : 'Nordle'}
        </span>
        <span>
          <Link to="/">Ink</Link>
        </span>
      </footer>

      {dialog ? (
        <div className="nd-modal-backdrop" onClick={closeDialog}>
          <div
            className="nd-modal"
            role="dialog"
            aria-modal="true"
            aria-label={dialog === 'help' ? 'How to play' : dialog === 'end' ? 'Result' : 'Statistics'}
            onClick={(e) => e.stopPropagation()}
          >
            {dialog === 'help' ? (
              <>
                <h2>How to play</h2>
                <p>Guess the Nordle in 6 tries.</p>
                <p>Each guess must be a valid 5-letter word. Hit the enter button to submit.</p>
                <p>After each guess, the color of the tiles will change to show how close your guess was to the word.</p>
                <div className="nd-modal-example">
                  <strong>Examples</strong>
                  <div className="nd-modal-example-row">
                    <span className="nd-modal-example-tile nd-modal-example-tile--correct">W</span>
                    <span>is in the word and in the correct spot.</span>
                  </div>
                  <div className="nd-modal-example-row">
                    <span className="nd-modal-example-tile nd-modal-example-tile--present">I</span>
                    <span>is in the word but in the wrong spot.</span>
                  </div>
                  <div className="nd-modal-example-row">
                    <span className="nd-modal-example-tile nd-modal-example-tile--absent">U</span>
                    <span>is not in the word in any spot.</span>
                  </div>
                </div>
                <p>
                  <strong>Hard mode</strong> is on in the top bar: any revealed hint must be used in later guesses.
                </p>
                <p>
                  A new Nordle every day, the same word. {stats.played > 0 ? `${stats.played} played so far.` : 'Come back tomorrow for a new one.'}
                </p>
                <div className="nd-modal-actions">
                  <button type="button" className="nd-btn" onClick={closeDialog}>
                    Play
                  </button>
                </div>
              </>
            ) : null}

            {dialog === 'stats' ? (
              <>
                <h2>Statistics</h2>
                <div className="nd-stats">
                  <div>
                    <div className="nd-stat-value">{stats.played}</div>
                    <div className="nd-stat-label">Played</div>
                  </div>
                  <div>
                    <div className="nd-stat-value">
                      {stats.played ? Math.round((stats.wins / stats.played) * 100) : 0}
                    </div>
                    <div className="nd-stat-label">Win %</div>
                  </div>
                  <div>
                    <div className="nd-stat-value">{stats.streak}</div>
                    <div className="nd-stat-label">Current Streak</div>
                  </div>
                  <div>
                    <div className="nd-stat-value">{stats.maxStreak}</div>
                    <div className="nd-stat-label">Max Streak</div>
                  </div>
                </div>
                <h2>Guess Distribution</h2>
                {stats.dist.map((count, i) => {
                  const max = Math.max(1, ...stats.dist)
                  return (
                    <div className="nd-modal-example-row" key={i}>
                      <span style={{ width: 12, textAlign: 'right' }}>{i + 1}</span>
                      <span
                        style={{
                          display: 'inline-block',
                          minWidth: 24,
                          padding: '2px 6px',
                          background: count ? 'var(--nd-green)' : 'var(--nd-grey)',
                          color: '#fff',
                          fontWeight: 700,
                          width: `${Math.max(8, (count / max) * 100)}%`,
                        }}
                      >
                        {count}
                      </span>
                    </div>
                  )
                })}
                <div className="nd-modal-actions">
                  <button type="button" className="nd-btn" onClick={closeDialog}>
                    Close
                  </button>
                </div>
              </>
            ) : null}

            {dialog === 'settings' ? (
              <>
                <h2>Settings</h2>
                <p>Hard mode: every revealed hint must be used in later guesses.</p>
                <div className="nd-modal-actions" style={{ justifyContent: 'flex-start' }}>
                  <button
                    type="button"
                    className="nd-btn"
                    onClick={() => {
                      const next = !hardMode
                      setHardMode(next)
                      localStorage.setItem(HARD_PREFIX, next ? '1' : '0')
                    }}
                  >
                    Hard mode: {hardMode ? 'on' : 'off'}
                  </button>
                </div>
                <p style={{ marginTop: 24 }}>
                  Today&apos;s board lives in this browser. Clearing it lets the day be played again from the top.
                </p>
                <div className="nd-modal-actions" style={{ justifyContent: 'flex-start' }}>
                  <button
                    type="button"
                    className="nd-btn nd-btn--ghost"
                    onClick={() => {
                      localStorage.removeItem(storageKey)
                      setGuesses([])
                      setDraft('')
                      setDialog(null)
                      flash('Board cleared')
                    }}
                  >
                    Clear today&apos;s board
                  </button>
                </div>
                <div className="nd-modal-actions">
                  <button type="button" className="nd-btn" onClick={closeDialog}>
                    Done
                  </button>
                </div>
              </>
            ) : null}

            {dialog === 'end' ? (
              <>
                <h2>{won ? 'Splendid' : 'Better luck next time'}</h2>
                <p style={{ textAlign: 'center' }}>
                  {won
                    ? `You got it in ${guesses.length} ${guesses.length === 1 ? 'try' : 'tries'}.`
                    : `The word was ${answer.toUpperCase()}.`}
                </p>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(5, 32px)',
                    gap: 4,
                    justifyContent: 'center',
                    margin: '12px 0',
                  }}
                >
                  {scored.flatMap((g, r) =>
                    g.marks.map((m, c) => (
                      <span key={`${r}-${c}`} className={`nd-modal-example-tile nd-modal-example-tile--${m}`}>
                        {g.word[c]}
                      </span>
                    )),
                  )}
                </div>
                <div className="nd-modal-actions" style={{ justifyContent: 'center' }}>
                  <button type="button" className="nd-btn" onClick={onShare}>
                    Share
                  </button>
                  <button
                    type="button"
                    className="nd-btn nd-btn--ghost"
                    onClick={() => {
                      setReturnTo('end')
                      setDialog('stats')
                    }}
                  >
                    Stats
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}

function QuestionIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 2.5-3 4" />
      <path d="M12 17.5h.01" />
    </svg>
  )
}

function ChartIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M4 20V10" />
      <path d="M10 20V4" />
      <path d="M16 20v-7" />
      <path d="M22 20H2" />
    </svg>
  )
}

function BoltIcon({ on }: { on: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden>
      <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />
    </svg>
  )
}

function GearIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
    </svg>
  )
}

function BackspaceIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z" />
      <path d="m17 9-6 6" />
      <path d="m11 9 6 6" />
    </svg>
  )
}
