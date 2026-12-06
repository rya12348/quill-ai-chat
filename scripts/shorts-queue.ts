/**
 * The daily Shorts queue.
 *
 * Twelve vertical clips and their captions, written into `shorts/<date>/`, ready
 * to drop into YouTube Studio's uploader — which schedules them so they publish
 * through the day. Nothing here posts anything: an upload through the YouTube
 * Data API costs 1,600 of the 10,000 daily quota units (six videos, then the
 * project is locked out until midnight), and an unaudited project's uploads are
 * forced private. Twelve taps in Studio is faster than a month of waiting for a
 * quota increase, and it cannot get the channel struck for automation.
 *
 * The clip is the hook Maddox used, because it is the one that converts bored
 * students: "how to play <game> on a school Chromebook". A blurred copy of the
 * game's own cover is the backdrop, the cover sits in the middle, the hook is
 * the text, and the address is the last thing on screen.
 *
 * Rotation comes from `shorts/.state.json`: every run takes the games used
 * least recently, so twelve clips a day walk the whole shelf instead of looping
 * Retro Bowl.
 *
 *   npx tsx scripts/shorts-queue.ts            # 12 clips for today
 *   npx tsx scripts/shorts-queue.ts --count 3  # a quick test
 */
import { execFile } from 'node:child_process'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

import { CATALOG, gameThumbUrl, type CatalogGame } from '../src/shared/games'

const run = promisify(execFile)
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const STATE = join(ROOT, 'shorts', '.state.json')
// drawtext reads the colon in `C:` as the end of the option, and escaping it in
// a filtergraph does not survive every build. The fonts are therefore copied
// next to the queue once and referenced by a relative path, which has no colon
// to argue with.
const FONT_DIR = 'shorts/.fonts'
const FONT = `${FONT_DIR}/ariblk.ttf`
const FONT_BOLD = `${FONT_DIR}/arialbd.ttf`
/**
 * The addresses a clip can carry, rotated one per clip.
 *
 * `/l` is not the shelf: that page is plain white links, so a viewer who types
 * it lands somewhere a school filter has no reason to recognise. The other seven
 * are the site's own spare hostnames, which exist because one domain is blocked
 * where another answers — a district that filters `www` rarely filters `arc`.
 *
 * Twelve clips a day therefore advertise eight addresses instead of one, so a
 * single block takes out an eighth of the queue instead of all of it, and the
 * clips themselves become the test of which hostname survives which school.
 */
const SITES: { label: string; url: string }[] = [
  { label: 'inkbrowser.dpdns.org/l', url: 'https://www.inkbrowser.dpdns.org/l/' },
  { label: 'play.inkbrowser.dpdns.org', url: 'https://play.inkbrowser.dpdns.org/' },
  { label: 'games.inkbrowser.dpdns.org', url: 'https://games.inkbrowser.dpdns.org/' },
  { label: 'arc.inkbrowser.dpdns.org', url: 'https://arc.inkbrowser.dpdns.org/' },
  { label: 'hub.inkbrowser.dpdns.org', url: 'https://hub.inkbrowser.dpdns.org/' },
  { label: 'go.inkbrowser.dpdns.org', url: 'https://go.inkbrowser.dpdns.org/' },
  { label: 'open.inkbrowser.dpdns.org', url: 'https://open.inkbrowser.dpdns.org/' },
  { label: 'app.inkbrowser.dpdns.org', url: 'https://app.inkbrowser.dpdns.org/' },
]

/**
 * The line above the game's name.
 *
 * "How to play" says what the clip is. The other three are the reasons a student
 * stops scrolling at all, and they are rotated rather than repeated: a channel
 * posting twelve of these a day cannot show the same sentence twelve times.
 */
const HOOKS = ['HOW TO PLAY', 'SAVE THIS FIRST', 'NOT BLOCKED', 'WORKS AT SCHOOL']

const args = process.argv.slice(2)
const flag = (name: string, fallback: string): string => {
  const index = args.indexOf(`--${name}`)
  return index > -1 && args[index + 1] ? args[index + 1] : fallback
}
const COUNT = Math.max(1, Math.min(30, Number(flag('count', '12')) || 12))
const DATE = flag('date', new Date().toISOString().slice(0, 10))

