/**
 * The games shelf.
 *
 * Every tile is a game from GameMonetize's catalogue, served from their own
 * origin (`html5.gamemonetize.co`) instead of through Ink's rewriting proxy.
 * That is deliberate: their ad wrapper is what pays the publisher, and the
 * proxy rewrites exactly that wrapper away. A proxied Poki page earns nothing;
 * an embedded catalogue game earns the publisher's share.
 *
 * A tile carries an opaque handle, like a site shortcut: `/games?s=<code>`. The
 * game's name therefore never lands in Ink's URL, query string or history — the
 * same classroom-filter rule the shortcuts follow (see AGENTS.md).
 *
 * When the publisher account exists, its id belongs in `gameFrameUrl` only: one
 * place, every tile.
 */
import { siteCode } from './sites'

export type GameCategory =
  | '3D'
  | 'Racing'
  | 'Shooting'
  | 'Sports'
  | 'Action'
  | 'Arcade'
  | 'Adventure'
  | 'Puzzle'

export type CatalogGame = {
  /** GameMonetize's per-game key, taken from the publisher feed. */
  key: string
  title: string
  category: GameCategory
}

/** The order the filter row renders in. */
export const GAME_CATEGORIES: GameCategory[] = [
  '3D',
  'Racing',
  'Shooting',
  'Sports',
  'Action',
  'Arcade',
  'Adventure',
  'Puzzle',
]

/** Tile tint, so a row is readable before the thumbnail paints. */
export const GAME_COLORS: Record<GameCategory, string> = {
  '3D': '#6366F1',
  Racing: '#F59E0B',
  Shooting: '#DC2626',
  Sports: '#16A34A',
  Action: '#EC4899',
  Arcade: '#8B5CF6',
  Adventure: '#14B8A6',
  Puzzle: '#64748B',
}

/**
 * The games the shelf opens with.
 *
 * Picked for what this audience actually plays — 3D, drift, shooters, karts,
 * football, parkour — not for catalogue completeness. Adding one is a single
 * line; the embed and thumbnail URLs are derived from the key.
 */
