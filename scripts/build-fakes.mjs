/**
 * Builds `src/data/fakes.ts`: five rounds a day, each four invented-looking
 * words with exactly one real one.
 *
 * Nothing here is a misspelling of anything. The real word is an obscure word
 * out of a 370,000-word dictionary — the kind that looks made up but is not —
 * and the three fakes are built out of English syllables so they read just as
 * plausibly. The player is choosing between four things that all look wrong.
 *
 * Run: node scripts/build-fakes.mjs [days] [/tmp/words_alpha.txt]
 */
import { readFileSync, writeFileSync } from 'node:fs'

const DAYS = Number(process.argv[2] ?? 400)
const ROUNDS = 5
const OPTIONS = 4
const COOLDOWN = 120
const MIN_LENGTH = 5
const MAX_LENGTH = 8
const dictionaryPath = process.argv[3] ?? '/tmp/words_alpha.txt'

const readWords = (path) =>
  readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter(Boolean)

const common = new Set(readWords('src/data/common-words.txt'))
const tangle = new Set(readWords('src/data/tangle-words.txt'))

let dictionary
try {
  dictionary = new Set(readWords(dictionaryPath))
} catch {
  console.error(`cannot read a dictionary at ${dictionaryPath}`)
  process.exit(1)
}
if (dictionary.size < 100_000) {
  console.error(`dictionary too small: ${dictionary.size} words`)
  process.exit(1)
}

/** Nothing a classroom should ever see, even in a word nobody knows. */
const BAD = [
  'anal', 'anus', 'bastard', 'bitch', 'bollock', 'boob', 'breast', 'bukkake', 'clit',
  'cock', 'cum', 'cunt', 'dick', 'dildo', 'erotic', 'fag', 'fecal', 'fetish', 'fuck',
  'gyp', 'hentai', 'homo', 'horny', 'incest', 'jizz', 'kike', 'masturb', 'nigg', 'nude',
  'naked', 'orgasm', 'paedo', 'paedo', 'pedo', 'penis', 'piss', 'porn', 'prick', 'pubic',
  'pus', 'pussy', 'randy', 'rape', 'scrotum', 'semen', 'sex', 'shit', 'slut', 'sperm',
  'spic', 'suck', 'tits', 'tranny', 'urine', 'vagina', 'vomit', 'wank', 'whore',
  'nazi', 'hitler', 'aryan', 'kkk', 'taliban', 'quran', 'allah',
]

const safe = (word) => !BAD.some((fragment) => word.includes(fragment))
const readable = (word) =>
  /[aeiouy]/.test(word) && !/(.)\1\1/.test(word) && !/[bcdfghjklmnpqrstvwxz]{4}/.test(word)
/** Plurals, comparatives and -ing forms read as ordinary words, not invented ones. */
const plainEnding = /(s|ed|ing|ly|ies|er|est|ness|ment|ish|able|ible|tion|sion|ance|ence|en)$/

/** Words built out of common words (SEIZES, SIEVES, DARKER) give themselves away. */
const SUFFIXES = ['s', 'es', 'd', 'ed', 'r', 'er', 'y', 'ic', 'al', 'ish', 'ful', 'less', 'ship', 'wise', 'ward']
const fromACommonWord = (word) =>
  SUFFIXES.some((suffix) => {
    if (!word.endsWith(suffix)) return false
    const stem = word.slice(0, -suffix.length)
    if (stem.length < 4) return false
    return [stem, `${stem}e`, stem.replace(/i$/, 'y'), stem + stem.slice(-1)].some((base) => common.has(base))
  })

const known = (word) => common.has(word) || tangle.has(word)
/** UP HILL and DOWN CASTLE read as ordinary words, however rare their parts. */
const isCompound = (word) => {
  for (let split = 3; split <= word.length - 3; split += 1) {
    if (known(word.slice(0, split)) && known(word.slice(split))) return true
  }
  return false
}

const realPool = [...dictionary].filter(
  (word) =>
    /^[a-z]+$/.test(word) &&
    word.length >= MIN_LENGTH &&
    word.length <= MAX_LENGTH &&
    !common.has(word) &&
    !tangle.has(word) &&
    safe(word) &&
    readable(word) &&
    !plainEnding.test(word) &&
    !fromACommonWord(word) &&
    !isCompound(word),
)

if (realPool.length < 5000) {
  console.error(`not enough obscure words: ${realPool.length}`)
  process.exit(1)
}
console.log(`${realPool.length} obscure real words, ${dictionary.size} dictionary entries`)

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle(list, random) {
  const out = [...list]
  for (let index = out.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1))
    ;[out[index], out[swap]] = [out[swap], out[index]]
  }
  return out
}

