import { FAKES, type FakeDay, type FakeRound } from '../data/fakes'
import { dayIndex } from './daily'

export type { FakeDay, FakeRound }

/** Today's rounds: four words each, one of them real. */
export function fakeFor(index = dayIndex()): FakeDay {
  const safe = Math.max(0, index)
  return FAKES[safe % FAKES.length] ?? { rounds: [] }
}

export function shareText(day: number, marks: boolean[]): string {
  const row = marks.map((right) => (right ? '🟩' : '🟥')).join('')
  return [`Real or fake #${day}`, row, `${marks.filter(Boolean).length}/${marks.length}`].join('\n')
}
