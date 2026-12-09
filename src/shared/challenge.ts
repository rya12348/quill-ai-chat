/**
 * A daily's score, carried in the link.
 *
 * Every daily is deterministic from the date, so the only thing a friend needs
 * to play the same board is the address they already have. The score rides
 * along in Ink's own query string — these are Ink's routes, not a proxied
 * site, so no address or name is ever in it. `4x5` means four out of five.
 *
 * Kept small and total: a link someone edits into `999x1` is simply rejected
 * and the page plays as if it had arrived plain.
 */
export type Challenge = { score: number; total: number }

const SHAPE = /^(\d{1,3})x(\d{1,3})$/

const whole = (value: number) => Number.isInteger(value) && value >= 0 && value <= 999

/** The code a link carries, or '' when the score is not a score. */
export function challengeCode(value: Challenge): string {
  if (!whole(value.score) || !whole(value.total) || value.total < 1 || value.score > value.total) return ''
  return `${value.score}x${value.total}`
}

export function parseChallenge(raw: string | null | undefined): Challenge | null {
  const match = SHAPE.exec(raw ?? '')
  if (!match) return null
  const score = Number(match[1])
  const total = Number(match[2])
  if (total < 1 || score > total) return null
  return { score, total }
}

/** What this page was opened with, if it was opened from a challenge. */
export function challengeHere(): Challenge | null {
  if (typeof window === 'undefined') return null
  try {
    return parseChallenge(new URLSearchParams(window.location.search).get('c'))
  } catch {
    return null
  }
}

/** The address to send: this puzzle, with this score. */
export function challengeLink(value: Challenge): string {
  const code = challengeCode(value)
  if (!code || typeof window === 'undefined') return ''
  return `${window.location.origin}${window.location.pathname}?c=${code}`
}