export const CATALOG: CatalogGame[] = [
  { key: 'lfjsfy3zn9kcmr5ldz99kpvwokixdtir', title: 'ParkVanta 3D', category: '3D' },
  { key: '1a6vy9mevmusbmab6m6hox8ccq14i2zj', title: 'Drift City Car Driving', category: '3D' },
  { key: 'arlwoxmsfox6vgxxcsj38gf1y9v17avh', title: 'Moto Rush: Stadium Sprint', category: '3D' },
  { key: '2fxjbiapt9fveb2ccj5yg6st50h16fhu', title: 'Crust Courier: Pizza Bike Rush', category: '3D' },

  { key: 'rb29hurbiv0j9piozr3jt2ixzwvqdid3', title: 'Drift Avenue', category: 'Racing' },
  { key: 'yzaomh6alm1t2d53al2gywf8wv1ar9z3', title: 'Throttle Kings: Dirt Bike', category: 'Racing' },
  { key: 'mh3m76ny9x2us9zflygjy2s5tdmv4ban', title: 'Apex Drift', category: 'Racing' },
  { key: '63fx5vwpiz1foeg3kh760tajtrwwg33h', title: 'Drift Rush: Stunt Park', category: 'Racing' },
  { key: 's42xod14spnm2oumqywed3qbp8ut9uh2', title: 'Scamper Karts', category: 'Racing' },
  { key: '8ztwujcxmlnukpqektsn1b0npu4rzd53', title: 'Kart Volcano', category: 'Racing' },
  { key: 'wh32i5929ps1i13v1a4ca4w8jonh9r8o', title: 'GOKART RUSH', category: 'Racing' },
  { key: 'osm7ce5njwn43zxsfdfx0y4eluu9cke9', title: 'Tidal Kart', category: 'Racing' },
  { key: '7m7z4lgsu1psmos6cki8fkuqrqq18ivt', title: 'Animals Kart', category: 'Racing' },
  { key: '5lvm7dgodoay2myw73rbj3bb882qn9pr', title: 'Animals Go Kart 2', category: 'Racing' },
  { key: 'wfg984rqwv16b54qs2g9xheif6lfm1by', title: 'Blockcraft Racing Championship', category: 'Racing' },
  { key: 'sx06abbrorgpu2z895okdbipj3ycng3l', title: 'Drone Simulator: FPV Racing', category: 'Racing' },
  { key: 'v1ljm87i05oypn7ce9kcmuuv67xly1lf', title: 'Oil Tanker Truck Simulator', category: 'Racing' },

  { key: 'gih1dwd2w1lv1jdui1rehq7flm1y89rk', title: 'Blockcraft Shooter 2027', category: 'Shooting' },
  { key: 'kv65vdysgxx9n00pdvhjh8vmg888knc9', title: 'IRON TANK 3D', category: 'Shooting' },
  { key: 'k7cxts5ki47hbl8j1x446lqm1lspq3ox', title: 'Zombie Charge', category: 'Shooting' },
  { key: '794f8br6oo2sm1mlpa0o2ovvwhrq3xhg', title: 'Zombie Surge', category: 'Shooting' },
  { key: 'z0rtwh2scjubgdg80bnt2slalw03yv94', title: 'Zombie Survival: Blackout', category: 'Shooting' },
  { key: 'ofusrk8bwra359c2k6ny7nm3po7db31f', title: 'Survive Zombie Arena', category: 'Shooting' },
  { key: 'jqs19adxo4kbzos81gt23e7umwlqkue3', title: 'Cover Shooting Gun Game', category: 'Shooting' },
  { key: 'moxw2jkhxb8fdjpmn116c3kqeaaqpj60', title: 'Undead Walking 2', category: 'Shooting' },

  { key: 'ztwofppnprm53yk5ie6ko94i7cr3x0oz', title: 'Football World 27', category: 'Sports' },
  { key: 'rgwfi8aiuc7invkxp9u9fi5olxzc26oc', title: 'Football Wars', category: 'Sports' },
  { key: 'pf61tnepx5o62gtigh6mkc30jops6j2w', title: 'Soccer Masters Euro 2027', category: 'Sports' },
  { key: 'ydb5z2mbz7bd4hfks1vdjrqp0vg91a9a', title: 'Mini Soccer 3D', category: 'Sports' },
  { key: 'isr8dxg1f3ex7gd4xpiwi47uadspdtia', title: 'Goal Guard', category: 'Sports' },
  { key: 'grr0z08q5tljndw6zhl633oh71lz78c9', title: 'Blocky Hoops', category: 'Sports' },
  { key: 'd5v567i3xufnqrv640acsew6cn94jfd3', title: 'Moto Rush Highway Rider', category: 'Sports' },
  { key: 'z6uq3e7rtzowxkazcnmdvlrkwmt5jwc6', title: 'MOTOCROSS RUSH', category: 'Sports' },
  { key: 'xj99vgtryj27sa37l22ksklmzf1433zw', title: 'Downhill Bike Stunt Race', category: 'Sports' },
  { key: 'agxoqpvqfxyoh4d9i212w4z6z1tp4fzk', title: 'Nitro Moto Stunt 3D', category: 'Sports' },

  { key: 'imnoige3vyg79yslpzh8qhgayys9bh3y', title: 'Teleport Blade: Ninja Strike', category: 'Action' },
  { key: 'b07a7bks5citxd80lguoh6yw5027zmnw', title: 'Ninja Assassin: Revenge', category: 'Action' },
  { key: '9ccgxqr73hhxwm0zyp1jamqegaz7vmvj', title: 'Forest Brawl', category: 'Action' },
  { key: 'kpr75eybrlmpro56s5qkcfea46y1j53h', title: 'Toon Hero: Superhero Game', category: 'Action' },
  { key: '7jz2zxyep8e4glx7hhvqrc84gpbnwjuo', title: 'Zombie Mission: Old Factory', category: 'Action' },

  { key: 'ycjav2wwbxdd1zu7oo6x73tmlrzgyt3q', title: 'Obby: Steal a Pumpkin', category: 'Arcade' },
  { key: 'z8mgk1c3ojp5dpixz17xw58nccxopl6l', title: 'Prototype: Cityfall', category: 'Arcade' },
  { key: '4l5r2499eb04liso1rubi9z2nk5rfm09', title: 'Crazy Geometry Dash', category: 'Arcade' },
  { key: '2r9jybu617rh8a3tifgnmde0a1v5xwcd', title: 'Dig To Earths Core', category: 'Arcade' },

  { key: 'e5o4aoheprqyrau56nvb2foj94jp2gim', title: 'Roblox Hero City Adventure', category: 'Adventure' },
  { key: 'yn02wfdvcqoncpqu5pm7izp55tnmmi3l', title: 'Hush Maze: Horror Escape', category: 'Adventure' },

  { key: 'svmghxp4tidypehs7f4ffp8hqltowvwk', title: 'NumMerge 2048 Puzzle', category: 'Puzzle' },
  { key: 'jbf32ft76d8gl85pk2rehocu2etqmqk0', title: 'Jelly Fruit', category: 'Puzzle' },
  { key: 'lmmbqms518p3ae17vly64yru59o6bn7y', title: 'Chip Off', category: 'Puzzle' },
  { key: 'v2wz5xn46dzkd4c318r05imesjrj0ysu', title: 'Build It Up', category: 'Puzzle' },
  { key: 'tnxype88yyj50unkp6lgjw3cxlog1wl7', title: 'Paws Gears', category: 'Puzzle' },
]

/**
 * The frame a game runs in.
 *
 * The publisher id goes here once the account exists, e.g. `?pub=<id>`. Keeping
 * it in one function means every tile is attributed without touching a row.
 */
export function gameFrameUrl(key: string): string {
  return `https://html5.gamemonetize.co/${key}/`
}

/** The catalogue's 512x384 cover for a game. */
export function gameThumbUrl(key: string): string {
  return `https://img.gamemonetize.com/${key}/512x384.jpg`
}

const BY_CODE: Record<string, CatalogGame> = {}
for (const game of CATALOG) {
  BY_CODE[siteCode(gameFrameUrl(game.key))] = game
}

/** The game a tile handle points at, if the shelf still carries it. */
export function gameFromCode(code: string): CatalogGame | undefined {
  return BY_CODE[code]
}

/** Where a tile goes: the shelf's own page, never the game's address. */
export function gamePath(game: CatalogGame): string {
  return `/games?s=${siteCode(gameFrameUrl(game.key))}`
}
