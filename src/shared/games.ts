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
 */
import { GAMES, type ShelfGame } from './games.generated'
import { siteCode } from './sites'

export type CatalogGame = ShelfGame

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

export const CATALOG: CatalogGame[] = GAMES

/**
 * Where a game runs: Ink's own route, which serves the game document from this
 * origin. The game's address is in the query string of a request the browser
 * makes to Ink — never in the page's own URL or history.
 */
export function gameFrameUrl(game: CatalogGame): string {
  return `/api/poki-play?url=${encodeURIComponent(`https://poki.com/en/g/${game.slug}`)}`
}

/** A cover baked by `scripts/build-games-shelf.ts`, served from Ink. */
export function gameThumbUrl(game: CatalogGame): string {
  return `/game-covers/${game.slug}.jpg`
}

const BY_CODE: Record<string, CatalogGame> = {}
for (const game of CATALOG) {
  BY_CODE[siteCode(gameFrameUrl(game))] = game
}

/** The game a tile handle points at, if the shelf still carries it. */
export function gameFromCode(code: string): CatalogGame | undefined {
  return BY_CODE[code]
}

/** Where a tile goes: the shelf's own page, never the game's address. */
export function gamePath(game: CatalogGame): string {
  return `/games?s=${siteCode(gameFrameUrl(game))}`
}
