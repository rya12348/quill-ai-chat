import { JOIN, type JoinDay, type JoinGroup } from '../data/join'
import { dayIndex } from './daily'

export type { JoinDay, JoinGroup }

/** Today's sixteen words and the four missing partners they join. */
export function joinFor(index = dayIndex()): JoinDay {
  const safe = Math.max(0, index)
  return JOIN[safe % JOIN.length] ?? { tiles: [], groups: [] }
}

export function shareText(day: number, solved: number, lost: boolean): string {
  const row = Array.from({ length: 4 }, (_, index) => (index < solved ? '🟩' : lost ? '🟥' : '⬛')).join('')
  return [`Join #${day}`, row, `${solved}/4`].join('\n')
}
