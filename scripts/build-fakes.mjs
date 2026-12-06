/**
 * Builds `src/data/fakes.ts`: five rounds a day, each four words with exactly
 * one real one.
 *
 * The real word comes from `src/data/tangle-words.txt`; the three fakes are that
 * word with one edit — a swapped pair, a changed letter — and every fake is
 * checked against a 370,000-word dictionary, so "fake" means the word really is
 * not English. That check is the whole game: a near miss like THEIF next to
 * THIEF is fair, a made-up word that happens to be real would not be.
 *
 * Run: node scripts/build-fakes.mjs [days] [/tmp/words_alpha.txt]
 */
import { readFileSync, writeFileSync } from 'node:fs'

const DAYS = Number(process.argv[2] ?? 400)
const ROUNDS = 5
const OPTIONS = 4
const COOLDOWN = 90
const dictionaryPath = process.argv[3] ?? '/tmp/words_alpha.txt'

/** Places and nationalities are real words but poor answers for a spelling test. */
const PROPER = new Set(
  `africa america alaska alberta arizona atlanta austin bahamas belgium berlin boston
  brazil britain calgary canada carolina chicago chile china columbia congo cuba czech
  dallas delhi denmark denver detroit dublin ecuador egypt england english europe finland
  florida france french georgia german germany greece hawaii hawaii houston hungary iceland
  idaho india indian indiana iowa iran iraq iraqi ireland irish israel israeli italian italy
  jamaica japan japanese jordan kansas kenya korea kuwait lebanon london louisiana madrid
  maine malta memphis mexico miami michigan montana morocco moscow nairobi nevada newport
  nigeria norway ohio oregon orlando ottawa pacific pakistan panama paris phoenix poland
  portugal prague quebec rhode romania russia russian samoa saudi scotland seattle senegal
  shanghai singapore spain spanish sudan sweden swedish sydney taiwan tennessee texas
  thailand tokyo toronto tunisia turkey uganda ukraine utah vegas vienna vietnam virginia
  wales warsaw wisconsin wyoming york zambia zimbabwe`
    .split(/\s+/)
    .filter(Boolean),
)

const pool = [...new Set(readFileSync('src/data/tangle-words.txt', 'utf8').split(/\r?\n/).map((line) => line.trim().toLowerCase()))]
  .filter((word) => /^[a-z]{4,7}$/.test(word) && !PROPER.has(word))
const poolSet = new Set(pool)

let dictionary
try {
  dictionary = new Set(readFileSync(dictionaryPath, 'utf8').split(/\r?\n/).map((line) => line.trim().toLowerCase()))
} catch {
  console.error(`cannot read a dictionary at ${dictionaryPath}`)
  process.exit(1)
}
if (dictionary.size < 100_000) {
  console.error(`dictionary too small: ${dictionary.size} words`)
  process.exit(1)
}

console.log(`${pool.length} real words, ${dictionary.size} dictionary entries`)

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
const looksLikeAWord = (word) =>
  /[aeiouy]/.test(word) && !/(.)\1\1/.test(word) && !/[bcdfghjklmnpqrstvwxz]{4}/.test(word)

/** One edit away from the real word, and not a word itself. */
function misspellings(word, random) {
  const swapped = []
  for (let index = 0; index < word.length - 1; index += 1) {
    if (word[index] === word[index + 1]) continue
    swapped.push(word.slice(0, index) + word[index + 1] + word[index] + word.slice(index + 2))
  }

  const changed = []
  for (const index of shuffle([...word].map((_, position) => position), random)) {
    for (const letter of shuffle([...alphabet], random)) {
      if (letter === word[index]) continue
      changed.push(word.slice(0, index) + letter + word.slice(index + 1))
    }
  }

  const keep = (candidate) =>
    candidate !== word &&
    !dictionary.has(candidate) &&
    !poolSet.has(candidate) &&
    looksLikeAWord(candidate)

  return {
    swapped: [...new Set(swapped.filter(keep))],
    changed: [...new Set(changed.filter(keep))],
  }
}

const lastUsed = new Map()
const days = []

for (let day = 0; day < DAYS; day += 1) {
  const random = mulberry32(day * 2654435761 + 7)
  const rounds = []
  const usedToday = new Set()

  for (let round = 0; round < ROUNDS; round += 1) {
    const fresh = pool.filter(
      (word) => !usedToday.has(word) && day - (lastUsed.get(word) ?? -1_000) >= COOLDOWN,
    )
    const candidates = shuffle(fresh.length ? fresh : pool.filter((word) => !usedToday.has(word)), random)

    // Short words sometimes have no swap that is not already a word, so try
    // the candidates until one gives three believable near misses.
    let real = null
    let fakes = null
    for (const word of candidates) {
      const { swapped, changed } = misspellings(word, random)
      const every = [...new Set([...swapped, ...changed])]
      if (every.length < OPTIONS - 1) continue

      // One swapped pair if the word has one, then changed letters: the three
      // failures read differently enough that the round is not one test thrice.
      const chosen = swapped.length ? [swapped[Math.floor(random() * swapped.length)]] : []
      for (const candidate of shuffle(every, random)) {
        if (chosen.length === OPTIONS - 1) break
        if (!chosen.includes(candidate)) chosen.push(candidate)
      }
      if (chosen.length !== OPTIONS - 1) continue

      real = word
      fakes = chosen
      break
    }

    if (!real || !fakes) {
      console.error(`day ${day + 1}: could not fake any of ${candidates.length} words`)
      process.exit(1)
    }

    usedToday.add(real)
    lastUsed.set(real, day)

    const options = shuffle([real, ...fakes], random)
    rounds.push({ options: options.map((word) => word.toUpperCase()), real: options.indexOf(real) })
  }

  days.push({ rounds })
}

const byWord = (word) => [...word.toLowerCase()].length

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
    const reals = round.options.filter((word) => dictionary.has(word.toLowerCase()))
    if (reals.length !== 1 || round.options[round.real] !== reals[0]) {
      console.error(`${label}: ${round.options.join(' ')} has ${reals.length} real words`)
      process.exit(1)
    }
    if (new Set(round.options.map(byWord)).size !== 1) {
      console.error(`${label}: mixed lengths in ${round.options.join(' ')}`)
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
  `// Generated by scripts/build-fakes.mjs. Do not edit by hand.\n\nexport type FakeRound = {\n  /** Four words, uppercase, all the same length. */\n  options: string[]\n  /** The index of the only one that is really a word. */\n  real: number\n}\n\nexport type FakeDay = {\n  rounds: FakeRound[]\n}\n\nexport const FAKES: FakeDay[] = ${JSON.stringify(days)}\n`,
)

console.log(`wrote ${days.length} days of ${ROUNDS} rounds`)
for (const day of [0, 1, 2, 150]) {
  console.log(
    `day ${day + 1}`,
    days[day].rounds.map((round) => round.options.map((word, index) => (index === round.real ? `[${word}]` : word)).join(' ')).join(' | '),
  )
}
