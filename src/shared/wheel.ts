import { WHEEL, type WheelDay } from '../data/wheel'
import { dayIndex } from './daily'

export type { WheelDay }

const RANKS = [
  { at: 0, label: 'Warming up' },
  { at: 0.12, label: 'Good' },
  { at: 0.24, label: 'Nice' },
  { at: 0.36, label: 'Great' },
  { at: 0.5, label: 'Amazing' },
  { at: 0.66, label: 'Genius' },
]

/** Today's seven letters, the hub, and every word that scores. */
export function wheelFor(index = dayIndex()): WheelDay {
  const safe = Math.max(0, index)
  return WHEEL[safe % WHEEL.length] ?? { ring: [], hub: '', answers: [] }
}

export function rankFor(found: number, total: number): { label: string; progress: number } {
  const share = total > 0 ? found / total : 0
  let label = RANKS[0].label
  for (const rank of RANKS) if (share >= rank.at) label = rank.label
  return { label, progress: Math.min(1, share) }
}

export function shareText(day: number, found: number, total: number): string {
  const { label } = rankFor(found, total)
  return [`Wheel #${day}`, `${label} — ${found} word${found === 1 ? '' : 's'}`].join('\n')
}
