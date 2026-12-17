/**
 * The famous games Ink's Poki shelf cannot carry.
 *
 * GTA 3, Plants vs Zombies, the FNAF run and the rest are not licensed on Poki,
 * so they come from the library at mathindex.freebuff.site (the owner's own
 * site): each entry plays the same page Math Index plays, served by the host
 * that made it — never reuploaded by Ink, and never through the cloud browser.
 * Covers are baked into `public/game-covers/` by `tmp/mi/build-extras.mjs`.
 *
 * The list is hand-picked and ordered by fame: the shelf renders it before the
 * Poki catalogue. A game whose host goes offline is removed here.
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
  /**
   * The PC keys the page's own emulator maps to its buttons, when that map is
   * not the GBA launcher's. `Arcade` prints these under the picture, because a
   * console game says "A: Select" and a keyboard has no A.
   */
  keys?: { a: string; b: string; start: string; select: string }
  /**
   * Set on a game that runs a console's ROM in an emulator, so its buttons are
   * on the keyboard and the person needs the map. A PC game (GTA, Minecraft,
   * PvZ) keeps its own controls, and printing "X = A" over it would be wrong.
   */
  consoleKeys?: boolean
  /**
   * Set on a game that needs cross-origin isolation and a top-level page
   * (Wasm threads or WebGPU). Arcade opens it on the content host directly
   * instead of in a frame, and the proxy adds COOP/COEP for it.
   */
  isolated?: boolean
}

