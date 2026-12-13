import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'

import type { StrandsDay } from '../../shared/strands'
/**
 * Strands, unlimited.
 *
 * The daily puzzle is one board a day and that is the game; this page is the
 * rest of them. Every puzzle the source has published can be opened here, in
 * any order, as many times as the player likes: each one is its own board with
 * its own progress, so a past puzzle plays exactly like today's.
 *
 * The list is the source's own calendar: puzzles run from the first Strands
 * (2024-03-04) to today, and the numbers are the source's, so a puzzle here has
 * the same number the real game gives it.
 */

const FIRST_DAY = '2024-03-04'
/** The first day of the numbering the source has kept to since. */
const STEADY_DAY = '2025-01-01'
const DAY = 86_400_000

/**
 * A puzzle's number, as the source gives it. The source has not always
 * numbered its puzzles a day at a time, so a number is shown only where the
 * source itself has given one; the date is what every puzzle has.
 */
function puzzleNumber(day: string, printed: number | null): number | null {
  if (printed !== null) return printed
  if (day < STEADY_DAY) return null
  return 452 + Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${STEADY_DAY}T00:00:00Z`)) / DAY)
}

function shift(day: string, by: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + by * DAY).toISOString().slice(0, 10)
}

/** Today in the source's calendar, so the list never runs past the real game. */
function today(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

type Entry = { day: string; number: number | null; done: boolean; started: boolean }

export default function StrandsUnlimited() {
  const [latest, setLatest] = useState<string>(() => today())
  const [printed, setPrinted] = useState<Map<string, number>>(new Map())
  const [filter, setFilter] = useState('')

  // The source's own today is the newest puzzle; asking the API keeps this in
  // step with it rather than trusting the browser's clock.
  useEffect(() => {
    let cancelled = false
    fetch('/api/strands/today', { headers: { accept: 'application/json' } })
      .then(async (response) => (response.ok ? ((await response.json()) as StrandsDay) : null))
      .then((puzzle) => {
        if (cancelled || !puzzle?.day) return
        setLatest(puzzle.day)
        setPrinted((known) => new Map(known).set(puzzle.day, puzzle.id))
      })
      .catch(() => {
        // The list still works from the local calendar.
      })
    return () => {
      cancelled = true
    }
  }, [])

  const entries = useMemo<Entry[]>(() => {
    const list: Entry[] = []
    for (let day = latest; day >= FIRST_DAY; day = shift(day, -1)) {
      let done = false
      let started = false
      try {
        const raw = localStorage.getItem(`ink-strands:${day}`)
        if (raw) {
          const saved = JSON.parse(raw) as { found?: { result?: string }[] }
          const found = Array.isArray(saved.found) ? saved.found : []
          started = found.length > 0
          done = found.filter((entry) => entry.result === 'theme' || entry.result === 'spangram').length >= 6
        }
      } catch {
        // An unreadable entry just shows as unplayed.
      }
      list.push({ day, number: puzzleNumber(day, printed.get(day) ?? null), done, started })
    }
    return list
  }, [latest, printed])

  const shown = filter.trim()
    ? entries.filter(
        (entry) =>
          (entry.number !== null &&
            (String(entry.number) === filter.trim().replace(/^#/, '') ||
              String(entry.number).includes(filter.trim().replace(/^#/, '')))) ||
          entry.day.includes(filter.trim()),
      )
    : entries

  return (
    <div className="st-root">
      <header className="st-header">
        <div className="st-header-left">
          <Link to="/strands" className="st-icon-btn" aria-label="Back to today's Strands" title="Back">
            &larr;
          </Link>
        </div>
        <h1 className="st-header-title">Unlimited</h1>
        <div className="st-header-right" />
      </header>

      <main className="st-main st-unlimited">
        <p className="st-unlimited-intro">
          Every Strands the Times has published, {entries.length} of them. Play any of them, any time.
        </p>
        <input
          className="st-unlimited-search"
          type="search"
          inputMode="numeric"
          placeholder="Puzzle number or date"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          aria-label="Find a puzzle"
        />
        <ul className="st-unlimited-list">
          {shown.map((entry) => (
            <li key={entry.day}>
              <Link to={`/strands?date=${entry.day}`} className="st-unlimited-item">
                <span className="st-unlimited-number">{entry.number === null ? '' : `#${entry.number}`}</span>
                <span className="st-unlimited-date">{entry.day}</span>
                <span className="st-unlimited-state">
                  {entry.done ? 'Solved' : entry.started ? 'In progress' : ''}
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {shown.length === 0 ? <p className="st-unlimited-empty">No puzzle matches that.</p> : null}
      </main>

      <footer className="st-footer">
        <span>Strands &middot; unlimited</span>
        <span>
          <Link to="/">Ink</Link>
        </span>
      </footer>
    </div>
  )
}


