/**
 * Builds `src/data/hunts.ts`: a 9x9 letter grid and four hidden game titles per
 * day, all taken from games that are actually on Ink's shelf.
 *
 * The words are the point of the game — finding "RETRO" in a grid and then being
 * able to press a button that opens Retro Bowl is the thing no other daily word
 * puzzle can do. Placements are generated with a seeded RNG so the puzzle is the
 * same for everyone on a given day and never depends on a server.
 *
 * Run: node scripts/build-hunts.mjs [days]
 */
import { readFileSync, writeFileSync } from 'node:fs'

const DAYS = Number(process.argv[2] ?? 400)
const SIZE = 9
const WORD_COUNT = 4
const DIRECTIONS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, -1],
  [-1, 1],
]

const sources = ['src/shared/games.generated.ts', 'src/shared/games-extra.ts']

/** slug + title straight out of the shelf, so a found word can open its game. */
const games = []
for (const path of sources) {
  const text = readFileSync(path, 'utf8')
  for (const match of text.matchAll(/\{\s*slug:\s*["']([^"']+)["'],\s*title:\s*["']([^"']+)["']/g)) {
    games.push({ slug: match[1], title: match[2] })
  }
}

if (games.length < 300) {
  console.error(`could not read the shelf: ${games.length} games`)
  process.exit(1)
}

/** Words people actually know, so the grid never hides something like HANKO. */
const common = new Set(
  readFileSync('src/data/common-words.txt', 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter(Boolean),
)

/** Every 4-7 letter word that appears inside a real game title. */
const vocabulary = new Map()
for (const game of games) {
  for (const raw of game.title.split(/[^A-Za-z]+/)) {
    const word = raw.toUpperCase()
    if (!/^[A-Z]{4,7}$/.test(word)) continue
    if (!common.has(word.toLowerCase())) continue
    if (!vocabulary.has(word)) vocabulary.set(word, game)
  }
}

const candidates = [...vocabulary.entries()].sort(([a], [b]) => a.localeCompare(b))
if (candidates.length < 200) {
  console.error(`not enough words: ${candidates.length}`)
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

const inside = (row, col) => row >= 0 && row < SIZE && col >= 0 && col < SIZE

/** Places one word without breaking a letter another word already put there. */
function place(grid, word, random) {
  for (let attempt = 0; attempt < 900; attempt += 1) {
    const [dr, dc] = DIRECTIONS[Math.floor(random() * DIRECTIONS.length)]
    const row = Math.floor(random() * SIZE)
    const col = Math.floor(random() * SIZE)
    const endRow = row + dr * (word.length - 1)
    const endCol = col + dc * (word.length - 1)
    if (!inside(endRow, endCol)) continue

    let fits = true
    for (let index = 0; index < word.length; index += 1) {
      const r = row + dr * index
      const c = col + dc * index
      const existing = grid[r][c]
      if (existing && existing !== word[index]) {
        fits = false
        break
      }
    }
    if (!fits) continue

    for (let index = 0; index < word.length; index += 1) {
      grid[row + dr * index][col + dc * index] = word[index]
    }
    return { row, col, dr, dc }
  }
  return null
}

const days = []
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

for (let day = 0; day < DAYS; day += 1) {
  const random = mulberry32(day * 2654435761 + 97)
  const grid = Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => ''))
  const words = []
  const used = new Set()

  // Long words first, and one of each length: four seven-letter words is a
  // slog to hunt, and four four-letter words are over in a minute.
  const wanted = [7, 4, 6, 5].map((length, index) => (index === 0 ? 7 : length))
  for (let pick = 0; pick < WORD_COUNT; pick += 1) {
    let placed = false
    for (const length of [wanted[pick] ?? 5, 4, 5, 6, 7]) {
      if (placed) break
      const pool = candidates.filter(([word]) => !used.has(word) && word.length === length)
      if (pool.length === 0) continue
      for (let tries = 0; tries < 120 && !placed; tries += 1) {
        const [word, source] = pool[Math.floor(random() * pool.length)]
        if (!word || used.has(word)) continue
        const spot = place(grid, word, random)
        if (!spot) continue
        used.add(word)
        words.push({ word, ...spot, slug: source.slug, title: source.title })
        placed = true
      }
    }
    if (!placed) {
      console.error(`day ${day + 1}: could not place word ${pick + 1}`)
      process.exit(1)
    }
  }

  for (let row = 0; row < SIZE; row += 1) {
    for (let col = 0; col < SIZE; col += 1) {
      if (!grid[row][col]) grid[row][col] = alphabet[Math.floor(random() * 26)]
    }
  }

  days.push({ grid: grid.map((row) => row.join('')), words })
}

writeFileSync(
  'src/data/hunts.ts',
  `// Generated by scripts/build-hunts.mjs. Do not edit by hand.\n\nexport type HuntWord = {\n  word: string\n  row: number\n  col: number\n  dr: number\n  dc: number\n  slug: string\n  title: string\n}\n\nexport type Hunt = { grid: string[]; words: HuntWord[] }\n\nexport const SIZE = ${SIZE}\n\nexport const HUNTS: Hunt[] = ${JSON.stringify(days)}\n`,
)

const lengths = days.flatMap((entry) => entry.words.map((word) => word.word.length))
const histogram = lengths.reduce((acc, length) => ({ ...acc, [length]: (acc[length] ?? 0) + 1 }), {})
console.log(`wrote ${days.length} hunts from ${candidates.length} title words`)
console.log('length histogram', histogram)
console.log('day 1', days[0].words.map((word) => word.word).join(', '))
console.log(days[0].grid.join('\n'))
