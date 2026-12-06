/**
 * Builds `src/data/join.ts`: sixteen everyday words a day in four sets of four,
 * where the four in a set all pair with the same missing word.
 *
 * The sets come from real compounds. Every spelling in the dictionary is split
 * at every seam and kept when both halves are common words, so LIGHT collects
 * SUN, MOON, HEAD, DAY and so on. Each day is then checked so that no word on
 * the board pairs with another day's partner: there is one way to group it.
 *
 * Run: node scripts/build-join.mjs [days] [path to words_alpha.txt] [report]
 */
import { readFileSync, writeFileSync } from 'node:fs'

const DAYS = Number(process.argv[2] ?? 400)
const ALPHA_PATH = process.argv[3] ?? 'src/data/words_alpha.txt'
const WEBSTER_PATH = process.argv[4]
const REPORT = process.argv[5] === 'report'
if (!WEBSTER_PATH) {
  console.error('usage: node scripts/build-join.mjs [days] <words_alpha.txt> <dictionary.json> [report]')
  process.exit(1)
}

const SET = 4
const SIZE = SET * SET

/** Common words, most common first. */
const common = new Map()
for (const line of readFileSync('src/data/common-words.txt', 'utf8').split('\n')) {
  const word = line.trim().split(/\s+/)[0]?.toLowerCase()
  if (!word || !/^[a-z]+$/.test(word) || common.has(word)) continue
  common.set(word, common.size)
}
const commonWords = [...common.keys()]
console.log(`${commonWords.length} common words`)

const spellings = new Set()
for (const line of readFileSync(ALPHA_PATH, 'utf8').split('\n')) {
  const word = line.trim().toLowerCase()
  if (word.length >= 3) spellings.add(word)
}
console.log(`${spellings.size} spellings`)

/**
 * Partners are everyday nouns that compound with plenty of others. Letting the
 * dictionary choose turned up "for" and "out" with archaic partners, and a
 * board of those is not a puzzle, it is noise.
 */
const PARTNERS = `light fire water snow rain sun moon star sea sand hand head foot eye ear hair
back heart blood bone skin book case cup glass plate bowl knife pan pot oven door window wall floor
roof gate yard house room bed table chair shelf box bag key lock ring watch clock phone card note
letter mail paper pen tape film camera screen board lamp wire oil wood steel iron gold silver stone
rock brick paint brush rope string net hook line work play ground land road street city town farm
field hill forest river lake pond beach storm wind cloud ice heat spot night day week year money
food bread milk egg meat fish fruit apple tree flower grass leaf root seed grain soup salt sugar
coffee tea beer wine juice bottle can jar lid tap sink bath soap towel comb toothbrush clothes
dress coat shirt shoe hat glove suit bag purse wallet ticket train car bike plane ship boat
school office church hospital garden kitchen bathroom bedroom garage attic cellar tower castle bridge
market shop store bank post station airport harbor village county border coast mountain desert island
bird dog cat horse cow pig sheep hen wolf bear lion snake mouse rat fox deer goat duck goose bee fly ant
worm nest egg milk meat cake pie salt sugar tea beer wine king queen war gun gold iron ship army navy
chin cheek lip nose tooth tongue neck shoulder finger thumb nail knee elbow chest waist thigh heel
tree leaf root seed grass flower branch stem thorn bark moss weed vine corn wheat rice bean nut berry
cloud rain storm thunder lightening wind frost fog dew heat smoke steam spark flame ember ash coal
pen box crate sack basket barrel bucket brush broom mop rag soap towel comb mirror key lock chain
belt hat cap glove sock boot shoe shirt coat dress skirt suit button pocket sleeve collar tie
plane train truck bus wagon wheel engine motor brake petrol petrol sail oar mast rope anchor
bed rest seat table desk bench wall floor roof step stair gate fence hedge lawn path road lane
note letter word line page book card stamp mail post sign mark score board game toy ball dice
hand foot arm leg eye ear face head back chest heart mind soul life death birth time year week month`
  .split(/\s+/)
  .filter(Boolean)

const partnersWanted = new Set(PARTNERS)
const memberLimit = 8000

/** Suffixes that are words in their own right but make BACKING, not a compound. */
const SUFFIXES = new Set([
  'ing', 'ling', 'ness', 'less', 'some', 'self', 'hood', 'dom', 'ward', 'wards', 'wise', 'like',
  'able', 'ible', 'tion', 'sion', 'ment', 'ance', 'ence', 'ship', 'ster', 'ters', 'ings', 'est',
  'ers', 'ery', 'ary', 'ory', 'ity', 'ism', 'ist', 'ous', 'ive', 'ful', 'ish', 'ate', 'ent', 'ant',
])

/**
 * Every spelling can be sliced into two common words — CANDID is can + did —
 * so a seam alone proves nothing. A real compound is a dictionary headword
 * whose own definition names the partner: SUNLIGHT is "the light of the sun".
 */
const dictionary = new Map()
for (const [word, definition] of Object.entries(JSON.parse(readFileSync(WEBSTER_PATH, 'utf8')))) {
  const head = word.trim().toLowerCase()
  if (!/^[a-z]+$/.test(head)) continue
  const text = String(definition).toLowerCase()
  if (text.length > 0) dictionary.set(head, text)
}
console.log(`${dictionary.size} headwords`)

