/**
 * Builds `src/data/wheel.ts`: seven letters a day, one of them the hub, and
 * every word you can make has to use the hub.
 *
 * Each day starts from a seven-letter word with seven different letters, so the
 * day always ends with one real word that uses all seven. The hub is whichever
 * letter yields the most answers — a hub nobody can build from is an empty day.
 *
 * Run: node scripts/build-wheel.mjs [days] [report]
 */
import { readFileSync, writeFileSync } from 'node:fs'

const DAYS = Number(process.env.DAYS ?? 400)
const REPORT = process.env.REPORT === '1'
const WEBSTER_PATH = process.env.WEBSTER ?? '/tmp/webster.json'
const ALPHA_PATH = process.env.ALPHA ?? '/tmp/words_alpha.txt'

// Three letters counts: the rule says every word uses the hub, so anything shorter
// than that is the only thing the player is actually told no about.
const MIN_WORDS = 3
const MAX_WORDS = 7
const HUB_MIN = 18
const HUB_MAX = 90

const common = new Map()
for (const line of readFileSync('src/data/common-words.txt', 'utf8').split('\n')) {
  const word = line.trim().split(/\s+/)[0]?.toLowerCase()
  if (!word || !/^[a-z]{3,12}$/.test(word) || common.has(word)) continue
  common.set(word, common.size)
}

/**
 * The subtitle list is full of names — NIKKI, GUCCI, SIGMUND — and Webster's
 * writes proper nouns with a capital, so requiring a lowercase headword is what
 * separates a word from a person.
 */
const dictionary = new Set()
for (const key of Object.keys(JSON.parse(readFileSync(WEBSTER_PATH, 'utf8')))) {
  const head = key.trim()
  if (/^[a-z]{3,12}$/.test(head)) dictionary.add(head)
}
console.log(`${dictionary.size} lowercase headwords`)

const BLOCK = new Set([
  'fuck', 'fucking', 'fucked', 'shit', 'shitting', 'cunt', 'nigger', 'nigga', 'rape', 'raped', 'bitch',
  // Webster's keeps a few people as lowercase entries; they are not words.
  'alan', 'alec', 'alexa', 'anna', 'atlanta', 'axel', 'gillian', 'layla', 'mary', 'maya', 'maia', 'orion', 'otis',
  'adam', 'hugo', 'thor', 'jacques', 'sigmund', 'seuss', 'jesus', 'gucci', 'nikki', 'alex', 'alexey', 'lyell',
])
const real = (word) => dictionary.has(word) && !BLOCK.has(word)
const words = [...common.keys()]
console.log(`${words.length} words`)

/**
 * Accepted words come from every spelling there is, not just the dictionary of
 * headwords: LIT and KIT are words, and telling a player otherwise is the one
 * mistake a word game cannot make. The familiar list only sizes the rank.
 */
const spellings = new Set()
for (const line of readFileSync(ALPHA_PATH, 'utf8').split('\n')) {
  const word = line.trim().toLowerCase()
  if (word.length < MIN_WORDS || word.length > MAX_WORDS) continue
  if (!/^[a-z]+$/.test(word)) continue
  spellings.add(word)
}
console.log(`${spellings.size} spellings of ${MIN_WORDS}-${MAX_WORDS} letters`)

const byLength = new Map()
for (const word of words) {
  if (word.length < MIN_WORDS || word.length > MAX_WORDS) continue
  const set = [...new Set(word)].sort().join('')
  let bucket = byLength.get(set)
  if (!bucket) byLength.set(set, (bucket = []))
  bucket.push(word)
}

const vowels = new Set(['a', 'e', 'i', 'o', 'u'])
const mask = (letters) => {
  let value = 0
  for (const letter of letters) value |= 1 << (letter.charCodeAt(0) - 97)
  return value
}

/** Every word that can be spelled from these seven letters. */
function spellable(letters) {
  const allowed = mask(letters)
  const out = []
  for (const word of spellings) {
    if (!real(word)) continue
    let ok = true
    for (const letter of word) {
      if (!(allowed & (1 << (letter.charCodeAt(0) - 97)))) {
        ok = false
        break
      }
    }
    if (ok) out.push(word)
  }
  return out
}

const pangrams = words
  .filter((word) => word.length === 7 && new Set(word).size === 7 && real(word))
  .sort((a, b) => common.get(a) - common.get(b))

console.log(`${pangrams.length} seven-letter pangram seeds, ${byLength.size} letter sets`)

function buildDay(seed) {
  const letters = [...new Set(seed)].sort()
  const pool = spellable(letters)

  // The hub is picked on the familiar words available, not the total, so a hub
  // with a thousand four-letter oddities and no everyday words never wins.
  let hub = ''
  let answers = []
  let familiar = 0
  for (const letter of letters) {
    const kept = pool.filter((word) => word.includes(letter))
    const everyday = kept.filter((word) => common.has(word)).length
    if (everyday > familiar || (everyday === familiar && vowels.has(letter) && !vowels.has(hub))) {
      hub = letter
      answers = kept
      familiar = everyday
    }
  }

  if (familiar < HUB_MIN || answers.length > HUB_MAX * 12) return null
  if (!answers.some((word) => new Set(word).size === 7)) return null

  // Par is what a good player finds in a sitting: a share of the everyday words,
  // capped, so a big board does not make the top rank unreachable.
  const par = Math.max(6, Math.min(25, Math.round(familiar * 0.45)))

  return {
    hub,
    ring: letters.filter((letter) => letter !== hub),
    answers: answers.sort((a, b) => a.length - b.length || a.localeCompare(b)),
    par,
    seed,
  }
}

const days = []
const seen = new Set()
let cursor = 0

while (days.length < DAYS && cursor < pangrams.length) {
  const seed = pangrams[cursor]
  cursor += 1
  const key = [...new Set(seed)].sort().join('')
  if (seen.has(key)) continue
  const day = buildDay(seed)
  if (!day) continue
  seen.add(key)
  days.push(day)
}

if (days.length < DAYS) {
  console.error(`only ${days.length} days could be built`)
  process.exit(1)
}

if (REPORT) {
  for (const index of [0, 1, 2, 40, 200]) {
    const day = days[index]
    console.log(
      `day ${index + 1}: hub ${day.hub} ring ${day.ring.join('')} — ${day.answers.length} accepted, par ${day.par}, seed ${day.seed}`,
    )
    console.log(`   ${day.answers.slice(0, 60).join(' ')}`)
  }
  process.exit(0)
}

writeFileSync(
  'src/data/wheel.ts',
  `// Generated by scripts/build-wheel.mjs. Do not edit by hand.\n\nexport type WheelDay = {\n  /** The six letters around the hub. */\n  ring: string[]\n  /** The letter every word has to use. */\n  hub: string\n  /** Every word the game will accept, shortest first. */\n  answers: string[]\n  /** Words that make a good day: the rank is measured against this. */\n  par: number\n}\n\nexport const WHEEL: WheelDay[] = ${JSON.stringify(
    days.map(({ hub, ring, answers, par }) => ({ hub, ring, answers, par })),
  )}\n`,
)

console.log(`wrote ${days.length} days`)
const counts = days.map((day) => day.answers.length)
console.log(`words per day: min ${Math.min(...counts)} max ${Math.max(...counts)}`)
const hubs = new Map()
for (const day of days) hubs.set(day.hub, (hubs.get(day.hub) ?? 0) + 1)
console.log('hub letters', [...hubs.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}:${v}`).join(' '))
