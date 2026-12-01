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
 * Covers are baked into `public/game-covers/` by `scripts/fetch-poki-covers.ts`,
 * so a tile is one request to Ink and nothing to Poki's image host.
 */
import { siteCode } from './sites'

export type CatalogGame = {
  /** Poki's slug, from `poki.com/en/g/<slug>`. */
  slug: string
  title: string
  category: string
}

/** Order the filter row renders in; anything unknown sorts after these. */
export const GAME_CATEGORY_ORDER = [
  'Sports',
  'Action',
  'Racing',
  'Arcade',
  'Shooting',
  'Puzzle',
  'Adventure',
  '2 Player',
  '.IO',
]

const TINTS: Record<string, string> = {
  Sports: '#16A34A',
  Action: '#EC4899',
  Racing: '#F59E0B',
  Arcade: '#8B5CF6',
  Shooting: '#DC2626',
  Puzzle: '#64748B',
  Adventure: '#14B8A6',
  '2 Player': '#0D9488',
  '.IO': '#7C3AED',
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
 * The shelf, roughly in the order people look for these.
 *
 * Only games whose studio publishes them on Poki: no reuploads, no look-alike
 * clones of something a studio sells itself.
 */
export const CATALOG: CatalogGame[] = [
  { slug: 'retro-bowl', title: 'Retro Bowl', category: 'Sports' },
  { slug: 'subway-surfers', title: 'Subway Surfers', category: 'Action' },
  { slug: 'temple-run-2', title: 'Temple Run 2', category: 'Action' },
  { slug: 'moto-x3m', title: 'Moto X3M', category: 'Racing' },
  { slug: 'basketball-stars', title: 'Basketball Stars', category: 'Sports' },
  { slug: 'drift-boss', title: 'Drift Boss', category: 'Racing' },
  { slug: 'monkey-mart', title: 'Monkey Mart', category: 'Adventure' },
  { slug: 'smash-karts', title: 'Smash Karts', category: 'Racing' },
  { slug: 'stickman-hook', title: 'Stickman Hook', category: 'Arcade' },
  { slug: 'happy-wheels', title: 'Happy Wheels', category: 'Action' },
  { slug: 'crossy-road', title: 'Crossy Road', category: 'Arcade' },
  { slug: 'run-3', title: 'Run 3', category: 'Action' },

  { slug: 'retro-bowl-college', title: 'Retro Bowl College', category: 'Sports' },
  { slug: 'basketball-legends-2020', title: 'Basketball Legends 2020', category: 'Sports' },
  { slug: 'blumgi-soccer', title: 'Blumgi Soccer', category: 'Sports' },
  { slug: 'penalty-shooters-2', title: 'Penalty Shooters 2', category: 'Sports' },
  { slug: '9-ball-pool', title: '9 Ball Pool', category: 'Sports' },

  { slug: 'temple-run', title: 'Temple Run', category: 'Action' },
  { slug: 'tunnel-rush', title: 'Tunnel Rush', category: 'Action' },
  { slug: 'mr-bullet', title: 'Mr Bullet', category: 'Shooting' },
  { slug: 'tank-vs-zombies', title: 'Tank vs Zombies', category: 'Action' },
  { slug: 'claw-defense', title: 'Claw Defense', category: 'Action' },
  { slug: 'castle-defender-saga', title: 'Castle Defender Saga', category: 'Action' },
  { slug: 'blast-buddies', title: 'Blast Buddies', category: 'Action' },

  { slug: 'moto-x3m-4-winter', title: 'Moto X3M 4 Winter', category: 'Racing' },
  { slug: 'moto-x3m-5-pool-party', title: 'Moto X3M 5 Pool Party', category: 'Racing' },
  { slug: 'drift-hunters', title: 'Drift Hunters', category: 'Racing' },
  { slug: 'drive-mad', title: 'Drive Mad', category: 'Racing' },

  { slug: 'geometry-dash', title: 'Geometry Dash', category: 'Arcade' },
  { slug: 'level-devil', title: 'Level Devil', category: 'Arcade' },
  { slug: 'blumgi-dragon', title: 'Blumgi Dragon', category: 'Arcade' },
  { slug: 'bad-ice-cream', title: 'Bad Ice-Cream', category: 'Arcade' },
  { slug: 'tiny-fishing', title: 'Tiny Fishing', category: 'Arcade' },
  { slug: 'duck-life-battle', title: 'Duck Life Battle', category: 'Arcade' },

  { slug: '2048', title: '2048', category: 'Puzzle' },
  { slug: 'tetra-blocks', title: 'Tetra Blocks', category: 'Puzzle' },
  { slug: 'doodle-god', title: 'Doodle God', category: 'Puzzle' },
  { slug: 'classic-mahjong', title: 'Classic Mahjong', category: 'Puzzle' },
  { slug: 'klondike-solitaire-2', title: 'Klondike Solitaire 2', category: 'Puzzle' },
  { slug: 'freecell-solitaire', title: 'FreeCell Solitaire', category: 'Puzzle' },
  { slug: 'subway-surfers-blast', title: 'Subway Surfers Blast', category: 'Puzzle' },

  { slug: 'rooftop-snipers', title: 'Rooftop Snipers', category: '2 Player' },
  { slug: 'chess-multiplayer', title: 'Chess Multiplayer', category: '2 Player' },

  { slug: 'fish-to-survive', title: 'Fish to Survive', category: '.IO' },
]

/**
 * Where a game runs: Ink's own route, which serves the game document from this
 * origin. The game's address is in the query string of a request the browser
 * makes to Ink — never in the page's own URL or history.
 */
export function gameFrameUrl(game: CatalogGame): string {
  return `/api/poki-play?url=${encodeURIComponent(`https://poki.com/en/g/${game.slug}`)}`
}

/** A cover baked by `scripts/fetch-poki-covers.ts`, served from Ink. */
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
