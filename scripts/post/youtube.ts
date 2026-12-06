/**
 * Uploads a day's Shorts queue to YouTube.
 *
 * Run by `.github/workflows/shorts.yml`, so it does not care whether the
 * machine that made the clips is awake: the runner generates them, uploads them
 * and commits the record of what went out.
 *
 * YouTube changed the rules in November 2026: a `videos.insert` call no longer
 * forces the video private on an unaudited project, and uploads have their own
 * daily bucket of 100 calls rather than costing 1,600 units out of 10,000. A
 * 15-clip day therefore fits with room to spare, and nothing here needs an audit
 * or a paid quota increase.
 *
 * Each clip is uploaded private with a `publishAt` a little later, which is how
 * YouTube schedules a release: the video appears on the channel at that time
 * with no further call. `--count` caps a run, `--dry-run` prints the plan and
 * touches nothing, and `ops/shorts-uploaded.json` keeps a run from uploading the
 * same file twice (that file is committed by the workflow).
 *
 *   npx tsx scripts/post/youtube.ts --count 15
 *   npx tsx scripts/post/youtube.ts --dir shorts/2026-12-04 --dry-run
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const API = 'https://www.googleapis.com/upload/youtube/v3/videos'
const STATE = join(ROOT, 'ops', 'shorts-uploaded.json')
const CATEGORY_GAMING = '20'

const args = process.argv.slice(2)
const flag = (name: string, fallback: string): string => {
  const index = args.indexOf(`--${name}`)
  return index > -1 && args[index + 1] ? args[index + 1] : fallback
}
const DRY = args.includes('--dry-run')
const DATE = flag('date', new Date().toISOString().slice(0, 10))
const DIRECTORY = flag('dir', join(ROOT, 'shorts', DATE))
const COUNT = Math.max(1, Math.min(20, Number(flag('count', '15')) || 15))
/** The first clip publishes this long after the run, and the rest follow. */
const FIRST_IN_MINUTES = Math.max(0, Number(flag('first-in', '120')) || 0)
const GAP_MINUTES = Math.max(5, Number(flag('gap', '45')) || 45)

/**
 * YouTube's own per-channel 24-hour upload cap, which is separate from the API
 * project's quota and is shared with Studio and the phone app. There is nothing
 * to retry: the rest of the day's clips wait for tomorrow.
 */
class UploadLimitReached extends Error {}

type Entry = { file: string; title: string }
type State = { uploaded: Record<string, { videoId: string; at: string; publishAt: string }> }

async function loadState(): Promise<State> {
  try {
    return JSON.parse(await readFile(STATE, 'utf8')) as State
  } catch {
    return { uploaded: {} }
  }
}

/** `upload.csv` is `file,title`, with the title quoted because it holds commas. */
async function readQueue(): Promise<Entry[]> {
  const csv = await readFile(join(DIRECTORY, 'upload.csv'), 'utf8')
  return csv
    .split(/\r?\n/)
    .slice(1)
    .map((line) => {
      const match = /^([^,]+),"(.*)"\s*$/.exec(line)
      if (match) return { file: match[1], title: match[2] }
      const plain = line.split(',')
      return plain.length > 1 ? { file: plain[0], title: plain.slice(1).join(',').trim() } : null
    })
    .filter((entry): entry is Entry => Boolean(entry?.file && entry.title))
}

async function accessToken(): Promise<string> {
  const clientId = process.env.YT_CLIENT_ID
  const clientSecret = process.env.YT_CLIENT_SECRET
  const refreshToken = process.env.YT_REFRESH_TOKEN
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('YT_CLIENT_ID, YT_CLIENT_SECRET and YT_REFRESH_TOKEN must be set (see scripts/post/youtube-auth.mjs)')
  }
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  })
  const body = (await response.json().catch(() => ({}))) as { access_token?: string; error_description?: string; error?: string }
  if (!response.ok || !body.access_token) {
    throw new Error(`token exchange failed (${response.status}): ${body.error_description ?? body.error ?? 'unknown error'}`)
  }
  return body.access_token
}

/**
 * A resumable upload in the two calls it actually needs: ask for a session, then
 * PUT the bytes to the URL it answers with. A single-shot multipart upload does
 * the same thing in one request but has to hold the whole body in memory twice;
 * these clips are a few megabytes, so the difference is only which one is easier
 * to read.
 */
async function upload(token: string, file: Buffer, meta: unknown): Promise<string> {
  const init = await fetch(`${API}?uploadType=resumable&part=snippet,status`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json; charset=UTF-8',
      'x-upload-content-type': 'video/mp4',
      'x-upload-content-length': String(file.byteLength),
    },
    body: JSON.stringify(meta),
  })
  if (!init.ok) {
    const text = (await init.text()).slice(0, 300)
    if (text.includes('uploadLimitExceeded')) throw new UploadLimitReached('channel daily upload limit reached')
    throw new Error(`start failed ${init.status}: ${text}`)
  }
  const location = init.headers.get('location')
  if (!location) throw new Error('start answered without an upload URL')

  const send = await fetch(location, { method: 'PUT', headers: { 'content-type': 'video/mp4' }, body: file })
  if (!send.ok) throw new Error(`upload failed ${send.status}: ${(await send.text()).slice(0, 300)}`)
  const body = (await send.json().catch(() => ({}))) as { id?: string }
  if (!body.id) throw new Error('upload answered without a video id')
  return body.id
}

