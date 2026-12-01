/**
 * Bake the games shelf's covers.
 *
 * Each game's page carries its own cover as `og:image`; this downloads that art
 * once into `public/game-covers/<slug>.jpg`, so a tile is one request to Ink and
 * nothing to Poki's image host. Run it after adding a game to `CATALOG`:
 *
 *   npx tsx scripts/fetch-poki-covers.ts
 *
 * Existing files are skipped; pass `--force` to refetch everything.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { CATALOG } from '../src/shared/games'

const OUT_DIR = fileURLToPath(new URL('../public/game-covers/', import.meta.url))
const FORCE = process.argv.includes('--force')
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36'

/** `og:image`, whichever order the attributes are written in. */
function ogImage(html: string): string | undefined {
  const ordered = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
  if (ordered) return ordered[1]
  const reversed = html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)
  return reversed?.[1]
}

/** Ask the CDN for a tile-sized JPEG instead of the 1200x630 social crop. */
function tileSized(url: string): string {
  return url.replace(
    /^(https:\/\/img\.poki-cdn\.com\/cdn-cgi\/image\/)[^/]+\//,
    '$1quality=72,width=512,height=384,fit=cover,format=jpeg,anim=false/',
  )
}

await mkdir(OUT_DIR, { recursive: true })

let saved = 0
const missed: string[] = []

for (const game of CATALOG) {
  const file = `${OUT_DIR}${game.slug}.jpg`
  if (!FORCE && existsSync(file)) continue

  try {
    const page = await fetch(`https://poki.com/en/g/${game.slug}`, {
      headers: { 'user-agent': USER_AGENT, accept: 'text/html' },
    })
    if (!page.ok) throw new Error(`page ${page.status}`)
    const html = await page.text()
    const art = ogImage(html)
    if (!art) throw new Error('no og:image')

    const image = await fetch(tileSized(art), {
      headers: { 'user-agent': USER_AGENT, referer: 'https://poki.com/' },
    })
    if (!image.ok) throw new Error(`cover ${image.status}`)
    const bytes = new Uint8Array(await image.arrayBuffer())
    if (bytes.byteLength < 2000) throw new Error(`cover too small (${bytes.byteLength}b)`)
    await writeFile(file, bytes)
    saved += 1
    console.log(`ok   ${game.slug}  ${Math.round(bytes.byteLength / 1024)}kb`)
  } catch (error) {
    missed.push(game.slug)
    console.log(`miss ${game.slug}  ${error instanceof Error ? error.message : String(error)}`)
  }
}

console.log(`\n${saved} saved, ${missed.length} missing${missed.length ? `: ${missed.join(', ')}` : ''}`)
