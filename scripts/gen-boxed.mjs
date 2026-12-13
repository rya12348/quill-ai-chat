// One-off: generate Letter Boxed puzzles with verified solutions.
// A puzzle is 4 sides of 3 letters; a solution is a chain of words (3+ letters,
// consecutive letters on different sides, each word starting with the last
// letter of the previous) that uses all 12 letters.
import fs from 'node:fs'

const dictionary = fs
  .readFileSync('src/data/common-words.txt', 'utf8')
  .split('\n')
  .map((w) => w.trim())
  .filter((w) => /^[a-z]{4,9}$/.test(w))
  .map((w) => w.toUpperCase())

function mulberry32(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const FULL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const TARGET = (1 << 12) - 1

function solve(sides, budget) {
  const onSide = new Map(sides.flatMap((side, s) => side.map((l) => [l, s])))
  const byStart = new Map()
  let count = 0
  for (const w of dictionary) {
    if (w.length < 4) continue
    let prev = -1
    let mask = 0
    let ok = true
    for (const ch of w) {
      const s = onSide.get(ch)
      if (s === undefined) {
        ok = false
        break
      }
      if (s === prev) {
        ok = false
        break
      }
      prev = s
      mask |= 1 << (ch.charCodeAt(0) - 65)
    }
    if (!ok) continue
    count++
    ;(byStart.get(w[0]) ?? byStart.set(w[0], []).get(w[0])).push([w, mask])
  }
  if (count < 80) return null
  for (const list of byStart.values()) list.sort((a, b) => b[1] - a[1])

  let nodes = 0
  const chain = []
  function dfs(mask, last, depth) {
    if (mask === TARGET) return true
    if (depth === 0) return false
    const list = byStart.get(last)
    if (!list) return false
    for (const [w, wm] of list) {
      if (++nodes > budget) return false
      const next = mask | wm
      if (next === mask) continue
      chain.push(w)
      if (dfs(next, w[w.length - 1], depth - 1)) return true
      chain.pop()
    }
    return false
  }

  // Shortest chain first, so the recorded solution is a clean one.
  for (let depth = 2; depth <= 4; depth++) {
    nodes = 0
    for (const start of byStart.keys()) {
      for (const [w, wm] of byStart.get(start)) {
        chain.length = 0
        chain.push(w)
        if (dfs(wm, w[w.length - 1], depth - 1)) return [...chain]
        if (nodes > budget) break
      }
      if (nodes > budget) return null
    }
  }
  return null
}

const puzzles = []
let seed = 20261213
while (puzzles.length < 24 && seed < 20261213 + 2000) {
  const r = mulberry32(seed)
  const pool = [...FULL]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  // 3-4 vowels keeps a box's word list healthy; 12 letters, 4 sides of 3.
  const vowels = ['A', 'E', 'I', 'O', 'U'].filter(() => r() < 0.75)
  if (vowels.length < 3) {
    seed++
    continue
  }
  const rest = pool.filter((l) => !vowels.includes(l)).slice(0, 12 - vowels.length)
  const letters = [...vowels, ...rest].sort().join('')
  seed++
  const sides = []
  for (let i = 0; i < 12; i += 3) sides.push(letters.slice(i, i + 3).split(''))
  const solution = solve(sides, 200_000)
  if (solution) {
    puzzles.push({ sides, solution })
    console.error(`#${puzzles.length}: ${sides.map((s) => s.join('')).join('-')} => ${solution.join(' -> ')}`)
  }
}
fs.writeFileSync('/tmp/boxed-puzzles.json', JSON.stringify(puzzles, null, 1))
console.log('generated:', puzzles.length)
