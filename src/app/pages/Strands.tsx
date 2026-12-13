import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'

import {
  STRANDS_COLS,
  STRANDS_PER_HINT,
  STRANDS_ROWS,
  cellAt,
  cellIndex,
  hintTarget,
  hintsEarned,
  isPath,
  isSolved,
  judge,
  messageFor,
  shakes,
  shareText,
  themeProgress,
  wordOf,
  type StrandsCell,
  type StrandsDay,
  type StrandsFound,
} from '../../shared/strands'

/**
 * Strands — the Times game, on Ink.
 *
 * The puzzle is the real one: `/strands` asks `/api/strands/today` and the
 * Worker fetches the day's board, theme words, spangram and word list from the
 * source (see `src/worker/routes/strands.ts`). Nothing here invents a board.
 *
 * It plays the way the real game does. Drag across letters, or tap them one at
 * a time and tap the last one again to submit. A theme word fills its circle
 * blue, the spangram fills yellow, and a real word that is not part of the
 * theme still counts: it shows in beige and earns a hint for every third one.
 * A hint circles the letters of a theme word in dashed mint; if a hint is
 * already showing, the next one shows that word's letter order.
 *
 * Unlimited play: `/strands?date=YYYY-MM-DD` opens any past puzzle, and
 * `/strands/unlimited` is a list of them to pick from.
 */

const STORAGE_PREFIX = 'ink-strands:'

type Saved = { found: StrandsFound[]; hints: string[] }

function readSaved(key: string): Saved {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return { found: [], hints: [] }
    const value = JSON.parse(raw) as Partial<Saved>
    return {
      found: Array.isArray(value.found) ? value.found : [],
      hints: Array.isArray(value.hints) ? value.hints : [],
    }
  } catch {
    return { found: [], hints: [] }
  }
}

function writeSaved(key: string, value: Saved): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // A locked store must not stop the puzzle.
  }
}

/** Yesterday in the source's own calendar, for the "previous puzzle" link. */
function shiftDay(day: string, by: number): string {
  const [year, month, date] = day.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, date + by))
  return next.toISOString().slice(0, 10)
}

