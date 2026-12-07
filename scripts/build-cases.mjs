/**
 * Builds the Case File dailies.
 *
 * A case is a logic grid: five suspects, each in exactly one room, carrying
 * exactly one object, arriving in exactly one slot. Three permutations, so
 * 120^3 = 1,728,000 possible worlds. The generator fixes a solution, writes
 * every true clue it can, then repeatedly adds the clue that eliminates the
 * most surviving worlds until exactly one is left. That surviving world is the
 * shipped solution, so uniqueness is proven rather than hoped for.
 *
 * Speed: worlds are integer indices into the permutation table, candidates are
 * scored on a 12k sample, and only the shortlist is run over the full set.
 *
 *   node scripts/build-cases.mjs [days] [outfile]
 */
import fs from 'node:fs'
import path from 'node:path'

const DAYS = Number(process.argv[2] || 400)
const OUT = process.argv[3] || 'src/data/cases.ts'

/* ------------------------------------------------------------------ content */

const SUSPECTS = [
  'Elias Vale', 'Mira Hale', 'Rowan Ashcombe', 'Céline Delacroix', 'Tobias Fenwick',
  'Ada Marlowe', 'Ivo Quill', 'Nadia Brent', 'Hugo Sable', 'Juno Wren',
  'Silas Crane', 'Beatrix Lowe', 'Oswald Pike', 'Ruth Calloway', 'Desmond Ainsley',
]
const SUSPECT_LAST = SUSPECTS.map((name) => name.split(' ').slice(-1)[0])

const ROOMS = [
  ['Library', 'the library'], ['Conservatory', 'the conservatory'], ['Cellar', 'the cellar'],
  ['Study', 'the study'], ['Gallery', 'the gallery'], ['Kitchen', 'the kitchen'],
  ['Ballroom', 'the ballroom'], ['Attic', 'the attic'], ['Chapel', 'the chapel'],
  ['Boat House', 'the boat house'], ['Greenhouse', 'the greenhouse'], ['East Wing', 'the east wing'],
]

const OBJECTS = [
  ['letter opener', 'the letter opener', 'brass letter opener'],
  ['candlestick', 'the candlestick', 'silver candlestick'],
  ['scarf', 'the scarf', 'silk scarf'],
  ['decanter', 'the decanter', 'crystal decanter'],
  ['clock', 'the mantel clock', 'mantel clock'],
  ['poker', 'the fire poker', 'iron fire poker'],
  ['rope', 'the rope', 'coil of rope'],
  ['revolver', 'the revolver', 'revolver'],
  ['key', 'the silver key', 'silver key'],
  ['ledger', 'the ledger', 'leather ledger'],
  ['glove', 'the glove', 'single leather glove'],
  ['thermometer', 'the thermometer', 'glass thermometer'],
]

const TIMES = ['6:00', '6:20', '6:40', '7:00', '7:20', '7:40', '8:00', '8:20', '8:40', '9:00', '9:20', '9:40']

const CAUSES = [
  'a single blow to the back of the head',
  'a wound that matches nothing in the house',
  'a fall down the cellar stairs that nobody heard',
  'poison that was not in the glass on the table',
  'a struggle that ended badly',
  'a push, and then a long silence',
]

const VICTIMS = [
  ['Lord Ashcombe', 'the owner of the house'],
  ['Sir Percival Vale', 'a man with more debts than friends'],
  ['Lady Ottoline Brent', 'the last remaining heir'],
  ['Mr. Josiah Quill', 'a solicitor who arrived unannounced'],
  ['Dr. Ambrose Hale', 'the family physician'],
  ['Mrs. Verity Sable', 'the housekeeper of thirty years'],
  ['Captain Rufus Crane', 'a guest nobody admits to inviting'],
]

/* --------------------------------------------------------------------- rng */

