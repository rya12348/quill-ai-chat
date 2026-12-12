import { useEffect } from 'react'

/**
 * Streaks and player totals, keyed to the anonymous browser id the traffic
 * beacon already uses. Nothing here waits on sign-in: a guest on a shared
 * Chromebook has a streak, and the name shown on the boards is chosen, never
 * fetched. Every request is fire-and-forget — a lost ping costs one minute of
 * one day and must never interrupt a game.
 */

export type PlayerStats = {
  currentStreak: number
  bestStreak: number
  days: number
  totalPlays: number
  totalSeconds: number
  name: string | null
}

const ZERO: PlayerStats = {
  currentStreak: 0,
  bestStreak: 0,
  days: 0,
  totalPlays: 0,
  totalSeconds: 0,
  name: null,
}

let latest: PlayerStats = { ...ZERO }
const listeners = new Set<(stats: PlayerStats) => void>()

/** The last numbers the server answered with, for a chip that renders first. */
export function getPlayerStats(): PlayerStats {
  return latest
}

export function onPlayerStats(listener: (stats: PlayerStats) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function apply(stats: PlayerStats): void {
  latest = stats
  for (const listener of listeners) listener(stats)
}

function send(payload: { plays?: number; seconds?: number }): void {
  void fetch('/api/player/ping', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    keepalive: true,
  })
    .then(async (response) => {
      if (!response.ok) return
      const body = (await response.json()) as Partial<PlayerStats>
      apply({ ...latest, ...body })
    })
    .catch(() => undefined)
}

/**
 * One game or app opened from the shelf. The shelf's own counter posts to
 * `/api/plays` at the same moment; this one adds the play to the person.
 */
export function trackPlayerPlay(): void {
  send({ plays: 1 })
}

/** Today's minute, in the server's day. */
const MINUTE = 60 * 1000

/**
 * Marks presence and counts visible time, one ping a minute.
 *
 * Mounted once, beside the page-view beacon. Only time with the tab actually
 * on screen counts: a background tab left open overnight is not a day of
 * play, and the server caps a day anyway.
 */
export function usePlayerPresence(): void {
  useEffect(() => {
    let clock = Date.now()

    const flush = () => {
      const now = Date.now()
      if (document.visibilityState === 'visible') {
        const seconds = Math.round((now - clock) / 1000)
        // A throttled timer that woke up late still counts as one minute;
        // longer gaps mean the tab was parked and the time is not play.
        if (seconds > 0 && seconds <= MINUTE * 2) send({ seconds: Math.min(seconds, 120) })
      }
      clock = now
    }

    // The first ping marks the day and returns the streak the chip shows.
    flush()
    const timer = window.setInterval(flush, MINUTE)
    // A tab hidden mid-minute would lose its last partial minute without this.
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onHide)
    }
  }, [])
}
