// Ink's service worker. __STET_VERSION__ is replaced at build time by
// scripts/postbuild.mjs with a hash of the build, so each deploy uses fresh
// caches and old ones are removed on activate.
//
// Strategy:
// - navigations: network first, then the cached page or the cached shell. A
//   fresh online load always gets the current HTML, so a redeploy cannot leave
//   anyone on a dead shell.
// - API GETs: network only. API responses can contain another account's
//   conversations or images on a shared browser profile, so they are never
//   written into the origin-wide Cache Storage. Synthetic offline responses
//   carry x-stet-offline: 1 so the app can show its offline indicator.
// - API writes (including the chat stream): pass through untouched online. If
//   the network is down they get a JSON 503, so the composer can keep the draft
//   and show a non-fatal message instead of a browser network error.
// - static assets: cache first (they are content-hashed), fetched and stored
//   on first use.
// - a proxied game's own files: cache first for two weeks, keyed by the file's
//   address rather than the session token, so the second and third play of the
//   same game cost the server nothing. This is the difference between a
//   handler costing forty requests on every play and costing forty once.
//
// The install step precaches the complete built shell, including every hashed
// JS/CSS/font file referenced by index.html. Without those assets an offline
// page would have the HTML but no app to render it.
const VERSION = '__STET_VERSION__'
const SHELL = `stet-shell-${VERSION}`
const ASSETS = `stet-assets-${VERSION}`
const OFFLINE_HEADER = 'x-stet-offline'
// Replaced by scripts/postbuild.mjs with the emitted shell and asset URLs.
const SHELL_URLS = __STET_PRECACHE__
// A classroom filter does not fail the request: it answers with its own warning
// page, a 403 or a 200 that is not Ink. That page is what a student actually
// sees when an address gets blocked, and it names the category rather than the
// site. Ink's own page stands in for it instead. Every page Ink serves carries
// this marker, so a response without it came from something in the middle.
// Pages serves this file at `/blocked` (it redirects the `.html` form), so the
// key and the navigation check use the address that answers 200 directly.
const BLOCKED_URL = '/blocked'
const INK_MARKER = /name="ink-app"/i

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL)
      await Promise.all(
        SHELL_URLS.map(async (url) => {
          try {
            const response = await fetch(url, { cache: 'reload' })
            if (response.ok) await cache.put(url, response)
          } catch {
            /* one missing shell file must not block the install */
          }
        }),
      )
      // Kept in the versioned shell cache so a new build replaces the page and
      // an old one is removed with the rest on activate. It has no assets of
      // its own: a blocked network would fail to fetch them anyway.
      try {
        const blocked = await fetch(BLOCKED_URL, { cache: 'reload' })
        if (blocked.ok) await cache.put(BLOCKED_URL, blocked)
      } catch {
        /* the copy already in this cache is still usable */
      }
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set([SHELL, ASSETS])
      const names = await caches.keys()
      await Promise.all(
        names
          .filter(
            (name) =>
              (name.startsWith('stet-') && !keep.has(name)) ||
              (name.startsWith('ink-game-files-') && name !== GAME_CACHE),
          )
          .map((name) => caches.delete(name)),
      )
      await self.clients.claim()
    })(),
  )
})

// A proxied game asks for its files through the capability path
// (/api/web-proxy/<token>/p/<site>/<file>). The token changes every session, so
// the key is everything after it: the same file from the same site is one entry
// whichever session asked. Two weeks, twelve megabytes a file, four hundred
// files, oldest dropped first, so a shared school Chromebook never runs out of
// storage for the sake of a game it played last month.
const GAME_CACHE = 'ink-game-files-v2'
// A fortnight held roughly two games' worth of files, so a device that plays
// three was downloading the oldest one again every visit. Nothing about a game
// file changes under its address, and a month is longer than any school week.
const GAME_TTL = 30 * 24 * 60 * 60 * 1000
// A Unity build's data file is often past a dozen megabytes; those were the
// largest files a play asked for and the ones that kept being asked for again.
const GAME_FILE_MAX = 32 * 1024 * 1024
const GAME_FILES_MAX = 1200
// Trimmed below the cap in one pass rather than one file per insert: at a
// twelve-hundred-entry cache, scanning on every new file costs more than the
// files it is making room for.
const GAME_FILES_TARGET = 960
const GAME_KEPT_AT = 'x-ink-kept-at'
// A browsed site can ship a new app.js under the address the old one had, so a
// script or a stylesheet from one is never kept: the art, the fonts, the audio
// and the engine binaries under a fixed address are (see `FILE` in
// public/game-sw.js, which makes the same distinction for the same reason).
const GAME_FILE =
  /\.(?:wasm|data|unityweb|bin|atlas|pack|bytes|mem|symbols|glb|gltf|ktx2|basis|woff2?|ttf|otf|eot|png|jpe?g|gif|svg|webp|avif|ico|mp3|ogg|wav|m4a)$/i