const word = (text) => new RegExp(`\\b${text}\\b`)

/** partner -> Set(member) for every real compound of two everyday words. */
const pairs = new Map()
const note = (partner, member, definition) => {
  if (partner === member) return
  if (!partnersWanted.has(partner)) return
  if (common.get(member) >= memberLimit) return
  if (member.length < 4 || SUFFIXES.has(member)) return
  // A real compound names its partner in its own definition; a coincidence
  // names something unrelated (BACKARE, "stand back").
  if (!word(partner).test(definition)) return
  let set = pairs.get(partner)
  if (!set) pairs.set(partner, (set = new Set()))
  set.add(member)
}

for (const [head, definition] of dictionary) {
  if (head.length < 6 || head.length > 16) continue
  for (let seam = 3; seam <= head.length - 3; seam += 1) {
    const left = head.slice(0, seam)
    const right = head.slice(seam)
    if (!common.has(left) || !common.has(right)) continue
    // Both directions: SUNFLOWER gives SUN + LIGHT style sets either way round.
    note(right, left, definition)
    note(left, right, definition)
  }
}

const partners = [...pairs.entries()]
  .filter(([, members]) => members.size >= 8)
  .sort((a, b) => common.get(a[0]) - common.get(b[0]))
console.log(`${partners.length} partners with 8+ members`)

if (REPORT) {
  for (const [partner, members] of partners.slice(0, 45)) {
    const sample = [...members].sort((a, b) => common.get(a) - common.get(b)).slice(0, 12)
    console.log(`${partner} (${members.size}): ${sample.join(' ')}`)
  }
  process.exit(0)
}

const usable = partners.map(([partner, members]) => ({
  partner,
  members: [...members]
    .filter((member) => member.length >= 3 && member.length <= 9)
    .sort((a, b) => common.get(a) - common.get(b)),
}))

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

const shuffle = (list, random) => {
  const out = [...list]
  for (let index = 0; index < out.length; index += 1) {
    const swap = index + Math.floor(random() * (out.length - index))
    ;[out[index], out[swap]] = [out[swap], out[index]]
  }
  return out
}

const joins = (word, partner) => spellings.has(word + partner) || spellings.has(partner + word)

/** Four partners, four words each, where no word also joins another partner. */
function buildBoard(random) {
  for (let attempt = 0; attempt < 900; attempt += 1) {
    const chosen = shuffle(usable, random).slice(0, SET)
    if (new Set(chosen.map((entry) => entry.partner)).size !== SET) continue

    const groups = []
    const taken = new Set()
    let ok = true

    for (const entry of chosen) {
      const others = chosen.filter((other) => other !== entry).map((other) => other.partner)
      const pool = entry.members.filter(
        (member) => !taken.has(member) && !others.some((partner) => joins(member, partner)),
      )
      if (pool.length < SET) {
        ok = false
        break
      }
      // Take from the most common end of the pool so the words are everyday ones.
      const members = shuffle(pool.slice(0, Math.max(SET * 2, 12)), random).slice(0, SET)
      for (const member of members) taken.add(member)
      groups.push({ partner: entry.partner, words: members })
    }
    if (!ok || groups.length !== SET) continue

    // No word may join two partners on the same board, in either direction.
    const clean = groups.every((group) =>
      group.words.every((word) =>
        chosen.every((other) => other.partner === group.partner || !joins(word, other.partner)),
      ),
    )
    if (!clean) continue

    const words = groups.flatMap((group) => group.words)
    if (new Set(words).size !== SIZE) continue

    return { groups, words }
  }
  return null
}

const days = []
const usedPartners = new Map()

for (let day = 0; day < DAYS; day += 1) {
  const random = mulberry32(day * 2246822519 + 7)
  const board = buildBoard(random)
  if (!board) {
    console.error(`day ${day + 1}: no board`)
    process.exit(1)
  }
  for (const group of board.groups) usedPartners.set(group.partner, day)
  days.push({ tiles: shuffle(board.words, random), groups: board.groups })
}

writeFileSync(
  'src/data/join.ts',
  `// Generated by scripts/build-join.mjs. Do not edit by hand.\n\nexport type JoinGroup = {\n  /** The word the four tiles pair with, shown once the set is found. */\n  partner: string\n  /** The four words that all pair with it. */\n  words: string[]\n}\n\nexport type JoinDay = {\n  /** The sixteen tiles, in board order. */\n  tiles: string[]\n  groups: JoinGroup[]\n}\n\nexport const JOIN: JoinDay[] = ${JSON.stringify(days)}\n`,
)

console.log(`wrote ${days.length} boards`)
console.log(`${usedPartners.size} different partners used`)
for (const index of [0, 1, 2, 150]) {
  const board = days[index]
  console.log(`day ${index + 1}: ${board.tiles.join(' ')}`)
  console.log(`   ${board.groups.map((group) => `${group.words.join(' ')} -> ${group.partner}`).join(' | ')}`)
}
