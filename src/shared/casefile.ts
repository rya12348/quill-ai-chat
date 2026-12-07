import { CASES, type CaseDay } from '../data/cases'
import { clock } from './case-stats'
import { dayIndex } from './daily'

export type { CaseDay }

/** The day's case. Index is days since the epoch, same clock as the other dailies. */
export function caseFor(index = dayIndex()): CaseDay {
  const safe = Math.max(0, index)
  return CASES[safe % CASES.length] ?? CASES[0]
}

export type Dim = 'room' | 'object' | 'time'

/**
 * A deduction sheet is three five-by-five matrices, one per attribute. 0 is
 * untouched, 1 is ruled out, 2 is confirmed.
 */
export type Marks = Record<Dim, number[]>

export function emptyMarks(): Marks {
  return {
    room: Array<number>(25).fill(0),
    object: Array<number>(25).fill(0),
    time: Array<number>(25).fill(0),
  }
}

export function cellKey(row: number, col: number): number {
  return row * 5 + col
}

/**
 * Confirming a cell rules out the rest of its row and column: the classic
 * logic-grid rule, and without it the sheet is busywork instead of deduction.
 */
export function confirmCell(marks: Marks, dim: Dim, row: number, col: number): Marks {
  const next = [...marks[dim]]
  for (let i = 0; i < 5; i++) {
    next[cellKey(row, i)] = i === col ? 2 : 1
    next[cellKey(i, col)] = i === row ? 2 : 1
  }
  return { ...marks, [dim]: next }
}

export type Accusation = { suspect: string; room: string; object: string }

export function verdict(accusation: Accusation, day: CaseDay) {
  const who = accusation.suspect === day.answer.suspect
  const where = accusation.room === day.answer.room
  const what = accusation.object === day.answer.object
  return { who, where, what, correct: who && where && what, matches: [who, where, what].filter(Boolean).length }
}

/**
 * Spoiler-free by design: the shape of the attempt, never the answer. Time and
 * streak are the bragging rights, so they ride along when there are any.
 */
export function shareText(
  day: number,
  attempts: boolean[],
  hints: number,
  seconds?: number | null,
  streak?: number,
): string {
  const row = attempts.map((right) => (right ? '🟩' : '🟥')).join('') || '⬜'
  const hintBit = hints === 0 ? 'no hints' : hints === 1 ? '1 hint' : `${hints} hints`
  const timeBit = seconds ? ` · ${clock(seconds)}` : ''
  const streakBit = streak && streak > 1 ? ` · ${streak}-day streak` : ''
  return [`🕯 Case File №${String(day).padStart(3, '0')}`, row, `${hintBit}${timeBit}${streakBit}`].join('\n')
}
