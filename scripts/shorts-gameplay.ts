/**
 * Gameplay Shorts, recorded then rendered.
 *
 * The queue in `shorts-queue.ts` draws a game's cover; this one records the game
 * actually being played, which is the version that travelled. Each clip is about
 * twenty seconds of real play in Ink's own proxy, laid out 9:16: a hook at the
 * top, the game in a band through the middle, the game's name under it and an
 * address at the bottom. The caption carries every address the site answers on,
 * so one clip works whichever host a district happens to leave alone.
 *
 *   npx tsx scripts/shorts-gameplay.ts                 # 12 clips for today
 *   npx tsx scripts/shorts-gameplay.ts --count 2       # a quick check
 *   npx tsx scripts/shorts-gameplay.ts --games subway-surfers,moto-x3m
 *
 * Nothing is uploaded: the files land in `shorts/<date>/`, next to a caption per
 * clip and an `upload.csv` for YouTube Studio.
 */
import { execFile } from 'node:child_process'
import { copyFile, mkdir, rename, writeFile } from 'node:fs/promises'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'

import { chromium } from 'playwright-core'

import { CATALOG, gamePath, gameSourceUrl, type CatalogGame } from '../src/shared/games'

const run = promisify(execFile)
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const ORIGIN = 'https://www.inkbrowser.dpdns.org'

const args = process.argv.slice(2)
const flag = (name: string, fallback: string): string => {
  const index = args.indexOf(`--${name}`)
  return index > -1 && args[index + 1] ? args[index + 1] : fallback
}
const COUNT = Math.max(1, Math.min(20, Number(flag('count', '12')) || 12))
const DATE = flag('date', new Date().toISOString().slice(0, 10))
const PLAY_SECONDS = Math.max(6, Math.min(40, Number(flag('seconds', '18')) || 18))
const WANTED = flag('games', '')

/**
 * The line above the game.
 *
 * "Subway Surfers unblocked" says what the clip is and nothing about why anyone
 * should stop. These say the thing a student is actually looking for — that it
 * works here, that it is still working, and that it may not keep working.
 */
const HOOKS = [
  'THIS IS STILL UNBLOCKED',
  'WORKS ON SCHOOL WIFI',
  'YOUR CHROMEBOOK RUNS THIS',
  'NOT BLOCKED (FOR NOW)',
  'PLAY IT BEFORE IT GOES',
  'TEACHERS HAVE NOT FOUND IT',
  'BLOCKED? NOT THIS ONE',
  'OPEN THIS IN CLASS',
  'STILL WORKING TODAY',
  'THEY FORGOT TO BLOCK THIS',
]

/**
 * Every address the site answers on, in the caption of every clip.
 *
 * A single hostname in a caption is a single point of failure: whichever one a
 * district filters costs the whole clip. These are tried in order by the person
 * reading, and the plain-links page lists them all as text on a white page.
 */
const LINKS = [
  'https://www.inkbrowser.dpdns.org/l/',
  'https://www.inkbrowser.dpdns.org',
  'https://play.inkbrowser.dpdns.org',
  'https://games.inkbrowser.dpdns.org',
  'https://arc.inkbrowser.dpdns.org',
  'https://hub.inkbrowser.dpdns.org',
  'https://go.inkbrowser.dpdns.org',
  'https://open.inkbrowser.dpdns.org',
  'https://app.inkbrowser.dpdns.org',
  'https://inkgames.us.ci',
  'https://inkgames.cc.cd',
  'https://inkgames.ccwu.cc',
  'https://ink.runs-on.dev',
  'https://ink.runs-at.dev',
  'https://inkapp.weblet.tech',
]

const SHORT_SITE = 'inkbrowser.dpdns.org'

