/**
 * The service worker for a proxied game's own files.
 *
 * It is served from `/api/web-proxy/sw.js` and registers with the whole game
 * host as its scope, because the files arrive under two prefixes there
 * (`/api/web-proxy/…/p/` and `/api/poki-cdn/…`). Its fetch handler ignores
 * every address that is not one of those two, so a page, an API call or a
 * navigation never passes through it. That scope matters: the app's own service worker cannot help
 * here, because a game runs on the game host (pxy.…) rather than on the site's
 * origin, and the app worker never sees those requests at all.
 *
 * The problem it solves is the daily request budget. Every session mints a new
 * capability token, so the same texture has a different address each visit and
 * the browser's own cache never gets to answer. A file is therefore fetched
 * through the Worker again and again, and on the free plan each of those is a
 * counted request. This worker keys on the request as it stands for that
 * session, keeps what it fetched for two weeks, and answers the next play from
 * the device instead of the network.
 *
 * What it will not do: touch a navigation, a POST, a range request (a video
 * seek), or anything outside its scope. Anything it does not recognise is
 * passed through untouched, so a game it has never seen behaves exactly as it
 * did before this worker existed.
 *
 * Kill switch: the browser re-fetches this script on navigation. Replacing what
 * is served at the same address with a version that unregisters and empties the
 * caches switches the whole thing off without asking anyone to clear anything.
 */
export const GAME_SW_SOURCE = `
const CACHE = 'ink-pxy-files-v1'
const TTL = 14 * 24 * 60 * 60 * 1000
const MAX_FILE = 12 * 1024 * 1024
const MAX_FILES = 400
const AT = 'x-ink-kept-at'
// Engine binaries, models, fonts, images and audio: the large, content-addressed
// files that make up most of a game and practically never change under a fixed
// address. Scripts, styles and data (js, css, json, txt, xml) are deliberately
// absent: a site that ships a new app.js must never be served an old one.
const FILE = /\\.(?:wasm|data|unityweb|bin|atlas|pack|bytes|mem|symbols|glb|gltf|ktx2|basis|woff2?|ttf|otf|eot|png|jpe?g|gif|svg|webp|avif|ico|mp3|ogg|wav|m4a)$/i

self.addEventListener('install', () => {
  void self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys()
      await Promise.all(
        names
          .filter((name) => name.indexOf('ink-pxy-files-') === 0 && name !== CACHE)
          .map((name) => caches.delete(name)),
      )
      await self.clients.claim()
    })(),
  )
})

async function keep(cache, request, response) {
  if (!response.ok || response.type === 'opaque') return
  const body = await response.blob()
  if (!body.size || body.size > MAX_FILE) return
  const headers = new Headers(response.headers)
  headers.set(AT, String(Date.now()))
  await cache.put(request, new Response(body, { status: response.status, statusText: response.statusText, headers }))

  const keys = await cache.keys()
  if (keys.length <= MAX_FILES) return
  const dated = []
  for (const key of keys) {
    const held = await cache.match(key)
    dated.push([Number(held && held.headers.get(AT)) || 0, key])
  }
  dated.sort((a, b) => a[0] - b[0])
  for (const entry of dated.slice(0, keys.length - MAX_FILES)) await cache.delete(entry[1])
}

async function serve(event, request) {
  const cache = await caches.open(CACHE)
  const held = await cache.match(request)
  if (held) {
    const keptAt = Number(held.headers.get(AT)) || 0
    if (keptAt && Date.now() - keptAt < TTL) return held
  }
  const response = await fetch(request)
  if (response.ok) event.waitUntil(keep(cache, request, response.clone()).catch(() => {}))
  return response
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  if (request.headers.get('range')) return
  const url = new URL(request.url)
  if (url.origin !== location.origin) return
  // Two shapes reach the game host's files: a proxied site's own directory
  // (/api/web-proxy/<token>/p/…) and the licence holder's CDN, which the shelf
  // points here (/api/poki-cdn/…). Everything else on this host is a page, an
  // API call or a navigation, and is left alone.
  const proxiedFile = url.pathname.indexOf('/api/web-proxy/') === 0 && url.pathname.indexOf('/p/') !== -1
  if (!proxiedFile && url.pathname.indexOf('/api/poki-cdn/') !== 0) return
  if (!FILE.test(url.pathname)) return
  event.respondWith(serve(event, request))
})
`
