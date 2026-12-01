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
 */
import { CLASSICS } from './games-extra'
import { GAMES, type ShelfGame } from './games.generated'
import { siteCode } from './sites'

/**
 * A tile's game. Poki entries carry only their slug; a classic (see
 * `games-extra.ts`) also carries the page it plays and its baked cover.
 */
export type CatalogGame = ShelfGame & { url?: string; cover?: string }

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
 * The shelf, in the order it renders: the famous classics first (GTA, Minecraft,
 * Plants vs Zombies, the FNAF run, Papa's, the Flash-era hits), then Poki's own
 * catalogue, which is already ordered by popularity.
 */
export const CATALOG: CatalogGame[] = [...CLASSICS, ...GAMES]

/**
 * Where a game runs. A Poki game loads through Ink's own route, which serves the
 * game document from this origin: its address is in the query string of a
 * request the browser makes to Ink, never in the page's own URL or history. A
 * classic (GTA 3, Plants vs Zombies and the rest) loads on the host that made
 * it, since Ink cannot serve a game it does not host; the page's URL is still
 * only the shelf's opaque handle.
 */
export function gameFrameUrl(game: CatalogGame): string {
  // A classic plays on the host that made it (Math Index's port list); the Poki
  // shelf runs through Ink's own route.
  if (game.url) return game.url
  return `/api/poki-play?url=${encodeURIComponent(`https://poki.com/en/g/${game.slug}`)}`
}

/** A cover baked by `scripts/build-games-shelf.ts`, served from Ink. */
export function gameThumbUrl(game: CatalogGame): string {
  return game.cover ?? `/game-covers/${game.slug}.jpg`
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
