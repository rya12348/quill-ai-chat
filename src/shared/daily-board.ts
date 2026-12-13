/**
 * The name a browser goes by: made on the device, editable, kept when the
 * visitor clears a cookie. Shell, Arcade and the plays counter all read it.
 */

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
