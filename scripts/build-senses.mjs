/**
 * Builds `src/data/senses.ts`: five rounds a day, each two definitions that one
 * word answers.
 *
 * The answer is a Webster's headword whose entry carries two senses that share
 * no vocabulary — BANK, GRAVE, SPRING. The three wrong options each share a word
 * with one of the two definitions and nothing with the other, so they look like
 * answers until you read the second line.
 *
 * Run: node scripts/build-senses.mjs [days] /tmp/webster.json
 */
import { readFileSync, writeFileSync } from 'node:fs'

const DAYS = Number(process.argv[2] ?? 400)
const ROUNDS = 5
const OPTIONS = 4
const COOLDOWN = 120
const websterPath = process.argv[3] ?? '/tmp/webster.json'

const readWords = (path) =>
  readFileSync(path, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter(Boolean)

const common = new Set(readWords('src/data/common-words.txt'))
const tangle = new Set(readWords('src/data/tangle-words.txt'))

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

const STOP = new Set(
  `about above after again against among because before being below between both
   could does doing down during each from further have having here into itself just
   more most other over same should some such than that their them then there these
   they this those through under until very were what when where which while with
   would your yours also used uses upon often especially sometimes chiefly`
    .split(/\s+/),
)

const WORDS = /[a-z]{4,}/g
const tokensOf = (text) => {
  const out = new Set()
  for (const token of text.toLowerCase().match(WORDS) ?? []) {
    if (STOP.has(token)) continue
    out.add(token)
  }
  return out
}

const shared = (a, b) => {
  let count = 0
  for (const token of a) if (b.has(token)) count += 1
  return count
}

/** Webster's numbers its senses "1. … 2. …" or letters them "(a) … (b) …". */
function sensesOf(raw) {
  const text = String(raw).replace(/\s+/g, ' ').trim()
  let parts = []
  if (/\s\d\.\s/.test(text)) parts = text.split(/\s(?=\d\.\s)/)
  else if (/\(a\)/.test(text) && /\(b\)/.test(text)) parts = text.split(/\s(?=\([a-h]\)\s)/)

  return parts
    .map((part) =>
      part
        .replace(/^\(?[a-h0-9]\)?\.?\s*/i, '')
        .replace(/[,;]\s*--\s*/g, '; ')
        .replace(/\s--\s/g, '; ')
        .replace(/;;+/g, ';')
        .replace(/\s+(?:[A-Z][a-z]{2,}|[A-Z]{2})\.\s*$/, '')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter((part) => part.length >= 20 && part.length <= 95)
    .filter((part) => /[.!]$/.test(part))
    .filter((part) => !/^(see |same as|a variant|of |cf\.)/i.test(part))
}

const index = new Map()
const wordsFor = new Map()
for (const [word, definition] of entries) {
  if (!/^[a-z]{4,10}$/.test(word)) continue
  const tokens = tokensOf(String(definition))
  wordsFor.set(word, tokens)
  for (const token of tokens) {
    const list = index.get(token)
    if (list) list.push(word)
    else index.set(token, [word])
  }
}

const pool = []
for (const [word, definition] of entries) {
  if (!/^[a-z]{4,10}$/.test(word)) continue
  if (common.has(word) || tangle.has(word) || !safe(word)) continue

  const senses = sensesOf(definition)
  if (senses.length < 2) continue

  /** A sense that repeats the headword (CONIFEROUS: "Coniferae") is the same sense again. */
  const stem = word.slice(0, 3)
  const repeatsItself = (tokens) => [...tokens].some((token) => token.startsWith(stem))

  let best = null
  for (let first = 0; first < senses.length; first += 1) {
    for (let second = first + 1; second < senses.length; second += 1) {
      if (!safe(senses[first]) || !safe(senses[second])) continue
      const a = tokensOf(senses[first])
      const b = tokensOf(senses[second])
      if (a.size < 2 || b.size < 2) continue
      const overlap = shared(a, b)
      if (overlap > 1) continue
      const spread = overlap / (a.size + b.size - overlap)
      if (spread > 0.12) continue
      const penalty = (repeatsItself(a) ? 1 : 0) + (repeatsItself(b) ? 1 : 0)
      if (penalty > 0) continue
      if (!best || spread < best.spread) best = { a: senses[first], b: senses[second], aTokens: a, bTokens: b, spread }
    }
  }
  if (!best) continue
  pool.push({ word, senses: [best.a, best.b], aTokens: best.aTokens, bTokens: best.bTokens })
}

if (pool.length < 300) {
  console.error(`not enough two-sense words: ${pool.length}`)
  process.exit(1)
}
console.log(`${pool.length} words with two unrelated senses`)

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
  for (let index = 0; index < out.length; index += 1) {
    const swap = index + Math.floor(random() * (out.length - index))
    ;[out[index], out[swap]] = [out[swap], out[index]]
  }
  return out
}

const usable = (word, entry) => {
  if (word === entry.word) return false
  if (!/^[a-z]{4,10}$/.test(word)) return false
  if (common.has(word) || tangle.has(word) || !safe(word)) return false
  const tokens = wordsFor.get(word)
  if (!tokens) return false
  // A word that speaks to both lines would be a second right answer.
  if (shared(tokens, entry.bTokens) > 0) return false
  return shared(tokens, entry.aTokens) > 0
}

const fallback = entries.map(([word]) => word).filter((word) => /^[a-z]{5,8}$/.test(word) && safe(word))

function distractors(entry, random) {
  const best = [...entry.aTokens].sort((a, b) => (index.get(b)?.length ?? 0) - (index.get(a)?.length ?? 0))
  const near = []
  for (const token of best.slice(0, 4)) {
    for (const word of index.get(token) ?? []) {
      if (usable(word, entry) && !near.includes(word)) near.push(word)
    }
  }

  const picked = shuffle(near, random).slice(0, OPTIONS - 1)
  for (const word of shuffle(fallback, random)) {
    if (picked.length === OPTIONS - 1) break
    if (picked.includes(word) || word === entry.word) continue
    if (shared(wordsFor.get(word) ?? new Set(), entry.bTokens) > 0) continue
    picked.push(word)
  }
  return picked
}

const lastUsed = new Map()
const days = []

for (let day = 0; day < DAYS; day += 1) {
  const random = mulberry32(day * 2654435761 + 17)
  const rounds = []
  const usedToday = new Set()

  for (let round = 0; round < ROUNDS; round += 1) {
    const fresh = pool.filter(({ word }) => !usedToday.has(word) && day - (lastUsed.get(word) ?? -1_000) >= COOLDOWN)
    const candidates = shuffle(fresh.length ? fresh : pool.filter(({ word }) => !usedToday.has(word)), random)

    let entry = null
    let wrong = null
    for (const candidate of candidates) {
      const made = distractors(candidate, random)
      if (made.length !== OPTIONS - 1) continue
      entry = candidate
      wrong = made
      break
    }

    if (!entry || !wrong) {
      console.error(`day ${day + 1}: could not build round ${round + 1}`)
      process.exit(1)
    }

    usedToday.add(entry.word)
    lastUsed.set(entry.word, day)

    const options = shuffle([entry.word, ...wrong], random)
    rounds.push({ senses: entry.senses, options: options.map((word) => word.toUpperCase()), real: options.indexOf(entry.word) })
  }

  days.push({ rounds })
}

for (const [dayIndex, entry] of days.entries()) {
  const label = `day ${dayIndex + 1}`
  if (new Set(entry.rounds.map((round) => round.options[round.real])).size !== ROUNDS) {
    console.error(`${label}: repeated answer`)
    process.exit(1)
  }
  for (const round of entry.rounds) {
    if (round.senses.length !== 2) {
      console.error(`${label}: ${round.senses.length} senses`)
      process.exit(1)
    }
    if (round.options.length !== OPTIONS || new Set(round.options).size !== OPTIONS) {
      console.error(`${label}: bad options ${round.options.join(' ')}`)
      process.exit(1)
    }
    const answer = round.options[round.real]
    if (webster[answer.toLowerCase()] === undefined) {
      console.error(`${label}: ${answer} is not in the dictionary`)
      process.exit(1)
    }
    for (const option of round.options) {
      if (webster[option.toLowerCase()] === undefined) {
        console.error(`${label}: ${option} is not a word`)
        process.exit(1)
      }
    }
    for (const sense of round.senses) {
      if (!safe(sense) || sense.length < 18) {
        console.error(`${label}: ${answer} has a bad sense`)
        process.exit(1)
      }
    }
  }
}

writeFileSync(
  'src/data/senses.ts',
  `// Generated by scripts/build-senses.mjs. Do not edit by hand.\n\nexport type SensesRound = {\n  /** Two definitions, both of which answer the same word. */\n  senses: string[]\n  /** Four words, all real, of which one answers both. */\n  options: string[]\n  /** The index of that word. */\n  real: number\n}\n\nexport type SensesDay = {\n  rounds: SensesRound[]\n}\n\nexport const SENSES: SensesDay[] = ${JSON.stringify(days)}\n`,
)

console.log(`wrote ${days.length} days of ${ROUNDS} rounds`)
for (const day of [0, 1, 2, 40]) {
  for (const round of days[day].rounds) {
    console.log(
      `day ${day + 1}`,
      round.options.map((word, index) => (index === round.real ? `[${word}]` : word)).join(' '),
      '—',
      round.senses.map((sense) => sense.slice(0, 48)).join(' / '),
    )
  }
}
