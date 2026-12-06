/**
 * Bakes the shelf's app icons into static files.
 *
 * A tile used to ask `/api/app-icon/<code>`, which is a Pages Function: one
 * counted Worker request per tile, every time a browser without the icon in its
 * cache drew the shelf. Fourteen tiles is fourteen requests for pictures that
 * never change. Built here, they are ordinary static assets — the CDN answers
 * them, the Worker is never run, and the free plan's daily budget is spent on
 * games instead of favicons.
 *
 * The route stays as the fallback (a tile added without a rebuild, or a build
 * that ran offline), so a missing file degrades rather than breaking. Nothing
 * here fails the build: a favicon is a decoration.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { iconCodeFor, INK_SITES } from '../src/shared/sites'

const OUT_DIR = path.join('dist', 'client', 'app-icons')
const CONCURRENCY = 8
const TIMEOUT_MS = 8_000

function hostOf(url?: string): string {
  if (!url) return ''
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return ''
  }
}

async function fetchIcon(host: string): Promise<Buffer | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetch(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`, {
      headers: { accept: 'image/*' },
      signal: controller.signal,
    })
    if (!response.ok) return null
    const type = (response.headers.get('content-type') || '').split(';')[0].toLowerCase()
    if (!type.startsWith('image/')) return null
    const bytes = Buffer.from(await response.arrayBuffer())
    // A favicon service answers a placeholder micro-image for hosts it has
    // never seen; that is worse than the tile's monogram, so it is dropped.
    if (bytes.byteLength < 400 || bytes.byteLength > 200_000) return null
    return bytes
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function main(): Promise<void> {
  const wanted = new Map<string, string>()
  for (const site of INK_SITES) {
    // A bundled icon is already a static file; nothing to fetch for it.
    if (site.icon) continue
    const host = hostOf(site.url)
    if (host) wanted.set(iconCodeFor(host), host)
  }
  if (!wanted.size) return

  await mkdir(OUT_DIR, { recursive: true })
  const entries = [...wanted]
  let written = 0

  for (let index = 0; index < entries.length; index += CONCURRENCY) {
    const batch = entries.slice(index, index + CONCURRENCY)
    await Promise.all(
      batch.map(async ([code, host]) => {
        const icon = await fetchIcon(host)
        if (!icon) return
        // Two builds can share this folder (an editor and a terminal, say), and
        // one of them emptying `dist/client` mid-run is not a reason to fail the
        // other's build: a missing icon only costs a tile its picture.
        try {
          await writeFile(path.join(OUT_DIR, `${code}.png`), icon)
          written += 1
        } catch {
          await mkdir(OUT_DIR, { recursive: true }).catch(() => {})
          await writeFile(path.join(OUT_DIR, `${code}.png`), icon).catch(() => {})
        }
      }),
    )
  }

  const tag = written === entries.length ? '' : ` (${entries.length - written} left to the Worker route)`
  console.log(`app icons: ${written}/${entries.length} baked static${tag}`)
}

await main()
