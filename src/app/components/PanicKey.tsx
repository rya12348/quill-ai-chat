import { useEffect } from 'react'

import { NEW_TAB_URL } from './BacktickNewTab'

/**
 * How long the second Escape has to follow the first, in milliseconds.
 *
 * The pair is the whole safety of this key: one Escape still closes a dialog,
 * cancels a rename or leaves a full-screen view, which is what it does
 * everywhere else in the app. Only two in quick succession are a panic.
 */
const WINDOW_MS = 650

/** Replaces this tab with Google Classroom, the same place the backtick goes. */
export function panicToClassroom() {
  if (typeof window === 'undefined') return
  try {
    window.location.assign(NEW_TAB_URL)
  } catch {
    // A navigation the browser refuses leaves the page alone rather than
    // half-hidden, which is the one outcome a panic key must never produce.
  }
}

/**
 * Escape twice in a row takes the tab to Google Classroom.
 *
 * The backtick already opens Classroom in a new tab and leaves Ink behind it,
 * but a new tab is two visible steps — the tab strip changes and the old page
 * is still there — and the moment this key is for has no room for either. This
 * one takes the tab the person is looking at, so the screen is Classroom before
 * anyone is close enough to read it. Back goes to Ink again, from the browser's
 * own memory of the page.
 */
export function PanicKey() {
  useEffect(() => {
    let last = 0
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const now = Date.now()
      if (now - last > WINDOW_MS) {
        last = now
        return
      }
      last = 0
      event.preventDefault()
      event.stopPropagation()
      panicToClassroom()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  return null
}