export const CLASSICS: ClassicGame[] = [
  { slug: "simpsons-hit-and-run", title: "The Simpsons: Hit & Run", category: 'Action', url: "https://shar-wasm.cjoseph.workers.dev/?skipmovie", cover: '/game-covers/simpsons-hit-and-run.jpg', isolated: true },
  { slug: "bully", title: "Bully", category: 'Action', url: "https://ps2.playtab.fun/cne/", cover: '/game-covers/bully.jpg', isolated: true },
  { slug: "gta-3", title: "GTA 3", category: 'Action', url: "https://gta3browser.vercel.app/", cover: '/game-covers/gta-3.jpg' },
  { slug: "gta-san-andreas", title: "GTA San Andreas", category: 'Action', url: "https://teozeng.dev/web-gta/", cover: '/game-covers/gta-san-andreas.webp' },
  { slug: "gta-vice-city", title: "GTA Vice City", category: 'Action', url: "https://vc.quenq.com/", cover: '/game-covers/gta-vice-city.jpg' },
  { slug: "eaglercraft", title: "Eaglercraft", category: 'Simulation', url: "https://eaglercraftx.pages.dev/", cover: '/game-covers/eaglercraft.jpg' },
  // Hosted on bedwarsonline under the Retro Soccer title; the game itself is
  // Flicking Soccer (Y8), the closest playable retro soccer page online.
  { slug: "retro-soccer", title: "Retro Soccer", category: 'Sports', url: "https://bedwarsonline.com/wp-content/uploads/gg/retro-soccer/", cover: '/game-covers/retro-soccer.jpg' },
  // The GBA port in an IodineGBA launcher. The game is chosen by the URL's `#`
  // part, and `Arcade` keeps it by opening the page as a proxy sub-path.
  { slug: "fifa-2004", title: "FIFA 2004", category: 'Sports', url: "https://bobzgames.github.io/GBA/launcher.html#fifa4", cover: '/game-covers/fifa-2004.jpg', consoleKeys: true },
  // The Nintendo DS game. FIFA 2010 never came out on the Game Boy Advance, so
  // the 2004 tile's launcher above cannot carry it. emulatorgames.onl loads its
  // player from another host and never started behind the proxy; this page does,
  // and its own map is C = A, X = B, Enter = Start, Shift = Select.
  {
    slug: "fifa-2010",
    title: "FIFA 2010",
    category: 'Sports',
    url: "https://gamesfrog.com/games/nds/fifa-soccer-10/iframe",
    cover: '/game-covers/fifa-2010.jpg',
    keys: { a: 'C', b: 'X', start: 'Enter', select: 'Shift' },
    consoleKeys: true,
  },
  { slug: "minecraft", title: "Minecraft Classic", category: 'Simulation', url: "https://db2.duckmath.org/2026/more/duckcraft/index.html", cover: '/game-covers/minecraft.webp' },
  { slug: "plants-vs-zombies", title: "Plants vs Zombies", category: 'Puzzle', url: "https://classroomlesson.github.io/basic-ruffle-player/html/pvz/index.html", cover: '/game-covers/plants-vs-zombies.webp' },
  { slug: "five-nights-at-freddys", title: "Five Nights at Freddy's", category: 'Horror', url: "https://classroomlesson.github.io/basic-ruffle-player/html/fnaf/index.html", cover: '/game-covers/five-nights-at-freddys.webp' },
  { slug: "five-nights-at-freddys-2", title: "Five Nights at Freddy's 2", category: 'Horror', url: "https://classroomlesson.github.io/basic-ruffle-player/html/fnaf2/index.html", cover: '/game-covers/five-nights-at-freddys-2.webp' },
  { slug: "five-nights-at-freddys-3", title: "Five Nights at Freddy's 3", category: 'Horror', url: "https://classroomlesson.github.io/basic-ruffle-player/html/fnaf3/index.html", cover: '/game-covers/five-nights-at-freddys-3.webp' },
  { slug: "five-nights-at-freddys-4", title: "Five Nights at Freddy's 4", category: 'Horror', url: "https://classroomlesson.github.io/basic-ruffle-player/html/fnaf4/index.html", cover: '/game-covers/five-nights-at-freddys-4.webp' },
  { slug: "five-nights-at-freddys-5", title: "Five Nights at Freddy's 5", category: 'Horror', url: "https://classroomlesson.github.io/basic-ruffle-player/html/fnaf5/index.html", cover: '/game-covers/five-nights-at-freddys-5.webp' },
  { slug: "fnaf-world", title: "FNAF World", category: 'Horror', url: "https://db2.duckmath.org/2024/more2/fnaf-world/pre.html", cover: '/game-covers/fnaf-world.webp' },
  { slug: "granny", title: "Granny", category: 'Horror', url: "https://classroomlesson.github.io/basic-ruffle-player/html/granny/index.html", cover: '/game-covers/granny.webp' },
  { slug: "baldis-basics", title: "Baldi's Basics", category: 'Horror', url: "https://db2.duckmath.org/2026/more/baldis-basics/pre.html", cover: '/game-covers/baldis-basics.webp' },
  { slug: "backrooms", title: "Backrooms", category: 'Horror', url: "https://classroomlesson.github.io/basic-ruffle-player/html/backroomsv1.5/index.html", cover: '/game-covers/backrooms.webp' },
  { slug: "99-nights-in-the-forest", title: "99 Nights in the Forest", category: 'Adventure', url: "https://classroomlesson.github.io/basic-ruffle-player/html/99_nights_in_the_forest/index.html", cover: '/game-covers/99-nights-in-the-forest.png' },
  { slug: "among-us", title: "Among Us", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/among_us/index.html", cover: '/game-covers/among-us.webp' },
  { slug: "brookhaven", title: "Brookhaven", category: 'Adventure', url: "https://classroomlesson.github.io/basic-ruffle-player/html/brookhaven/index.html", cover: '/game-covers/brookhaven.jpg' },
  { slug: "grow-a-garden", title: "Grow a Garden", category: 'Simulation', url: "https://classroomlesson.github.io/basic-ruffle-player/html/grow_a_garden/index.html", cover: '/game-covers/grow-a-garden.jpg' },
  { slug: "steal-a-brainrot", title: "Steal a Brainrot", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/steal_a_brainrot_2/index.html", cover: '/game-covers/steal-a-brainrot.jpg' },
  { slug: "1v1.lol", title: "1v1.LOL", category: 'Shooting', url: "https://classroomlesson.github.io/basic-ruffle-player/html/1v1lol/index.html", cover: '/game-covers/1v1.lol.webp' },
  { slug: "sh3llsh0ck", title: "Shell Shockers", category: 'Shooting', url: "https://mathlete.pages.dev", cover: '/game-covers/sh3llsh0ck.webp' },
  { slug: "cod-zombies-portable", title: "COD Zombies", category: 'Shooting', url: "https://classroomlesson.github.io/basic-ruffle-player/html/cod_zombies_portable/index.html", cover: '/game-covers/cod-zombies-portable.jpg' },
  { slug: "friday-night-funkin", title: "Friday Night Funkin", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/friday_night_funkin/index.html", cover: '/game-covers/friday-night-funkin.webp' },
  { slug: "super-smash-flash", title: "Super Smash Flash", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/supersmashflash/index.html", cover: '/game-covers/super-smash-flash.webp' },
  { slug: "street-fighter", title: "Street Fighter", category: 'Action', url: "https://classroomlesson.github.io/basic-ruffle-player/html/street_fighter/index.html", cover: '/game-covers/street-fighter.webp' },
  { slug: "geometry-dash", title: "Geometry Dash", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/geometry_freezenova/index.html", cover: '/game-covers/geometry-dash.jpg' },
  { slug: "cookie-clicker", title: "Cookie Clicker", category: 'Clicker', url: "https://classroomlesson.github.io/basic-ruffle-player/html/cookie_clicker/index.html", cover: '/game-covers/cookie-clicker.webp' },
  { slug: "e-life-simulator", title: "BitLife", category: 'Simulation', url: "https://db2.duckmath.org/2025/more/e-life-simulation/pre.html", cover: '/game-covers/e-life-simulator.jpg' },
  { slug: "undertale-yellow", title: "Undertale Yellow", category: 'Adventure', url: "https://classroomlesson.github.io/basic-ruffle-player/html/undertale_yellow/index.html", cover: '/game-covers/undertale-yellow.webp' },
  { slug: "hollow-knight", title: "Hollow Knight", category: 'Adventure', url: "https://classroomlesson.github.io/basic-ruffle-player/html/hollow_knight/index.html", cover: '/game-covers/hollow-knight.jpg' },
  { slug: "ultrakill", title: "ULTRAKILL", category: 'Action', url: "https://classroomlesson.github.io/basic-ruffle-player/html/ultrakill/index.html", cover: '/game-covers/ultrakill.jpg' },
  { slug: "the-binding-of-isaac", title: "The Binding of Isaac", category: 'Adventure', url: "https://classroomlesson.github.io/basic-ruffle-player/html/thebindingofisaac/index.html", cover: '/game-covers/the-binding-of-isaac.webp' },
  { slug: "portal", title: "Portal", category: 'Puzzle', url: "https://classroomlesson.github.io/basic-ruffle-player/html/portal_tfv/index.html", cover: '/game-covers/portal.webp' },
  { slug: "doom-1", title: "Doom", category: 'Action', url: "https://classroomlesson.github.io/basic-ruffle-player/html/doom_1/index.html", cover: '/game-covers/doom-1.webp' },
  { slug: "super-mario-64", title: "Super Mario 64", category: 'Adventure', url: "https://classroomlesson.github.io/basic-ruffle-player/html/super_mario_64/index.html", cover: '/game-covers/super-mario-64.webp' },
  { slug: "super-mario-bros", title: "Super Mario Bros", category: 'Adventure', url: "https://classroomlesson.github.io/basic-ruffle-player/html/super_mario_bros/index.html", cover: '/game-covers/super-mario-bros.webp' },
  { slug: "pokemon-emerald", title: "Pokemon Emerald", category: 'Adventure', url: "https://db2.duckmath.org/2026/em/pokemon-emerald/index.html", cover: '/game-covers/pokemon-emerald.jpg' },
  { slug: "pokemon-red", title: "Pokemon Red", category: 'Adventure', url: "https://db2.duckmath.org/2026/em/pokemon-red/index.html", cover: '/game-covers/pokemon-red.jpg' },
  { slug: "eagle-craft", title: "Eagle Craft", category: 'Simulation', url: "https://classroomlesson.github.io/basic-ruffle-player/html/minecraft/index.html", cover: '/game-covers/eagle-craft.jpg' },
  { slug: "classicube", title: "ClassiCube", category: 'Simulation', url: "https://db2.duckmath.org/2024/cube/classicube/pre.html", cover: '/game-covers/classicube.jpg' },
  { slug: "eagle-duckcraft", title: "Eagle Duckcraft", category: 'Simulation', url: "https://classroomlesson.github.io/basic-ruffle-player/html/minecraft/duckcraft/duckcraft-v1.html", cover: '/game-covers/eagle-duckcraft.webp' },
  { slug: "tetris", title: "Tetris", category: 'Puzzle', url: "https://scratch.mit.edu/projects/451773001/embed", cover: '/game-covers/tetris.webp' },
  { slug: "pac-man", title: "Pac-Man", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/pac_man/index.html", cover: '/game-covers/pac-man.webp' },
  { slug: "snake", title: "Snake", category: 'Arcade', url: "https://db2.duckmath.org/2024/phaser/snake/pre.html", cover: '/game-covers/snake.jpg' },
  { slug: "flappy-bird", title: "Flappy Bird", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/flappy_bird/index.html", cover: '/game-covers/flappy-bird.webp' },
  { slug: "doodle-jump", title: "Doodle Jump", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/doodle_jump/index.html", cover: '/game-covers/doodle-jump.webp' },
  { slug: "bloxorz", title: "Bloxorz", category: 'Puzzle', url: "https://classroomlesson.github.io/basic-ruffle-player/html/bloxorz/index.html", cover: '/game-covers/bloxorz.webp' },
  { slug: "chess", title: "Chess", category: 'Puzzle', url: "https://db2.duckmath.org/2025/unity3/chess/pre.html", cover: '/game-covers/chess.webp' },
  { slug: "uno", title: "Uno", category: 'Puzzle', url: "https://classroomlesson.github.io/basic-ruffle-player/html/uno/index.html", cover: '/game-covers/uno.webp' },
  { slug: "8-ball-pool-billiard", title: "8 Ball Pool", category: 'Puzzle', url: "https://db2.duckmath.org/2022/unity3/8-ball-pool-billiard/pre.html", cover: '/game-covers/8-ball-pool-billiard.jpg' },
  { slug: "wordle", title: "Wordle", category: 'Puzzle', url: "https://db2.duckmath.org/2025/html/wordle/pre.html", cover: '/game-covers/wordle.jpg' },
  { slug: "clash-royale", title: "Clash Royale", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/clash_royale/index.html", cover: '/game-covers/clash-royale.jpg' },
  { slug: "bloonstd", title: "Bloons TD", category: 'Puzzle', url: "https://classroomlesson.github.io/basic-ruffle-player/html/bloonstd/index.html", cover: '/game-covers/bloonstd.webp' },
  { slug: "bloonstd-2", title: "Bloons TD 2", category: 'Puzzle', url: "https://classroomlesson.github.io/basic-ruffle-player/html/bloonstd2/index.html", cover: '/game-covers/bloonstd-2.webp' },
  { slug: "bloonstd-3", title: "Bloons TD 3", category: 'Puzzle', url: "https://classroomlesson.github.io/basic-ruffle-player/html/bloonstd3/index.html", cover: '/game-covers/bloonstd-3.webp' },
  { slug: "bloonstd-5", title: "Bloons TD 5", category: 'Puzzle', url: "https://classroomlesson.github.io/basic-ruffle-player/html/btd5/index.html", cover: '/game-covers/bloonstd-5.jpg' },
  { slug: "kingdom-rush-frontiers", title: "Kingdom Rush Frontiers", category: 'Puzzle', url: "https://db2.duckmath.org/2024/flash/kingdom-rush-frontiers/pre.html", cover: '/game-covers/kingdom-rush-frontiers.webp' },
  { slug: "storm-the-house", title: "Storm the House", category: 'Shooting', url: "https://classroomlesson.github.io/basic-ruffle-player/html/stormthehouse/index.html", cover: '/game-covers/storm-the-house.webp' },
  { slug: "storm-the-house-2", title: "Storm the House 2", category: 'Shooting', url: "https://classroomlesson.github.io/basic-ruffle-player/html/storm_the_house_2/index.html", cover: '/game-covers/storm-the-house-2.webp' },
  { slug: "storm-the-house-3", title: "Storm the House 3", category: 'Shooting', url: "https://classroomlesson.github.io/basic-ruffle-player/html/stormthehouse3/index.html", cover: '/game-covers/storm-the-house-3.webp' },
  { slug: "swords-and-sandals-2", title: "Swords and Sandals 2", category: 'Action', url: "https://classroomlesson.github.io/basic-ruffle-player/html/swordsandsandals2/index.html", cover: '/game-covers/swords-and-sandals-2.webp' },
  { slug: "riddle-school", title: "Riddle School", category: 'Adventure', url: "https://db2.duckmath.org/2025/flash/riddle-school/pre.html", cover: '/game-covers/riddle-school.webp' },
  { slug: "cactus-mccoy-1", title: "Cactus McCoy", category: 'Adventure', url: "https://db2.duckmath.org/2024/flash/cactus-mccoy-1/pre.html", cover: '/game-covers/cactus-mccoy-1.webp' },
  { slug: "cactus-mccoy-2", title: "Cactus McCoy 2", category: 'Adventure', url: "https://db2.duckmath.org/2024/flash/cactus-mccoy-2/pre.html", cover: '/game-covers/cactus-mccoy-2.webp' },
  { slug: "papas-freezeria", title: "Papa's Freezeria", category: 'Simulation', url: "https://classroomlesson.github.io/basic-ruffle-player/html/papasfreezeria/index.html", cover: '/game-covers/papas-freezeria.webp' },
  { slug: "papas-scooperia", title: "Papa's Scooperia", category: 'Simulation', url: "https://db2.duckmath.org/2024/flash/papas-scooperia/pre.html", cover: '/game-covers/papas-scooperia.webp' },
  { slug: "papas-tacomia", title: "Papa's Tacomia", category: 'Simulation', url: "https://classroomlesson.github.io/basic-ruffle-player/html/papastacomia/index.html", cover: '/game-covers/papas-tacomia.webp' },
  { slug: "papas-sushiria", title: "Papa's Sushiria", category: 'Simulation', url: "https://db2.duckmath.org/2024/flash/papas-sushiria/pre.html", cover: '/game-covers/papas-sushiria.webp' },
  { slug: "papas-pizzeria", title: "Papa's Pizzeria", category: 'Simulation', url: "https://classroomlesson.github.io/basic-ruffle-player/html/papaspizzeria/index.html", cover: '/game-covers/papas-pizzeria.webp' },
  { slug: "papas-cupcakeria", title: "Papa's Cupcakeria", category: 'Simulation', url: "https://db2.duckmath.org/2024/flash/papas-cupcakeria/pre.html", cover: '/game-covers/papas-cupcakeria.webp' },
  { slug: "papas-cheeseria", title: "Papa's Cheeseria", category: 'Simulation', url: "https://db2.duckmath.org/2024/flash/papas-cheeseria/pre.html", cover: '/game-covers/papas-cheeseria.webp' },
  { slug: "papas-burgeria", title: "Papa's Burgeria", category: 'Simulation', url: "https://classroomlesson.github.io/basic-ruffle-player/html/papasburgeria/index.html", cover: '/game-covers/papas-burgeria.webp' },
  { slug: "papas-wingeria", title: "Papa's Wingeria", category: 'Simulation', url: "https://db2.duckmath.org/2024/flash/papas-wingeria/pre.html", cover: '/game-covers/papas-wingeria.webp' },
  { slug: "papas-pancakeria", title: "Papa's Pancakeria", category: 'Simulation', url: "https://db2.duckmath.org/2024/flash/papas-pancakeria/pre.html", cover: '/game-covers/papas-pancakeria.webp' },
  { slug: "papas-bakeria", title: "Papa's Bakeria", category: 'Simulation', url: "https://db2.duckmath.org/2024/flash/papas-bakeria/pre.html", cover: '/game-covers/papas-bakeria.webp' },
  { slug: "papas-pastaria", title: "Papa's Pastaria", category: 'Simulation', url: "https://db2.duckmath.org/2024/flash/papas-pastaria/pre.html", cover: '/game-covers/papas-pastaria.webp' },
  { slug: "papas-donuteria", title: "Papa's Donuteria", category: 'Simulation', url: "https://db2.duckmath.org/2024/flash/papas-donuteria/pre.html", cover: '/game-covers/papas-donuteria.webp' },
  { slug: "papas-hot-doggeria", title: "Papa's Hot Doggeria", category: 'Simulation', url: "https://db2.duckmath.org/2024/flash/papas-hot-doggeria/pre.html", cover: '/game-covers/papas-hot-doggeria.webp' },
  { slug: "papa-louie-2-when-burgers-attack", title: "Papa Louie 2", category: 'Simulation', url: "https://classroomlesson.github.io/basic-ruffle-player/html/papalouie2/index.html", cover: '/game-covers/papa-louie-2-when-burgers-attack.webp' },
  { slug: "duck-life-4", title: "Duck Life 4", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/duck_life_4/index.html", cover: '/game-covers/duck-life-4.webp' },
  { slug: "duck-life-5", title: "Duck Life 5", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/duck_life_5/index.html", cover: '/game-covers/duck-life-5.jpg' },
  { slug: "learn-to-fly", title: "Learn to Fly", category: 'Arcade', url: "https://db2.duckmath.org/2024/flash/learn-to-fly/pre.html", cover: '/game-covers/learn-to-fly.webp' },
  { slug: "learn-to-fly-3", title: "Learn to Fly 3", category: 'Arcade', url: "https://db2.duckmath.org/2024/flash/learn-to-fly-3/pre.html", cover: '/game-covers/learn-to-fly-3.webp' },
  { slug: "learn-2-fly-2", title: "Learn 2 Fly 2", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/learn_to_fly_2/index.html", cover: '/game-covers/learn-2-fly-2.webp' },
  { slug: "burrito-bison", title: "Burrito Bison", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/burrito_bison_launcha_libre/index.html", cover: '/game-covers/burrito-bison.jpg' },
  { slug: "jacksmith", title: "Jacksmith", category: 'Adventure', url: "https://classroomlesson.github.io/basic-ruffle-player/html/jacksmith/index.html", cover: '/game-covers/jacksmith.webp' },
  { slug: "fancy-pants-adventures-world-2", title: "Fancy Pants World 2", category: 'Adventure', url: "https://classroomlesson.github.io/basic-ruffle-player/html/fpaworld2/index.html", cover: '/game-covers/fancy-pants-adventures-world-2.webp' },
  { slug: "fancy-pants-adventures-world-3", title: "Fancy Pants World 3", category: 'Adventure', url: "https://classroomlesson.github.io/basic-ruffle-player/html/fpaworld3/index.html", cover: '/game-covers/fancy-pants-adventures-world-3.webp' },
  { slug: "electric-man-2", title: "Electric Man 2", category: 'Action', url: "https://db2.duckmath.org/2024/flash/electric-man-2/pre.html", cover: '/game-covers/electric-man-2.webp' },
  { slug: "vex-8", title: "Vex 8", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/vex_8/index.html", cover: '/game-covers/vex-8.webp' },
  { slug: "getting-over-it", title: "Getting Over It", category: 'Arcade', url: "https://db2.duckmath.org/2025/scratch/getting-over-it-scratch/pre.html", cover: '/game-covers/getting-over-it.jpg' },
  { slug: "fire-and-water", title: "Fireboy and Watergirl", category: 'Puzzle', url: "https://db2.duckmath.org/2023/construct/179/fire-and-water/pre.html", cover: '/game-covers/fire-and-water.webp' },
  { slug: "wheres-my-water", title: "Where's My Water", category: 'Puzzle', url: "https://classroomlesson.github.io/basic-ruffle-player/html/where_is_the_water/index.html", cover: '/game-covers/wheres-my-water.webp' },
  { slug: "wheres-my-pizza", title: "Where's My Pizza", category: 'Puzzle', url: "https://db2.duckmath.org/2024/wix/wheres-my-pizza/pre.html", cover: '/game-covers/wheres-my-pizza.webp' },
  { slug: "worldguessr", title: "WorldGuessr", category: 'Puzzle', url: "https://db2.duckmath.org/2026/more/worldguessr/pre.html", cover: '/game-covers/worldguessr.jpg' },
  { slug: "watermelon-game", title: "Watermelon Game", category: 'Puzzle', url: "https://db2.duckmath.org/2025/construct/321/watermelon-game/pre.html", cover: '/game-covers/watermelon-game.jpg' },
  { slug: "block-blast", title: "Block Blast", category: 'Puzzle', url: "https://db2.duckmath.org/2024/unity3/block-blast/pre.html", cover: '/game-covers/block-blast.jpg' },
  { slug: "marble-skies", title: "Marble Skies", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/marble_skies/index.html", cover: '/game-covers/marble-skies.webp' },
  { slug: "cluster-rush", title: "Cluster Rush", category: 'Arcade', url: "https://classroomlesson.github.io/basic-ruffle-player/html/cluster_rush/index.html", cover: '/game-covers/cluster-rush.webp' },
  { slug: "madalin-stunt-cars-2", title: "Madalin Stunt Cars 2", category: 'Racing', url: "https://classroomlesson.github.io/basic-ruffle-player/html/madalin_stunt_cars_2/index.html", cover: '/game-covers/madalin-stunt-cars-2.webp' },
  { slug: "madalin-stunt-cars-pro", title: "Madalin Stunt Cars Pro", category: 'Racing', url: "https://db2.duckmath.org/2023/unity/madalin-stunt-cars-pro/pre.html", cover: '/game-covers/madalin-stunt-cars-pro.jpg' },
  { slug: "drift-hunters-2024", title: "Drift Hunters", category: 'Racing', url: "https://db2.duckmath.org/2024/unity/drift-hunters-2024/pre.html", cover: '/game-covers/drift-hunters-2024.jpg' },
  { slug: "drift-hunters-pro", title: "Drift Hunters Pro", category: 'Racing', url: "https://db2.duckmath.org/2023/unity/drift-hunters-pro/pre.html", cover: '/game-covers/drift-hunters-pro.jpg' },
  { slug: "moto-x3m-3", title: "Moto X3M 3", category: 'Racing', url: "https://classroomlesson.github.io/basic-ruffle-player/html/moto_x3m_3/index.html", cover: '/game-covers/moto-x3m-3.jpg' },
  { slug: "moto-x3m-pool-party", title: "Moto X3M Pool Party", category: 'Racing', url: "https://classroomlesson.github.io/basic-ruffle-player/html/moto_x3m_pool_party/index.html", cover: '/game-covers/moto-x3m-pool-party.jpg' },
  { slug: "hill-climb-cars", title: "Hill Climb Racing", category: 'Racing', url: "https://db2.duckmath.org/2021/3/hill-climb-cars/pre.html", cover: '/game-covers/hill-climb-cars.jpg' },
  { slug: "happy-wheels", title: "Happy Wheels", category: 'Racing', url: "https://classroomlesson.github.io/basic-ruffle-player/html/happy_wheels/index.html", cover: '/game-covers/happy-wheels.webp' },
  { slug: "run-3-freezenova", title: "Run 3", category: 'Arcade', url: "https://db2.duckmath.org/2026/unity/run-3/pre.html", cover: '/game-covers/run-3-freezenova.webp' },
  { slug: "run-3-space", title: "Run 3 Space", category: 'Arcade', url: "https://db2.duckmath.org/2023/construct/192/run-3-space/pre.html", cover: '/game-covers/run-3-space.jpg' },
  { slug: "snow-rider-3d", title: "Snow Rider 3D", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/snow_rider_3d/index.html", cover: '/game-covers/snow-rider-3d.webp' },
  { slug: "basket-random", title: "Basket Random", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/basket_random/index.html", cover: '/game-covers/basket-random.jpg' },
  { slug: "soccer-random", title: "Soccer Random", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/soccer_random/index.html", cover: '/game-covers/soccer-random.jpg' },
  { slug: "volley-random", title: "Volley Random", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/volley_random/index.html", cover: '/game-covers/volley-random.jpg' },
  { slug: "boxing-random", title: "Boxing Random", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/boxing_random/index.html", cover: '/game-covers/boxing-random.jpg' },
  { slug: "head-soccer", title: "Head Soccer", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/head_soccer/index.html", cover: '/game-covers/head-soccer.jpg' },
  { slug: "baseball-bros", title: "Baseball Bros", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/baseball_bros/index.html", cover: '/game-covers/baseball-bros.jpg' },
  { slug: "football-bros", title: "Football Bros", category: 'Sports', url: "https://classroomlesson.github.io/basic-ruffle-player/html/football_bros/index.html", cover: '/game-covers/football-bros.jpg' },
]