const alphabet = 'abcdefghijklmnopqrstuvwxyz'

const vowel = new Set(['a', 'e', 'i', 'o', 'u', 'y'])

/**
 * Neighbours of the real word: one letter changed for another of its own kind,
 * so a vowel becomes a vowel and a consonant a consonant. They read exactly
 * like the word they came from instead of like a scramble of it, and the
 * dictionary has none of them.
 */
function neighbours(word, random) {
  const candidates = []

  for (const index of shuffle([...word].map((_, position) => position), random)) {
    const sameKind = [...alphabet].filter(
      (letter) => letter !== word[index] && vowel.has(letter) === vowel.has(word[index]),
    )
    for (const letter of shuffle(sameKind, random)) {
      candidates.push(word.slice(0, index) + letter + word.slice(index + 1))
    }
  }

  return [...new Set(candidates)].filter(
    (candidate) =>
      candidate !== word &&
      !dictionary.has(candidate) &&
      !tangle.has(candidate) &&
      !common.has(candidate) &&
      safe(candidate) &&
      readable(candidate),
  )
}

const lastUsed = new Map()
const days = []

for (let day = 0; day < DAYS; day += 1) {
  const random = mulberry32(day * 2654435761 + 11)
  const rounds = []
  const usedToday = new Set()

  for (let round = 0; round < ROUNDS; round += 1) {
    const fresh = realPool.filter(
      (word) => !usedToday.has(word) && day - (lastUsed.get(word) ?? -1_000) >= COOLDOWN,
    )
    const candidates = fresh.length ? fresh : realPool.filter((word) => !usedToday.has(word))

    let real = null
    let fakes = null
    for (const word of shuffle(candidates, random)) {
      const near = neighbours(word, random)
      if (near.length < OPTIONS - 1) continue

      const made = []
      for (const candidate of near) {
        if (made.length === OPTIONS - 1) break
        if (!made.includes(candidate)) made.push(candidate)
      }
      if (made.length !== OPTIONS - 1) continue

      real = word
      fakes = made
      break
    }

    if (!real || !fakes) {
      console.error(`day ${day + 1}: could not build round ${round + 1}`)
      process.exit(1)
    }

    usedToday.add(real)
    lastUsed.set(real, day)

    const options = shuffle([real, ...fakes], random)
    rounds.push({ options: options.map((word) => word.toUpperCase()), real: options.indexOf(real) })
  }

  days.push({ rounds })
}

for (const [index, entry] of days.entries()) {
  const label = `day ${index + 1}`
  for (const round of entry.rounds) {
    if (round.options.length !== OPTIONS) {
      console.error(`${label}: ${round.options.length} options`)
      process.exit(1)
    }
    if (new Set(round.options).size !== OPTIONS) {
      console.error(`${label}: repeated option in ${round.options.join(' ')}`)
      process.exit(1)
    }
    if (new Set(round.options.map((word) => word.length)).size !== 1) {
      console.error(`${label}: mixed lengths in ${round.options.join(' ')}`)
      process.exit(1)
    }
    const reals = round.options.filter((word) => dictionary.has(word.toLowerCase()))
    if (reals.length !== 1) {
      console.error(`${label}: ${round.options.join(' ')} has ${reals.length} real words`)
      process.exit(1)
    }
    if (round.options[round.real] !== reals[0]) {
      console.error(`${label}: ${round.real} is not the real word of ${round.options.join(' ')}`)
      process.exit(1)
    }
    if (common.has(reals[0].toLowerCase()) || tangle.has(reals[0].toLowerCase())) {
      console.error(`${label}: ${reals[0]} is too well known`)
      process.exit(1)
    }
  }
  if (new Set(entry.rounds.map((round) => round.options[round.real])).size !== ROUNDS) {
    console.error(`${label}: repeated real word`)
    process.exit(1)
  }
}

writeFileSync(
  'src/data/fakes.ts',
  `// Generated by scripts/build-fakes.mjs. Do not edit by hand.\n\nexport type FakeRound = {\n  /** Four words that all look invented, uppercase. */\n  options: string[]\n  /** The index of the only one that is really a word. */\n  real: number\n}\n\nexport type FakeDay = {\n  rounds: FakeRound[]\n}\n\nexport const FAKES: FakeDay[] = ${JSON.stringify(days)}\n`,
)

console.log(`wrote ${days.length} days of ${ROUNDS} rounds`)
for (const day of [0, 1, 2, 100]) {
  console.log(
    `day ${day + 1}`,
    days[day].rounds.map((round) => round.options.map((word, index) => (index === round.real ? `[${word}]` : word)).join(' ')).join(' | '),
  )
}
