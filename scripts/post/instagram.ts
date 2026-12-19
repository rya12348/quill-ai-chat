/**
 * Posts a day's Shorts queue to Instagram as Reels.
 *
 * Run by `.github/workflows/shorts.yml` next to the YouTube step, so the same
 * clips go to both places without any computer being on. Instagram will not take
 * an upload: Meta fetches the video itself from a public URL, so each clip is put
 * on a temporary file host first (litterbox, free and keyless, which keeps a file
 * for an hour — long enough for Meta to pull it) and published from that link.
 *
 * The account must be a professional one (Business or Creator); the API cannot
 * post to a personal account. An app in development may post to accounts whose
 * owner has a role on the app, which is why this needs no review for one channel.
 *
 *   npx tsx scripts/post/instagram.ts --count 12
 *   npx tsx scripts/post/instagram.ts --dir shorts/2026-12-04 --dry-run
 *
 * `ops/instagram-posted.json` keeps a clip from being posted twice (the workflow
 * commits it), and the account's own publishing quota is read before the first
 * attempt so a full day does not turn into a wall of errors.
 */
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { linkPart, linkPartHeading } from '../../src/shared/ad-links'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const GRAPH = 'https://graph.instagram.com/v23.0'
const HOST = 'https://litterbox.catbox.moe/resources/internals/api.php'
const STATE = join(ROOT, 'ops', 'instagram-posted.json')

const args = process.argv.slice(2)
const flag = (name: string, fallback: string): string => {
  const index = args.indexOf(`--${name}`)
  return index > -1 && args[index + 1] ? args[index + 1] : fallback
}
const DRY = args.includes('--dry-run')
const DATE = flag('date', new Date().toISOString().slice(0, 10))
const DIRECTORY = flag('dir', join(ROOT, 'shorts', DATE))
const COUNT = Math.max(1, Math.min(20, Number(flag('count', '12')) || 12))

type Entry = { file: string; title: string }
type State = { posted: Record<string, { mediaId: string; at: string; url: string }> }

/** The account's own 24-hour posting quota, which is separate from any app limit. */
class PostLimitReached extends Error {}

async function loadState(): Promise<State> {
  try {
    return JSON.parse(await readFile(STATE, 'utf8')) as State
  } catch {
    return { posted: {} }
  }
}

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

function credentials(): { userId: string; token: string } {
  const userId = process.env.IG_USER_ID
  const token = process.env.IG_ACCESS_TOKEN
  if (!userId || !token) {
    throw new Error('IG_USER_ID and IG_ACCESS_TOKEN must be set (see scripts/post/instagram-auth.mjs)')
  }
  return { userId, token }
}

async function graph<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${GRAPH}${path}`, init)
  const body = (await response.json().catch(() => ({}))) as {
    error?: { message?: string; code?: number; error_subcode?: number }
  } & Record<string, unknown>
  if (!response.ok || body.error) {
    const message = body.error?.message ?? `HTTP ${response.status}`
    if (/limit/i.test(message)) throw new PostLimitReached(message)
    throw new Error(message.slice(0, 300))
  }
  return body as T
}

/** Meta pulls the video from this URL, so the clip goes to a public host first. */
async function host(file: string): Promise<string> {
  const form = new FormData()
  form.set('reqtype', 'fileupload')
  form.set('time', '1h')
  form.set('fileToUpload', new Blob([await readFile(file)], { type: 'video/mp4' }), basename(file))
  const response = await fetch(HOST, { method: 'POST', body: form })
  const text = (await response.text()).trim()
  if (!response.ok || !text.startsWith('http')) throw new Error(`host failed ${response.status}: ${text.slice(0, 120)}`)
  return text
}

/**
 * The clip's caption plus its share of all the links. Newer captions already
 * carry the share; older ones and fallback titles get it added here so every
 * clip in a day still covers its part of the full list.
 */
async function caption(file: string, title: string, slot: number, total: number): Promise<string> {
  let base: string
  try {
    const own = (await readFile(file.replace(/\.mp4$/, '.txt'), 'utf8')).trim()
    base = own.includes('#') ? own : `${own}\n\n#shorts #reels #unblockedgames #schoolchromebook`
  } catch {
    base = `${title}\n\n#shorts #reels #unblockedgames #schoolchromebook`
  }
  const part = linkPart(slot, total)
  if (part.some((url) => !base.includes(url))) {
    const block = [linkPartHeading(slot, total), ...part].join('\n')
    const tags = base.lastIndexOf('\n#')
    base = tags > -1 ? `${base.slice(0, tags)}\n\n${block}${base.slice(tags)}` : `${base}\n\n${block}`
  }
  return base.slice(0, 2200)
}

