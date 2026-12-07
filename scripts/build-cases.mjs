/**
 * Builds the Case File dailies.
 *
 * A case is a small logic puzzle at party scale: three people, each in one
 * room, each holding one thing, each with one time they say they left. Three
 * permutations, so 6^3 = 216 possible worlds. The generator fixes a world,
 * writes every true statement about it, then adds whichever statement removes
 * the most survivors until one is left. Uniqueness is proven, not hoped for.
 *
 * Deliberately small: the whole case is five or six short lines you can hold in
 * your head, not a grid you have to keep on paper.
 *
 *   node scripts/build-cases.mjs [days] [outfile]
 */
import fs from 'node:fs'
import path from 'node:path'

const DAYS = Number(process.argv[2] || 400)
const OUT = process.argv[3] || 'src/data/cases.ts'
const N = 3

/* ------------------------------------------------------------------ content */

const SUSPECTS = [
  'Maya', 'Dev', 'Sofia', 'Noah', 'Remi', 'Jules', 'Ines', 'Kai', 'Tessa', 'Marcus',
  'Priya', 'Eli', 'Nadia', 'Jonah', 'Lila', 'Omar', 'Ruby', 'Theo', 'Zoe', 'Sam',
]

// Victims use first names that never appear in the suspect pool, so a case can
// never read as “Nadia killed Nadia”.
const VICTIMS = [
  ['Zane Reed', 'the host'],
  ['Cleo Shah', 'who booked the house'],
  ['Ravi Ellis', 'the birthday boy'],
  ['Noor Chen', 'the neighbour who stayed for one drink'],
  ['Bex Marsh', 'someone nobody remembers inviting'],
  ['Tariq Okoro', 'who was first to arrive'],
  ['Iris Bennett', 'the one who called it in'],
]

const CAUSES = [
  'a hit from behind, and no weapon found',
  'a fall down the back stairs',
  'something in the last drink',
  'a fight that ended badly',
  'a head injury, and nobody calling it in',
  'a shove off the balcony rail',
]

const ROOMS = [
  ['kitchen', 'the kitchen'],
  ['garage', 'the garage'],
  ['pool house', 'the pool house'],
  ['basement', 'the basement'],
  ['balcony', 'the balcony'],
  ['backyard', 'the backyard'],
  ['laundry room', 'the laundry room'],
  ['living room', 'the living room'],
  ['spare room', 'the spare room'],
  ['shed', 'the shed'],
  ['front porch', 'the front porch'],
  ['hallway', 'the hallway'],
]

const OBJECTS = [
  ['phone', 'the phone'],
  ['keys', 'the keys'],
  ['wine glass', 'the wine glass'],
  ['hoodie', 'the hoodie'],
  ['speaker', 'the speaker'],
  ['charger', 'the charger'],
  ['bottle opener', 'the bottle opener'],
  ['laptop', 'the laptop'],
  ['ring', 'the ring'],
  ['wallet', 'the wallet'],
  ['umbrella', 'the umbrella'],
  ['takeaway bag', 'the takeaway bag'],
]

const TIMES = ['11:40', '12:10', '12:40', '1:10', '1:40', '2:10', '2:40', '3:10']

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

const P = permutations(N)
const PCOUNT = P.length
const ROOM_BASE = PCOUNT * PCOUNT
const TOTAL = PCOUNT ** 3
const rPerm = (w) => (w / ROOM_BASE) | 0
const oPerm = (w) => ((w / PCOUNT) | 0) % PCOUNT
const tPerm = (w) => w % PCOUNT

/* -------------------------------------------------------------------- clues */

/**
 * Every clue is a predicate over a world index, with the sentence it prints
 * alongside. Sentences stay short and plain: this is a party, not a courtroom.
 */
