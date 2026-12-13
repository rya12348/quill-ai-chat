import { dayIndex } from './daily'
import { STARTS } from '../data/poople'

export type { PoopleStart } from '../data/poople'
export { dayIndex, dayKey, dayNumber } from './daily'

/** The word the day's ladder starts from, and the shortest walk to POOP. */
export function poopleFor(index = dayIndex()): { word: string; best: number } {
  const start = STARTS[Math.max(0, index) % STARTS.length]
  return { word: start.word, best: start.best }
}

/** True when the next word is a ladder rung: four letters, one step away. */
export function isRung(current: string, next: string, dictionary: Set<string>): boolean {
  if (next.length !== 4 || next === current) return false
  if (!dictionary.has(next)) return false
  let different = 0
  for (let i = 0; i < 4; i++) if (current[i] !== next[i]) different++
  return different === 1
}

/**
 * The share grid: one row of squares per step, filled by how close the walk
 * stayed to the shortest path — the fewer steps, the greener the row.
 */
export function poopleShare(day: number, steps: number, best: number, solved: boolean): string {
  const shortest = best
  const verdict = !solved ? 'still climbing' : steps === shortest ? 'the shortest path' : `${steps} steps, shortest is ${shortest}`
  return `Poople #${day}\n${'⬜'.repeat(Math.min(steps, 12))}\n${verdict}`
}
