import { Shuffle, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

import { ChallengeBar, ChallengeNotice } from '../components/ChallengeBar'
import { Button } from '../components/ui'
import { cx } from '../lib/cx'
import { boardFor, conectionFor, GROUP_COLORS, GROUP_SIZE, MAX_MISTAKES, oneAway, shareText, dayNumber, type Conection, type BoardWord } from '../../shared/conections'

/**
 * Conections: sixteen words, four groups of four, four mistakes.
 *
 * The mechanics are the ones the real game shipped: groups ordered easy to
 * hard, a submit that snaps a correct set out of the board in difficulty
 * color, "one away" after a near miss, and a share grid that leaks each
 * tile's true group so a friend can see how close every guess was. What is
 * ours is the daily: the board is deterministic from the date, the puzzles
 * come from Ink's own bank, and progress lives on the device like every
 * other daily here.
 */
type Progress = { solved: number[]; mistakes: number; guesses: BoardWord[][]; lost: boolean }

const EMPTY: Progress = { solved: [], mistakes: 0, guesses: [], lost: false }

function loadProgress(key: string): Progress {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as Partial<Progress>
    if (!parsed || typeof parsed !== 'object') return EMPTY
    const solved = Array.isArray(parsed.solved)
      ? parsed.solved.filter((value): value is number => Number.isInteger(value) && value >= 0 && value < 4)
      : []
    const guesses = Array.isArray(parsed.guesses)
      ? parsed.guesses.filter((row): row is BoardWord[] => Array.isArray(row) && row.length === GROUP_SIZE && row.every((tile) => tile && typeof tile.word === 'string' && typeof tile.group === 'number'))
      : []
    return {
      solved: [...new Set(solved)],
      mistakes: Number.isInteger(parsed.mistakes) ? Math.min(MAX_MISTAKES, Math.max(0, parsed.mistakes as number)) : 0,
      guesses,
      lost: parsed.lost === true,
    }
  } catch {
    return EMPTY
  }
}