// A Poki release lives under its own version segment, so nothing below it can
// change under the same address: there, scripts and data are as keepable as art.
const POKI_FILE = /\.(?:js|mjs|css|json|wasm|data|unityweb|bin|atlas|pack|bytes|mem|symbols|glb|gltf|ktx2|basis|woff2?|ttf|otf|eot|png|jpe?g|gif|svg|webp|avif|ico|mp3|ogg|wav|m4a|txt|xml)$/i
// An engine that asks for `…/level1` or `…/audio?track=3` names no extension at
// all, so the list above missed exactly the files it then refetched on every
// visit. The type the host answered with is the better test, and a document or
// a JSON response is still left live: those can answer differently tomorrow.
const GAME_TYPE = /^(?:image|font|audio|video)\/|^application\/(?:wasm|x-font|octet-stream|gltf-binary|vnd\.unityweb|unity)/i

// Poki's own files are asked for through the same trick: the game's id and
// version are in the path, the session token in front of them is not part of
// what the file is. Without this a new session was a new address for every file
// of a game the same device had already played.
const gameKeyFor = (url) =>
  new URL(
    `${url.pathname
      .replace(/^\/api\/web-proxy\/[0-9a-f]{48}/, '/api/web-proxy')
      .replace(/^\/api\/poki-game\/[0-9a-f]{48}/, '/api/poki-game')}${url.search}`,
    url.origin,
  ).href

async function keepGameFile(key, response) {
  if (!response.ok) return
  const body = await response.blob()
  if (!body.size || body.size > GAME_FILE_MAX) return
  const headers = new Headers(response.headers)
  headers.set(GAME_KEPT_AT, String(Date.now()))
  const cache = await caches.open(GAME_CACHE)
  await cache.put(key, new Response(body, { status: response.status, statusText: response.statusText, headers }))

  const keys = await cache.keys()
  if (keys.length <= GAME_FILES_MAX) return
  const dated = []
  for (const request of keys) {
    const held = await cache.match(request)
    dated.push([Number(held?.headers.get(GAME_KEPT_AT) ?? 0), request])
  }
  dated.sort((a, b) => a[0] - b[0])
  for (const [, request] of dated.slice(0, keys.length - GAME_FILES_TARGET)) await cache.delete(request)
}

async function cacheFirstGameFile(event, request, url) {
  const key = gameKeyFor(url)
  try {
    const cache = await caches.open(GAME_CACHE)
    const held = await cache.match(key)
    if (held) {
      const keptAt = Number(held.headers.get(GAME_KEPT_AT) ?? 0)
      if (keptAt && Date.now() - keptAt < GAME_TTL) return held
    }
    const response = await fetch(request)
    const type = (response.headers.get('content-type') || '').toLowerCase()
    const pattern = url.pathname.startsWith('/api/poki-game/') ? POKI_FILE : GAME_FILE
    if (response.ok && (pattern.test(url.pathname) || GAME_TYPE.test(type))) {
      event.waitUntil(keepGameFile(key, response.clone()).catch(() => {}))
    }
    return response
  } catch (error) {
    const held = await caches.match(key)
    if (held) return held
    throw error
  }
}

const isApi = (url) => url.pathname.startsWith('/api/')
const isStatic = (url) => url.pathname.startsWith('/assets/') || /\.(?:css|js|mjs|woff2?|ttf|png|svg|ico|webmanifest|json)$/i.test(url.pathname)

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** A network handoff can fail the first request while the browser is online. */
async function fetchWithRetry(request) {
  try {
    return await fetch(request)
  } catch {
    await wait(350)
    return fetch(request)
  }
}

function offlineJson(message) {
  return new Response(JSON.stringify({ error: 'offline', message }), {
    status: 503,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', [OFFLINE_HEADER]: '1' },
  })
}

