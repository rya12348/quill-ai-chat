/**
 * The classics Ink's Poki shelf cannot carry.
 *
 * GTA 3, Plants vs Zombies and the rest of this list are not licensed on Poki,
 * so they come from the library at mathindex.freebuff.site (the owner's own
 * site): each entry points at the same page Math Index plays, served by the
 * host that made it — never reuploaded by Ink, and never through the cloud
 * browser. Covers are baked into `public/game-covers/` at build time.
 *
 * Hand-maintained: genres are chosen for Ink's filter row, not copied from
 * Math Index's tag soup. A game whose host goes offline is removed here.
 */
export type ClassicGame = {
  /** Stable id; also the cover's file name. */
  slug: string
  title: string
  /** One of Ink's shelf categories. */
  category: string
  /** The page the tile plays, exactly as the host serves it. */
  url: string
  /** Baked cover under `public/`. */
  cover: string
}

export const CLASSICS: ClassicGame[] = [
  { slug: 'gta-3', title: "GTA 3", category: 'Action', url: "https://mathindex.freebuff.site/embed/gta3", cover: '/game-covers/gta-3.jpg' },
  { slug: 'gta-vice-city', title: "GTA Vice City", category: 'Action', url: "https://www.miniplay.com/embed/gta-vice-city", cover: '/game-covers/gta-vice-city.jpg' },
  { slug: 'gta-san-andreas', title: "GTA San Andreas", category: 'Action', url: "https://teozeng.dev/web-gta/", cover: '/game-covers/gta-san-andreas.webp' },
  { slug: 'minecraft', title: "Minecraft Classic", category: 'Simulation', url: "https://db2.duckmath.org/2026/more/duckcraft/pre.html", cover: '/game-covers/minecraft.webp' },
  { slug: 'plants-vs-zombies', title: "Plants vs Zombies", category: 'Puzzle', url: "https://classroomlesson.github.io/basic-ruffle-player/html/pvz/index.html", cover: '/game-covers/plants-vs-zombies.webp' },
  { slug: 'five-nights-at-freddys', title: "Five Nights at Freddy's", category: 'Horror', url: "https://classroomlesson.github.io/basic-ruffle-player/html/fnaf/index.html", cover: '/game-covers/five-nights-at-freddys.webp' },
  { slug: 'five-nights-at-freddys-2', title: "Five Nights at Freddy's 2", category: 'Horror', url: "https://classroomlesson.github.io/basic-ruffle-player/html/fnaf2/index.html", cover: '/game-covers/five-nights-at-freddys-2.webp' },
  { slug: 'five-nights-at-freddys-3', title: "Five Nights at Freddy's 3", category: 'Horror', url: "https://classroomlesson.github.io/basic-ruffle-player/html/fnaf3/index.html", cover: '/game-covers/five-nights-at-freddys-3.webp' },
  { slug: 'five-nights-at-freddys-4', title: "Five Nights at Freddy's 4", category: 'Horror', url: "https://classroomlesson.github.io/basic-ruffle-player/html/fnaf4/index.html", cover: '/game-covers/five-nights-at-freddys-4.webp' },
  { slug: 'granny', title: "Granny", category: 'Horror', url: "https://classroomlesson.github.io/basic-ruffle-player/html/granny/index.html", cover: '/game-covers/granny.webp' },
  { slug: 'baldis-basics', title: "Baldi's Basics", category: 'Adventure', url: "https://db2.duckmath.org/2026/more/baldis-basics/pre.html", cover: '/game-covers/baldis-basics.webp' },
  { slug: 'among-us', title: "Among Us", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/among_us/index.html", cover: '/game-covers/among-us.webp' },
  { slug: '1v1.lol', title: "1v1.LOL", category: 'Shooting', url: "https://classroomlesson.github.io/basic-ruffle-player/html/1v1lol/index.html", cover: '/game-covers/1v1.lol.webp' },
  { slug: 'raft-wars-2', title: "Raft Wars 2", category: 'Shooting', url: "https://classroomlesson.github.io/basic-ruffle-player/html/raftwars2/index.html", cover: '/game-covers/raft-wars-2.webp' },
  { slug: 'snow-rider-3d', title: "Snow Rider 3D", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/snow_rider_3d/index.html", cover: '/game-covers/snow-rider-3d.webp' },
  { slug: 'happy-wheels', title: "Happy Wheels", category: 'Racing', url: "https://classroomlesson.github.io/basic-ruffle-player/html/happy_wheels/index.html", cover: '/game-covers/happy-wheels.webp' },
  { slug: 'moto-x3m-3', title: "Moto X3M 3", category: 'Racing', url: "https://classroomlesson.github.io/basic-ruffle-player/html/moto_x3m_3/index.html", cover: '/game-covers/moto-x3m-3.jpg' },
  { slug: 'drift-king', title: "Drift King", category: 'Racing', url: "https://db2.duckmath.org/2024/unity/drift-king/pre.html", cover: '/game-covers/drift-king.jpg' },
  { slug: 'duck-life', title: "Duck Life", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/duck_life/index.html", cover: '/game-covers/duck-life.webp' },
  { slug: 'basket-random', title: "Basket Random", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/basket_random/index.html", cover: '/game-covers/basket-random.jpg' },
  { slug: 'soccer-random', title: "Soccer Random", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/soccer_random/index.html", cover: '/game-covers/soccer-random.jpg' },
  { slug: 'head-soccer', title: "Head Soccer", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/head_soccer/index.html", cover: '/game-covers/head-soccer.jpg' },
  { slug: 'papas-tacomia', title: "Papa's Tacomia", category: 'Simulation', url: "https://classroomlesson.github.io/basic-ruffle-player/html/papastacomia/index.html", cover: '/game-covers/papas-tacomia.webp' },
  { slug: 'gun-spin', title: "Gun Spin", category: 'Clicker', url: "https://classroomlesson.github.io/basic-ruffle-player/html/gun_spin/index.html", cover: '/game-covers/gun-spin.jpg' },
]