/** The queue's clip number is its slot in the split, even on a resumed run. */
function clipSlot(file: string, fallback: number): number {
  const order = /^(\d+)-/.exec(file)
  return order ? Number(order[1]) - 1 : fallback
}

const queue = await readQueue()
await mkdir(dirname(STATE), { recursive: true })
const state = await loadState()

const pending = queue.filter((entry) => !state.posted[`${DATE}/${entry.file}`]).slice(0, COUNT)
console.log(`instagram: ${pending.length} of ${queue.length} clips to post from ${DIRECTORY}`)

if (DRY) {
  for (const [index, entry] of pending.entries()) {
    console.log(`  ${entry.file} -> ${await caption(join(DIRECTORY, entry.file), entry.title, clipSlot(entry.file, index), queue.length)}`)
  }
  process.exit(0)
}

if (!pending.length) {
  console.log('nothing to do')
  process.exit(0)
}

const { userId, token } = credentials()
const auth = { authorization: `Bearer ${token}` }

/** Stop before the first failure if the account has already posted its fill. */
const limit = await graph<{ data?: { quota_usage?: number; config?: { quota_total?: number } }[] }>(
  `/${userId}/content_publishing_limit?fields=quota_usage,config&access_token=${encodeURIComponent(token)}`,
)
const usage = limit.data?.[0]
if (usage?.config?.quota_total != null && (usage.quota_usage ?? 0) >= usage.config.quota_total) {
  console.log(`instagram: the account has used its ${usage.config.quota_total} posts for today, the rest wait for tomorrow`)
  process.exit(0)
}

let posted = 0
let failed = 0

for (const [index, entry] of pending.entries()) {
  const path = join(DIRECTORY, entry.file)
  try {
    if (!(await stat(path)).size) throw new Error('empty file')

    const url = await host(path)
    const container = await graph<{ id: string }>(`/${userId}/media`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        media_type: 'REELS',
        video_url: url,
        caption: await caption(path, entry.title, clipSlot(entry.file, index), queue.length),
        share_to_feed: 'true',
        access_token: token,
      }),
    })

    let ready = false
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const status = await graph<{ status_code?: string }>(
        `/${container.id}?fields=status_code&access_token=${encodeURIComponent(token)}`,
      )
      if (status.status_code === 'FINISHED') {
        ready = true
        break
      }
      if (status.status_code === 'ERROR') throw new Error('Instagram could not process the clip')
      await new Promise((resolve) => setTimeout(resolve, 5000))
    }
    if (!ready) throw new Error('Instagram did not finish processing in five minutes')

    const published = await graph<{ id: string }>(`/${userId}/media_publish`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ creation_id: container.id, access_token: token }),
    })

    state.posted[`${DATE}/${entry.file}`] = { mediaId: published.id, at: new Date().toISOString(), url }
    await writeFile(STATE, JSON.stringify(state, null, 2))
    posted += 1
    console.log(`  ${posted}/${pending.length} ${entry.file} -> ${published.id}`)
  } catch (error) {
    if (error instanceof PostLimitReached) {
      console.log(`instagram: the account's daily posting limit is used up, ${pending.length - index} clips wait for tomorrow`)
      break
    }
    failed += 1
    console.error(`  ${entry.file} FAILED: ${error instanceof Error ? error.message : String(error)}`)
  }
}

console.log(`instagram: ${posted} posted, ${failed} failed`)
if (failed) process.exitCode = 1