function mulberry32(a) {
  return function rng() {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const shuffle = (rng, list) => {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function permutations(n) {
  const out = []
  const arr = [...Array(n).keys()]
  const walk = (start) => {
    if (start === n) { out.push([...arr]); return }
    for (let i = start; i < n; i++) {
      ;[arr[start], arr[i]] = [arr[i], arr[start]]
      walk(start + 1)
      ;[arr[start], arr[i]] = [arr[i], arr[start]]
    }
  }
  walk(0)
  return out
}

const P = permutations(5)
const PCOUNT = P.length // 120
const ROOM_BASE = PCOUNT * PCOUNT
const TOTAL = PCOUNT * PCOUNT * PCOUNT // 1,728,000
const rPerm = (w) => (w / ROOM_BASE) | 0
const oPerm = (w) => ((w / PCOUNT) | 0) % PCOUNT
const tPerm = (w) => w % PCOUNT

/* ------------------------------------------------------------------- clues */

/** Every clue is a predicate over a world index; text is generated alongside. */
function cluePool(rng, names, rooms, objects, times) {
  const pool = []
  const S = (i) => names[i]
  const R = (i) => rooms[i][1]
  // The clue text must name an object exactly as the deduction sheet does, or
  // the reader has to guess that “the rope” and “coil of rope” are one thing.
  const O = (i) => `the ${objects[i][2]}`
  const Ocap = (i) => `The ${objects[i][2]}`
  const T = (i) => times[i]

  for (let s = 0; s < 5; s++) {
    for (let r = 0; r < 5; r++) {
      pool.push({
        kind: 'room-neg', weight: 1,
        text: `${S(s)} was not in ${R(r)}.`,
        test: (w) => P[rPerm(w)][s] !== r,
      })
    }
    for (let o = 0; o < 5; o++) {
      pool.push({
        kind: 'obj-neg', weight: 1,
        text: `${S(s)} never had ${O(o)} in their possession.`,
        test: (w) => P[oPerm(w)][s] !== o,
      })
    }
  }

  for (let r = 0; r < 5; r++) {
    for (let o = 0; o < 5; o++) {
      // "the object was in the room" means the same person holds both
      pool.push({
        kind: 'room-obj', weight: 2,
        text: `${Ocap(o)} was found in ${R(r)}.`,
        test: (w) => P[oPerm(w)].indexOf(o) === P[rPerm(w)].indexOf(r),
      })
    }
  }

  for (let o = 0; o < 5; o++) {
    for (let t = 0; t < 5; t++) {
      pool.push({
        kind: 'obj-time', weight: 2,
        text: `${Ocap(o)} was last accounted for at ${T(t)}.`,
        test: (w) => P[tPerm(w)][P[oPerm(w)].indexOf(o)] === t,
      })
    }
  }

  for (let r = 0; r < 5; r++) {
    for (let t = 0; t < 5; t++) {
      pool.push({
        kind: 'room-time', weight: 2,
        text: `Whoever was in ${R(r)} had arrived at ${T(t)}.`,
        test: (w) => P[tPerm(w)][P[rPerm(w)].indexOf(r)] === t,
      })
    }
  }

  for (let a = 0; a < 5; a++) {
    for (let b = 0; b < 5; b++) {
      if (a === b) continue
      pool.push({
        kind: 'before', weight: 1,
        text: `${S(a)} was in the house before ${S(b)}.`,
        test: (w) => P[tPerm(w)][a] < P[tPerm(w)][b],
      })
    }
  }
  return pool
}

/* ---------------------------------------------------------------- generate */

function buildCase(seed) {
  const rng = mulberry32(seed)
  const pickN = (list, n) => shuffle(rng, list).slice(0, n)

  const names = pickN(SUSPECTS, 5)
  const rooms = pickN(ROOMS, 5)
  const objects = pickN(OBJECTS, 5)
  const times = shuffle(rng, TIMES).slice(0, 5).sort((a, b) => TIMES.indexOf(a) - TIMES.indexOf(b))

  const solution = Math.floor(rng() * TOTAL)
  const sol = { ri: rPerm(solution), oi: oPerm(solution), ti: tPerm(solution), w: solution }

  const pool = cluePool(rng, names, rooms, objects, times)
    .filter((clue) => clue.test(solution))
    .map((clue) => ({ ...clue, weight: clue.weight + rng() * 0.5 }))

  // sample for fast ranking
  const SAMPLE = 12000
  const sample = new Int32Array(SAMPLE)
  for (let i = 0; i < SAMPLE; i++) sample[i] = Math.floor(rng() * TOTAL)
  const sampleHits = new Map()
  for (const clue of pool) {
    let hits = 0
    for (let i = 0; i < SAMPLE; i++) if (clue.test(sample[i])) hits++
    sampleHits.set(clue, hits / SAMPLE)
  }

  let worlds = new Int32Array(TOTAL)
  for (let i = 0; i < TOTAL; i++) worlds[i] = i
  const chosen = []

  while (worlds.length > 1) {
    // rank by sampled survival rate: a clue keeping ~40-60% is the sweet spot
    const ranked = pool
      .filter((clue) => !chosen.includes(clue))
      .map((clue) => {
        const rate = sampleHits.get(clue)
        const ideal = 1 - Math.abs(rate - 0.45) * 1.4 // prefer roughly halving
        return { clue, score: ideal + clue.weight * 0.05 + rng() * 0.06 }
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)

    let best = null
    for (const candidate of ranked) {
      const kept = []
      for (let i = 0; i < worlds.length; i++) {
        if (candidate.clue.test(worlds[i])) kept.push(worlds[i])
      }
      if (kept.length === worlds.length) continue
      if (!best || kept.length < best.kept.length) best = { clue: candidate.clue, kept }
      if (best.kept.length === 1) break
    }
    if (!best) return null
    chosen.push(best.clue)
    worlds = Int32Array.from(best.kept)
    if (chosen.length > 16) return null
  }

  if (worlds[0] !== solution) return null // a different world survived: reject
  if (chosen.length < 7) return null

  // Six "arrived before" sentences in a row are technically fine and dull to
  // read, so spread each kind evenly across the list instead of grouping it.
  const rank = { 'room-obj': 0, before: 1, 'obj-time': 2, 'room-neg': 3, 'obj-neg': 3, 'room-time': 4 }
  const totals = {}
  for (const clue of chosen) totals[clue.kind] = (totals[clue.kind] ?? 0) + 1
  const seenIn = {}
  for (const clue of chosen) {
    seenIn[clue.kind] = (seenIn[clue.kind] ?? -1) + 1
    clue.spread = seenIn[clue.kind] / Math.max(1, totals[clue.kind])
  }
  chosen.sort((a, b) => a.spread - b.spread || rank[a.kind] - rank[b.kind])

  const victim = pickN(VICTIMS, 1)[0]
  const cause = CAUSES[Math.floor(rng() * CAUSES.length)]

  const solutionRows = [0, 1, 2, 3, 4].map((s) => ({
    suspect: names[s],
    room: rooms[P[sol.ri][s]][0],
    object: objects[P[sol.oi][s]][2],
    time: times[P[sol.ti][s]],
  }))

  const killer = solutionRows[0]
  return {
    victim: victim[0],
    victimNote: victim[1],
    cause,
    suspects: names,
    rooms: rooms.map((r) => r[0]),
    objects: objects.map((o) => o[2]),
    times,
    clues: chosen.map((c) => c.text),
    solution: solutionRows,
    answer: { suspect: killer.suspect, room: killer.room, object: killer.object, time: killer.time },
  }
}

/* ------------------------------------------------------------------- write */

const cases = []
let seed = 1
let attempts = 0
while (cases.length < DAYS && attempts < DAYS * 60) {
  const built = buildCase(seed++)
  attempts++
  if (!built) continue
  cases.push({ day: cases.length, ...built })
}

if (cases.length < DAYS) {
  console.error(`only built ${cases.length} of ${DAYS} cases after ${attempts} attempts`)
  process.exit(1)
}

const header = `// Generated by scripts/build-cases.mjs — do not edit by hand.
// Each case is a five-by-five logic grid with exactly one solution among
// 1,728,000 possible assignments; uniqueness is verified while generating.

export type CaseRow = { suspect: string; room: string; object: string; time: string }

export type CaseDay = {
  day: number
  victim: string
  victimNote: string
  cause: string
  suspects: string[]
  rooms: string[]
  objects: string[]
  times: string[]
  clues: string[]
  solution: CaseRow[]
  answer: { suspect: string; room: string; object: string; time: string }
}

export const CASES: CaseDay[] = `

fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, header + JSON.stringify(cases) + '\n')

const counts = cases.map((c) => c.clues.length)
console.log(`wrote ${cases.length} cases (${attempts} attempts), clues ${Math.min(...counts)}-${Math.max(...counts)}, ${(fs.statSync(OUT).size / 1024).toFixed(0)} kB`)
