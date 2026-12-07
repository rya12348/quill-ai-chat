import { Check, Copy, Lightbulb, RotateCcw, Volume2, VolumeX, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { clock, readHistory, statsFrom } from '../../shared/case-stats'
import { caseFor, confirmCell, emptyMarks, shareText, verdict, type Accusation, type CaseDay, type Dim, type Marks } from '../../shared/casefile'
import { dayIndex, dayKey, dayNumber } from '../../shared/daily'
import { DailyTabs } from '../components/DailyTabs'
import { cx } from '../lib/cx'

/**
 * Case File: a daily logic-grid murder. Five guests, five rooms, five objects,
 * five arrival times, three bijections and one killer. The clue list is a
 * sufficient set, so the whole thing can be reasoned out on paper — which is
 * exactly what the sheet on the right is for.
 *
 * Built on the frame that makes daily puzzles stick: one case, the same for
 * everybody, a streak that forgives one missed day, a stats page worth
 * protecting, a spoiler-free result worth posting, and a countdown so the next
 * case is something to wait for.
 */

const MAX_STRIKES = 3
const MAX_HINTS = 3

const DIMS: { key: Dim; label: string; question: string }[] = [
  { key: 'room', label: 'Where', question: 'Which room for each guest?' },
  { key: 'object', label: 'What', question: 'What each guest carried?' },
  { key: 'time', label: 'When', question: 'When each guest arrived?' },
]

type Status = 'open' | 'solved' | 'failed'

/* --------------------------------------------------------------- paper sounds
 * Two pens on a desk: a soft rule-out scratch, a firmer confirm tick, and the
 * thud of a rubber stamp. Synthesised, so nothing ships but code.
 */
let audioContext: AudioContext | null = null

function soundEnabled() {
  try {
    return localStorage.getItem('ink-case:sound') !== 'off'
  } catch {
    return true
  }
}

function play(kind: 'rule-out' | 'confirm' | 'stamp' | 'miss' | 'milestone') {
  if (!soundEnabled()) return
  try {
    if (!audioContext) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      audioContext = new Ctor()
    }
    const ctx = audioContext
    if (ctx.state === 'suspended') void ctx.resume()
    const now = ctx.currentTime

    const blip = (from: number, to: number, duration: number, peak: number, type: OscillatorType = 'sine', delay = 0) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = type
      osc.frequency.setValueAtTime(from, now + delay)
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, to), now + delay + duration)
      gain.gain.setValueAtTime(0.0001, now + delay)
      gain.gain.exponentialRampToValueAtTime(peak, now + delay + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration)
      osc.connect(gain).connect(ctx.destination)
      osc.start(now + delay)
      osc.stop(now + delay + duration + 0.02)
    }

    const noise = (duration: number, peak: number, frequency: number) => {
      const frames = Math.floor(ctx.sampleRate * duration)
      const buffer = ctx.createBuffer(1, frames, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < frames; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / frames) ** 2
      const source = ctx.createBufferSource()
      source.buffer = buffer
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = frequency
      const gain = ctx.createGain()
      gain.gain.value = peak
      source.connect(filter).connect(gain).connect(ctx.destination)
      source.start(now)
    }

    if (kind === 'rule-out') noise(0.05, 0.04, 3200)
    if (kind === 'confirm') {
      blip(560, 380, 0.07, 0.05, 'triangle')
      noise(0.04, 0.025, 2400)
    }
    if (kind === 'stamp') {
      noise(0.16, 0.11, 420)
      blip(120, 62, 0.14, 0.09, 'sine')
    }
    if (kind === 'miss') {
      blip(220, 180, 0.12, 0.05, 'sine')
      blip(168, 132, 0.16, 0.045, 'sine', 0.11)
    }
    if (kind === 'milestone') {
      blip(523, 523, 0.1, 0.05, 'triangle')
      blip(659, 659, 0.1, 0.05, 'triangle', 0.1)
      blip(784, 784, 0.16, 0.055, 'triangle', 0.2)
    }
  } catch {
    // Audio is a garnish: never let it break a turn.
  }
}

type Saved = {
  marks: Marks
  strikes: number
  hints: number
  attempts: boolean[]
  status: Status
  /** Statements already wrung dry, struck through on the page. */
  used: number[]
  /** When this case was first opened, so the clock survives a reload. */
  startedAt?: number
  /** Set once, when the case closes; the clock stops there. */
  seconds?: number
}

const ink = {
  paper: '#f7f0e1',
  paper2: '#fbf6ea',
  text: '#241c13',
  muted: '#6b5c48',
  line: '#ddd0b7',
  rule: '#c9b898',
  red: '#8f2d18',
}

function surname(name: string) {
  return name.split(' ').slice(-1)[0] ?? name
}

function monogram(name: string) {
  const parts = name.split(' ')
  return `${parts[0]?.[0] ?? ''}${parts[1]?.[0] ?? ''}`.toUpperCase()
}

function columnValues(day: CaseDay, dim: Dim) {
  return dim === 'room' ? day.rooms : dim === 'object' ? day.objects : day.times
}

function trueColumn(day: CaseDay, dim: Dim, suspect: string) {
  const row = day.solution.find((entry) => entry.suspect === suspect)
  if (!row) return ''
  return dim === 'room' ? row.room : dim === 'object' ? row.object : row.time
}

