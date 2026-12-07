import { Check, Copy, Lightbulb, Volume2, VolumeX, X } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { clock, readHistory, statsFrom } from '../../shared/case-stats'
import { caseFor, shareText, verdict, type Accusation } from '../../shared/casefile'
import { dayIndex, dayKey, dayNumber } from '../../shared/daily'
import { DailyTabs } from '../components/DailyTabs'
import { cx } from '../lib/cx'

/**
 * Case File: one small murder a day. Three people stayed late, each in a
 * different room with a different thing, each with a different time they say
 * they left. Five or six true statements, one arrangement that fits, two
 * accusations. Small enough to solve in your head, which is the point.
 */

const MAX_STRIKES = 2
const MAX_HINTS = 2

type Status = 'open' | 'solved' | 'failed'

/* ------------------------------------------------------------------- sounds
 * A pencil scratch, a confirm tick, the thud of a stamp. Synthesised, so
 * nothing ships but code.
 */
let audioContext: AudioContext | null = null

function soundEnabled() {
  try {
    return localStorage.getItem('ink-case:sound') !== 'off'
  } catch {
    return true
  }
}

function play(kind: 'confirm' | 'stamp' | 'miss' | 'milestone') {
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
  strikes: number
  hints: number
  attempts: boolean[]
  status: Status
  /** Clues already crossed off by the player. */
  used: number[]
  /** Facts bought with hints, so they survive a reload. */
  revealed: string[]
  /** When the case was first opened, so the clock survives a reload. */
  startedAt?: number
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

const blank: Accusation = { suspect: '', room: '', object: '' }

function monogram(name: string) {
  return name
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toUpperCase()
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
    const fresh: Saved = { strikes: 0, hints: 0, attempts: [], status: 'open', used: [], revealed: [] }
    try {
      const raw = localStorage.getItem(`ink-case:${dayKey()}`)
      if (!raw) return fresh
      const parsed = JSON.parse(raw) as Partial<Saved>
      return {
        strikes: typeof parsed.strikes === 'number' ? Math.min(MAX_STRIKES, parsed.strikes) : 0,
        hints: typeof parsed.hints === 'number' ? Math.min(MAX_HINTS, parsed.hints) : 0,
        attempts: Array.isArray(parsed.attempts) ? parsed.attempts.filter((v) => typeof v === 'boolean') : [],
        status: parsed.status === 'solved' || parsed.status === 'failed' ? parsed.status : 'open',
        used: Array.isArray(parsed.used) ? parsed.used.filter((n): n is number => typeof n === 'number') : [],
        revealed: Array.isArray(parsed.revealed) ? parsed.revealed.filter((s): s is string => typeof s === 'string') : [],
        startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : undefined,
        seconds: typeof parsed.seconds === 'number' ? parsed.seconds : undefined,
      }
    } catch {
      return fresh
    }
  })

  const [muted, setMuted] = useState(() => !soundEnabled())
  const [accusing, setAccusing] = useState(false)
  const [pick, setPick] = useState<Accusation>(blank)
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

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [])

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

  const history = useMemo(() => readHistory(), [saved])
  const stats = useMemo(() => statsFrom(history), [history])
  const streak = stats.streak

  const midnight = useMemo(() => {
    const date = new Date()
    date.setHours(24, 0, 0, 0)
    return date.getTime()
  }, [])
  const untilNext = midnight - now
  const closed = saved.status !== 'open'
  const elapsed = saved.seconds ?? (saved.startedAt ? Math.max(0, Math.floor((now - saved.startedAt) / 1000)) : 0)

  const dismissTip = useCallback(() => {
    setTip(false)
    try {
      localStorage.setItem('ink-case:ui', '1')
    } catch {
      // It will simply show again next time.
    }
  }, [])

  const toggleClue = useCallback(
    (i: number) => {
      if (tip) dismissTip()
      setSaved((current) => ({
        ...current,
        used: current.used.includes(i) ? current.used.filter((n) => n !== i) : [...current.used, i],
      }))
    },
    [dismissTip, tip],
  )

  const takeHint = useCallback(() => {
    if (saved.status !== 'open' || saved.hints >= MAX_HINTS) return
    const next = day.solution.find((row) => !saved.revealed.some((line) => line.startsWith(row.suspect)))
    if (!next) {
      setNote('Everything the police had is already on the page.')
      return
    }
    setSaved((current) => ({
      ...current,
      hints: Math.min(MAX_HINTS, current.hints + 1),
      revealed: [...current.revealed, `${next.suspect} was in the ${next.room}.`],
    }))
    play('confirm')
  }, [day.solution, saved.hints, saved.revealed, saved.status])

  const accuse = useCallback(() => {
    if (!pick.suspect || !pick.room || !pick.object) return
    const result = verdict(pick, day)
    setAccusing(false)
    setPick(blank)
    const seconds = saved.startedAt ? Math.max(1, Math.round((Date.now() - saved.startedAt) / 1000)) : undefined
    if (result.correct) {
      const run = statsFrom(
        { ...history, [dayKey()]: { status: 'solved', attempts: [], hints: saved.hints } },
        dayKey(),
      ).streak
      setSaved((current) => ({ ...current, status: 'solved', attempts: [...current.attempts, true], seconds }))
      setNote(null)
      play(run >= 3 && run % 7 === 0 ? 'milestone' : 'stamp')
      return
    }
    play('miss')
    const strikes = saved.strikes + 1
    const failed = strikes >= MAX_STRIKES
    setSaved((current) => ({
      ...current,
      strikes,
      attempts: [...current.attempts, false],
      status: failed ? 'failed' : 'open',
      seconds: failed ? seconds : current.seconds,
    }))
    setNote(
      `That's not it. ${result.matches === 0 ? 'Not one of the three is right.' : `${result.matches} of the 3 are right.`}`,
    )
  }, [day, history, pick, saved.hints, saved.startedAt, saved.strikes])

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

  const badges: string[] = []
  if (saved.status === 'solved') {
    if (saved.attempts.length === 1) badges.push('first go')
    if (saved.hints === 0) badges.push('no hints')
    if (saved.seconds !== undefined && saved.seconds <= 120) badges.push('under 2:00')
  }

  const caseNumber = String(today).padStart(3, '0')

  return (
    <div
      className="relative h-full overflow-y-auto"
      style={{
        backgroundColor: '#100c08',
        backgroundImage:
          'linear-gradient(rgba(12,8,5,.3), rgba(8,5,3,.7)), radial-gradient(95% 65% at 50% 0%, rgba(255,198,124,.22), rgba(20,13,8,0) 62%), url(/case/desk.jpg)',
        backgroundAttachment: 'fixed, fixed, fixed',
        backgroundSize: 'cover, cover, cover',
        backgroundPosition: 'center, center, center',
        backgroundRepeat: 'no-repeat',
      }}
    >
      <style>{`
        @keyframes case-stamp { 0% { opacity: 0; transform: rotate(-11deg) scale(1.5) } 60% { opacity: 1; transform: rotate(-7deg) scale(0.97) } 100% { opacity: 1; transform: rotate(-7deg) scale(1) } }
        @keyframes case-rise { from { opacity: 0; transform: translateY(10px) } to { opacity: 1; transform: translateY(0) } }
        .case-stamp { animation: case-stamp 500ms cubic-bezier(.2,1.4,.4,1) both }
        .case-rise { animation: case-rise 380ms cubic-bezier(.22,1,.36,1) both }
        .case-paper {
          background-image:
            radial-gradient(120% 80% at 50% 0%, rgba(255,255,255,.5), transparent 60%),
            repeating-linear-gradient(112deg, rgba(120,96,60,.035) 0 2px, transparent 2px 5px);
        }
        @media (prefers-reduced-motion: reduce) {
          .case-stamp, .case-rise { animation: none }
        }
      `}</style>

      <div className="relative mx-auto w-full max-w-[700px] px-3 pb-16 pt-4 sm:px-5 sm:pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <DailyTabs active="case" />
          <div className="flex items-center gap-2.5">
            <p className="font-display text-[12px] italic text-[#e6d7bd]/60" title="A new case appears at midnight">
              Next case in {remaining(untilNext)}
            </p>
            <button
              type="button"
              onClick={() => setStatsOpen(true)}
              className="rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.15em] text-[#e6d7bd]/75 transition-colors hover:bg-white/10"
              style={{ borderColor: 'rgba(230,215,189,.26)' }}
            >
              Record
            </button>
          </div>
        </div>

        <article
          className="case-paper relative mt-5 rounded-[4px] px-5 pb-6 pt-5 text-[#241c13] shadow-[0_50px_100px_-40px_rgba(0,0,0,.95),0_0_0_1px_rgba(0,0,0,.3)] sm:px-9 sm:pb-8 sm:pt-7"
          style={{ backgroundColor: ink.paper }}
        >
          <div className="flex items-center justify-between gap-3 text-[10px] font-semibold uppercase tracking-[0.2em]">
            <span style={{ color: ink.red }}>Case file</span>
            <span style={{ color: ink.muted }}>
              № {caseNumber} · {new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
            </span>
          </div>

          <header className="mt-4">
            <h1 className="font-display text-[32px] leading-[1.02] tracking-[-0.015em] sm:text-[42px]">
              Who’s the murderer?
            </h1>
            <p className="mt-3 max-w-[52ch] font-display text-[15px] leading-[1.55] sm:text-[16px]" style={{ color: ink.muted }}>
              {day.victim} — {day.victimNote} — is dead. Three people were still in the house. Work out who was where,
              what they were holding and when they left, then name the one who did it.
            </p>
            <p className="mt-2 max-w-[52ch] font-display text-[13.5px] italic" style={{ color: ink.muted, opacity: 0.9 }}>
              Police note: {day.cause}.
            </p>
          </header>

          <h2 className="mt-6 text-[10px] font-semibold uppercase tracking-[0.24em]" style={{ color: ink.muted }}>
            The three
          </h2>
          <ul className="mt-2.5 grid grid-cols-3 gap-2">
            {day.suspects.map((name) => (
              <li
                key={name}
                className="flex flex-col items-start gap-1.5 rounded-[3px] border px-2.5 py-2 sm:flex-row sm:items-center sm:gap-2"
                style={{ borderColor: ink.line, backgroundColor: ink.paper2 }}
              >
                <span
                  className="grid size-7 shrink-0 place-items-center rounded-full font-display text-[11px] font-medium"
                  style={{ backgroundColor: '#e7dcc6', color: ink.muted }}
                  aria-hidden
                >
                  {monogram(name)}
                </span>
                <span className="min-w-0 font-display text-[14.5px] leading-tight">{name}</span>
              </li>
            ))}
          </ul>

          <div className="mt-6 flex items-baseline justify-between">
            <h2 className="text-[10px] font-semibold uppercase tracking-[0.24em]" style={{ color: ink.muted }}>
              Evidence
            </h2>
            <span className="font-display text-[11.5px] italic" style={{ color: ink.muted }}>
              all of it is true
            </span>
          </div>
          <ol className="mt-2">
            {day.clues.map((clue, i) => {
              const used = saved.used.includes(i)
              return (
                <li key={clue} className="border-b last:border-0" style={{ borderColor: 'rgba(201,184,152,.45)' }}>
                  <button
                    type="button"
                    onClick={() => toggleClue(i)}
                    aria-pressed={used}
                    title={used ? 'Un-strike this line' : 'Strike this line out'}
                    className="flex w-full items-start gap-3 py-2.5 text-left transition-opacity hover:opacity-75"
                    style={{ opacity: used ? 0.34 : 1 }}
                  >
                    <span
                      className="mt-[2px] grid size-[18px] shrink-0 place-items-center rounded-full border font-display text-[10px] leading-none"
                      style={{ borderColor: ink.rule, color: ink.red }}
                    >
                      {i + 1}
                    </span>
                    <p
                      className="font-display text-[15.5px] leading-[1.4]"
                      style={{ textDecorationLine: used ? 'line-through' : 'none', textDecorationThickness: '1px' }}
                    >
                      {clue}
                    </p>
                  </button>
                </li>
              )
            })}
          </ol>

          <AnimatePresence initial={false}>
            {saved.revealed.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="mt-3 rounded-[3px] px-3 py-2" style={{ backgroundColor: '#efe3c9' }}>
                  <p className="text-[9.5px] font-semibold uppercase tracking-[0.18em]" style={{ color: ink.muted }}>
                    From a phone call
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {saved.revealed.map((line) => (
                      <li key={line} className="font-display text-[14px] leading-snug">
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence initial={false}>
            {tip && !closed && (
              <motion.p
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden font-display text-[13px] italic leading-snug"
                style={{ color: ink.muted }}
              >
                <span className="mt-3 block">
                  Tap a line to cross it off as you use it. Everything is on this page — no notes needed.
                </span>
              </motion.p>
            )}
          </AnimatePresence>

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

          <div className="mt-5 flex items-center gap-2 border-t pt-4" style={{ borderColor: ink.rule }}>
            <InkButton
              tone="primary"
              className="h-12 flex-1 text-[15px]"
              onClick={() => {
                setNote(null)
                setPick(blank)
                setAccusing(true)
              }}
              disabled={closed}
            >
              Name the killer
            </InkButton>
            <InkButton
              tone="ghost"
              className="h-12 text-[13.5px]"
              onClick={takeHint}
              disabled={closed || saved.hints >= MAX_HINTS}
              title={`${MAX_HINTS - saved.hints} left`}
            >
              <Lightbulb className="size-4" />
              Hint
            </InkButton>
            <InkButton
              tone="quiet"
              className="h-12 w-10 px-0"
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

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 font-display text-[12px]" style={{ color: ink.muted }}>
            <span className="flex items-center gap-1.5">
              accusations left
              <span className="flex gap-1">
                {Array.from({ length: MAX_STRIKES }, (_, i) => (
                  <span
                    key={i}
                    className="inline-block size-[8px] rounded-full border"
                    style={{
                      borderColor: ink.red,
                      backgroundColor: i < saved.strikes ? ink.red : 'transparent',
                      opacity: i < saved.strikes ? 1 : 0.4,
                    }}
                  />
                ))}
              </span>
            </span>
            <span className="flex items-center gap-2.5">
              <span className="tabular-nums">{clock(elapsed)}</span>
              <span aria-hidden style={{ opacity: 0.4 }}>
                |
              </span>
              <span>{streak > 0 ? `${streak}-day streak` : 'no streak yet'}</span>
            </span>
          </div>
        </article>

        <p className="mt-3 text-center font-display text-[11.5px] italic text-[#e6d7bd]/55">
          Same case for everyone. New one at midnight.
        </p>
      </div>

      {/* ------------------------------------------------------------------ accusation */}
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
              className="case-paper w-full max-w-[520px] rounded-[4px] px-5 py-5 text-[#241c13] shadow-[0_40px_90px_-20px_rgba(0,0,0,.9)] sm:px-7 sm:py-6"
              style={{ backgroundColor: ink.paper }}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[9.5px] font-semibold uppercase tracking-[0.26em]" style={{ color: ink.red }}>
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

      {/* ---------------------------------------------------------------------- verdict */}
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
              className="case-paper relative w-full max-w-[480px] rounded-[4px] px-5 py-6 text-[#241c13] shadow-[0_40px_90px_-20px_rgba(0,0,0,.9)] sm:px-7"
              style={{ backgroundColor: ink.paper }}
            >
              <div
                className="case-stamp pointer-events-none absolute -top-2 right-3 select-none rounded-[2px] border-[3px] px-2.5 py-1 font-display text-[17px] font-semibold uppercase tracking-[0.16em] sm:right-5 sm:text-[20px]"
                style={{
                  borderColor: saved.status === 'solved' ? ink.red : '#4a3a26',
                  color: saved.status === 'solved' ? ink.red : '#4a3a26',
                  opacity: 0.85,
                }}
              >
                {saved.status === 'solved' ? 'Case closed' : 'Cold case'}
              </div>

              <p className="text-[9.5px] font-semibold uppercase tracking-[0.26em]" style={{ color: ink.red }}>
                Case № {caseNumber}
              </p>
              <h2 className="mt-2 max-w-[78%] font-display text-[24px] leading-tight">
                {saved.status === 'solved' ? 'You named the killer.' : 'The trail went cold.'}
              </h2>
              <p className="mt-2 font-display text-[14.5px] leading-snug" style={{ color: ink.muted }}>
                {day.answer.suspect}, in the {day.answer.room}, with the {day.answer.object}
                {saved.status === 'solved'
                  ? `, out at ${day.answer.time}.`
                  : `. Tomorrow’s case starts clean.`}
              </p>

              {saved.status === 'solved' && (
                <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-display text-[12.5px]" style={{ color: ink.muted }}>
                  <span className="tabular-nums">{clock(saved.seconds ?? 0)}</span>
                  <span aria-hidden style={{ opacity: 0.4 }}>
                    |
                  </span>
                  <span>
                    {saved.attempts.length} accusation{saved.attempts.length === 1 ? '' : 's'}
                  </span>
                  {badges.map((badge) => (
                    <span
                      key={badge}
                      className="rounded-full border px-2 py-0.5 text-[10px] uppercase tracking-[0.1em]"
                      style={{ borderColor: ink.rule, color: ink.red }}
                    >
                      {badge}
                    </span>
                  ))}
                </div>
              )}

              <dl className="mt-4 grid grid-cols-3 gap-x-4 border-y py-2.5 text-[12px]" style={{ borderColor: ink.rule }}>
                <div>
                  <dt style={{ color: ink.muted }}>Accusations</dt>
                  <dd className="font-display text-[15px]">{saved.attempts.length}</dd>
                </div>
                <div>
                  <dt style={{ color: ink.muted }}>Hints</dt>
                  <dd className="font-display text-[15px]">{saved.hints}</dd>
                </div>
                <div>
                  <dt style={{ color: ink.muted }}>Streak</dt>
                  <dd className="font-display text-[15px]">{streak}</dd>
                </div>
              </dl>

              <div className="mt-3 space-y-1">
                {day.solution.map((row) => (
                  <div key={row.suspect} className="flex items-baseline justify-between gap-2 text-[12.5px]">
                    <span className="font-display text-[13.5px]">{row.suspect}</span>
                    <span className="text-right" style={{ color: ink.muted }}>
                      {row.room} · {row.object} · {row.time}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center gap-2">
                <InkButton tone="primary" className="h-10 flex-1" onClick={share}>
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                  {copied ? 'Copied' : 'Share result'}
                </InkButton>
                <InkButton tone="ghost" className="h-10" onClick={() => setShowVerdict(false)}>
                  Back to the case
                </InkButton>
              </div>
              <p className="mt-2 text-center font-display text-[11.5px] italic" style={{ color: ink.muted, opacity: 0.8 }}>
                Spoiler-free. Next case in {remaining(untilNext)}.
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ------------------------------------------------------------------------ record */}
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
              aria-label="Your record"
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="case-paper w-full max-w-[440px] rounded-[4px] px-5 py-5 text-[#241c13] shadow-[0_40px_90px_-20px_rgba(0,0,0,.9)] sm:px-7 sm:py-6"
              style={{ backgroundColor: ink.paper }}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-[9.5px] font-semibold uppercase tracking-[0.26em]" style={{ color: ink.red }}>
                    Case file
                  </p>
                  <h2 className="mt-1 font-display text-[23px] leading-tight">Your record</h2>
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
                    <dd className="font-display text-[21px] leading-none tabular-nums">{value}</dd>
                    <dt className="mt-1 text-[9px] uppercase tracking-[0.13em]" style={{ color: ink.muted }}>
                      {label}
                    </dt>
                  </div>
                ))}
              </dl>

              <h3 className="mt-4 text-[9.5px] font-semibold uppercase tracking-[0.22em]" style={{ color: ink.muted }}>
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
                      <div className="h-[16px] flex-1 overflow-hidden rounded-[2px]" style={{ backgroundColor: '#e9ddc6' }}>
                        {count > 0 && (
                          <div
                            className="flex h-full items-center justify-end rounded-[2px] px-1.5 text-[10px] font-semibold text-[#f7f0e1]"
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

              <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t pt-2.5 font-display text-[12px]" style={{ borderColor: ink.rule, color: ink.muted }}>
                <span>
                  {stats.perfect} perfect {stats.perfect === 1 ? 'case' : 'cases'}
                </span>
                <span>{stats.bestTime ? `best ${clock(stats.bestTime)}` : 'no time on record'}</span>
              </div>

              <p className="mt-2.5 text-center font-display text-[11px] italic" style={{ color: ink.muted, opacity: 0.85 }}>
                One case a day. A missed day is forgiven once.
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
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
      <legend className="mb-2 text-[10px] font-semibold uppercase tracking-[0.2em]" style={{ color: ink.muted }}>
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