export default function Strands() {
  // The day is read once from the address: `?date=` is unlimited play.
  const asked = useMemo(() => new URLSearchParams(window.location.search).get('date'), [])
  const [day, setDay] = useState<StrandsDay | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoadError(null)
    const query = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? `?date=${asked}` : ''
    fetch(`/api/strands/today${query}`, { headers: { accept: 'application/json' } })
      .then(async (response) => {
        if (response.status === 404) throw new Error('not published')
        if (!response.ok) throw new Error(`strands ${response.status}`)
        return (await response.json()) as StrandsDay
      })
      .then((puzzle) => {
        if (!cancelled && Array.isArray(puzzle.board) && puzzle.board.length === 48) setDay(puzzle)
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setLoadError(
          String((error as Error)?.message).includes('not published')
            ? 'There is no Strands for that day.'
            : 'Could not read today\u2019s puzzle.',
        )
      })
    return () => {
      cancelled = true
    }
  }, [asked, attempt])

  const storageKey = `${STORAGE_PREFIX}${day?.day ?? 'loading'}`

  const [found, setFound] = useState<StrandsFound[]>([])
  const [hints, setHints] = useState<string[]>([])
  const [path, setPath] = useState<StrandsCell[]>([])
  /**
   * The letters of the word being drawn, readable the moment they change: a
   * gesture reads it between events, long before React has re-rendered.
   */
  const pathRef = useRef<StrandsCell[]>([])
  const drawPath = useCallback((next: StrandsCell[]) => {
    pathRef.current = next
    setPath(next)
  }, [])
  // The word the game is showing under the board, and whether it is shaking.
  const [feedback, setFeedback] = useState<{ text: string; tone: 'bad' | 'non-theme' | 'theme' | 'spangram'; shake: boolean; expires: number } | null>(null)
  // The hint being circled, and whether its letter order is being shown.
  const [hint, setHint] = useState<{ word: string; path: StrandsCell[]; order: boolean } | null>(null)
  const [dialog, setDialog] = useState<null | 'help' | 'results'>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const restored = useRef(false)
  const feedbackTimer = useRef<number | null>(null)
  const toastTimer = useRef<number | null>(null)

  // Restore the day's progress once the puzzle is known.
  useEffect(() => {
    if (!day || restored.current) return
    restored.current = true
    const saved = readSaved(`${STORAGE_PREFIX}${day.day}`)
    setFound(saved.found)
    setHints(saved.hints)
  }, [day])

  useEffect(() => {
    if (!day || !restored.current) return
    writeSaved(storageKey, { found, hints })
  }, [found, hints, storageKey, day])

  useEffect(
    () => () => {
      if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current)
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
    },
    [],
  )

  const solved = day ? isSolved(day, found) : false
  const progress = day ? themeProgress(day, found) : { got: 0, total: 0 }
  const earned = hintsEarned(found)
  const available = Math.max(0, earned - hints.length)

  const flash = useCallback((message: string) => {
    setToast(message)
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 1800)
  }, [])

  /** The line under the board hands it back to the word being drawn. */
  const clearFeedback = useCallback(() => {
    if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current)
    setFeedback(null)
  }, [])

  const show = useCallback((text: string, tone: 'bad' | 'non-theme' | 'theme' | 'spangram', shake: boolean) => {
    const expires = Date.now() + (shake ? 1000 : 1600)
    setFeedback({ text, tone, shake, expires })
    if (feedbackTimer.current) window.clearTimeout(feedbackTimer.current)
    feedbackTimer.current = window.setTimeout(() => setFeedback(null), shake ? 1000 : 1600)
  }, [])

  // Every move while dragging is read against the board itself, which is what
  // makes a drag across the grid feel like drawing a line through the letters.
  const boardRef = useRef<HTMLDivElement | null>(null)

  /** Presses that may still lift on their own letter, which makes them taps. */
  const pendingTap = useRef<Set<number>>(new Set())
  /** The pointers currently drawing a word. */
  const openPointers = useRef<Set<number>>(new Set())
  /** The pointers of this gesture already captured on the board. */
  const dragCaptured = useRef<Set<number>>(new Set())
  /** Set by the release that refused a word, so the word is not drawn again. */
  const refused = useRef(false)

  /**
   * The letter a point is heading for: the closest one whose box the point is
   * within a half-step of. Snapping this way means a diagonal drag picks the
   * letter the finger is moving towards, not the corner of the one beside it.
   */
  const nearestCell = useCallback((clientX: number, clientY: number): StrandsCell | null => {
    const board = boardRef.current
    if (!board) return null
    const first = board.querySelector<HTMLElement>('[data-cell]')
    if (!first) return null
    const box = first.getBoundingClientRect()
    const step = box.width + 12
    const rect = board.getBoundingClientRect()
    const col = Math.round((clientX - rect.left - box.width / 2) / step)
    const row = Math.round((clientY - rect.top - box.height / 2) / step)
    const within = 12
    if (row < 0 || row >= STRANDS_ROWS || col < 0 || col >= STRANDS_COLS) return null
    const cx = rect.left + box.width / 2 + col * step
    const cy = rect.top + box.height / 2 + row * step
    if (Math.abs(clientX - cx) > step / 2 + within || Math.abs(clientY - cy) > step / 2 + within) return null
    return cellAt(row * STRANDS_COLS + col)
  }, [])

  /** Extend, back up or ignore, given the letter the pointer is over. */
  const extendTo = useCallback(
    (cell: StrandsCell, pointerId?: number) => {
      // A pointer is captured on the board once, at its first move, so its
      // moves keep arriving even when it travels over the gaps between letters.
      // A browser that will not capture it (a synthetic pointer, a lifted one)
      // still gets every move that lands on the board.
      if (pointerId !== undefined && pointerId > 0 && !dragCaptured.current.has(pointerId)) {
        dragCaptured.current.add(pointerId)
        try {
          boardRef.current?.setPointerCapture?.(pointerId)
        } catch {
          // Moves over the board are enough.
        }
      }
      const current = pathRef.current
      if (current.length === 0) {
        drawPath([cell])
        return
      }
      const last = current[current.length - 1]
      if (last.row === cell.row && last.col === cell.col) return
      // Dragging back onto the previous letter undoes the last step.
      const before = current[current.length - 2]
      if (before && before.row === cell.row && before.col === cell.col) {
        drawPath(current.slice(0, -1))
        return
      }
      // A letter already in the path cannot be used twice.
      if (current.some((step) => step.row === cell.row && step.col === cell.col)) return
      if (!isPath([...current, cell])) return
      drawPath([...current, cell])
    },
    [drawPath],
  )

  /** Submit the letters picked so far, the way releasing the drag does. */
  const submit = useCallback(
    (picked: StrandsCell[]) => {
      if (!day || picked.length === 0) return
      const result = judge(day, picked, found)
      const word = wordOf(day.board, picked)
      if (result === 'theme' || result === 'spangram' || result === 'non-theme') {
        const next: StrandsFound[] = [...found, { word, path: picked, result }]
        setFound(next)
        if (result === 'spangram') {
          show('SPANGRAM!', 'spangram', false)
        } else if (result === 'theme') {
          show(word, 'theme', false)
        } else {
          show(word, 'non-theme', false)
          // A non-theme word every third one earns a hint, as the real game says.
          const before = hintsEarned(found)
          const after = hintsEarned(next)
          if (after > before) flash('Hint earned')
        }
        // Finding the hinted word clears the hint.
        if (hint && (hint.word === word || result === 'theme' || result === 'spangram')) setHint(null)
      } else {
        show(messageFor(result, word), 'bad', shakes(result))
        // A refused word stays drawn: its last letter submits it again.
        return
      }
      drawPath([])
    },
    [day, found, hint, show, flash, drawPath],
  )

  /** Pointer down on a letter: the press starts a word at that letter. */
  const startAt = useCallback(
    (cell: StrandsCell, pointerId?: number) => {
      if (!day || solved) return
      const current = pathRef.current
      const tappedLast = current.length > 0 && current[current.length - 1].row === cell.row && current[current.length - 1].col === cell.col
      // A refused word is over: the press after it is not drawn onto it.
      const afterRefusal = refused.current
      refused.current = false
      if (!tappedLast) clearFeedback()
      if (tappedLast) {
        // Tapping the letter the word ends on submits it.
        submit(current)
        drawPath([])
      } else if (!current.length || afterRefusal) {
        drawPath([cell])
      } else {
        // Every other press is a letter on the way to the word's last one.
        extendTo(cell, pointerId)
      }
      openPointers.current.add(pointerId ?? -1)
      pendingTap.current.add(pointerId ?? -1)
    },
    [day, solved, submit, drawPath, extendTo, clearFeedback],
  )
  /** Pointers whose press has already been reported as a tap. */
  const tappedNow = useRef<Set<number>>(new Set())

  // Releasing anywhere ends the tap, but never the word: a lift that comes
  // back off the board would otherwise throw away the word being built.
  // A press is judged by its own pointer, never by what the last one left.
  useEffect(() => {
    const onUp = (event: PointerEvent) => {
      const id = event.pointerId
      if (!openPointers.current.has(id)) return
      openPointers.current.delete(id)
      dragCaptured.current.delete(id)
      if (openPointers.current.size > 0) return
      const wasTap = pendingTap.current.has(id)
      pendingTap.current.clear()
      tappedNow.current.add(wasTap ? id : -1)
      if (wasTap) return
      submit(pathRef.current)
      // A refusal keeps its word drawn so it can be read, and clears it once
      // the message has gone, so the next letter starts a word of its own.
      if (feedback?.tone === 'bad') {
        const left = feedback.expires - Date.now()
        const word = pathRef.current
        window.setTimeout(() => {
          if (pathRef.current === word) drawPath([])
        }, Math.max(left, 0))
        refused.current = true
      }
    }
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [submit, feedback, drawPath])

  const useHint = useCallback(() => {
    if (!day || solved) return
    if (available <= 0) {
      const need = STRANDS_PER_HINT - (found.filter((entry) => entry.result === 'non-theme').length % STRANDS_PER_HINT)
      flash(`Find ${need} more non-theme word${need === 1 ? '' : 's'} to earn a hint`)
      return
    }
    if (hint) {
      // A hint is already circling a word: the next one shows its letter order.
      setHint({ ...hint, order: true })
      setHints((list) => [...list, hint.word])
      return
    }
    const target = hintTarget(day, found)
    if (!target) return
    setHint({ word: target.word, path: target.path, order: false })
    setHints((list) => [...list, target.word])
  }, [day, solved, available, found, hint, flash])

  const onShare = useCallback(async () => {
    if (!day) return
    try {
      await navigator.clipboard.writeText(shareText(day, found, `${window.location.origin}/strands`))
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1600)
    } catch {
      flash('Could not copy')
    }
  }, [day, found, flash])

  // The letters in each colour, for the board.
  const themeCells = useMemo(() => {
    const map = new Map<number, 'theme' | 'spangram'>()
    if (!day) return map
    for (const entry of found) {
      if (entry.result !== 'theme' && entry.result !== 'spangram') continue
      for (const step of entry.path) map.set(cellIndex(step.row, step.col), entry.result)
    }
    return map
  }, [day, found])

  const pathSet = useMemo(() => new Set(path.map((cell) => cellIndex(cell.row, cell.col))), [path])
  const hintSet = useMemo(() => new Set(hint ? hint.path.map((cell) => cellIndex(cell.row, cell.col)) : []), [hint])
  const orderSet = useMemo(() => {
    if (!hint || !hint.order) return new Map<number, number>()
    const map = new Map<number, number>()
    hint.path.forEach((cell, i) => map.set(cellIndex(cell.row, cell.col), i + 1))
    return map
  }, [hint])

  // The word under the board follows the letters as they are picked, and a
  // finished word is judged by submit(), which shows its own outcome.
  const shownWord = useMemo(() => {
    // While a result is showing, it owns the line.
    if (feedback) return feedback.text
    if (!day || path.length === 0) return ''
    return wordOf(day.board, path)
  }, [day, path, feedback])

  const last = path[path.length - 1]
  const previous = path[path.length - 2]

  return (
    <div className="st-root">
      <header className="st-header">
        <div className="st-header-left">
          <button type="button" className="st-icon-btn" aria-label="How to play" title="How to play" onClick={() => setDialog('help')}>
            <QuestionIcon />
          </button>
        </div>
        <h1 className="st-header-title">
          <Link to="/strands">Strands</Link>
        </h1>
        <div className="st-header-right">
          <button type="button" className="st-icon-btn" aria-label="Unlimited play" title="Unlimited play" onClick={() => { window.location.href = '/strands/unlimited' }}>
            <CalendarIcon />
          </button>
        </div>
      </header>

      <main className="st-main">
        <section className="st-riddle" aria-label="Today's theme">
          <span className="st-riddle-label">today&rsquo;s theme</span>
          <span className="st-riddle-clue">{day ? day.clue : 'Loading\u2026'}</span>
        </section>

        <div className="st-board-wrap">
          <div
            className="st-board"
            role="grid"
            aria-label="Strands board"
            ref={boardRef}
            onPointerMoveCapture={(event) => {
              // A press that travels off its letter becomes a drag.
              if (nearestCell(event.clientX, event.clientY)) pendingTap.current.clear()
            }}
            onPointerMove={(event) => {
              const cell = nearestCell(event.clientX, event.clientY)
              if (cell) extendTo(cell, event.pointerId)
            }}
          >
            {Array.from({ length: STRANDS_ROWS * STRANDS_COLS }, (_, index) => {
              const cell = cellAt(index)
              const letter = day?.board[index] ?? ''
              const colour = themeCells.get(index)
              const inPath = pathSet.has(index)
              const hinted = hintSet.has(index)
              const order = orderSet.get(index)
              // The line from this letter to the next one in the path.
              const nextStep = inPath ? path[path.findIndex((step) => step.row === cell.row && step.col === cell.col) + 1] : undefined
              return (
                <button
                  type="button"
                  key={index}
                  role="gridcell"
                  className={[
                    'st-letter',
                    colour === 'theme' ? 'st-letter--theme' : '',
                    colour === 'spangram' ? 'st-letter--spangram' : '',
                    inPath ? 'st-letter--picked' : '',
                    inPath && last && last.row === cell.row && last.col === cell.col ? 'st-letter--last' : '',
                    hinted ? 'st-letter--hinted' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  aria-label={hinted ? `${letter}, Hint` : letter}
                  aria-pressed={inPath}
                  data-cell={index}
                  onPointerDown={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    startAt(cell, event.pointerId)
                  }}
                >
                  {letter}
                  {order ? <span className="st-letter-order">{order}</span> : null}
                  {nextStep ? <span className="st-link" style={linkStyle(cell, nextStep)} aria-hidden="true" /> : null}
                </button>
              )
            })}
            {previous && last ? (
              <span className="st-link st-link--live" style={linkStyle(previous, last, true)} aria-hidden="true" />
            ) : null}
          </div>
        </div>

        <p
          className={[
            'st-word',
            feedback ? `st-word--${feedback.tone}` : '',
            feedback?.shake ? 'st-word--shake' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          aria-live="polite"
        >
          {shownWord}
        </p>

        {loadError ? (
          <div className="st-load-error" role="alert">
            <span>{loadError}</span>
            <button type="button" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          </div>
        ) : null}

        <div className="st-hint-row">
          <p>
            <b>{progress.got}</b> of <b>{progress.total}</b> theme words found.
          </p>
          <button
            type="button"
            className={available > 0 ? 'st-hint st-hint--ready' : 'st-hint'}
            onClick={useHint}
            aria-label={`Hint, ${available} available`}
          >
            <BulbIcon />
            <span>Hint</span>
          </button>
        </div>

        {solved ? (
          <button type="button" className="st-results" onClick={() => setDialog('results')}>
            View Results
          </button>
        ) : null}

        <nav className="st-days" aria-label="Other puzzles">
          {day ? (
            <Link to={`/strands?date=${shiftDay(day.day, -1)}`}>&larr; Previous</Link>
          ) : (
            <span />
          )}
          <Link to="/strands/unlimited">Unlimited</Link>
        </nav>
      </main>

      {toast ? (
        <div className="st-toast" role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}

      {dialog ? (
        <div className="st-modal-backdrop" onClick={() => setDialog(null)}>
          <div
            className="st-modal"
            role="dialog"
            aria-modal="true"
            aria-label={dialog === 'help' ? 'How to Play' : 'Results'}
            onClick={(event) => event.stopPropagation()}
          >
            {dialog === 'help' ? (
              <>
                <h2>How to Play</h2>
                <p>Drag or tap letters to create words. If tapping, double tap the last letter to submit.</p>
                <p>Theme words fill the board entirely. No theme words overlap.</p>
                <p>The spangram describes the puzzle&rsquo;s theme and touches two sides of the board. It may be two words. The spangram highlights in yellow when found.</p>
                <h3>Need a hint?</h3>
                <ul>
                  <li>Find non-theme words to get hints.</li>
                  <li>For every {STRANDS_PER_HINT} non-theme words you find, you earn a hint.</li>
                  <li>Hints show the letters of a theme word. If there is already an active hint on the board, a hint will show that word&rsquo;s letter order.</li>
                </ul>
                <div className="st-modal-actions">
                  <button type="button" className="st-btn" onClick={() => setDialog(null)}>
                    Play
                  </button>
                </div>
              </>
            ) : null}

            {dialog === 'results' && day ? (
              <>
                <h2>Perfect!</h2>
                <p className="st-results-clue">&ldquo;{day.clue}&rdquo;</p>
                <div className="st-results-grid">
                  {found
                    .filter((entry) => entry.result === 'theme' || entry.result === 'spangram')
                    .map((entry) => (
                      <span
                        key={entry.word}
                        className={`st-results-tile st-results-tile--${entry.result}`}
                        title={entry.word}
                      >
                        {entry.result === 'spangram' ? '\u{1F7E1}' : '\u{1F535}'}
                      </span>
                    ))}
                </div>
                <p className="st-results-extra">
                  {found.filter((entry) => entry.result === 'non-theme').length} non-theme word
                  {found.filter((entry) => entry.result === 'non-theme').length === 1 ? '' : 's'} found
                </p>
                <div className="st-modal-actions">
                  <button type="button" className="st-btn" onClick={onShare}>
                    {copied ? 'Copied' : 'Share'}
                  </button>
                  <button type="button" className="st-btn st-btn--ghost" onClick={() => setDialog(null)}>
                    Close
                  </button>
                </div>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      <footer className="st-footer">
        <span>{day ? `Strands #${day.id} \u00b7 ${day.day}` : 'Strands'}</span>
        <span>
          <Link to="/">Ink</Link>
        </span>
      </footer>
    </div>
  )
}

/**
 * The line between two letters. The real board draws its paths as one SVG
 * stroke of width 12 with round caps, so a path reads as a single ribbon
 * through the letters; each segment is placed from the centre of the first
 * letter to the centre of the second.
 */
function linkStyle(from: StrandsCell, to: StrandsCell, live = false) {
  const size = 44
  const gap = 12
  const step = size + gap
  const x1 = from.col * step + size / 2
  const y1 = from.row * step + size / 2
  const x2 = to.col * step + size / 2
  const y2 = to.row * step + size / 2
  const length = Math.hypot(x2 - x1, y2 - y1)
  const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI
  return {
    left: `${x1}px`,
    top: `${y1}px`,
    width: `${length}px`,
    transform: `rotate(${angle}deg)`,
    ...(live ? { background: 'var(--st-hint)' } : {}),
  } as React.CSSProperties
}

function QuestionIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-6" aria-hidden="true">
      <circle cx="12" cy="12" r="9.2" />
      <path d="M12 8.4a2.3 2.3 0 1 1 2.3 2.3c0 1.3-0.9 1.9-1.7 2.5-0.9 0.7-0.6 1.4-0.6 2.1" />
      <circle cx="12" cy="17.4" r="0.6" fill="currentColor" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="size-6" aria-hidden="true">
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M3.5 9.5h17M8 3v4M16 3v4" strokeLinecap="round" />
    </svg>
  )
}

function BulbIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-5" aria-hidden="true">
      <path d="M9 18h6M10 21h4" strokeLinecap="round" />
      <path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5.9 1.2.9 1.9V16h5.2v-.2c0-.7.3-1.4.9-1.9A6 6 0 0 0 12 3Z" />
    </svg>
  )
}
