/**
 * Builds `src/data/fakes.ts`: five rounds a day, each four invented-looking
 * words with exactly one real one, plus the real word's meaning.
 *
 * The real word is an entry in Webster's 1913 dictionary that nobody uses any
 * more — GAMBOGE, SUSURRUS, VELLEITY — and the three fakes are two real entries
 * spliced together, checked absent from both dictionaries, so they are shaped
 * exactly like the words either side of them. Answering is a guess at whether
 * the word exists; the meaning afterwards is the point of the round.
 *
 * Run: node scripts/build-fakes.mjs [days] /tmp/webster.json /tmp/words_alpha.txt
 */
import { readFileSync, writeFileSync } from 'node:fs'

const DAYS = Number(process.argv[2] ?? 400)
const ROUNDS = 5
const OPTIONS = 4
const COOLDOWN = 150
const MIN_LENGTH = 7
const MAX_LENGTH = 9
const websterPath = process.argv[3] ?? '/tmp/webster.json'
const alphaPath = process.argv[4] ?? '/tmp/words_alpha.txt'

const readWords = (path) =>
  readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter(Boolean)

const common = new Set(readWords('src/data/common-words.txt'))
const tangle = new Set(readWords('src/data/tangle-words.txt'))
const alpha = new Set(readWords(alphaPath))

let webster
try {
  webster = JSON.parse(readFileSync(websterPath, 'utf8'))
} catch {
  console.error(`cannot read a dictionary at ${websterPath}`)
  process.exit(1)
}
const entries = Object.entries(webster)
if (entries.length < 50_000) {
  console.error(`dictionary too small: ${entries.length} entries`)
  process.exit(1)
}

/** Nothing a classroom should ever see, even in a word nobody knows. */
const BAD = [
  'anal', 'anus', 'bastard', 'bitch', 'bollock', 'boob', 'breast', 'bukkake', 'clit',
  'cock', 'cum', 'cunt', 'dick', 'dildo', 'erotic', 'fag', 'fecal', 'fetish', 'fuck',
  'gyp', 'hentai', 'homo', 'horny', 'incest', 'jizz', 'kike', 'masturb', 'nigg', 'nude',
  'naked', 'orgasm', 'paedo', 'pedo', 'penis', 'piss', 'porn', 'prick', 'pubic', 'pus',
  'pussy', 'randy', 'rape', 'scrotum', 'semen', 'sex', 'shit', 'slut', 'sperm', 'spic',
  'suck', 'tits', 'tranny', 'urine', 'vagina', 'vomit', 'wank', 'whore', 'nazi',
  'hitler', 'aryan', 'slavery', 'slave', 'negress', 'savage',
]

const safe = (text) => !BAD.some((fragment) => text.includes(fragment))
const readable = (word) => /[aeiouy]/.test(word) && !/(.)\1\1/.test(word)

/** Only letter patterns English actually uses: SCR, PLM and IIF give a fake away. */
const DIGRAPHS = new Set([
  'ai', 'au', 'ay', 'ea', 'ee', 'ei', 'eo', 'eu', 'ew', 'ey', 'ia', 'ie', 'io', 'oa',
  'oe', 'oi', 'oo', 'ou', 'ow', 'oy', 'ua', 'ue', 'ui', 'uo', 'uy',
])
const plausible = (word) =>
  readable(word) &&
  !/[bcdfghjklmnpqrstvwxz]{3}/.test(word) &&
  !/(qh|q[^u]|jx|vx|qx|zq|pk|tk|dp|sq(?!u))/ .test(word) &&
  (word.match(/[aeiouy]{2,}/g) ?? []).every((run) => DIGRAPHS.has(run))
/** Plurals, comparatives and -ing forms read as ordinary words, not odd ones. */
const plainEnding = /(s|ed|ing|ly|ies|er|est|ness|ment|ish|able|ible|tion|sion|ance|ence|en)$/
const known = (word) => common.has(word) || tangle.has(word)
/** UP HILL and DOWN CASTLE read as ordinary words, however rare their parts. */
const isCompound = (word) => {
  for (let split = 3; split <= word.length - 3; split += 1) {
    if (known(word.slice(0, split)) && known(word.slice(split))) return true
  }
  return false
}
/** CHEERRY is CHEERY with a slip in it; that is a misspelling, not a word to learn. */
const doubledSlip = (word) => {
  for (let index = 0; index < word.length - 1; index += 1) {
    if (word[index] !== word[index + 1]) continue
    const fixed = word.slice(0, index) + word.slice(index + 1)
    if (known(fixed) || alpha.has(fixed)) return true
  }
  return false
}

/** "See PLUMB." and "pl. of X" teach nobody anything. */
const crossReference = /^(see |same as|a variant|an old|a form of|the same as|alt\.|of |corrupt|obs\.|obsolete|imp\.|p\. p\.|p\. pr\.|pl\.|plural)/i

function tidyDefinition(raw) {
  let text = raw.replace(/\s+/g, ' ').trim()
  text = text.replace(/^\d+\.\s*/, '')
  text = text.split(/\s\d\.\s/)[0]
  text = text
    .replace(/[,;]\s*--\s*/g, '; ')
    .replace(/\s--\s/g, '; ')
    .replace(/;;+/g, ';')
  for (let index = 0; index < 2; index += 1) text = text.replace(/\s+(?:[A-Z][a-z]{2,}|[A-Z]{2})\.\s*$/, '')
  text = text.replace(/\s+/g, ' ').trim()
  if (text.length > 150) {
    const cut = text.slice(0, 150)
    text = `${cut.slice(0, cut.lastIndexOf(' '))}…`
  }
  return text
}

