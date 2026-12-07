/**
 * Independent check of the generated cases.
 *
 * This deliberately does not reuse the generator's predicates: it reads the
 * clue *text* and re-derives a constraint from it, then counts every world that
 * satisfies all of them. If a template ever drifts from its predicate, or the
 * shipped answer is not the only one, this fails.
 *
 *   node scripts/verify-cases.mjs [samples]
 */
import fs from 'node:fs'

const SAMPLES = Number(process.argv[2] || 6)

const source = fs.readFileSync('src/data/cases.ts', 'utf8')
const marker = source.indexOf('export const CASES')
const cases = JSON.parse(source.slice(source.indexOf('= [', marker) + 2))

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

const norm = (text) => text.trim().toLowerCase().replace(/^the\s+/, '')

/**
 * Turns one clue string into a predicate over (roomPerm, objPerm, timePerm).
 * Text is split by its sentence shape, then each side is looked up in the
 * case's vocabulary — deliberately mirroring how a reader parses it.
 */
function parseClue(clue, day) {
  const suspects = day.suspects.map(norm)
  const rooms = day.rooms.map(norm)
  const objects = day.objects.map(norm)
  const times = day.times.map((t) => t.trim())

  const need = (index, what, value) => {
    if (index < 0) throw new Error(`unknown ${what} “${value}” in clue: ${clue}`)
    return index
  }
  const person = (value) => need(suspects.indexOf(norm(value)), 'person', value)
  const roomAt = (value) => need(rooms.indexOf(norm(value)), 'room', value)
  const objectAt = (value) => need(objects.indexOf(norm(value)), 'object', value)
  const timeAt = (value) => need(times.indexOf(value.trim()), 'time', value)

  let m
  if ((m = /^(.+?) was not in (.+?)\.$/.exec(clue))) {
    const s = person(m[1])
    const r = roomAt(m[2])
    return (room) => room[s] !== r
  }
  if ((m = /^(.+?) never had (.+?) in their possession\.$/.exec(clue))) {
    const s = person(m[1])
    const o = objectAt(m[2])
    return (room, obj) => obj[s] !== o
  }
  if ((m = /^(.+?) was found in (.+?)\.$/.exec(clue))) {
    const o = objectAt(m[1])
    const r = roomAt(m[2])
    return (room, obj) => obj.indexOf(o) === room.indexOf(r)
  }
  if ((m = /^(.+?) was last accounted for at (.+?)\.$/.exec(clue))) {
    const o = objectAt(m[1])
    const t = timeAt(m[2])
    return (room, obj, time) => time[obj.indexOf(o)] === t
  }
  if ((m = /^Whoever was in (.+?) had arrived at (.+?)\.$/.exec(clue))) {
    const r = roomAt(m[1])
    const t = timeAt(m[2])
    return (room, obj, time) => time[room.indexOf(r)] === t
  }
  if ((m = /^(.+?) was in the house before (.+?)\.$/.exec(clue))) {
    const a = person(m[1])
    const b = person(m[2])
    return (room, obj, time) => time[a] < time[b]
  }
  throw new Error(`unparsed clue: ${clue}`)
}

let checked = 0
let failed = 0

const stride = Math.max(1, Math.floor(cases.length / SAMPLES))
for (let index = 0; index < cases.length && checked < SAMPLES; index += stride) {
  const day = cases[index]
  const predicates = day.clues.map((clue) => parseClue(clue, day))

  const truthRow = day.solution
  const expected = {
    room: P.findIndex((perm) => perm.every((r, s) => day.rooms[r] === truthRow[s].room)),
    obj: P.findIndex((perm) => perm.every((o, s) => day.objects[o] === truthRow[s].object)),
    time: P.findIndex((perm) => perm.every((t, s) => day.times[t] === truthRow[s].time)),
  }

  let solutions = 0
  let firstSolution = null
  for (let ri = 0; ri < 120; ri++) {
    const room = P[ri]
    for (let oi = 0; oi < 120; oi++) {
      const obj = P[oi]
      for (let ti = 0; ti < 120; ti++) {
        const time = P[ti]
        let ok = true
        for (const rule of predicates) {
          if (!rule(room, obj, time)) { ok = false; break }
        }
        if (!ok) continue
        solutions++
        if (!firstSolution) firstSolution = { ri, oi, ti }
        if (solutions > 1) break
      }
      if (solutions > 1) break
    }
    if (solutions > 1) break
  }

  const answerMatches =
    firstSolution &&
    firstSolution.ri === expected.room &&
    firstSolution.oi === expected.obj &&
    firstSolution.ti === expected.time

  // the shipped answer must also actually be a solution
  const shipped =
    expected.room >= 0 &&
    expected.obj >= 0 &&
    expected.time >= 0 &&
    predicates.every((rule) => rule(P[expected.room], P[expected.obj], P[expected.time]))

  const ok = solutions === 1 && answerMatches && shipped
  if (!ok) failed++
  checked++
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} case ${String(day.day).padStart(3, '0')} · ${day.clues.length} clues · ` +
      `solutions=${solutions} shipped=${shipped ? 'valid' : 'INVALID'} answer=${answerMatches ? 'match' : 'MISMATCH'}`,
  )
}

console.log(`\n${checked - failed}/${checked} sampled cases verified (of ${cases.length} total)`)
if (failed > 0) process.exit(1)
