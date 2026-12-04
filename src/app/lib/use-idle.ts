import { useEffect, useState } from 'react'

/**
 * True while nobody has touched this tab for `ms`.
 *
 * A chat left open on a desk still polls its saved conversation every four
 * seconds with an ETag: fifteen requests a minute, an evening's worth of the
 * free daily allowance, for a page nobody is reading. Five minutes of silence is
 * a person who has walked away; the first key, tap or scroll brings the poll back
 * and fetches immediately, so returning to the tab shows the newest message at
 * once rather than after the next tick.
 */
export function useIdle(ms = 5 * 60_000): boolean {
  const [idle, setIdle] = useState(false)
  useEffect(() => {
    let timer = 0
    const wake = () => {
      setIdle(false)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setIdle(true), ms)
    }
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'visibilitychange'] as const
    for (const event of events) window.addEventListener(event, wake, { passive: true })
    wake()
    return () => {
      window.clearTimeout(timer)
      for (const event of events) window.removeEventListener(event, wake)
    }
  }, [ms])
  return idle
}