const pool = entries
  .map(([word, definition]) => ({ word, meaning: tidyDefinition(String(definition)) }))
  .filter(({ word, meaning }) => {
    if (!/^[a-z]+$/.test(word)) return false
    if (word.length < MIN_LENGTH || word.length > MAX_LENGTH) return false
    if (known(word) || isCompound(word) || doubledSlip(word)) return false
    if (!plausible(word) || plainEnding.test(word)) return false
    if (!safe(word) || !safe(meaning)) return false
    if (meaning.length < 25 || meaning.length > 160) return false
    if (!/[.!]"?$/.test(meaning)) return false
    if (crossReference.test(meaning)) return false
    for (const fragment of [' variant ', 'obsolete', 'plural of', 'corrupt.']) {
      if (meaning.toLowerCase().includes(fragment)) return false
    }
    return true
  })

if (pool.length < 5000) {
  console.error(`not enough dictionary words: ${pool.length}`)
  process.exit(1)
}

const poolWords = pool.map((entry) => entry.word)
const realSet = new Set(poolWords)
const byLength = new Map()
for (const word of poolWords) {
  const list = byLength.get(word.length)
  if (list) list.push(word)
  else byLength.set(word.length, [word])
}
console.log(`${pool.length} real words with meanings, ${alpha.size} spellings checked`)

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

const taken = (word) => webster[word] !== undefined || alpha.has(word) || realSet.has(word)

/** Two real headwords spliced at a seam, shaped like the word beside it. */
function invent(length, random) {
  const worth = poolWords.filter((word) => word.length >= 4 && Math.abs(word.length - length) <= 4)
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const first = worth[Math.floor(random() * worth.length)]
    const second = worth[Math.floor(random() * worth.length)]
    if (!first || !second) continue
    const cut = 2 + Math.floor(random() * (length - 4))
    const tail = length - cut
    if (first.length <= cut || second.length <= tail) continue
    const fake = first.slice(0, cut) + second.slice(second.length - tail)
    if (fake.length !== length) continue
    if (taken(fake)) continue
    if (!plausible(fake) || plainEnding.test(fake) || !safe(fake)) continue
    return fake
  }
  return null
}

const lastUsed = new Map()
const days = []

for (let day = 0; day < DAYS; day += 1) {
  const random = mulberry32(day * 2654435761 + 13)
  const rounds = []
  const usedToday = new Set()

  for (let round = 0; round < ROUNDS; round += 1) {
    const fresh = pool.filter(
      ({ word }) => !usedToday.has(word) && day - (lastUsed.get(word) ?? -1_000) >= COOLDOWN,
    )
    const candidates = shuffle(fresh.length ? fresh : pool.filter(({ word }) => !usedToday.has(word)), random)

    let entry = null
    let fakes = null
    for (const candidate of candidates) {
      const made = []
      for (let attempt = 0; attempt < 60 && made.length < OPTIONS - 1; attempt += 1) {
        const fake = invent(candidate.word.length, random)
        if (!fake || fake === candidate.word || made.includes(fake)) continue
        made.push(fake)
      }
      if (made.length !== OPTIONS - 1) continue
      entry = candidate
      fakes = made
      break
    }

    if (!entry || !fakes) {
      console.error(`day ${day + 1}: could not build round ${round + 1}`)
      process.exit(1)
    }

    usedToday.add(entry.word)
    lastUsed.set(entry.word, day)

    const options = shuffle([entry.word, ...fakes], random)
    rounds.push({
      options: options.map((word) => word.toUpperCase()),
      real: options.indexOf(entry.word),
      meaning: entry.meaning,
    })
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
    const reals = round.options.filter((word) => webster[word.toLowerCase()] !== undefined)
    if (reals.length !== 1) {
      console.error(`${label}: ${round.options.join(' ')} has ${reals.length} real words`)
      process.exit(1)
    }
    if (round.options[round.real] !== reals[0]) {
      console.error(`${label}: ${round.real} is not the real word of ${round.options.join(' ')}`)
      process.exit(1)
    }
    for (const option of round.options) {
      if (option !== reals[0] && alpha.has(option.toLowerCase())) {
        console.error(`${label}: fake ${option} is a real spelling`)
        process.exit(1)
      }
    }
    if (!round.meaning || round.meaning.length < 20) {
      console.error(`${label}: missing meaning for ${reals[0]}`)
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
  `// Generated by scripts/build-fakes.mjs. Do not edit by hand.\n\nexport type FakeRound = {\n  /** Four words that all look invented, uppercase. */\n  options: string[]\n  /** The index of the only one that is really a word. */\n  real: number\n  /** What that word means, shown once the round is answered. */\n  meaning: string\n}\n\nexport type FakeDay = {\n  rounds: FakeRound[]\n}\n\nexport const FAKES: FakeDay[] = ${JSON.stringify(days)}\n`,
)

console.log(`wrote ${days.length} days of ${ROUNDS} rounds`)
for (const day of [0, 1, 2, 50]) {
  for (const round of days[day].rounds) {
    console.log(
      `day ${day + 1}`,
      round.options.map((word, index) => (index === round.real ? `[${word}]` : word)).join(' '),
      '—',
      round.meaning.slice(0, 70),
    )
  }
}