/** Poki's own shelf titles carry the shop's wording; a clip should not. */
function cleanTitle(title: string): string {
  const pitched = title.match(/^play\s+(.+?)\s+(?:inspired\s+)?games?\s+(?:for\s+free\s+)?on\s+poki\s*$/i)
  if (pitched?.[1]) return pitched[1].trim()
  const cleaned = title
    .replace(/\s*[|–-]\s*play .*?on poki.*$/i, '')
    .replace(/\s*[|–-]\s*poki.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.length >= 2 ? cleaned : title
}

const ffText = (value: string): string =>
  value.replace(/\\/g, '\\\\').replace(/'/g, '\u2019').replace(/:/g, '\\:').replace(/,/g, '\\,')

function wrap(text: string, perLine: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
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

const text = (font: string, value: string, size: number, colour: string, y: number, border = 7): string =>
  `drawtext=fontfile=${font}:text='${ffText(value)}':expansion=none:fontsize=${size}:fontcolor=${colour}:` +
  `borderw=${border}:bordercolor=black@0.72:x=(w-text_w)/2:y=${y}`

/** The frame: blurred game behind, the game in a band, hook above, address below. */
function graph(hook: string, name: string, font: string, fontBold: string): string {
  const hookLines = wrap(hook, 19).slice(0, 2)
  const nameLines = wrap(name, 15).slice(0, 2)
  const parts = [
    `[0:v]split=2[bg][fg]`,
    `[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=30:2,eq=brightness=-0.4:saturation=1.2[bgb]`,
    `[fg]scale=1040:-2[game]`,
    `[bgb][game]overlay=(W-w)/2:620[base]`,
  ]
  const drawn = [
    ...hookLines.map((value, index) => text(fontBold, value, 68, 'white', 190 + index * 88, 9)),
    ...nameLines.map((value, index) => text(font, value.toUpperCase(), 72, '#FFD84D', 1270 + index * 82, 8)),
    text(fontBold, SHORT_SITE, 58, 'white', 1600, 7),
    text(fontBold, 'no download · no install · free', 36, 'white@0.85', 1680, 6),
  ]
  parts.push(`[base]${drawn.join(',')}[v]`)
  return parts.join(';')
}

/** The caption: hook, what it is, and every address it answers on. */
function caption(game: CatalogGame, hook: string, name: string): string {
  return [
    `${hook.toLowerCase()} — ${name} on a school Chromebook #shorts`,
    '',
    `${name}, playable in one browser tab. No download, no install, no account.`,
    '',
    'ALL THE LINKS — if one is blocked, try the next one down:',
    ...LINKS,
    '',
    `This game: ${ORIGIN}${gamePath(game)}`,
    `Plain links page: ${LINKS[0]}`,
    '',
    'Works on a school Chromebook with nothing installed. If the first address is',
    'blocked, the others usually are not — they all serve the same site.',
    '',
    '#shorts #unblockedgames #chromebook #schoollife #gaming',
  ].join('\n')
}

function chromePath(): string {
  const candidates = [
    process.env.CHROME_PATH ?? '',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe') : '',
  ]
  const found = candidates.find((path) => path && existsSync(path))
  if (!found) throw new Error('no Chrome found: set CHROME_PATH')
  return found
}

/** The playable address: the game document Ink itself serves. */
async function playUrl(game: CatalogGame): Promise<string> {
  const source = `${ORIGIN}/api/poki-play?url=${encodeURIComponent(gameSourceUrl(game))}`
  const response = await fetch(source, { redirect: 'manual' })
  const location = response.headers.get('location')
  if (!location) throw new Error(`no game document (${response.status})`)
  return location.startsWith('http') ? location : `${ORIGIN}${location}`
}

/** Keeps the game moving, so the clip is play and not a loading screen. */
async function playFor(page: import('playwright-core').Page, seconds: number): Promise<void> {
  const keys = ['Enter', 'Space', 'Space', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'ArrowDown']
  const box = page.viewportSize() ?? { width: 1280, height: 720 }
  // One click inside the canvas so the keyboard goes to the game and not to the
  // document; more than one lands on a menu and takes the clip off the level.
  await page.mouse.click(box.width / 2, box.height / 2).catch(() => {})
  // Many of these games open on a panel with a CONTINUE button rather than a
  // title screen that a key dismisses, so the loop clicks where such a button
  // sits as well as pressing keys. In the middle of a run a stray click is just
  // a jump or a tap, which is what the clip wants anyway.
  const targets: [number, number][] = [
    [0.8, 0.85],
    [0.5, 0.5],
    [0.5, 0.78],
  ]
  const deadline = Date.now() + seconds * 1000
  let step = 0
  while (Date.now() < deadline) {
    try {
      if (step % 4 === 0) {
        const [x, y] = targets[(step / 4) % targets.length]
        await page.mouse.click(box.width * x, box.height * y)
      }
      await page.keyboard.press(keys[step % keys.length])
    } catch {
      // A game that navigated or closed itself mid-clip is not an error.
    }
    step += 1
    await page.waitForTimeout(520)
  }
}

/**
 * Rewrites every caption in a day's folder without recording again.
 *
 * The wording of a caption changes more often than the gameplay does: when a new
 * mirror goes live, the day's clips should not need recording again to say so.
 */
async function captionsOnly(directory: string): Promise<void> {
  const files = readdirSync(directory)
    .filter((file) => file.endsWith('.mp4'))
    .sort()
  const rows: { file: string; title: string }[] = []
  for (const file of files) {
    const [, order, slug] = file.match(/^(\d+)-(.+)\.mp4$/) ?? []
    const game = CATALOG.find((entry) => entry.slug === slug)
    if (!game || !order) continue
    const name = cleanTitle(game.title)
    const hook = HOOKS[(Number(order) - 1) % HOOKS.length]
    await writeFile(join(directory, file.replace(/\.mp4$/, '.txt')), caption(game, hook, name))
    rows.push({ file, title: `${hook.toLowerCase()} — ${name} #shorts` })
  }
  await writeFile(
    join(directory, 'upload.csv'),
    ['file,title', ...rows.map(({ file, title }) => `${file},"${title.replace(/"/g, '""')}"`)].join('\n'),
  )
  console.log(`captions: ${rows.length} rewritten in ${directory}`)
}

async function main(): Promise<void> {
  if (args.includes('--captions-only')) {
    await captionsOnly(join(ROOT, 'shorts', DATE))
    return
  }
  const games = (
    WANTED
      ? WANTED.split(',')
          .map((slug) => CATALOG.find((game) => game.slug === slug.trim()))
          .filter((game): game is CatalogGame => Boolean(game))
      : CATALOG.filter((game) => !game.url).slice(0, COUNT)
  ).slice(0, COUNT)
  if (!games.length) throw new Error('no games to record')

  const directory = join(ROOT, 'shorts', DATE)
  const raw = join(directory, 'raw')
  await mkdir(raw, { recursive: true })

  const font = `shorts/.fonts/ariblk.ttf`
  const fontBold = `shorts/.fonts/arialbd.ttf`
  for (const [name, fallback] of [
    [font, 'C:/Windows/Fonts/ariblk.ttf'],
    [fontBold, 'C:/Windows/Fonts/arialbd.ttf'],
  ] as const) {
    if (existsSync(join(ROOT, name))) continue
    if (!existsSync(fallback)) throw new Error(`no font for ${name}`)
    await mkdir(join(ROOT, 'shorts/.fonts'), { recursive: true })
    await copyFile(fallback, join(ROOT, name))
  }

  const browser = await chromium.launch({ executablePath: chromePath(), headless: true })
  const written: { file: string; title: string }[] = []
  console.log(`shorts: recording ${games.length} games for ${DATE}`)

  // A clip keeps the number it was already given, so re-recording one game
  // replaces its clip instead of leaving a second copy beside it.
  const existing = readdirSync(directory)

  for (const [index, game] of games.entries()) {
    const name = cleanTitle(game.title)
    const previous = existing.find((file) => file.endsWith(`-${game.slug}.mp4`))
    const order = previous ? previous.slice(0, 2) : String(index + 1).padStart(2, '0')
    const hook = HOOKS[(Number(order) - 1) % HOOKS.length]
    const label = `${order}-${game.slug}`
    const videoDir = mkdtempSync(join(tmpdir(), 'ink-short-'))
    let recorded: string | undefined
    try {
      const url = await playUrl(game)
      const context = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        recordVideo: { dir: videoDir, size: { width: 1280, height: 720 } },
      })
      const page = await context.newPage()
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 })
      // The engine needs its files, and most titles open on their own menu, so
      // the recording starts well after the first paint and the render cuts the
      // wait out again.
      await page.waitForTimeout(9_000)
      await playFor(page, PLAY_SECONDS)
      const video = page.video()
      await context.close()
      if (video) recorded = await video.path()
      if (!recorded || !existsSync(recorded)) throw new Error('no recording')
    } catch (error) {
      console.error(`  ${label} FAILED to record: ${error instanceof Error ? error.message : String(error)}`)
      rmSync(videoDir, { recursive: true, force: true })
      continue
    }

    const source = join(raw, `${label}.webm`)
    await rename(recorded, source)
    rmSync(videoDir, { recursive: true, force: true })

    const out = join(directory, `${label}.mp4`)
    try {
      await run(
        'ffmpeg',
        [
          '-y',
          // The first seconds of a recording are the engine's loading bar. A
          // Shorts feed decides in one, so the clip opens on the game running.
          '-ss', '8',
          '-i', source,
          '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo',
          '-filter_complex', graph(hook, name, font, fontBold),
          '-map', '[v]', '-map', '1:a',
          '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p', '-r', '30',
          '-c:a', 'aac', '-b:a', '96k', '-shortest',
          '-movflags', '+faststart',
          out,
        ],
        { maxBuffer: 1024 * 1024 * 32 },
      )
    } catch (error) {
      const stderr = String((error as { stderr?: unknown }).stderr ?? '').trim().split('\n').slice(-2).join(' / ')
      console.error(`  ${label} FAILED to render: ${stderr.slice(0, 240)}`)
      continue
    }
    await writeFile(out.replace(/\.mp4$/, '.txt'), caption(game, hook, name))
    written.push({ file: basename(out), title: `${hook.toLowerCase()} — ${name} #shorts` })
    console.log(`  ${label} ok`)
  }

  await browser.close()
  // The webm files are the recording, not a deliverable; keep the folder tidy.
  for (const file of readdirSync(raw)) if (file.endsWith('.webm')) rmSync(join(raw, file), { force: true })
  await writeFile(
    join(directory, 'upload.csv'),
    ['file,title', ...written.map(({ file, title }) => `${file},"${title.replace(/"/g, '""')}"`)].join('\n'),
  )
  console.log(`done: ${written.length}/${games.length} clips in ${directory}`)
}

await main()