export function Conections() {
  // Today's board is the real one, carried same-origin by the Worker; Ink's
  // own bank answers if the source cannot be reached. It is a tiny same-origin
  // read, so the page renders a quiet loading line instead of a board that
  // would be replaced mid-play.
  const [puzzle, setPuzzle] = useState<Conection | null>(null)
  const day = useMemo(() => dayNumber(), [])

  const [progress, setProgress] = useState<Progress>(() => EMPTY)
  const [selected, setSelected] = useState<BoardWord[]>([])
  const [salt, setSalt] = useState(0)
  const [toast, setToast] = useState('')
  const [shaking, setShaking] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const response = await fetch('/api/conections/today', { credentials: 'same-origin' })
        if (!response.ok) return
        const body = (await response.json()) as { puzzle?: unknown }
        const fetched = body.puzzle as Conection | undefined
        if (cancelled || !fetched) return
        setPuzzle(fetched)
        setProgress(loadProgress(`ink-conections:${day}`))
      } catch {
        // Offline: the bank's board still plays.
        if (!cancelled) {
          setPuzzle(conectionFor())
          setProgress(loadProgress(`ink-conections:${day}`))
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [day])

  useEffect(() => {
    try {
      localStorage.setItem(`ink-conections:${day}`, JSON.stringify(progress))
    } catch {
      // Private mode: the board still plays, it just does not survive a reload.
    }
  }, [progress, day])

  const solved = progress.solved
  const finished = solved.length === 4 || progress.lost
  const won = solved.length === 4

  // Until the fetch answers, the bank's board fills the screen — the same
  // reference every render, so the useMemo below does no extra work.
  const current = puzzle ?? conectionFor()

  /** The board: today's layout, reshuffled on demand, solved words removed. */
  const board = useMemo(() => {
    const words = boardFor(current, undefined, salt)
    return words.filter((tile) => !solved.includes(tile.group))
  }, [current, salt, solved])

  const say = useCallback((message: string) => {
    setToast(message)
    window.setTimeout(() => setToast((current) => (current === message ? '' : current)), 2400)
  }, [])

  const toggle = (tile: BoardWord) => {
    if (finished) return
    setSelected((current) => {
      const index = current.findIndex((picked) => picked.word === tile.word)
      if (index >= 0) return current.filter((_, at) => at !== index)
      if (current.length >= GROUP_SIZE) return current
      return [...current, tile]
    })
  }

  const submit = () => {
    if (selected.length !== GROUP_SIZE || finished) return
    const groups = new Set(selected.map((tile) => tile.group))
    if (groups.size === 1) {
      const group = selected[0].group
      setProgress((state) => ({
        ...state,
        solved: [...state.solved, group],
        guesses: [...state.guesses, selected],
      }))
      setSelected([])
      setToast('')
    } else {
      const close = oneAway(selected)
      setProgress((state) => {
        const mistakes = state.mistakes + 1
        return {
          ...state,
          mistakes,
          guesses: [...state.guesses, selected],
          lost: mistakes >= MAX_MISTAKES,
        }
      })
      setShaking(true)
      window.setTimeout(() => setShaking(false), 500)
      setSelected([])
      say(close ? 'One away...' : 'Not quite.')
    }
  }

  const shuffleBoard = () => {
    if (finished) return
    setSalt((current) => current + 1)
    setSelected([])
  }

  // Solved groups stay on top however the game ends; a loss reveals only the
  // ones the player never found.
  const solvedGroups = solved.map((group) => current.groups[group])
  const lostGroups = progress.lost
    ? current.groups.filter((_, group) => !solved.includes(group))
    : []

  const share = shareText(day, progress.guesses, won)
  const score = solved.length

  return (
    <main className="mx-auto flex w-full max-w-[480px] flex-1 flex-col px-3 pb-10 pt-6">
      <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">
        <Link to="/times" className="hover:text-fg">Ink Times</Link> · #{day}
      </p>
      <div className="mt-1 flex items-baseline justify-between gap-3">
        <h1 className="font-display text-[22px] font-semibold tracking-[-0.02em] text-fg">Conections</h1>
        <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">#{day}</span>
      </div>
      <p className="mt-1.5 text-[13px] text-muted">
        Today's board is the famous one — same sixteen words, same four groups. Pick four that belong
        together; four wrong guesses and the board is over.
      </p>
      <ChallengeNotice done={finished} />

      {/* Solved groups snap out in difficulty color, easiest first. */}
      <div className="mt-4 flex flex-col gap-2" aria-live="polite">
        {[...solvedGroups, ...lostGroups].map((group) => {
          const color = GROUP_COLORS[current.groups.indexOf(group)]
          return (
            <div key={group.title} className="rounded-tile p-3 text-center" style={{ backgroundColor: color }}>
              <p className="text-[12.5px] font-bold uppercase tracking-[0.06em] text-[#121212]">{group.title}</p>
              <p className="mt-1 text-[14.5px] font-semibold text-[#121212]">{group.words.join(', ')}</p>
            </div>
          )
        })}
      </div>

      {!finished && (
        <>
          <div
            className={cx(
              'mt-3 grid grid-cols-4 gap-1.5',
              shaking && 'animate-[shake_0.4s_ease-in-out]',
            )}
            role="grid"
            aria-label="The sixteen words"
          >
            {board.map((tile) => {
              const picked = selected.some((chosen) => chosen.word === tile.word)
              return (
                <button
                  key={tile.word}
                  type="button"
                  role="gridcell"
                  aria-pressed={picked}
                  onClick={() => toggle(tile)}
                  className={cx(
                    'grid h-[62px] place-items-center rounded-[10px] px-1 text-center text-[13.5px] font-semibold uppercase leading-tight transition-colors duration-100',
                    picked ? 'bg-fg text-bg' : 'bg-surface text-fg',
                  )}
                >
                  {tile.word}
                </button>
              )
            })}
          </div>

          {/* The four mistakes, spent left to right like the real board. */}
          <div className="mt-3 flex items-center gap-2">
            <span className="text-[12px] text-muted">Mistakes remaining:</span>
            <span className="flex gap-1" aria-label={`${MAX_MISTAKES - progress.mistakes} of ${MAX_MISTAKES}`}>
              {Array.from({ length: MAX_MISTAKES }, (_, index) => (
                <span
                  key={index}
                  className={cx('size-2.5 rounded-[3px]', index < MAX_MISTAKES - progress.mistakes ? 'bg-fg' : 'bg-faint/30')}
                />
              ))}
            </span>
          </div>

          {toast && <p className="mt-2 h-5 text-[12.5px] font-medium text-muted">{toast}</p>}

          <div className="mt-3 flex items-center justify-center gap-2">
            <Button variant="secondary" onClick={shuffleBoard} aria-label="Shuffle the board">
              <Shuffle className="size-4" />
            </Button>
            <Button
              variant="secondary"
              onClick={() => setSelected([])}
              disabled={selected.length === 0}
              aria-label="Deselect all"
            >
              <Undo2 className="size-4" />
            </Button>
            <Button onClick={submit} disabled={selected.length !== GROUP_SIZE}>
              Submit
            </Button>
          </div>
        </>
      )}

      {finished && (
        <div className="mt-4">
          <p className="font-display text-[16px] font-semibold text-fg">
            {won ? 'All four groups. Nice.' : `Out of guesses — that was the board.`}
          </p>
          <p className="mt-1 text-[13px] text-muted">
            {won ? 'Come back tomorrow for a new sixteen.' : 'Tomorrow brings a new sixteen.'}
          </p>
          <div className="mt-3">
            <ChallengeBar score={score} total={4} done />
          </div>
          <pre className="mt-3 select-all whitespace-pre-wrap rounded-tile border border-line bg-surface p-3 text-[13px] leading-6 text-muted">
            {share}
          </pre>
        </div>
      )}
    </main>
  )
}
