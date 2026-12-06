import { WHEEL, type WheelDay } from '../data/wheel'
import { dayIndex } from './daily'

export type { WheelDay }

const RANKS = [
  { at: 0, label: 'Warming up' },
  { at: 0.18, label: 'Good' },
  { at: 0.36, label: 'Nice' },
  { at: 0.54, label: 'Great' },
  { at: 0.72, label: 'Amazing' },
  { at: 0.9, label: 'Genius' },
]

/** Today's seven letters, the hub, and every word that scores. */
export function wheelFor(index = dayIndex()): WheelDay {
  const safe = Math.max(0, index)
  return WHEEL[safe % WHEEL.length] ?? { ring: [], hub: '', answers: [], par: 10 }
}

/** Rank is measured against the day's par, so the top rank stays reachable. */
export function rankFor(found: number, par: number): { label: string; progress: number } {
  const share = par > 0 ? found / par : 0
  let label = RANKS[0].label
  for (const rank of RANKS) if (share >= rank.at) label = rank.label
  return { label, progress: Math.min(1, share) }
}

export function shareText(day: number, found: number, par: number): string {
  const { label } = rankFor(found, par)
  return [`Wheel #${day}`, `${label} — ${found} word${found === 1 ? '' : 's'}`].join('\n')
}
