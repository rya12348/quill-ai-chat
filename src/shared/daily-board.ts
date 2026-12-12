import { dayKey } from './daily'

/**
 * The daily leaderboard.
 *
 * Every browser that finishes a daily gets one row here: a name, today's count
 * and the streak. There is no account, so the name is made on the device the
 * first time the board opens — a real name, not "Guest", and one per device so
 * two people in the same room can tell their rows apart.
 */

export const DAILY_TOTAL = 5
export const DAILY_ROWS = 50

/** One row as the Worker sends it. */
export type DailyBoardRow = {
  rank: number
  name: string
  /** Dailies finished today, 0 to 5. */
  done: number
  streak: number
  you: boolean
}

export type DailyBoard = {
  day: string
  rows: DailyBoardRow[]
  /** The reader's own row, even when it sits below the cut. */
  you: DailyBoardRow | null
}

const ADJECTIVES = [
  'Amber', 'Brisk', 'Calm', 'Clever', 'Coral', 'Dusty', 'Eager', 'Fleet',
  'Frosty', 'Glad', 'Golden', 'Happy', 'Ivory', 'Jolly', 'Keen', 'Lucky',
  'Maple', 'Merry', 'Misty', 'Noble', 'Peppy', 'Quick', 'Quiet', 'Rapid',
  'Rusty', 'Sharp', 'Silent', 'Silver', 'Slick', 'Snappy', 'Solar', 'Spry',
  'Steady', 'Sunny', 'Swift', 'Tidy', 'Tiny', 'Vivid', 'Witty', 'Zesty',
]

const ANIMALS = [
  'Otter', 'Falcon', 'Badger', 'Heron', 'Lynx', 'Marten', 'Panda', 'Robin',
  'Salmon', 'Tapir', 'Wombat', 'Yak', 'Finch', 'Gecko', 'Koala', 'Lemur',
  'Moose', 'Newt', 'Osprey', 'Puffin', 'Quail', 'Raven', 'Stoat', 'Tern',
  'Vole', 'Wolf', 'Crane', 'Dove', 'Egret', 'Fox', 'Goose', 'Hare', 'Ibis',
  'Jay', 'Kite', 'Lark', 'Mink', 'Owl', 'Pike', 'Rook',
]

/** A small, stable hash: the same device always gets the same made name. */
function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

/** The name a new device plays under, for example "Amber Otter 47". */
export function madeName(seed: string): string {
  const value = hash(seed || 'ink')
  const adjective = ADJECTIVES[value % ADJECTIVES.length]
  const animal = ANIMALS[Math.floor(value / ADJECTIVES.length) % ANIMALS.length]
  const number = 10 + (Math.floor(value / 7) % 90)
  return `${adjective} ${animal} ${number}`
}

/** Keep a typed name short and printable; empty means "make one". */
export function cleanName(raw: string): string {
  const text = raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18)
  if (text.length < 2) return ''
  return text
}

const DEVICE_KEY = 'ink:daily:device'
const NAME_KEY = 'ink:daily:name'

/** The device handle the board is keyed on. No account, no cookie. */
export function deviceId(): string {
  try {
    const saved = localStorage.getItem(DEVICE_KEY)
    if (saved && /^[a-z0-9-]{8,64}$/i.test(saved)) return saved
    const next = crypto.randomUUID()
    localStorage.setItem(DEVICE_KEY, next)
    return next
  } catch {
    return 'no-storage-device'
  }
}

export function readName(): string {
  try {
    return cleanName(localStorage.getItem(NAME_KEY) ?? '')
  } catch {
    return ''
  }
}

export function writeName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, cleanName(name))
  } catch {
    // Private mode: the name lasts for this visit.
  }
}

export function nameFor(seed: string): string {
  return readName() || madeName(seed)
}

/**
 * The one name a browser is shown under.
 *
 * A signed-in account keeps its own name, so the sidebar and every board agree.
 * A guest has no name of its own (the account says only "Guest"), so it gets the
 * same made name its rows already use.
 */
export function playerName(device: string, accountName?: string | null): string {
  return cleanName(accountName ?? '') || nameFor(device)
}

/**
 * How many dailies are finished today, read from the keys each daily already
 * writes. Nothing here changes a game: the board only looks.
 */
export function doneToday(now = new Date()): number {
  const day = dayKey(now)
  const read = (key: string): unknown => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? JSON.parse(raw) : null
    } catch {
      return null
    }
  }

  let done = 0

  const tangle = read(`ink-tangle:${day}`) as { final?: unknown; solved?: unknown } | null
  if (tangle?.final === true) done += 1

  const fake = read(`ink-fake:${day}`)
  if (Array.isArray(fake) && fake.length >= 5) done += 1

  const join = read(`ink-join:${day}`) as { solved?: unknown; lost?: unknown } | null
  if (join?.lost === true || (Array.isArray(join?.solved) && join.solved.length >= 4)) done += 1

  const wheel = read(`ink-wheel:${day}`)
  if (Array.isArray(wheel) && wheel.some((word) => typeof word === 'string' && word.length >= 7)) done += 1

  const caseFile = read(`ink-case:${day}`) as { status?: unknown } | null
  if (caseFile?.status === 'solved' || caseFile?.status === 'failed') done += 1

  return Math.min(DAILY_TOTAL, done)
}

/** "a 6-day streak", "a 1-day streak", "no streak yet". */
export function streakLabel(streak: number): string {
  if (streak <= 0) return 'no streak yet'
  return `a ${streak}-day streak`
}
