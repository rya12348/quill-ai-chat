const DAY = 86_400_000

/** 2026-12-06 is day #1 for every daily on Ink. */
const EPOCH = Date.UTC(2026, 11, 6)

/** Days since the first daily, by the reader's own calendar. */
export function dayIndex(now = new Date()): number {
  const midnight = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.max(0, Math.floor((midnight - EPOCH) / DAY))
}

export const dayNumber = (now = new Date()): number => dayIndex(now) + 1

export function dayKey(now = new Date()): string {
  const month = `${now.getMonth() + 1}`.padStart(2, '0')
  const day = `${now.getDate()}`.padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}