/** Same name cleanup the crawlable pages use, so a clip says "Geometry Dash". */
function displayTitle(title: string): string {
  const pitched = title.match(/^play\s+(.+?)\s+(?:inspired\s+)?games?\s+(?:for\s+free\s+)?on\s+poki\s*$/i)
  if (pitched?.[1]) return pitched[1].trim()
  const cleaned = title
    .replace(/\s*[|–-]\s*play .*?on poki.*$/i, '')
    .replace(/\s*[|–-]\s*poki.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.length >= 2 ? cleaned : title
}

/**
 * drawtext reads `:`, `'`, `\`, `%` and `,` as syntax. A game called Papa's
 * Freezeria would break the filter graph without this, so the text is escaped
 * once, here, and never again.
 */
const ffText = (value: string): string =>
  value
    .replace(/\\/g, '\\\\')
    // An apostrophe is drawn as the typographic one. Escaping it (`\'`) inside a
    // quoted `text='…'` unbalanced the quoting and swallowed the rest of the
    // filter graph, which is why Papa's Freezeria, Baldi's Basics and Freddy's
    // failed while every other clip rendered; U+2019 needs no escaping at all.
    .replace(/'/g, '\u2019')
    .replace(/:/g, '\\:')
    .replace(/,/g, '\\,')

/**
 * One centred line. `expansion=none` keeps the text literal, so a title with a
 * percent sign (100% Golf) is drawn as typed instead of being read as a
 * drawtext expression.
 */
const line = (font: string, text: string, size: number, colour: string, y: string, extra = ''): string =>
  `drawtext=fontfile=${font}:text='${ffText(text)}':expansion=none:fontsize=${size}:fontcolor=${colour}:x=(w-text_w)/2:y=${y}${extra}`

/** Big text is one or two short lines; drawtext does not wrap on its own. */
function wrap(text: string, perLine: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    if (!line) line = word
    else if (`${line} ${word}`.length <= perLine) line = `${line} ${word}`
    else {
      lines.push(line)
      line = word
    }
  }
  if (line) lines.push(line)
  return lines
}

type State = { used: Record<string, string> }

async function loadState(): Promise<State> {
  try {
    return JSON.parse(await readFile(STATE, 'utf8')) as State
  } catch {
    return { used: {} }
  }
}

/**
 * Least recently used first, so the shelf rotates instead of repeating, and
 * shelf order among the unused: the first queue of the day leads with Retro
 * Bowl and Subway Surfers, not whatever sorts first in the alphabet.
 */
function pick(state: State, count: number): CatalogGame[] {
  const order = new Map(CATALOG.map((game, index) => [game.slug, index]))
  const ranked = [...CATALOG].sort((a, b) => {
    const left = state.used[a.slug] ?? ''
    const right = state.used[b.slug] ?? ''
    if (left !== right) return left < right ? -1 : 1
    return (order.get(a.slug) ?? 0) - (order.get(b.slug) ?? 0)
  })
  return ranked.slice(0, count)
}

/**
 * One frame, laid out top to bottom: hook, game, pitch, address.
 *
 * The cover sits in its own band between the hook and the address rather than
 * in the middle of the frame: centred, its own artwork ran straight through the
 * text. The bottom 240px stay empty because Shorts puts its own controls there.
 */
function filterGraph(game: CatalogGame, name: string, site: string, hook: string): string {
  const big = wrap(name, 16).map((text) => text.toUpperCase())
  const titleY = big.length > 1 ? 232 : 268
  const textFilters = [
    line(FONT_BOLD, hook, 50, 'white@0.92', '150'),
    line(FONT, big[0], 96, 'white', String(titleY), ':borderw=6:bordercolor=black@0.55'),
    ...(big[1] ? [line(FONT, big[1], 96, 'white', String(titleY + 108), ':borderw=6:bordercolor=black@0.55')] : []),
    line(FONT_BOLD, 'ON A SCHOOL CHROMEBOOK', 44, '#FFD84D', String(titleY + (big.length > 1 ? 220 : 130))),
    line(FONT_BOLD, site, 56, 'white', '1570', ':borderw=5:bordercolor=black@0.6'),
    line(FONT_BOLD, 'no download · nothing to install', 38, 'white@0.85', '1644'),
  ]
  return [
    // A blurred, darkened copy of the cover fills the frame so nothing is a
    // black bar; the cover itself is whole and unblurred in its own band.
    '[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=22:2,eq=brightness=-0.3:saturation=1.25[bg]',
    '[0:v]scale=720:720:force_original_aspect_ratio=decrease[card]',
    '[bg][card]overlay=(W-w)/2:560[base]',
    `[base]${textFilters.join(',')}[v]`,
  ].join(';')
}

async function caption(game: CatalogGame, name: string, site: { label: string; url: string }): Promise<string> {
  const tags = ['#shorts', '#unblockedgames', '#chromebook', '#schoollife', '#gaming']
  return [
    `title: ${name} on a school Chromebook #shorts`,
    '',
    `Every game as plain links: ${site.url}`,
    `If ${site.label} is blocked, the other addresses on the site still work.`,
    `${name} directly: https://www.inkbrowser.dpdns.org/play/${game.slug}/`,
    '',
    `No download, no install — it plays in your browser tab.`,
    '',
    `${CATALOG.length} games in one tab, next to a browser and your school tools.`,
    '',
    tags.join(' '),
    '',
    '#shorts',
  ].join('\n')
}

/** One clip. ffmpeg reads its filter graph from a file, so nothing is re-escaped by a shell. */
async function clip(game: CatalogGame, index: number, directory: string): Promise<string> {
  const name = displayTitle(game.title)
  // The covers live in `public/` (tracked) and are copied into `dist/client/` by
  // a build. Taking whichever exists means a runner needs no build at all.
  const relative = gameThumbUrl(game).replace(/^\//, '')
  const cover = [join(ROOT, 'dist', 'client', relative), join(ROOT, 'public', relative)].find((path) => existsSync(path))
  if (!cover) throw new Error(`no cover for ${game.slug}: ${relative}`)
  // One address and one hook per clip, stepped by the clip's own number so the
  // same queue always renders the same way and a re-run never reshuffles.
  const site = SITES[index % SITES.length]
  const hook = HOOKS[index % HOOKS.length]
  const out = join(directory, `${String(index).padStart(2, '0')}-${game.slug}.mp4`)
  // The graph goes in as one argument: `execFile` runs no shell, so ffmpeg's
  // own escaping rules are the only ones that apply.
  await run(
    'ffmpeg',
    [
      '-y',
      '-loop', '1', '-i', cover,
      '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
      '-t', '7',
      '-filter_complex', filterGraph(game, name, site.label, hook),
      '-map', '[v]', '-map', '1:a',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-r', '30',
      '-c:a', 'aac', '-b:a', '96k', '-shortest',
      '-movflags', '+faststart',
      out,
    ],
    { maxBuffer: 1024 * 1024 * 32 },
  )
  await writeFile(out.replace(/\.mp4$/, '.txt'), await caption(game, name, site))
  return out
}

/**
 * The two fonts the clip uses, copied next to the queue once.
 *
 * Windows has Arial Black and Bold; the Linux runner that makes the daily clips
 * does not, so DejaVu or Liberation Bold stands in there and an env var can
 * point at any other pair. A missing font is a hard error rather than a clip
 * drawn in ffmpeg's default face.
 */
async function ensureFonts(): Promise<void> {
  await mkdir(join(ROOT, FONT_DIR), { recursive: true })
  const fallbacks = [
    '',
    'C:/Windows/Fonts/ariblk.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  ]
  for (const [name, chosen] of [
    ['ariblk.ttf', process.env.SHORTS_FONT ?? ''],
    ['arialbd.ttf', process.env.SHORTS_FONT_BOLD ?? ''],
  ] as const) {
    const target = join(ROOT, FONT_DIR, name)
    if (existsSync(target)) continue
    const source = [chosen, ...fallbacks].find((candidate) => candidate && existsSync(candidate))
    if (!source) throw new Error(`no font for ${name}: set SHORTS_FONT / SHORTS_FONT_BOLD`)
    await copyFile(source, target)
  }
}

await ensureFonts()
const state = await loadState()
const directory = join(ROOT, 'shorts', DATE)
await mkdir(directory, { recursive: true })
const games = pick(state, COUNT)
console.log(`shorts: ${games.length} clips for ${DATE} -> ${directory}`)

const written: { file: string; game: CatalogGame }[] = []
for (const [index, game] of games.entries()) {
  try {
    written.push({ file: await clip(game, index + 1, directory), game })
    state.used[game.slug] = new Date().toISOString()
    console.log(`  ${index + 1}/${games.length} ${game.slug}`)
  } catch (error) {
    const stderr = String((error as { stderr?: unknown }).stderr ?? '').trim().split('\n').slice(-4).join(' / ')
    const message = error instanceof Error ? error.message.split('\n')[0] : String(error)
    console.error(`  ${index + 1}/${games.length} ${game.slug} FAILED: ${message} :: ${stderr.slice(0, 300)}`)
  }
}

await writeFile(STATE, JSON.stringify(state, null, 2))
await writeFile(
  join(directory, 'upload.csv'),
  [
    'file,title',
    ...written.map(({ file, game }) => `${basename(file)},"${displayTitle(game.title)} on a school Chromebook #shorts"`),
  ].join('\n'),
)
console.log(`done: ${written.length}/${games.length} clips, captions and upload.csv in ${directory}`)
