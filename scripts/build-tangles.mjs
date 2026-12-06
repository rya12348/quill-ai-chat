/**
 * Builds `src/data/tangles.ts`: five scrambled words a day, each carrying one
 * gold letter, and a sixth word that the five gold letters spell once you
 * unscramble them.
 *
 * The answers come from `src/data/tangle-words.txt` — common words a dictionary
 * also recognises, with brands, abbreviations and the words a daily puzzle
 * should never show removed, and with every word guaranteed to have no other
 * spelling of the same letters. That last rule is why "STOP" is not in there:
 * "POTS" would be just as right and the game would have to argue with it.
 *
 * The gold letters are the final answer's own letters, dealt out to the five
 * words in a shuffled order, so the last step is a real anagram rather than
 * reading a word off the screen.
 *
 * Run: node scripts/build-tangles.mjs [days]
 */
import { readFileSync, writeFileSync } from 'node:fs'

const DAYS = Number(process.argv[2] ?? 400)
const WORDS_PER_DAY = 5
const LENGTHS = [5, 4, 6, 7, 5]
const COOLDOWN = 60
const FINAL_COOLDOWN = 120

const pool = [...new Set(readFileSync('src/data/tangle-words.txt', 'utf8').split(/\r?\n/).map((line) => line.trim().toLowerCase()))]
  .filter((word) => /^[a-z]{4,7}$/.test(word))

const byLength = new Map()
for (const word of pool) {
  const list = byLength.get(word.length)
  if (list) list.push(word)
  else byLength.set(word.length, [word])
}
const finals = byLength.get(5) ?? []

for (const [length, list] of [...byLength.entries()].sort((a, b) => a[0] - b[0])) {
  console.log(`${list.length} words of ${length} letters`)
}
if (finals.length < 300 || (byLength.get(7) ?? []).length < 300) {
  console.error('word pool too thin to build tangles')
  process.exit(1)
}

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

/** A scramble that is never the answer itself. */
function scramble(word, random) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const tiles = shuffle([...word], random).join('')
    if (tiles !== word) return tiles
  }
  const reversed = [...word].reverse().join('')
  return reversed === word ? word : reversed
}

const lastUsed = new Map()
const lastFinal = new Map()
const days = []

for (let day = 0; day < DAYS; day += 1) {
  const random = mulberry32(day * 2654435761 + 12345)

  const fresh = finals.filter((word) => day - (lastFinal.get(word) ?? -1_000) >= FINAL_COOLDOWN)
  const finalPool = fresh.length ? fresh : finals
  const finalWord = finalPool[Math.floor(random() * finalPool.length)]
  lastFinal.set(finalWord, day)

  const letters = [...finalWord]
  let deal = shuffle([0, 1, 2, 3, 4], random)
  if (deal.join('') === '01234') deal = [1, 0, 2, 3, 4]

  const words = []
  const today = new Set([finalWord])

  for (let slot = 0; slot < WORDS_PER_DAY; slot += 1) {
    const length = LENGTHS[(slot + day) % LENGTHS.length]
    const gold = letters[deal[slot]]
    const candidates = (byLength.get(length) ?? []).filter((word) => word !== finalWord && word.includes(gold))

    const pick = (allowRecent) =>
      candidates
        .filter((word) => !today.has(word) && (allowRecent || day - (lastUsed.get(word) ?? -1_000) >= COOLDOWN))
        .sort()

    let usable = pick(false)
    if (usable.length === 0) usable = pick(true)
    if (usable.length === 0) {
      console.error(`day ${day + 1}: no ${length}-letter word hiding ${gold.toUpperCase()}`)
      process.exit(1)
    }

    const answer = usable[Math.floor(random() * usable.length)]
    today.add(answer)
    lastUsed.set(answer, day)
    words.push({ answer: answer.toUpperCase(), key: gold.toUpperCase(), tiles: scramble(answer, random).toUpperCase() })
  }

  days.push({ words, final: finalWord.toUpperCase() })
}

const goldOf = (entry) => entry.words.map((word) => word.key).sort().join('')
const lettersOf = (word) => [...word].sort().join('')

for (const [index, entry] of days.entries()) {
  const label = `day ${index + 1}`
  if (goldOf(entry) !== lettersOf(entry.final)) {
    console.error(`${label}: gold letters ${goldOf(entry)} do not spell ${entry.final}`)
    process.exit(1)
  }
  for (const word of entry.words) {
    if (lettersOf(word.answer) !== lettersOf(word.tiles)) {
      console.error(`${label}: ${word.tiles} is not a scramble of ${word.answer}`)
      process.exit(1)
    }
    if (word.tiles === word.answer) {
      console.error(`${label}: ${word.answer} is not scrambled`)
      process.exit(1)
    }
    if (!word.answer.includes(word.key)) {
      console.error(`${label}: ${word.key} is not in ${word.answer}`)
      process.exit(1)
    }
    if (word.answer === entry.final) {
      console.error(`${label}: ${word.answer} is both a word and the final`)
      process.exit(1)
    }
  }
  if (new Set(entry.words.map((word) => word.answer)).size !== WORDS_PER_DAY) {
    console.error(`${label}: repeated word`)
    process.exit(1)
  }
}

writeFileSync(
  'src/data/tangles.ts',
  `// Generated by scripts/build-tangles.mjs. Do not edit by hand.\n\nexport type TangleWord = {\n  /** The word, uppercase. */\n  answer: string\n  /** The one gold letter this word contributes to the last answer. */\n  key: string\n  /** The same letters, scrambled for the board. */\n  tiles: string\n}\n\nexport type Tangle = {\n  words: TangleWord[]\n  final: string\n}\n\nexport const TANGLES: Tangle[] = ${JSON.stringify(days)}\n`,
)

console.log(`wrote ${days.length} tangles from ${pool.length} words`)
for (const day of [0, 1, 2, 30, 200]) {
  const entry = days[day]
  console.log(
    `day ${day + 1}`,
    entry.words.map((word) => `${word.tiles}->${word.answer}(${word.key})`).join('  '),
    '| final',
    entry.final,
  )
}
