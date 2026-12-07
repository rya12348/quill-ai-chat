/**
 * Independent check of the generated cases.
 *
 * This deliberately does not reuse the generator's predicates: it reads the
 * clue *text*, re-derives a constraint from it, then counts every world that
 * satisfies all of them. If a template ever drifts from its predicate, or the
 * shipped answer is not the only one, this fails.
 *
 *   node scripts/verify-cases.mjs [samples]
 */
import fs from 'node:fs'

const SAMPLES = Number(process.argv[2] || 8)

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

const P = permutations(3)

const norm = (text) => text.trim().toLowerCase().replace(/^the\s+/, '')

/** Turns one printed clue into a predicate over (room, object, time) permutations. */
function parseClue(clue, day) {
  const names = day.suspects.map((name) => name.trim())
  const rooms = day.rooms.map(norm)
  const objects = day.objects.map(norm)
  const times = day.times.map((t) => t.trim())

  const need = (index, what, value) => {
    if (index < 0) throw new Error(`unknown ${what} “${value}” in clue: ${clue}`)
    return index
  }
  const person = (value) => need(names.indexOf(value.trim()), 'person', value)
  const roomAt = (value) => need(rooms.indexOf(norm(value)), 'room', value)
  const objectAt = (value) => need(objects.indexOf(norm(value)), 'object', value)
  const timeAt = (value) => need(times.indexOf(value.trim()), 'time', value)

  let m
  if ((m = /^(.+?) wasn't in (.+?)\.$/.exec(clue))) {
    const s = person(m[1])
    const r = roomAt(m[2])
    return (room) => room[s] !== r
  }
  if ((m = /^(.+?) didn't have (.+?)\.$/.exec(clue))) {
    const s = person(m[1])
    const o = objectAt(m[2])
    return (room, obj) => obj[s] !== o
  }
  if ((m = /^(.+?) says they left at (.+?)\.$/.exec(clue))) {
    const s = person(m[1])
    const t = timeAt(m[2])
    return (room, obj, time) => time[s] === t
  }
  if ((m = /^(.+?) turned up in (.+?)\.$/.exec(clue))) {
    const o = objectAt(m[1])
    const r = roomAt(m[2])
    return (room, obj) => obj.indexOf(o) === room.indexOf(r)
  }
  if ((m = /^Whoever was in (.+?) left at (.+?)\.$/.exec(clue))) {
    const r = roomAt(m[1])
    const t = timeAt(m[2])
    return (room, obj, time) => time[room.indexOf(r)] === t
  }
  if ((m = /^Whoever had (.+?) left at (.+?)\.$/.exec(clue))) {
    const o = objectAt(m[1])
    const t = timeAt(m[2])
    return (room, obj, time) => time[obj.indexOf(o)] === t
  }
  if ((m = /^(.+?) left before (.+?)\.$/.exec(clue))) {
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
  let first = null
  for (let ri = 0; ri < P.length; ri++) {
    const room = P[ri]
    for (let oi = 0; oi < P.length; oi++) {
      const obj = P[oi]
      for (let ti = 0; ti < P.length; ti++) {
        const time = P[ti]
        if (!predicates.every((rule) => rule(room, obj, time))) continue
        solutions++
        if (!first) first = { ri, oi, ti }
      }
    }
  }

  const answerMatches = first && first.ri === expected.room && first.oi === expected.obj && first.ti === expected.time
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
