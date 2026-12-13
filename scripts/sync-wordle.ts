/**
 * Rebuilds Ink's copy of Wordle's word lists from a dated day.
 *
 * The API is the source of truth, so the fallback should come from the same
 * place: ask Wordle for a day and keep the answer. Walking day by day gives the
 * answers in Wordle's own order, which is the only order that matters — the
 * fallback counts days from the first one and reads this file by index.
 *
 *   tsx scripts/sync-wordle.ts            # last 400 days, appends new days
 *   tsx scripts/sync-wordle.ts --from 2021-06-19
 *
 * Every answer the API returns is appended to `ANSWERS` unless it is already
 * there, so the file stays a record of what the source actually said. Days it
 * cannot reach are reported and skipped; nothing is invented.
 */
import { writeFileSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const listFile = join(root, 'src', 'shared', 'nordle-words.ts')
const endpoint = 'https://www.nytimes.com/svc/wordle/v2'

const args = process.argv.slice(2)
const flag = (name) => {
  const at = args.indexOf(name)
  return at >= 0 ? args[at + 1] : undefined
}
const span = Number(flag('--days')) || 400
const start = flag('--from') ?? new Date(Date.now() - (span - 1) * 86_400_000).toISOString().slice(0, 10)

const days = []
for (let t = Date.parse(start + 'T12:00:00Z'); t <= Date.now(); t += 86_400_000) {
  days.push(new Date(t).toISOString().slice(0, 10))
}

const got = []
const missed = []
for (const day of days) {
  try {
    const response = await fetch(`${endpoint}/${day}.json`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    })
    const body = response.ok ? await response.json() : null
    const word = String(body?.solution ?? '').toLowerCase()
    if (/^[a-z]{5}$/.test(word) && body?.print_date === day) got.push({ day, word })
    else missed.push(day)
  } catch {
    missed.push(day)
  }
}

const source = readFileSync(listFile, 'utf8')
const parse = (name) => {
  const m = new RegExp(`export const ${name}: readonly string\\[\\] = \\[([\\s\\S]*?)\\]`).exec(source)
  if (!m) throw new Error(`no ${name} in ${listFile}`)
  // Single-quoted literals, as the file is written: read them as source, not JSON.
  return [...m[1].matchAll(/'([a-z]{5})'/g)].map((hit) => hit[1])
}

const answers = parse('ANSWERS')
const guesses = parse('GUESSES')
const known = new Set(answers)
const added = []
for (const { day, word } of got) {
  if (known.has(word)) continue
  known.add(word)
  answers.push(word)
  added.push(`${day}:${word}`)
}
const guessSet = new Set(guesses)
for (const word of answers) if (!guessSet.has(word)) guesses.push(word)
guesses.sort()

const header = `/**
 * Nordle's word lists.
 *
 * \`ANSWERS\` is Wordle's answer list in the order the source gave them: the
 * first entry is day one, and the fallback counts days from there, so its order
 * is the day arithmetic. \`GUESSES\` is everything the board will score: every
 * answer plus Wordle's allowed guesses, so a real five-letter word that is not
 * today's answer is still accepted instead of refused. Both are lower-case.
 *
 * Generated from Wordle's own day endpoint (\`/svc/wordle/v2/<day>.json\`) by
 * \`scripts/sync-wordle.ts\`. Do not re-sort \`ANSWERS\`.
 */
`
const body =
  `export const ANSWERS: readonly string[] = [${answers.map((w) => `'${w}'`).join(',')}]\n` +
  `export const GUESSES: readonly string[] = [${guesses.map((w) => `'${w}'`).join(',')}]\n`

writeFileSync(listFile, header + body)
console.log(`asked ${days.length} days, read ${got.length}, missed ${missed.length}`)
if (missed.length) console.log('missed:', missed.slice(0, 10).join(' '))
console.log(`ANSWERS ${answers.length} (+${added.length}), GUESSES ${guesses.length}`)
if (added.length) console.log('added:', added.slice(0, 10).join(' '))