/** Fills every grid with the actual answer; used once the case is closed. */
function solvedMarks(day: CaseDay): Marks {
  const marks = emptyMarks()
  for (const dim of ['room', 'object', 'time'] as Dim[]) {
    const values = columnValues(day, dim)
    day.suspects.forEach((suspect, row) => {
      const col = values.indexOf(trueColumn(day, dim, suspect))
      const next = confirmCell({ ...marks }, dim, row, col)
      marks[dim] = next[dim]
    })
  }
  return marks
}

/** HH:MM:SS until the next local midnight. */
function remaining(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':')
}

export function CaseFile() {
  const today = useMemo(() => dayNumber(), [])
  const index = useMemo(() => dayIndex(), [])
  const day = useMemo(() => caseFor(index), [index])
  const storageKey = `ink-case:${dayKey()}`

  const [saved, setSaved] = useState<Saved>(() => {
    const fresh: Saved = { marks: emptyMarks(), strikes: 0, hints: 0, attempts: [], status: 'open', used: [] }
    try {
      const raw = localStorage.getItem(`ink-case:${dayKey()}`)
      if (!raw) return fresh
      const parsed = JSON.parse(raw) as Partial<Saved>
      const marks = parsed.marks
      const usable =
        marks && marks.room?.length === 25 && marks.object?.length === 25 && marks.time?.length === 25
      return {
        marks: usable ? (marks as Marks) : fresh.marks,
        strikes: typeof parsed.strikes === 'number' ? Math.min(MAX_STRIKES, parsed.strikes) : 0,
        hints: typeof parsed.hints === 'number' ? Math.min(MAX_HINTS, parsed.hints) : 0,
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts.filter((v) => typeof v === 'boolean') : [],
        status: parsed.status === 'solved' || parsed.status === 'failed' ? parsed.status : 'open',
        used: Array.isArray(parsed.used) ? parsed.used.filter((n): n is number => typeof n === 'number') : [],
        startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : undefined,
        seconds: typeof parsed.seconds === 'number' ? parsed.seconds : undefined,
      }
    } catch {
      return fresh
    }
  })

  const [tab, setTab] = useState<Dim>('room')
  const [hovered, setHovered] = useState<{ row: number; col: number } | null>(null)
  const [muted, setMuted] = useState(() => !soundEnabled())
  const [accusing, setAccusing] = useState(false)
  const [pick, setPick] = useState<Accusation>({ suspect: '', room: '', object: '' })
  const [note, setNote] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [showVerdict, setShowVerdict] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const [tip, setTip] = useState(() => {
    try {
      return localStorage.getItem('ink-case:ui') !== '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(saved))
    } catch {
      // Private mode still plays; it just does not remember.
    }
  }, [saved, storageKey])

  // The clock runs whether the sheet is open or the verdict is on screen, so
  // the countdown to tomorrow keeps moving.
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

  // A case that was opened before the timer existed still gets a start time.
  useEffect(() => {
    if (saved.status !== 'open' || saved.startedAt) return
    setSaved((current) => ({ ...current, startedAt: Date.now() }))
  }, [saved.status, saved.startedAt])

  useEffect(() => {
    if (saved.status !== 'open') setShowVerdict(true)
  }, [saved.status])

  useEffect(() => {
    if (!accusing && !statsOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setAccusing(false)
      setStatsOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [accusing, statsOpen])

  // Today counts from state, not storage: the write lands in an effect, after
  // the render that shows the verdict.
  const history = useMemo(() => readHistory(), [saved])
  const stats = useMemo(() => statsFrom(history), [history])
  const streak = stats.streak

  const midnight = useMemo(() => {
    const date = new Date()
    date.setHours(24, 0, 0, 0)
    return date.getTime()
  }, [])
  const untilNext = midnight - now

  const rows = day.suspects
  const values = columnValues(day, tab)

  const dismissTip = useCallback(() => {
    setTip(false)
    try {
      localStorage.setItem('ink-case:ui', '1')
    } catch {
      // It will simply show again next time.
    }
  }, [])

  const cycle = useCallback(
    (row: number, col: number) => {
      if (saved.status !== 'open') return
      if (tip) dismissTip()
      const key = row * 5 + col
      const state = saved.marks[tab][key]
      // blank → ruled out → confirmed → blank, so a cell can be crossed out by
      // hand as well as by deduction
      const next = state === 0 ? 1 : state === 1 ? 2 : 0
      const marks = structuredClone(saved.marks)
      if (next === 2) {
        setSaved({ ...saved, marks: confirmCell(marks, tab, row, col) })
        play('confirm')
        return
      }
      marks[tab][key] = next
      setSaved({ ...saved, marks })
      if (next === 1) play('rule-out')
    },
    [dismissTip, saved, tab, tip],
  )

  const clearSheet = useCallback(() => {
    if (saved.status !== 'open') return
    setSaved((current) => ({ ...current, marks: emptyMarks() }))
    setNote('Sheet cleared. The statements stay.')
  }, [saved.status])

  const takeHint = useCallback(() => {
    if (saved.status !== 'open' || saved.hints >= MAX_HINTS) return
    const marks = structuredClone(saved.marks)
    // aim at the dimension with the least on the sheet, then the emptiest row
    const dims: Dim[] = ['room', 'object', 'time']
    dims.sort((a, b) => marks[a].filter((m) => m === 2).length - marks[b].filter((m) => m === 2).length)
    let placed = false
    let where = ''
    for (const dim of dims) {
      if (placed) break
      const cols = columnValues(day, dim)
      for (let row = 0; row < 5 && !placed; row++) {
        const col = cols.indexOf(trueColumn(day, dim, rows[row]))
        if (marks[dim][row * 5 + col] === 2) continue
        Object.assign(marks, confirmCell(marks, dim, row, col))
        placed = true
        where = `${rows[row]} — ${cols[col]}.`
        setTab(dim)
      }
    }
    setSaved({ ...saved, marks, hints: Math.min(MAX_HINTS, saved.hints + 1) })
    setNote(placed ? `One on the house: ${where}` : 'Every confirmed line is already on your sheet.')
  }, [day, rows, saved])

  const accuse = useCallback(() => {
    if (!pick.suspect || !pick.room || !pick.object) return
    const result = verdict(pick, day)
    setAccusing(false)
    setPick({ suspect: '', room: '', object: '' })
    const seconds = saved.startedAt ? Math.max(1, Math.round((Date.now() - saved.startedAt) / 1000)) : undefined
    if (result.correct) {
      setSaved({ ...saved, status: 'solved', attempts: [...saved.attempts, true], marks: solvedMarks(day), seconds })
      setNote(null)
      const nextStreak = currentRun(history, dayKey())
      play(nextStreak >= 3 && nextStreak % 7 === 0 ? 'milestone' : 'stamp')
      return
    }
    play('miss')
    const strikes = saved.strikes + 1
    const failed = strikes >= MAX_STRIKES
    setSaved({
      ...saved,
      strikes,
      attempts: [...saved.attempts, false],
      status: failed ? 'failed' : 'open',
      marks: failed ? solvedMarks(day) : saved.marks,
      seconds: failed ? seconds : saved.seconds,
    })
    setNote(
      `The constable checks your notes. ${result.matches === 0 ? 'Not one detail matches.' : `${result.matches} of the 3 details are right.`}`,
    )
  }, [day, history, pick, saved])

  const share = useCallback(async () => {
    const text = shareText(today, saved.attempts, saved.hints, saved.seconds ?? null, streak)
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setNote(text)
    }
  }, [saved.attempts, saved.hints, saved.seconds, streak, today])

  const closed = saved.status !== 'open'
  const strikeDots = Array.from({ length: MAX_STRIKES }, (_, i) => i < saved.strikes)
  const elapsed = saved.seconds ?? (saved.startedAt ? Math.max(0, Math.floor((now - saved.startedAt) / 1000)) : 0)
  const badges: string[] = []
  if (saved.status === 'solved') {
    if (saved.attempts.length === 1) badges.push('first accusation')
    if (saved.hints === 0) badges.push('no hints')
    if (saved.seconds !== undefined && saved.seconds <= 300) badges.push('under 5:00')
    if (streak >= 3) badges.push(`${streak}-day streak`)
  }

  return (
    <div
      className="relative h-full overflow-y-auto"
      style={{
        backgroundColor: '#100c08',
        backgroundImage:
          'linear-gradient(rgba(12,8,5,.28), rgba(8,5,3,.68)), radial-gradient(95% 65% at 50% 0%, rgba(255,198,124,.24), rgba(20,13,8,0) 62%), url(/case/desk.jpg)',
        backgroundAttachment: 'fixed, fixed, fixed',
        backgroundSize: 'cover, cover, cover',
        backgroundPosition: 'center, center, center',
        backgroundRepeat: 'no-repeat',
      }}
    >
      <style>{`
        @keyframes case-stamp { 0% { opacity: 0; transform: rotate(-11deg) scale(1.5) } 60% { opacity: 1; transform: rotate(-7deg) scale(0.97) } 100% { opacity: 1; transform: rotate(-7deg) scale(1) } }
        @keyframes case-rise { from { opacity: 0; transform: translateY(14px) } to { opacity: 1; transform: translateY(0) } }
        .case-stamp { animation: case-stamp 520ms cubic-bezier(.2,1.4,.4,1) both }
        .case-rise { animation: case-rise 420ms cubic-bezier(.22,1,.36,1) both }
        .case-paper {
          background-image:
            radial-gradient(120% 80% at 50% 0%, rgba(255,255,255,.5), transparent 60%),
            repeating-linear-gradient(112deg, rgba(120,96,60,.035) 0 2px, transparent 2px 5px);
        }
        @media (prefers-reduced-motion: reduce) {
          .case-stamp, .case-rise { animation: none }
        }
      `}</style>

      <div className="relative mx-auto w-full max-w-[1120px] px-3 pb-16 pt-4 sm:px-6 sm:pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <DailyTabs active="case" />
          <div className="flex items-center gap-2.5">
            <p className="font-display text-[12.5px] italic text-[#e6d7bd]/65" title="A new case appears at midnight">
              Next case {remaining(untilNext)}
            </p>
            <button
              type="button"
              onClick={() => setStatsOpen(true)}
              className="rounded-full border px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-[#e6d7bd]/80 transition-colors hover:bg-white/10"
              style={{ borderColor: 'rgba(230,215,189,.28)' }}
            >
              Stats
            </button>
          </div>
        </div>

        <article
          className="case-paper relative mt-7 rounded-[3px] px-4 pb-6 pt-7 text-[#241c13] shadow-[0_50px_100px_-40px_rgba(0,0,0,.95),0_0_0_1px_rgba(0,0,0,.3)] sm:px-9 sm:pb-9 sm:pt-9"
          style={{ backgroundColor: ink.paper }}
        >
          {/* folder tab */}
          <div
            aria-hidden
            className="absolute -top-[19px] left-6 flex h-[23px] items-center gap-2 rounded-t-[4px] px-3 text-[10px] font-semibold uppercase tracking-[0.22em]"
            style={{ backgroundColor: ink.red, color: '#f7f0e1' }}
          >
            Case № {String(today).padStart(3, '0')}
          </div>

          <header className="relative">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.24em]" style={{ color: ink.red }}>
              {day.victimNote}
            </p>
            <h1 className="mt-2 max-w-[24ch] font-display text-[31px] leading-[1.04] tracking-[-0.012em] sm:text-[41px]">
              Who’s the murderer?
            </h1>
            <p className="mt-3 max-w-[64ch] font-display text-[15.5px] leading-[1.55] sm:text-[16.5px]" style={{ color: ink.muted }}>
              {day.victim} is dead. Five guests were inside that night — five rooms, five things now in evidence, five
              arrival times, no two alike. The coroner records <span style={{ color: ink.text }}>{day.cause}</span>.
            </p>

            {/* wax seal */}
            <div
              aria-hidden
              className="absolute right-0 top-1 hidden size-[74px] place-items-center rounded-full sm:grid"
              style={{
                background: 'radial-gradient(circle at 35% 30%, #a6341b, #6f2113 70%)',
                boxShadow: 'inset 0 2px 6px rgba(255,255,255,.18), inset 0 -6px 10px rgba(0,0,0,.35), 0 6px 14px rgba(0,0,0,.25)',
                color: '#f2e4cc',
              }}
            >
              <span className="text-center font-display text-[9px] leading-[1.15] tracking-[0.18em] opacity-90">
                SEALED
                <br />
                <span className="text-[15px] tracking-[0.06em]">{String(today).padStart(3, '0')}</span>
              </span>
            </div>
          </header>

          <dl
            className="mt-5 grid grid-cols-3 gap-3 border-y py-2.5 text-[10px] uppercase tracking-[0.18em] sm:mt-6"
            style={{ borderColor: ink.rule, color: ink.muted }}
          >
            {[
              ['Guests', 'five'],
              ['Rooms', 'five'],
              ['Killers', 'one'],
            ].map(([label, value]) => (
              <div key={label} className="flex items-baseline gap-2">
                <dt>{label}</dt>
                <dd className="font-display text-[15px] tracking-normal normal-case" style={{ color: ink.text }}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>

          <div className="mt-7 grid gap-8 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-10">
            {/* ------------------------------------------------ suspects + clues */}
            <div>
              <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.26em]" style={{ color: ink.muted }}>
                Suspects
              </h2>
              <ul className="mt-3 space-y-1.5">
                {rows.map((name) => (
                  <li key={name} className="flex items-center gap-2.5">
                    <span
                      className="grid size-7 shrink-0 place-items-center rounded-[3px] font-display text-[12px] font-medium"
                      style={{ backgroundColor: '#e7dcc6', color: ink.muted }}
                    >
                      {monogram(name)}
                    </span>
                    <span className="font-display text-[15px]">{name}</span>
                  </li>
                ))}
              </ul>

              <h2 className="mt-7 flex items-baseline justify-between text-[10.5px] font-semibold uppercase tracking-[0.26em]" style={{ color: ink.muted }}>
                <span>Clues</span>
                <span className="tracking-[0.1em]">{day.clues.length}</span>
              </h2>
              <ol className="mt-3 space-y-3">
                {day.clues.map((clue, i) => {
                  const used = saved.used.includes(i)
                  return (
                    <li key={clue}>
                      <button
                        type="button"
                        onClick={() =>
                          setSaved({
                            ...saved,
                            used: used ? saved.used.filter((n) => n !== i) : [...saved.used, i],
                          })
                        }
                        aria-pressed={used}
                        title={used ? 'Un-strike this clue' : 'Strike this clue out'}
                        className="group flex w-full gap-3 text-left transition-opacity hover:opacity-80"
                        style={{ opacity: used ? 0.38 : 1 }}
                      >
                        <span
                          className="mt-[3px] grid size-[19px] shrink-0 place-items-center rounded-full border font-display text-[10.5px] leading-none"
                          style={{ borderColor: ink.rule, color: ink.red }}
                        >
                          {i + 1}
                        </span>
                        <p
                          className="font-display text-[15px] leading-[1.45]"
                          style={{ textDecorationLine: used ? 'line-through' : 'none', textDecorationThickness: '1px' }}
                        >
                          {clue}
                        </p>
                      </button>
                    </li>
                  )
                })}
              </ol>

              <p className="mt-5 border-l-2 pl-3 font-display text-[13px] italic leading-[1.5]" style={{ borderColor: ink.rule, color: ink.muted }}>
                Every clue is true. Exactly one answer fits. Tap one to cross it off.
              </p>
            </div>

            {/* ------------------------------------------------------- deductions */}
            <div className="lg:sticky lg:top-4 lg:self-start">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-[10.5px] font-semibold uppercase tracking-[0.26em]" style={{ color: ink.muted }}>
                  Your notes
                </h2>
                <span className="font-display text-[12px] italic" style={{ color: ink.muted }}>
                  {DIMS.find((d) => d.key === tab)?.question}
                </span>
              </div>

              <div className="mt-2 flex gap-4 border-b" style={{ borderColor: ink.rule }}>
                {DIMS.map((dim) => (
                  <button
                    key={dim.key}
                    type="button"
                    onClick={() => {
                      setTab(dim.key)
                      setHovered(null)
                    }}
                    aria-pressed={tab === dim.key}
                    className={cx(
                      'relative -mb-px pb-2 font-display text-[14px] transition-colors',
                      tab === dim.key ? 'font-medium' : 'hover:opacity-80',
                    )}
                    style={{ color: tab === dim.key ? ink.text : ink.muted }}
                  >
                    {dim.label}
                    <span className="ml-1 text-[11px] tabular-nums" style={{ color: ink.muted }}>
                      {saved.marks[dim.key].filter((mark) => mark === 2).length}/5
                    </span>
                    {tab === dim.key && (
                      <span className="absolute inset-x-0 -bottom-px h-[2px]" style={{ backgroundColor: ink.red }} />
                    )}
                  </button>
                ))}
              </div>

              <AnimatePresence initial={false}>
                {tip && !closed && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-3 flex items-start gap-2 rounded-[3px] px-3 py-2" style={{ backgroundColor: '#efe3c9', color: '#4a3a26' }}>
                      <p className="font-display text-[13px] leading-snug">
                        New here? Tap a cell to rule it out, again to confirm it. Three accusations, one killer.
                      </p>
                      <button
                        type="button"
                        onClick={dismissTip}
                        aria-label="Dismiss the tip"
                        className="ml-auto shrink-0 rounded-full p-0.5 opacity-60 hover:opacity-100"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="mt-3 overflow-hidden rounded-[2px] border" style={{ borderColor: ink.line, backgroundColor: ink.paper2 }}>
                <div className="grid" style={{ gridTemplateColumns: 'minmax(60px,1.1fr) repeat(5, minmax(0,1fr))' }}>
                  <div />
                  {values.map((value) => (
                    <div
                      key={value}
                      className="flex min-h-[52px] items-end justify-center border-l px-0.5 pb-1.5 text-center text-[9px] font-semibold uppercase leading-[1.15] tracking-[0.01em] max-sm:min-h-[74px] max-sm:items-center max-sm:pb-0 max-sm:text-[9.5px] sm:text-[9.5px] sm:tracking-[0.04em]"
                      style={{ borderColor: ink.line, color: ink.muted }}
                    >
                      {/* A five-column grid at 390px cannot hold “Conservatory”
                          horizontally, so the headings stand up on phones. */}
                      <span className="min-w-0 break-words max-sm:[writing-mode:vertical-rl] max-sm:rotate-180 max-sm:whitespace-nowrap">
                        {value}
                      </span>
                    </div>
                  ))}
                  {rows.map((suspect, row) => (
                    <Row key={suspect}>
                      <div className="flex items-center justify-end pr-2 text-right font-display text-[12.5px] leading-tight">
                        {surname(suspect)}
                      </div>
                      {values.map((value, col) => {
                        const state = saved.marks[tab][row * 5 + col]
                        return (
                          <button
                            key={`${suspect}-${value}`}
                            type="button"
                            onClick={() => cycle(row, col)}
                            onMouseEnter={() => setHovered({ row, col })}
                            onMouseLeave={() => setHovered(null)}
                            disabled={closed}
                            aria-label={`${suspect}, ${value}: ${state === 2 ? 'confirmed' : state === 1 ? 'ruled out' : 'blank'}`}
                            className={cx(
                              'group relative flex h-[38px] items-center justify-center border-l border-t transition-colors sm:h-[40px] focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#8f2d18]',
                              !closed && 'hover:bg-[#e7d9bd]',
                              !closed && hovered && hovered.row !== row && hovered.col === col && 'bg-[#f1e7d2]',
                              !closed && hovered && hovered.row === row && hovered.col !== col && 'bg-[#f1e7d2]',
                              closed && 'cursor-default',
                            )}
                            style={{ borderColor: ink.line }}
                          >
                            {state === 1 && <X className="size-[15px] opacity-45" strokeWidth={2.5} style={{ color: ink.muted }} />}
                            {state === 2 && (
                              <span
                                className="grid size-[22px] place-items-center rounded-full"
                                style={{ backgroundColor: ink.red, color: '#f7f0e1' }}
                              >
                                <Check className="size-[13px]" strokeWidth={3} />
                              </span>
                            )}
                            {state === 0 && (
                              <span className="size-[3px] rounded-full opacity-0 transition-opacity group-hover:opacity-40" style={{ backgroundColor: ink.muted }} />
                            )}
                          </button>
                        )
                      })}
                    </Row>
                  ))}
                </div>
              </div>

              <div className="mt-2 flex items-center justify-between gap-3 text-[11px]" style={{ color: ink.muted }}>
                <span className="flex items-center gap-1.5">
                  <X className="size-3" strokeWidth={2.5} /> ruled out
                  <span className="mx-1 opacity-40">·</span>
                  <span className="grid size-3 place-items-center rounded-full" style={{ backgroundColor: ink.red }}>
                    <Check className="size-2" strokeWidth={4} color="#f7f0e1" />
                  </span>{' '}
                  confirmed
                </span>
                <span className="font-display italic">tap a cell to cycle</span>
              </div>

              <AnimatePresence>
                {note && !closed && (
                  <motion.p
                    key={note}
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="mt-3 rounded-[3px] px-3 py-2 font-display text-[13.5px] leading-snug"
                    style={{ backgroundColor: '#efe3c9', color: '#4a3a26' }}
                  >
                    {note}
                  </motion.p>
                )}
              </AnimatePresence>

              <div className="mt-4 flex items-center gap-2">
                <InkButton
                  tone="primary"
                  className="h-11 flex-1 text-[14px] tracking-[0.02em]"
                  onClick={() => {
                    setNote(null)
                    setAccusing(true)
                  }}
                  disabled={closed}
                >
                  Name the killer
                </InkButton>
                <InkButton
                  tone="ghost"
                  className="h-11 text-[13px]"
                  onClick={takeHint}
                  disabled={closed || saved.hints >= MAX_HINTS}
                  title={`${MAX_HINTS - saved.hints} left`}
                >
                  <Lightbulb className="size-4" />
                  Hint
                </InkButton>
                <InkButton
                  tone="quiet"
                  className="h-11 w-9 px-0"
                  onClick={clearSheet}
                  disabled={closed}
                  aria-label="Clear the sheet"
                  title="Clear the sheet"
                >
                  <RotateCcw className="size-4" />
                </InkButton>
                <InkButton
                  tone="quiet"
                  className="h-11 w-9 px-0"
                  aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
                  title={muted ? 'Turn sound on' : 'Turn sound off'}
                  aria-pressed={muted}
                  onClick={() => {
                    const next = !muted
                    setMuted(next)
                    try {
                      localStorage.setItem('ink-case:sound', next ? 'off' : 'on')
                    } catch {
                      // A silent case still plays.
                    }
                    if (!next) play('confirm')
                  }}
                >
                  {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
                </InkButton>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11.5px]" style={{ color: ink.muted }}>
                <span className="flex items-center gap-1.5">
                  accusations left
                  <span className="flex gap-1">
                    {strikeDots.map((spent, i) => (
                      <span
                        key={i}
                        className="inline-block size-[9px] rounded-full border"
                        style={{
                          borderColor: ink.red,
                          backgroundColor: spent ? ink.red : 'transparent',
                          opacity: spent ? 1 : 0.4,
                        }}
                      />
                    ))}
                  </span>
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-display italic">{MAX_HINTS - saved.hints} hints left</span>
                  <span aria-hidden style={{ opacity: 0.4 }}>
                    |
                  </span>
                  <span className="font-display italic tabular-nums">{clock(elapsed)}</span>
                  <span aria-hidden style={{ opacity: 0.4 }}>
                    |
                  </span>
                  <span className="font-display italic">{streak > 0 ? `${streak}-day streak` : 'no streak yet'}</span>
                </span>
              </div>
            </div>
          </div>

          <details className="mt-8 border-t pt-4 text-[13px]" style={{ borderColor: ink.rule }}>
            <summary className="cursor-pointer font-display text-[13.5px] italic" style={{ color: ink.muted }}>
              How to play
            </summary>
            <ul className="mt-2 space-y-1.5 pl-4" style={{ color: ink.muted }}>
              <li className="list-disc">Tap a cell to rule it out. Tap again to confirm it — that crosses out the rest of its row and column.</li>
              <li className="list-disc">Times work the same way, on their own grid.</li>
              <li className="list-disc">Three accusations, three hints. You need the guest, the room and the object.</li>
              <li className="list-disc">One case a day, the same for everyone. Your streak survives one missed day.</li>
            </ul>
          </details>
        </article>

        <p className="mt-4 text-center font-display text-[12px] italic text-[#e6d7bd]/60">
          One case a day. Made to be argued over.
        </p>
      </div>

      {/* ------------------------------------------------------------- the accusation */}
      <AnimatePresence>
        {accusing && !closed && (
          <motion.div
            className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4 backdrop-blur-[2px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event) => event.target === event.currentTarget && setAccusing(false)}
          >
            <motion.div
              role="dialog"
              aria-modal
              aria-label="Name the killer"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="case-paper w-full max-w-[560px] rounded-[3px] px-5 py-5 text-[#241c13] shadow-[0_40px_90px_-20px_rgba(0,0,0,.9)] sm:px-7 sm:py-6"
              style={{ backgroundColor: ink.paper }}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.28em]" style={{ color: ink.red }}>
                    The accusation
                  </p>
                  <h2 className="mt-1 font-display text-[24px] leading-tight">Name the killer</h2>
                  <p className="mt-1 font-display text-[13.5px]" style={{ color: ink.muted }}>
                    All three have to be right.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAccusing(false)}
                  aria-label="Close"
                  className="grid size-8 shrink-0 place-items-center rounded-full transition-colors hover:bg-[#ece0c8]"
                  style={{ color: ink.muted }}
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="mt-4 space-y-4">
                <Choice label="Who" options={day.suspects} value={pick.suspect} onPick={(v) => setPick((p) => ({ ...p, suspect: v }))} />
                <Choice label="Where" options={day.rooms} value={pick.room} onPick={(v) => setPick((p) => ({ ...p, room: v }))} />
                <Choice label="What" options={day.objects} value={pick.object} onPick={(v) => setPick((p) => ({ ...p, object: v }))} />
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4" style={{ borderColor: ink.rule }}>
                <p className="font-display text-[12.5px] italic" style={{ color: ink.muted }}>
                  {MAX_STRIKES - saved.strikes} accusation{MAX_STRIKES - saved.strikes === 1 ? '' : 's'} left
                </p>
                <div className="flex gap-2">
                  <InkButton tone="quiet" onClick={() => setAccusing(false)}>
                    Not yet
                  </InkButton>
                  <InkButton tone="primary" onClick={accuse} disabled={!pick.suspect || !pick.room || !pick.object}>
                    Accuse
                  </InkButton>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* -------------------------------------------------------------------- verdict */}
      <AnimatePresence>
        {showVerdict && closed && (
          <motion.div
            className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4 backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event) => event.target === event.currentTarget && setShowVerdict(false)}
          >
            <motion.div
              role="dialog"
              aria-modal
              aria-label={saved.status === 'solved' ? 'Case closed' : 'Cold case'}
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="case-paper relative w-full max-w-[520px] rounded-[3px] px-5 py-6 text-[#241c13] shadow-[0_40px_90px_-20px_rgba(0,0,0,.9)] sm:px-7"
              style={{ backgroundColor: ink.paper }}
            >
              <div
                className="case-stamp pointer-events-none absolute -top-2 right-3 select-none rounded-[2px] border-[3px] px-3 py-1 font-display text-[20px] font-semibold uppercase tracking-[0.18em] sm:right-5 sm:text-[23px]"
                style={{
                  borderColor: saved.status === 'solved' ? ink.red : '#4a3a26',
                  color: saved.status === 'solved' ? ink.red : '#4a3a26',
                  opacity: 0.85,
                }}
              >
                {saved.status === 'solved' ? 'Case closed' : 'Cold case'}
              </div>

              <p className="text-[10.5px] font-semibold uppercase tracking-[0.3em]" style={{ color: ink.red }}>
                Inquest № {String(today).padStart(3, '0')}
              </p>
              <h2 className="mt-2 max-w-[80%] font-display text-[24px] leading-tight">
                {saved.status === 'solved' ? 'You named the killer.' : 'The trail went cold.'}
              </h2>
              <p className="mt-2 font-display text-[14.5px] leading-snug" style={{ color: ink.muted }}>
                {saved.status === 'solved'
                  ? `${day.answer.suspect} was in the ${day.answer.room} with the ${day.answer.object}, at ${day.answer.time}.`
                  : `It was ${day.answer.suspect}, in the ${day.answer.room}, with the ${day.answer.object}. Tomorrow’s case starts clean.`}
              </p>

              {saved.status === 'solved' && (
                <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-display text-[12.5px]" style={{ color: ink.muted }}>
                  <span className="tabular-nums">Solved in {clock(saved.seconds ?? 0)}</span>
                  <span aria-hidden style={{ opacity: 0.4 }}>
                    |
                  </span>
                  <span>
                    {saved.attempts.length} accusation{saved.attempts.length === 1 ? '' : 's'}
                  </span>
                  {badges.slice(0, 2).map((badge) => (
                    <span
                      key={badge}
                      className="rounded-full border px-2 py-0.5 text-[10.5px] uppercase tracking-[0.1em]"
                      style={{ borderColor: ink.rule, color: ink.red }}
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              )}

              <dl className="mt-4 grid grid-cols-3 gap-x-4 gap-y-2 border-y py-3 text-[12.5px]" style={{ borderColor: ink.rule }}>
                <div>
                  <dt style={{ color: ink.muted }}>Accusations</dt>
                  <dd className="font-display text-[15px]">{saved.attempts.length}</dd>
                </div>
                <div>
                  <dt style={{ color: ink.muted }}>Hints used</dt>
                  <dd className="font-display text-[15px]">{saved.hints}</dd>
                </div>
                <div>
                  <dt style={{ color: ink.muted }}>Streak</dt>
                  <dd className="font-display text-[15px]">{streak}</dd>
                </div>
              </dl>

              <div className="mt-4 space-y-1">
                {day.solution.map((row) => (
                  <div key={row.suspect} className="flex items-baseline justify-between gap-2 text-[12.5px]">
                    <span className="font-display text-[13.5px]">{row.suspect}</span>
                    <span className="text-right" style={{ color: ink.muted }}>
                      {row.room} · {row.object} · {row.time}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex items-center gap-2">
                <InkButton tone="primary" className="h-10 flex-1" onClick={share}>
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                  {copied ? 'Copied' : 'Share result'}
                </InkButton>
                <InkButton tone="ghost" className="h-10" onClick={() => setShowVerdict(false)}>
                  Review the sheet
                </InkButton>
              </div>
              <p className="mt-2 text-center font-display text-[11.5px] italic" style={{ color: ink.muted, opacity: 0.8 }}>
                Spoiler-free. Same case for everyone.
              </p>
              <p className="mt-2 text-center font-display text-[12px] italic" style={{ color: ink.muted }}>
                Next case in {remaining(untilNext)}
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------------------------------------------------------------------- stats */}
      <AnimatePresence>
        {statsOpen && (
          <motion.div
            className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-black/70 p-4 backdrop-blur-[3px]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={(event) => event.target === event.currentTarget && setStatsOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-modal
              aria-label="Your stats"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="case-paper w-full max-w-[460px] rounded-[3px] px-5 py-5 text-[#241c13] shadow-[0_40px_90px_-20px_rgba(0,0,0,.9)] sm:px-7 sm:py-6"
              style={{ backgroundColor: ink.paper }}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.28em]" style={{ color: ink.red }}>
                    Case File
                  </p>
                  <h2 className="mt-1 font-display text-[24px] leading-tight">Your record</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setStatsOpen(false)}
                  aria-label="Close"
                  className="grid size-8 shrink-0 place-items-center rounded-full transition-colors hover:bg-[#ece0c8]"
                  style={{ color: ink.muted }}
                >
                  <X className="size-4" />
                </button>
              </div>

              <dl className="mt-4 grid grid-cols-4 gap-2 text-center">
                {[
                  ['Played', stats.played],
                  ['Win %', stats.winRate],
                  ['Streak', stats.streak],
                  ['Best', stats.maxStreak],
                ].map(([label, value]) => (
                  <div key={String(label)} className="border-y py-2" style={{ borderColor: ink.rule }}>
                    <dd className="font-display text-[22px] leading-none tabular-nums">{value}</dd>
                    <dt className="mt-1 text-[9.5px] uppercase tracking-[0.14em]" style={{ color: ink.muted }}>
                      {label}
                    </dt>
                  </div>
                ))}
              </dl>

              <h3 className="mt-5 text-[10px] font-semibold uppercase tracking-[0.24em]" style={{ color: ink.muted }}>
                Accusations used
              </h3>
              <div className="mt-2 space-y-1.5">
                {stats.distribution.map((count, i) => {
                  const max = Math.max(1, ...stats.distribution)
                  return (
                    <div key={i} className="flex items-center gap-2 text-[12px]">
                      <span className="w-3 tabular-nums" style={{ color: ink.muted }}>
                        {i + 1}
                      </span>
                      <div className="h-[18px] flex-1 overflow-hidden rounded-[2px]" style={{ backgroundColor: '#e9ddc6' }}>
                        {count > 0 && (
                          <div
                            className="flex h-full items-center justify-end rounded-[2px] px-1.5 text-[10.5px] font-semibold text-[#f7f0e1]"
                            style={{
                              width: `${Math.max(12, (count / max) * 100)}%`,
                              backgroundColor: i === 0 ? ink.red : i === 1 ? '#a8442a' : '#7d4a2e',
                            }}
                          >
                            {count}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-3 font-display text-[12.5px]" style={{ borderColor: ink.rule, color: ink.muted }}>
                <span>
                  {stats.perfect} perfect {stats.perfect === 1 ? 'case' : 'cases'}
                </span>
                <span>{stats.bestTime ? `best time ${clock(stats.bestTime)}` : 'no time on record'}</span>
              </div>

              <p className="mt-3 text-center font-display text-[11.5px] italic" style={{ color: ink.muted, opacity: 0.85 }}>
                One case a day. A missed day is forgiven once.
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

/** The streak as it will read once today is solved. */
function currentRun(history: ReturnType<typeof readHistory>, todayKey: string): number {
  return statsFrom({ ...history, [todayKey]: { status: 'solved', attempts: [], hints: 0 } }, todayKey).streak
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="contents">{children}</div>
}

/** Paper-and-ink controls: the shared kit follows the app theme, and this page does not. */
function InkButton({
  tone = 'primary',
  className,
  children,
  ...rest
}: React.ComponentPropsWithoutRef<'button'> & { tone?: 'primary' | 'ghost' | 'quiet' }) {
  const look =
    tone === 'primary'
      ? { backgroundColor: ink.red, color: '#f7f0e1', boxShadow: 'inset 0 1px 0 rgba(255,255,255,.18)' }
      : tone === 'ghost'
        ? { backgroundColor: 'transparent', color: ink.text, border: `1px solid ${ink.rule}` }
        : { backgroundColor: 'transparent', color: ink.muted }
  return (
    <button
      type="button"
      {...rest}
      style={look}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[3px] px-3.5 text-[13.5px] font-medium transition-[filter,background-color,opacity] duration-150 hover:brightness-[1.06] active:translate-y-px disabled:pointer-events-none disabled:opacity-45',
        tone === 'quiet' && 'hover:bg-[#e8dbc2] hover:brightness-100',
        className,
      )}
    >
      {children}
    </button>
  )
}

function Choice({
  label,
  options,
  value,
  onPick,
}: {
  label: string
  options: string[]
  value: string
  onPick: (value: string) => void
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.2em]" style={{ color: ink.muted }}>
        {label}
      </legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((option) => {
          const active = value === option
          return (
            <button
              key={option}
              type="button"
              onClick={() => onPick(option)}
              aria-pressed={active}
              className={cx('h-9 rounded-full border px-3 text-[13px] transition-colors', !active && 'hover:bg-[#ece0c8]')}
              style={
                active
                  ? { borderColor: ink.text, backgroundColor: ink.text, color: '#f7f0e1' }
                  : { borderColor: ink.rule, color: ink.text }
              }
            >
              {option}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
