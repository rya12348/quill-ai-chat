/**
 * The games shelf.
 *
 * Every tile is a licensed game from Poki's catalogue: Poki works directly with
 * the studios that make the games, and for the big ones it is the official web
 * home — Retro Bowl's licensed browser version exists only there. Ink does not
 * host or reupload any of it.
 *
 * A tile loads through `/api/poki-play`, Ink's own route: it resolves the game's
 * document, serves it from this origin and rewrites the game's own asset URLs to
 * the same origin. A filtered network therefore sees one hostname for the whole
 * shelf, and the game's name stays out of it.
 *
 * A tile carries an opaque handle, like a site shortcut: `/games?s=<code>`. The
 * game's name never lands in Ink's URL, query string or history — the same
 * classroom-filter rule the shortcuts follow (see AGENTS.md).
 *
 * The line-up and its covers are generated: `scripts/games-shelf-slugs.txt`
 * lists the games, `scripts/build-games-shelf.ts` reads each game's real title,
 * category and cover from Poki and writes `games.generated.ts` plus the covers
 * in `public/game-covers/`.
 *
 * Poki cannot carry GTA 3, Plants vs Zombies and their kind, so those are
 * hand-listed in `games-extra.ts` from Math Index's library and appended here.
 *
 * The first tiles are chosen by hand (`FEATURED`), not by source: the games
 * people actually open Ink for — Retro Bowl, Subway Surfers, Smash Karts, GTA —
 * alternating between the Poki shelf and the classics, so the front row is not
 * six variations of one game. Everything after it is spread so sequels of the
 * same game are never stacked on top of each other.
 */
import { CLASSICS, type ClassicGame } from './games-extra'
import { GAMES, type ShelfGame } from './games.generated'
import { siteCode } from './sites'

/**
 * A tile's game. Poki entries carry only their slug; a classic (see
 * `games-extra.ts`) also carries the page it plays and its baked cover.
 */
export type CatalogGame = ShelfGame & {
  url?: string
  cover?: string
  keys?: ClassicGame['keys']
  consoleKeys?: ClassicGame['consoleKeys']
  isolated?: ClassicGame['isolated']
}

/** Order the filter row renders in; anything unknown sorts after these. */
export const GAME_CATEGORY_ORDER = [
  'Sports',
  'Action',
  'Racing',
  'Arcade',
  'Shooting',
  'Puzzle',
  'Simulation',
  'Adventure',
  'Horror',
  'Clicker',
]

const TINTS: Record<string, string> = {
  Sports: '#16A34A',
  Action: '#EC4899',
  Racing: '#F59E0B',
  Arcade: '#8B5CF6',
  Shooting: '#DC2626',
  Puzzle: '#64748B',
  Simulation: '#0EA5E9',
  Adventure: '#14B8A6',
  Horror: '#7C3AED',
  Clicker: '#F97316',
}

const FALLBACK = ['#6366F1', '#8B5CF6', '#0EA5E9', '#14B8A6', '#F59E0B', '#EC4899']

/** A tile tint for any category, including ones added to the shelf later. */
export function gameCategoryColor(category: string): string {
  if (TINTS[category]) return TINTS[category]
  let hash = 0
  for (let index = 0; index < category.length; index += 1) hash = (hash * 31 + category.charCodeAt(index)) >>> 0
  return FALLBACK[hash % FALLBACK.length]
}

/**
 * The front row, in order: what a teenager actually opens first, mixing Poki's
 * hits with the classics. One game per franchise here — its sequels wait
 * further down.
 *
 * The first four are `TOP_SLUGS` below: Retro Bowl and the three GTAs, the big
 * row at the top of the home page. They are the games people come looking for
 * by name, so they must not sit below the fold.
 */
const FEATURED = [
  'retro-bowl',
  'gta-3',
  'gta-san-andreas',
  'gta-vice-city',
  'gta-3',
  'subway-surfers',
  // Two games Ink players really open: the busiest tiles the top row does not
  // already hold, read from the shelf's own play counts.
  'chess-grandmaster',
  'soccer-league',
  'temple-run-2',
  'smash-karts',
  'minecraft',
  'basketball-stars',
  'plants-vs-zombies',
  'moto-x3m',
  'drift-boss',
  'stickman-hook',
  '1v1.lol',
  'crossy-road',
  'five-nights-at-freddys',
  'monkey-mart',
  'snow-rider-3d',
  'fruit-ninja',
  'cookie-clicker',
  'among-us',
  'sh3llsh0ck',
  'baldis-basics',
  'jetpack-joyride',
  'bloonstd-5',
  'level-devil',
  'fortride-open-world',
  'mr-bullet',
  'granny',
  'pokemon-emerald',
  'papas-freezeria',
  'madalin-stunt-cars-2',
  'hill-climb-cars',
  'clash-royale',
  'theft-city',
  'worldguessr',
  'backrooms',
  'brookhaven',
  'steal-a-brainrot',
  'grow-a-garden',
  'tetris',
  '8-ball-pool-billiard',
  'fire-and-water',
  'getting-over-it',
  'cluster-rush',
  'vex-8',
  'burrito-bison',
  'storm-the-house-2',
  'swords-and-sandals-2',
  'chess',
  'uno',
  'duck-life-4',
]

const normalizeTitle = (title: string) => title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** Letters and digits only, so `Papa's Taco Mia` and `Papa's Tacomia` compare equal. */
const compactTitle = (title: string) => normalizeTitle(title).replace(/ /g, '')