function fromCache(response) {
  const headers = new Headers(response.headers)
  headers.set(OFFLINE_HEADER, '1')
  headers.set('cache-control', 'no-store')
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

async function networkOnlyApi(request) {
  try {
    return await fetchWithRetry(request)
  } catch {
    return offlineJson('Not available offline.')
  }
}

// The health probe is the one API request that must reflect the network right
// now. Do not let a successful response cached before a handoff keep answering
// while the network is down, or vice versa.
async function networkOnlyHealth(request) {
  try {
    return await fetchWithRetry(request)
  } catch {
    return offlineJson('Not available offline.')
  }
}

const isHtml = (response) => (response.headers.get('content-type') || '').toLowerCase().includes('html')

/** Whether this response is an Ink page rather than a page about Ink. */
async function isInkPage(response) {
  if (!isHtml(response)) return false
  try {
    return INK_MARKER.test((await response.clone().text()).slice(0, 4096))
  } catch {
    return false
  }
}

async function blockedResponse() {
  const held = await caches.match(BLOCKED_URL)
  if (held) return held
  return new Response('This Ink address is blocked on this network. Try www.inkbrowser.dpdns.org or ink.is-cool.dev.', {
    status: 403,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  })
}

async function cachedShell(request) {
  const cached = await caches.match(request)
  if (cached) return fromCache(cached)
  const shell = await caches.match('/')
  if (shell) return fromCache(shell)
  return blockedResponse()
}

async function networkFirstNavigation(request) {
  // The stand-in page's "open the saved copy" link asks for the app even though
  // the network still refuses the address.
  const wantCached = new URL(request.url).searchParams.has('offline')
  try {
    const response = await fetchWithRetry(request)
    // A filter's warning is a successful-looking HTML response that is not Ink.
    // Showing it is the thing being avoided, and caching it would make it the
    // shell for good, so it is answered with Ink's page and never stored.
    if (isHtml(response) && !(await isInkPage(response))) return blockedResponse()
    if (response.ok) {
      const cache = await caches.open(SHELL)
      await cache.put(request, response.clone()).catch(() => {})
    }
    return response
  } catch {
    // No answer at all: the address is blocked at DNS or offline. A device that
    // has loaded Ink before still has the app, so "open the saved copy" works.
    return wantCached ? cachedShell(request) : blockedResponse()
  }
}

async function cacheFirstAsset(request) {
  const cached = await caches.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) {
    const cache = await caches.open(ASSETS)
    await cache.put(request, response.clone()).catch(() => {})
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname === '/sw.js') return
  // The stand-in page itself carries no marker, so it must not be run through
  // the check above that decides whether a response is Ink.
  if (url.pathname === BLOCKED_URL) return
  // The proxied site space belongs to the /service/ worker. A frame inside a
  // proxied page can end up seen by this worker instead, and answering a site's
  // own request with the app's 404 for /service/ paths leaves the frame empty.
  // Never touch that here.
  if (url.pathname.startsWith('/service/')) return
  // A Poki game's files: same treatment as a web-proxied game's, because the
  // session token in front of the game id made every visit a cold download of a
  // game the device had already played. The wrapper document and Poki's own CDN
  // (no token in its path, so the browser already keeps it) stay live.
  if (url.pathname.startsWith('/api/poki-game/')) {
    if (request.method === 'GET' && !request.headers.get('range') && /^\/api\/poki-game\/[0-9a-f]{48}\//.test(url.pathname)) {
      event.respondWith(cacheFirstGameFile(event, request, url))
    }
    return
  }
  if (url.pathname.startsWith('/api/poki-')) return
  // A proxied page's files are the exception: keeping them is the point. The
  // document itself carries the session and stays live, and a range request is
  // a seek inside a media file rather than a file worth keeping.
  if (url.pathname.startsWith('/api/web-proxy/')) {
    if (request.method === 'GET' && url.pathname.includes('/p/') && !request.headers.get('range')) {
      event.respondWith(cacheFirstGameFile(event, request, url))
    }
    return
  }

  if (request.method !== 'GET') {
    if (!isApi(url)) return
    // A chat send carries a client message id, so replaying it after a failed
    // handoff cannot create a duplicate turn. Other writes are never retried
    // because they do not all have an idempotency key.
    const retryable = url.pathname === '/api/chat' && request.headers.get('x-stet-idempotent') === '1'
    const retry = retryable ? request.clone() : null
    event.respondWith(
      (async () => {
        try {
          return await fetch(request)
        } catch (error) {
          if (error && error.name === 'AbortError') throw error
          if (retry) {
            await wait(400)
            try {
              return await fetch(retry)
            } catch (retryError) {
              if (retryError && retryError.name === 'AbortError') throw retryError
            }
          }
          return offlineJson(
            url.pathname === '/api/proxy/session'
              ? 'Could not reach Ink to start the proxy. Check your connection and try again.'
              : "Couldn't send that message. Check your connection and try again.",
          )
        }
      })(),
    )
    return
  }

  if (isApi(url)) {
    event.respondWith(url.pathname === '/api/health' ? networkOnlyHealth(request) : networkOnlyApi(request))
    return
  }
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request))
    return
  }
  if (isStatic(url)) {
    event.respondWith(cacheFirstAsset(request))
  }
})
