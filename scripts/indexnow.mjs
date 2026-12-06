/**
 * Tells the search engines that take a ping about every game page.
 *
 * `/play/<slug>` is generated after `postbuild`, so it is outside `public/` and
 * outside anything a crawler discovers by itself: 464 pages that only exist once
 * somebody reads `sitemap-games.xml`. Bing, Yandex, Naver, Seznam and Yep accept
 * IndexNow, which is a POST of the URLs plus a key that has to be published at
 * `<origin>/<key>.txt` — the origin serving the key is the proof it is yours.
 *
 * Google has no equivalent endpoint. It reads the sitemap and nothing else, so
 * this script is half of the job; Search Console is the other half.
 *
 * Run it after a deploy, never before: the key file and the pages are only live
 * once Pages has them.
 *
 *   node scripts/indexnow.mjs            # submit every /play/ page
 *   node scripts/indexnow.mjs --dry      # print what would be sent
 */
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ORIGIN = 'https://www.inkbrowser.dpdns.org'
const ENDPOINT = 'https://api.indexnow.org/indexnow'
const PUBLIC = fileURLToPath(new URL('../public', import.meta.url))

/** IndexNow's own ceiling for one request. */
const MAX_URLS = 10_000

async function key() {
  const files = await readdir(PUBLIC)
  for (const name of files) {
    // `<key>.txt`, where the key is the 8–128 characters IndexNow allows.
    const match = name.match(/^([0-9a-f]{8,128})\.txt$/)
    if (!match) continue
    const value = (await readFile(`${PUBLIC}/${name}`, 'utf8')).trim()
    if (value !== match[1]) continue
    return { value, location: `${ORIGIN}/${name}` }
  }
  throw new Error(
    'No IndexNow key in public/: expected a <key>.txt whose contents match its own name.',
  )
}

async function gameUrls() {
  const response = await fetch(`${ORIGIN}/sitemap-games.xml`, { headers: { 'user-agent': 'ink-indexnow' } })
  if (!response.ok) throw new Error(`sitemap-games.xml answered ${response.status}`)
  const xml = await response.text()
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1].trim())
  if (urls.length === 0) throw new Error('sitemap-games.xml listed no URLs')
  return urls
}

const dry = process.argv.includes('--dry')
const { value, location } = await key()
const urls = await gameUrls()

console.log(`${urls.length} game pages, key ${value} at ${location}`)

if (dry) {
  for (const url of urls.slice(0, 5)) console.log(`  ${url}`)
  console.log(`  … and ${Math.max(0, urls.length - 5)} more (dry run, nothing sent)`)
} else {
  const body = {
    host: new URL(ORIGIN).host,
    key: value,
    keyLocation: location,
    urlList: urls.slice(0, MAX_URLS),
  }
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  // 200 accepted, 202 accepted-pending-key-validation: both mean the URLs were
  // taken. 403 is the key not matching the file, which is the only one that
  // needs a person.
  console.log(`IndexNow answered ${response.status}${text ? `: ${text.slice(0, 200)}` : ''}`)
  if (response.status !== 200 && response.status !== 202) process.exitCode = 1
}