/**
 * Every address the site answers on, each one answered 200 for `/` and
 * `/api/version` on 2026-12-05.
 *
 * A school filter blocks the hostname it was told about; it does not generalise
 * to the next letter, which is why all twenty-six single-letter names are here
 * beside the descriptive ones. The owner's wording is kept and only the list is
 * extended: one address in a clip serves the people whose network blocked the
 * others, and a filter that has learned `www` has usually not learned `q`.
 *
 * Left out on purpose, so a clip never sends someone to a dead or broken page:
 * `pxy.…` answers proxy routes only (its home page is not the app), the old
 * worker host answers 404, `ink.is-a-good.dev` no longer resolves, and the
 * `7394.jo3.org` names fail their certificate (curl exit 35).
 */
const DPNDS_HOSTS = [
  'www',
  ...'abcdefghijklmnopqrstuvwxyz',
  'app',
  'go',
  'open',
  'arc',
  'games',
  'play',
  'hub',
  'talk',
]

const AD_BLOCK = [
  'UNBLOKCKED GAME WEBSITE URLS',
  ...DPNDS_HOSTS.map((host) => `https://${host}.inkbrowser.dpdns.org`),
  'https://ink.runs-on.dev',
  'https://ink.runs-at.dev',
  'https://inkapp.weblet.tech',
  // Names on roots that are not a DDNS or free-subdomain family a filter has
  // already learned. `ink.is-cool.dev` is left out: it answers fine but the
  // school blocked it, so a clip would send people to a dead page.
  'https://inkgames.us.ci',
  'https://inkgames.cc.cd',
  'https://inkgames.ccwu.cc',
].join(' ')

/** The block appended under every clip: the link, then the owner's exact list. */
function footer(): string {
  return [
    '',
    'Play here: https://www.inkbrowser.dpdns.org',
    '',
    AD_BLOCK,
    '',
    'Every game as plain links: https://www.inkbrowser.dpdns.org/l/',
    '',
    '#shorts #unblockedgames #school #games',
  ].join('\n')
}

/** The clip's own `.txt` caption, written next to it by the generator. */
async function description(file: string, title: string): Promise<string> {
  let base = `${title}\n\nhttps://www.inkbrowser.dpdns.org/l`
  try {
    base = await readFile(file.replace(/\.mp4$/, '.txt'), 'utf8')
  } catch {
    // No caption beside the clip: the title and the link are enough.
  }
  // YouTube caps a description at 5000 characters; the footer is the part that
  // must survive, so the caption is what gets trimmed.
  const room = 5000 - footer().length - 2
  return `${base.slice(0, Math.max(0, room)).trim()}\n${footer()}`
}

const queue = await readQueue()
await mkdir(dirname(STATE), { recursive: true })
const state = await loadState()

const pending = queue.filter((entry) => !state.uploaded[`${DATE}/${entry.file}`]).slice(0, COUNT)
console.log(`youtube: ${pending.length} of ${queue.length} clips to upload from ${DIRECTORY}`)

if (DRY) {
  for (const [index, entry] of pending.entries()) {
    const publishAt = new Date(Date.now() + (FIRST_IN_MINUTES + index * GAP_MINUTES) * 60_000).toISOString()
    console.log(`  ${entry.file} -> ${entry.title} (publish ${publishAt})`)
  }
  process.exit(0)
}

if (!pending.length) {
  console.log('nothing to do')
  process.exit(0)
}

const token = await accessToken()
let uploaded = 0
let failed = 0

for (const [index, entry] of pending.entries()) {
  const path = join(DIRECTORY, entry.file)
  try {
    const size = (await stat(path)).size
    if (!size) throw new Error('empty file')
    const publishAt = new Date(Date.now() + (FIRST_IN_MINUTES + index * GAP_MINUTES) * 60_000).toISOString()
    const videoId = await upload(token, await readFile(path), {
      snippet: {
        title: entry.title.slice(0, 100),
        description: await description(path, entry.title),
        categoryId: CATEGORY_GAMING,
        tags: ['shorts', 'unblocked games', 'school chromebook', 'browser games'],
      },
      status: {
        privacyStatus: 'private',
        publishAt,
        selfDeclaredMadeForKids: false,
      },
    })
    state.uploaded[`${DATE}/${entry.file}`] = { videoId, at: new Date().toISOString(), publishAt }
    await writeFile(STATE, JSON.stringify(state, null, 2))
    uploaded += 1
    console.log(`  ${uploaded}/${pending.length} ${entry.file} -> ${videoId} (publish ${publishAt})`)
  } catch (error) {
    if (error instanceof UploadLimitReached) {
      console.log(`youtube: the channel's daily upload limit is used up, ${pending.length - index} clips wait for tomorrow`)
      break
    }
    failed += 1
    console.error(`  ${entry.file} FAILED: ${error instanceof Error ? error.message : String(error)}`)
  }
}

console.log(`youtube: ${uploaded} uploaded, ${failed} failed`)
if (failed) process.exitCode = 1
