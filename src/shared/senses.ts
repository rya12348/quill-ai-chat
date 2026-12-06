import { SENSES, type SensesDay, type SensesRound } from '../data/senses'
import { dayIndex } from './daily'

export type { SensesDay, SensesRound }

/** Today's rounds: two definitions each, one word answering both. */
export function sensesFor(index = dayIndex()): SensesDay {
  const safe = Math.max(0, index)
  return SENSES[safe % SENSES.length] ?? { rounds: [] }
}

export function shareText(day: number, marks: boolean[]): string {
  const row = marks.map((right) => (right ? '🟩' : '🟥')).join('')
  return [`Two senses #${day}`, row, `${marks.filter(Boolean).length}/${marks.length}`].join('\n')
}
