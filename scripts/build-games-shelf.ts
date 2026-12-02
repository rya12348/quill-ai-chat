/**
 * Build the games shelf.
 *
 * Reads `scripts/games-shelf-slugs.txt`, asks each game's own page for its real
 * title, its category and its cover, downloads the cover, and writes
 * `src/shared/games.generated.ts`. Run it after adding a game to the list:
 *
 *   npx tsx scripts/build-games-shelf.ts
 *
 * Nothing is invented here: a slug Poki does not answer for is reported as a
 * miss and left out of the generated file, so a typo cannot ship a dead tile.
 * Covers land in `public/game-covers/<slug>.jpg`; existing ones are skipped
 * unless `--force` is passed.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = new URL('../', import.meta.url)
const SLUG_FILE = fileURLToPath(new URL('scripts/games-shelf-slugs.txt', ROOT))
const OUT_TS = fileURLToPath(new URL('src/shared/games.generated.ts', ROOT))
const COVER_DIR = fileURLToPath(new URL('public/game-covers/', ROOT))
const FORCE = process.argv.includes('--force')
const CONCURRENCY = 6
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36'

/**
 * Poki's twenty page categories, folded into the shelf's nine filters. A game
 * keeps one category — the page's own breadcrumb — so nothing is guesswork.
 */
const CATEGORY: Record<string, string> = {
  sports: 'Sports',
  simulation: 'Simulation',
  skill: 'Arcade',
  platform: 'Arcade',
  arcade: 'Arcade',
  decoration: 'Arcade',
  shooting: 'Shooting',
  'battle royale': 'Shooting',
  puzzle: 'Puzzle',
  brain: 'Puzzle',
  board: 'Puzzle',
  card: 'Puzzle',
  educational: 'Puzzle',
  racing: 'Racing',
  driving: 'Racing',
  action: 'Action',
  strategy: 'Action',
  fighting: 'Action',
  adventure: 'Adventure',
  idle: 'Clicker',
}

type ShelfGame = { slug: string; title: string; category: string }

function tag(html: string, property: string): string | undefined {
  const escaped = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const forward = new RegExp(`<meta[^>]+property=["']${escaped}["'][^>]+content=["']([^"']+)["']`, 'i')
  const backward = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+property=["']${escaped}["']`, 'i')
  return forward.exec(html)?.[1] ?? backward.exec(html)?.[1]
}

/** `Papa&#x27;s Burgeria - Play Online for Free! | Poki` → `Papa's Burgeria`. */
function cleanTitle(raw: string): string {
  return raw
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s*[-|–]\s*Play (?:Online )?for Free!?.*$/i, '')
    .replace(/\s*\|\s*Poki\s*$/i, '')
    .replace(/\s*[-|–]\s*Poki\s*$/i, '')
    .trim()
}

/**
 * The page's own breadcrumb names the game's one real category: Games › Racing
 * Games. Nothing else in the page is a safe substitute, so an unreadable
 * breadcrumb falls back to `Arcade` rather than to a guessed nav link.
 */
function categoryOf(html: string): string {
  const name = /"position":2,"item":\{[^}]*?"name":"([^"]+)"/.exec(html)?.[1]
  const key = name?.replace(/\s*games?$/i, '').trim().toLowerCase()
  if (!key) return 'Arcade'
  return CATEGORY[key] ?? 'Arcade'
}

/** Ask the image CDN for a tile-sized JPEG instead of the 1200x1200 social art. */
function tileSized(url: string): string {
  return url.replace(
    /^(https:\/\/img\.poki-cdn\.com\/cdn-cgi\/image\/)[^/]+\//,
    '$1width=512,height=384,fit=cover,q=72,f=jpeg/',
  )
}

async function cover(slug: string, ogImage: string | undefined): Promise<boolean> {
  const file = `${COVER_DIR}${slug}.jpg`
  if (!FORCE && existsSync(file)) return true
  if (!ogImage) return false
  const response = await fetch(tileSized(ogImage), {
    headers: { 'user-agent': USER_AGENT, referer: 'https://poki.com/' },
  })
  if (!response.ok) return false
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (bytes.byteLength < 2000) return false
  await writeFile(file, bytes)
  return true
}

async function build(slug: string): Promise<ShelfGame | undefined> {
  try {
    const response = await fetch(`https://poki.com/en/g/${slug}`, {
      headers: { 'user-agent': USER_AGENT, accept: 'text/html' },
    })
    if (!response.ok) throw new Error(`page ${response.status}`)
    const html = await response.text()
    const title = tag(html, 'og:title')
    if (!title) throw new Error('no og:title')
    const hasCover = await cover(slug, tag(html, 'og:image'))
    if (!hasCover) throw new Error('no cover')
    return { slug, title: cleanTitle(title), category: categoryOf(html) }
  } catch (error) {
    console.log(`miss ${slug}  ${error instanceof Error ? error.message : String(error)}`)
    return undefined
  }
}

const raw = await readFile(SLUG_FILE, 'utf8')
const slugs = raw
  .split(/\r?\n/)
  .map((line) => line.replace(/#.*$/, '').trim())
  .filter(Boolean)

const unique = [...new Set(slugs)]
const byHand = new Map<string, ShelfGame>()

for (let index = 0; index < unique.length; index += CONCURRENCY) {
  const batch = unique.slice(index, index + CONCURRENCY)
  const built = await Promise.all(batch.map((slug) => build(slug)))
  built.forEach((game, offset) => {
    if (game) byHand.set(batch[offset], game)
  })
  console.log(`${Math.min(index + CONCURRENCY, unique.length)}/${unique.length}`)
}

const games = unique.map((slug) => byHand.get(slug)).filter((game): game is ShelfGame => Boolean(game))
const missing = unique.filter((slug) => !byHand.has(slug))

await mkdir(COVER_DIR, { recursive: true })

const body = games
  .map(
    (game) =>
      `  { slug: ${JSON.stringify(game.slug)}, title: ${JSON.stringify(game.title)}, category: ${JSON.stringify(game.category)} },`,
  )
  .join('\n')

await writeFile(
  OUT_TS,
  `// Generated by scripts/build-games-shelf.ts from scripts/games-shelf-slugs.txt.
// Do not edit by hand: change the slug list and rerun the builder.

export type ShelfGame = {
  /** Poki's slug, from \`poki.com/en/g/<slug>\`. */
  slug: string
  title: string
  category: string
}

export const GAMES: ShelfGame[] = [
${body}
]
`,
)

console.log(`\n${games.length} games written to src/shared/games.generated.ts`)
if (missing.length) console.log(`missing (${missing.length}): ${missing.join(', ')}`)
