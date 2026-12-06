import { TANGLES, type Tangle, type TangleWord } from '../data/tangles'
import { dayIndex } from './daily'

export type { Tangle, TangleWord }
export { dayIndex, dayKey, dayNumber } from './daily'

/** Today's five words and the word their gold letters spell. */
export function tangleFor(index = dayIndex()): Tangle {
  const safe = Math.max(0, index)
  return TANGLES[safe % TANGLES.length] ?? { words: [], final: '' }
}

export function shareText(day: number, solved: number, total: number, final: boolean): string {
  const row = Array.from({ length: total }, (_, index) => (index < solved ? '🟨' : '⬛')).join('')
  return [`Tangle #${day}`, row, `${final ? '🟩' : '⬛'} last`].join('\n')
}