// A classic Poki already carries is the same game twice: drop it in favour of
// Poki's own copy, which runs through Ink's route rather than the host's ads.
const pokiTitles = new Set(GAMES.map((game) => compactTitle(game.title)))
const pokiSlugs = new Set(GAMES.map((game) => game.slug))
const classics = CLASSICS.filter((game) => !pokiTitles.has(compactTitle(game.title)) && !pokiSlugs.has(game.slug))

const EVERY_GAME: CatalogGame[] = [...classics, ...GAMES]
const BY_SLUG = new Map(EVERY_GAME.map((game) => [game.slug, game]))

/**
 * The four games that sit at full size under the sky on the home page.
 *
 * The Games grid starts below Butter, GeoWeb and the Apps row, more than a
 * screen down on a Chromebook, so a game a person came looking for by name
 * could not be seen without scrolling. These four get their own row at the top
 * of the page, and the grid leaves them out while it is shown, so no game
 * appears twice. `FEATURED` starts with the same four.
 */
export const TOP_SLUGS = ['retro-bowl', 'gta-3', 'gta-san-andreas', 'gta-vice-city']

export const TOP_GAMES: CatalogGame[] = TOP_SLUGS.map((slug) => BY_SLUG.get(slug)).filter(
  (game): game is CatalogGame => Boolean(game),
)

/** The game a slug names, if the shelf still carries it. */
export function gameBySlug(slug: string): CatalogGame | undefined {
  return BY_SLUG.get(slug)
}

const featured = FEATURED.map((slug) => BY_SLUG.get(slug)).filter((game): game is CatalogGame => Boolean(game))
const featuredSlugs = new Set(featured.map((game) => game.slug))

/**
 * Interleaves games that start with the same word, so the FNAF sequels, Papa's
 * kitchens and Moto X3M courses sit apart instead of in a block.
 */
const FRANCHISE_ALIASES: Record<string, string> = { fnaf: 'five', papas: 'papa', grand: 'gta' }

function franchise(title: string): string {
  const first = normalizeTitle(title).split(' ')[0]
  return FRANCHISE_ALIASES[first] ?? first
}

function spread(games: CatalogGame[]): CatalogGame[] {
  const queues = new Map<string, CatalogGame[]>()
  for (const game of games) {
    const key = franchise(game.title)
    const queue = queues.get(key)
    if (queue) queue.push(game)
    else queues.set(key, [game])
  }
  const lists = [...queues.values()]
  const out: CatalogGame[] = []
  // Each step takes the longest queue that is not the game just placed, so two
  // games of one franchise never land side by side — Papa's has fifteen.
  while (out.length < games.length) {
    const last = out.length ? franchise(out[out.length - 1].title) : ''
    let pick = lists.find((list) => list.length && franchise(list[0].title) !== last)
    for (const list of lists) {
      if (!list.length || franchise(list[0].title) === last) continue
      if (!pick || list.length > pick.length) pick = list
    }
    if (!pick) pick = lists.find((list) => list.length)
    if (!pick) break
    out.push(pick.shift() as CatalogGame)
  }
  return out
}

/** The shelf in render order: the front row, then everything else spread out. */
export const CATALOG: CatalogGame[] = [
  ...featured,
  ...spread(EVERY_GAME.filter((game) => !featuredSlugs.has(game.slug))),
]

/**
 * The address a tile plays: the game's own page, or its Poki slug.
 *
 * This is what a tile's handle hashes, and what Ink's proxy is asked for. It is
 * never opened directly.
 */
export function gameSourceUrl(game: CatalogGame): string {
  if (game.url) return game.url
  return `https://poki.com/en/g/${game.slug}`
}

/**
 * Where a game runs — Ink's games frame host.
 *
 * A Poki game loads through `/api/poki-play`, which serves the game document
 * and rewrites its assets to match. A classic (GTA 3, Duckcraft, the FNAF run)
 * is a real website, so the player opens a proxy session for it (`Arcade`) and
 * plays it from the same frame origin. Both paths are returned relative and the
 * player moves them onto that host (`contentOriginCandidates`), so a game never
 * runs on the app's own origin. A site's own host is a domain a classroom filter
 * blocks by name, so it is never used as a frame source.
 */
export function gameFrameUrl(game: CatalogGame): string {
  if (game.url) return game.url
  return `/api/poki-play?url=${encodeURIComponent(`https://poki.com/en/g/${game.slug}`)}`
}

/** A cover baked by `scripts/build-games-shelf.ts`, served from Ink. */
export function gameThumbUrl(game: CatalogGame): string {
  return game.cover ?? `/game-covers/${game.slug}.jpg`
}

/** The opaque handle a tile carries in its URL, and the key a play is counted under. */
export function gameCode(game: CatalogGame): string {
  return siteCode(gameSourceUrl(game))
}

const BY_CODE: Record<string, CatalogGame> = {}
for (const game of CATALOG) {
  BY_CODE[gameCode(game)] = game
}

/** The game a tile handle points at, if the shelf still carries it. */
export function gameFromCode(code: string): CatalogGame | undefined {
  return BY_CODE[code]
}

/** Where a tile goes: the shelf's own page, never the game's address. */
export function gamePath(game: CatalogGame): string {
  return `/games?s=${siteCode(gameSourceUrl(game))}`
}