function cluePool(names, rooms, objects, times) {
  const pool = []
  const S = (i) => names[i]
  const R = (i) => rooms[i][1]
  const O = (i) => objects[i][1]
  const OCap = (i) => `The ${objects[i][0]}`
  const T = (i) => times[i]

  for (let s = 0; s < N; s++) {
    for (let r = 0; r < N; r++) {
      pool.push({
        kind: 'room-neg', value: 1,
        text: `${S(s)} wasn't in ${R(r)}.`,
        test: (w) => P[rPerm(w)][s] !== r,
      })
    }
    for (let o = 0; o < N; o++) {
      pool.push({
        kind: 'obj-neg', value: 1,
        text: `${S(s)} didn't have ${O(o)}.`,
        test: (w) => P[oPerm(w)][s] !== o,
      })
    }
    for (let t = 0; t < N; t++) {
      pool.push({
        kind: 'time', value: 3,
        text: `${S(s)} says they left at ${T(t)}.`,
        test: (w) => P[tPerm(w)][s] === t,
      })
    }
  }

  for (let r = 0; r < N; r++) {
    for (let o = 0; o < N; o++) {
      pool.push({
        kind: 'room-obj', value: 3,
        text: `${OCap(o)} turned up in ${R(r)}.`,
        test: (w) => P[oPerm(w)].indexOf(o) === P[rPerm(w)].indexOf(r),
      })
    }
    for (let t = 0; t < N; t++) {
      pool.push({
        kind: 'room-time', value: 3,
        text: `Whoever was in ${R(r)} left at ${T(t)}.`,
        test: (w) => P[tPerm(w)][P[rPerm(w)].indexOf(r)] === t,
      })
    }
  }

  for (let o = 0; o < N; o++) {
    for (let t = 0; t < N; t++) {
      pool.push({
        kind: 'obj-time', value: 3,
        text: `Whoever had ${O(o)} left at ${T(t)}.`,
        test: (w) => P[tPerm(w)][P[oPerm(w)].indexOf(o)] === t,
      })
    }
  }

  for (let a = 0; a < N; a++) {
    for (let b = 0; b < N; b++) {
      if (a === b) continue
      pool.push({
        kind: 'before', value: 2,
        text: `${S(a)} left before ${S(b)}.`,
        test: (w) => P[tPerm(w)][a] < P[tPerm(w)][b],
      })
    }
  }

  return pool
}

/* ----------------------------------------------------------------- generate */

function buildCase(seed) {
  const rng = mulberry32(seed)
  const pickN = (list, n) => shuffle(rng, list).slice(0, n)

  const names = pickN(SUSPECTS, N)
  const rooms = pickN(ROOMS, N)
  const objects = pickN(OBJECTS, N)
  const times = shuffle(rng, TIMES).slice(0, N).sort((a, b) => TIMES.indexOf(a) - TIMES.indexOf(b))

  const solution = Math.floor(rng() * TOTAL)
  const sol = { ri: rPerm(solution), oi: oPerm(solution), ti: tPerm(solution) }

  const pool = cluePool(names, rooms, objects, times)
    .filter((clue) => clue.test(solution))
    .map((clue) => ({ ...clue, tie: rng() * 0.4 }))

  let worlds = Array.from({ length: TOTAL }, (_, i) => i)
  const chosen = []

  while (worlds.length > 1) {
    let best = null
    for (const clue of pool) {
      if (chosen.includes(clue)) continue
      const kept = []
      for (const world of worlds) if (clue.test(world)) kept.push(world)
      if (kept.length === worlds.length) continue
      const score = kept.length - clue.value * 0.25 - clue.tie
      if (!best || score < best.score) best = { clue, kept, score }
      if (kept.length === 1) break
    }
    if (!best) return null
    chosen.push(best.clue)
    worlds = best.kept
    if (chosen.length > 7) return null
  }

  if (worlds[0] !== solution) return null
  if (chosen.length < 4) return null

  // A set of six negatives reads like a shrug. Require at least two angles.
  const kinds = new Set(chosen.map((clue) => clue.kind))
  if (kinds.size < 2) return null
  if (chosen.filter((clue) => clue.kind === 'room-neg' || clue.kind === 'obj-neg').length === chosen.length) return null

  // Spread the kinds through the list instead of grouping them.
  const totals = {}
  for (const clue of chosen) totals[clue.kind] = (totals[clue.kind] ?? 0) + 1
  const seen = {}
  const rank = { 'room-obj': 0, time: 1, 'room-time': 2, 'obj-time': 3, before: 4, 'room-neg': 5, 'obj-neg': 5 }
  for (const clue of chosen) {
    seen[clue.kind] = (seen[clue.kind] ?? -1) + 1
    clue.spread = seen[clue.kind] / Math.max(1, totals[clue.kind])
  }
  chosen.sort((a, b) => a.spread - b.spread || rank[a.kind] - rank[b.kind])

  const victim = pickN(VICTIMS, 1)[0]
  const cause = CAUSES[Math.floor(rng() * CAUSES.length)]

  const solutionRows = [...Array(N).keys()].map((s) => ({
    suspect: names[s],
    room: rooms[P[sol.ri][s]][0],
    object: objects[P[sol.oi][s]][0],
    time: times[P[sol.ti][s]],
  }))

  const killer = solutionRows[0]
  return {
    victim: victim[0],
    victimNote: victim[1],
    cause,
    suspects: names,
    rooms: rooms.map((r) => r[0]),
    objects: objects.map((o) => o[0]),
    times,
    clues: chosen.map((clue) => clue.text),
    solution: solutionRows,
    answer: { suspect: killer.suspect, room: killer.room, object: killer.object, time: killer.time },
  }
}

/* -------------------------------------------------------------------- write */

const cases = []
let seed = 1
let attempts = 0
while (cases.length < DAYS && attempts < DAYS * 200) {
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
// Each case is a three-by-three logic puzzle with exactly one solution among
// 216 possible arrangements; uniqueness is proven while generating.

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
