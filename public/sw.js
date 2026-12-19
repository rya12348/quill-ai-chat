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
// The install step precaches the app shell and its hashed JS/CSS/font bundle,
// and nothing else: ~85 files. Precaching every static page as well made each
// new visitor fetch ~840 files, which is a Worker request each on the Pages
// deploy. A page opened later is cached on that visit.
const VERSION = '__STET_VERSION__'
// The cache names stay the same across deploys on purpose. Hashed asset names
// never change under the same address, so a new build can reuse every chunk it
// already has and fetch only the ones that changed. With a versioned name, a
// deploy made every open tab download the whole bundle again. That was
// bandwidth and install time, not the Workers quota: `_routes.json` keeps
// /assets and /fonts out of the Worker.
const SHELL = 'stet-shell'
const ASSETS = 'stet-assets'
const OFFLINE_HEADER = 'x-stet-offline'
// Replaced by scripts/postbuild.mjs with the emitted shell and asset URLs.
const SHELL_URLS = __STET_PRECACHE__
// A classroom filter does not fail the request: it answers with its own warning
// page, a 403 or a 200 of its own. That page is what a student actually sees
// when an address gets blocked, and it names the category rather than the site.
// Nothing is drawn in its place, so it is recognised and swapped here.
//
// This used to test for Ink's own marker instead, which was wrong: Ink's static
// pages (/talk/, /krillion/, the fast pages) carry no marker, so every one of
// them was replaced by the cached shell and the app opened on its home screen.
// Only a page that says it is a block is a block.
const BLOCK_PAGE =
  /\b(?:securly|lightspeed|contentkeeper|goguardian|iboss|fortiguard|barracuda|smoothwall|blocksi|classwize|dnsfilter|linewize)\b|has been blocked|site (?:is )?blocked|blocked by (?:your|the) (?:network|administrator|policy|filter)|access (?:to .{0,120})?denied/i
const BLOCK_STATUS = new Set([407, 451])

// Ad and analytics hosts, copied at build time from AD_HOSTS in
// src/worker/site-proxy.ts (scripts/postbuild.mjs does the copy). The Worker
// answers these requests itself, but every request that reaches the Worker is
// one of the free plan's hundred thousand a day. An answer from this worker is
// free, and nothing a person can see depends on it.
// The pattern's own source, written here at build time. A dev server serves this
// file as it is, and the text then matches no hostname, which is exactly the
// behaviour before this was added.
const TRACKER_SOURCE = '__INK_TRACKERS__'
const TRACKER_HOSTS = new RegExp(TRACKER_SOURCE, 'i')
// A site's own logging paths, copied at build time from TELEMETRY in
// src/worker/site-proxy.ts. They are answered here too, so a video page's
// periodic pings never reach the Worker.
const TELEMETRY_SOURCE = '__INK_TELEMETRY__'
const TELEMETRY_HOSTS = new RegExp(TELEMETRY_SOURCE, 'i')

/** The site host a proxied address names, or '' when it names none. */
function proxiedHost(url) {
  const asset = /^\/api\/web-proxy\/[0-9a-f]{48}\/p\/https?\/([^/?#]+)/.exec(url.pathname)
  if (asset) return asset[1]
  const cdn = /^\/api\/poki-cdn\/([^/?#]+)\//.exec(url.pathname)
  if (cdn) return cdn[1]
  if (/^\/api\/web-proxy\/[0-9a-f]{48}\/net$/.test(url.pathname)) {
    try {
      return new URL(url.searchParams.get('url') || '').hostname
    } catch {
      return ''
    }
  }
  return ''
}

/** The site path a proxied address names, or '' when it names none. */
function proxiedPath(url) {
  if (url.pathname.slice(-4) === '/net') {
    try {
      return new URL(url.searchParams.get('url') || '').pathname
    } catch {
      return ''
    }
  }
  const asset = /^\/api\/web-proxy\/[0-9a-f]{48}\/p\/https?\/[^/?#]+(\/[^?#]*)/.exec(url.pathname)
  if (asset) return asset[1]
  const cdn = /^\/api\/poki-cdn\/[^/?#]+(\/[^?#]*)/.exec(url.pathname)
  return cdn ? cdn[1] : ''
}

/** True when this is a request the page makes to an ad, analytics or logging host. */
function trackerRequest(url) {
  if (!url.pathname.startsWith('/api/web-proxy/') && !url.pathname.startsWith('/api/poki-cdn/')) return false
  const host = proxiedHost(url)
  if (!host) return false
  if (TRACKER_HOSTS.test(host)) return true
  return TELEMETRY_HOSTS.test(host + proxiedPath(url))
}

/** An empty answer: a valid script, image and stylesheet, and no request sent. */
function trackerAnswer(request) {
  // The type is named so the page does not log a MIME refusal for its own ad
  // script: strict checking is on, and an empty answer with no type is refused.
  const type =
    request.destination === 'script'
      ? 'text/javascript; charset=utf-8'
      : request.destination === 'style'
        ? 'text/css; charset=utf-8'
        : request.destination === 'image'
          ? 'image/gif'
          : 'text/plain; charset=utf-8'
  return new Response(null, { status: 204, headers: { 'cache-control': 'private, max-age=86400', 'content-type': type } })
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL)
      const assets = await caches.open(ASSETS)
      const wanted = SHELL_URLS.filter((url) => url !== '/')
      await Promise.all(
        SHELL_URLS.map(async (url) => {
          try {
            // The page is the one file that changes under the same address, so
            // it is always fetched. Every hashed asset is kept if this device
            // already has that exact file.
            if (url !== '/' && (await assets.match(url))) return
            const response = await fetch(url, { cache: 'reload' })
            if (!response.ok) return
            await (url === '/' ? shell : assets).put(url, response)
          } catch {
            /* one missing shell file must not block the install */
          }
        }),
      )
      // Drop chunks this build no longer ships, so the cache cannot grow with
      // every deploy. The files stay on the server until the next deploy.
      const keep = new Set(wanted)
      for (const request of await assets.keys()) {
        if (!keep.has(new URL(request.url).pathname)) await assets.delete(request)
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
// A Poki release lives under its own version segment, so every file below it
// except the document is frozen and kept; see `cacheFirstGameFile`.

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

/**
 * A subresource tag asks in `no-cors` mode, so a plain `fetch(request)` hands
 * back an opaque response that nothing can be kept from. Ask again in `cors`
 * mode, which the proxy answers with the calling origin echoed, and keep that.
 */
async function readable(request) {
  let response = await fetch(request)
  if (response.type !== 'opaque') return response
  try {
    const cors = await fetch(new Request(request.url, { mode: 'cors', credentials: 'omit', redirect: 'follow' }))
    if (cors.type !== 'opaque') return cors
  } catch {
    /* a host that refuses cors keeps its opaque answer, and nothing is kept */
  }
  return response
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
    const response = await readable(request)
    // Every file below a Poki game's id and version is frozen with that
    // release: scripts, data and packs alike. Only the document stays live.
    if (response.ok && !/\.html?$/i.test(url.pathname)) {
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

// The few API answers that belong to nobody: an app icon, the frame host's
// address and the arcade's play counts. They carry no account data, so they can
// be kept on the device like a picture or a font, and a kept answer is a Worker
// request the daily allowance never spends. Everything else under /api stays
// network-only, for the reason in the header of this file.
const API_CACHE = 'stet-api'
const API_KEPT_AT = 'x-ink-kept-at'
const DAY_MS = 24 * 3600 * 1000
const PUZZLE_KEEP_MS = 30 * DAY_MS

/** Today's date and the time left in it, in the puzzle source's timezone. */
function nyDay() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function msUntilNyMidnight() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date())
  const pick = (type) => Number((parts.find((part) => part.type === type) || {}).value || 0)
  const elapsed = (pick('hour') % 24) * 3600 + pick('minute') * 60 + pick('second')
  return Math.max(60_000, DAY_MS - elapsed * 1000)
}

/** A past puzzle never changes; today's stays until the source's next day. */
function puzzleTtl(url) {
  if (url.searchParams.get('id')) return PUZZLE_KEEP_MS
  const date = url.searchParams.get('date')
  if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return date < nyDay() ? PUZZLE_KEEP_MS : msUntilNyMidnight()
  }
  return msUntilNyMidnight()
}

const PUBLIC_API = [
  { match: (path) => path.startsWith('/api/app-icon/'), ttl: 7 * DAY_MS },
  { match: (path) => path === '/api/frame-host', ttl: 7 * DAY_MS },
  { match: (path) => path === '/api/plays', ttl: 6 * 3600 * 1000 },
  // The daily puzzle is the same for every reader all day; a reload on the
  // same device need not fetch it again until the next puzzle is published.
  { match: (path) => path === '/api/strands/today', ttl: puzzleTtl },
]

/** The TTL for this API read, or 0 when it must go to the network. */
function publicApiTtl(url) {
  const rule = PUBLIC_API.find((entry) => entry.match(url.pathname))
  if (!rule) return 0
  return typeof rule.ttl === 'function' ? rule.ttl(url) : rule.ttl
}

async function cachedApi(event, request, ttl) {
  const cache = await caches.open(API_CACHE)
  const held = await cache.match(request)
  if (held) {
    const keptAt = Number(held.headers.get(API_KEPT_AT) ?? 0)
    if (keptAt && Date.now() - keptAt < ttl) return held
  }
  try {
    const response = await fetch(request)
    if (response.ok) {
      const copy = new Response(response.clone().body, {
        status: response.status,
        headers: new Headers(response.headers),
      })
      copy.headers.set(API_KEPT_AT, String(Date.now()))
      event.waitUntil(cache.put(request, copy).catch(() => {}))
    }
    return response
  } catch (error) {
    if (held) return held
    return offlineJson('Not available offline.')
  }
}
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

/** Whether this response is a network filter's block page rather than a page. */
async function isBlockPage(response) {
  if (!isHtml(response)) return false
  if (BLOCK_STATUS.has(response.status)) return true
  try {
    return BLOCK_PAGE.test((await response.clone().text()).slice(0, 4096))
  } catch {
    return false
  }
}

async function blockedResponse() {
  // Nothing is drawn in place of a blocked address: no card, no explanation, no
  // Ink branding. A bare error is not an answer either — Chrome paints its own
  // "access denied" page over an empty 403 — so the last resort is a silent
  // empty document.
  return new Response('<!doctype html><meta name="color-scheme" content="light dark">', {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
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
  try {
    const response = await fetchWithRetry(request)
    // A filter's warning is usually a successful-looking HTML response of its
    // own. Showing it is the thing being avoided, and caching it would make it
    // the shell for good, so the saved app answers instead and nothing is stored.
    if (await isBlockPage(response)) return cachedShell(request)
    if (response.ok) {
      const cache = await caches.open(SHELL)
      await cache.put(request, response.clone()).catch(() => {})
    }
    return response
  } catch {
    // No answer at all: the address is blocked at DNS or offline. A device that
    // has loaded Ink before still has the app, and opening it from that saved
    // copy is what a blocked network gets — never a page about being blocked.
    return cachedShell(request)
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
  // The proxied site space belongs to the /service/ worker. A frame inside a
  // proxied page can end up seen by this worker instead, and answering a site's
  // own request with the app's 404 for /service/ paths leaves the frame empty.
  // Never touch that here.
  if (url.pathname.startsWith('/service/')) return
  // A Poki game's files: same treatment as a web-proxied game's, because the
  // session token in front of the game id made every visit a cold download of a
  // game the device had already played. The wrapper document and Poki's own CDN
  // (no token in its path, so the browser already keeps it) stay live.
  if (url.pathname.startsWith('/api/poki-game/') || url.pathname.startsWith('/api/poki-play/')) {
    if (
      request.method === 'GET' &&
      !request.headers.get('range') &&
      (/^\/api\/poki-game\/[0-9a-f]{48}\//.test(url.pathname) || url.pathname.startsWith('/api/poki-play/'))
    ) {
      event.respondWith(cacheFirstGameFile(event, request, url))
    }
    return
  }
  if (url.pathname.startsWith('/api/poki-')) return
  // A proxied page's files are the exception: keeping them is the point. The
  // document itself carries the session and stays live, and a range request is
  // a seek inside a media file rather than a file worth keeping.
  if (url.pathname.startsWith('/api/web-proxy/')) {
    // An ad or analytics request is answered here, before it can spend a Worker
    // request on an answer nothing draws.
    if (request.method === 'GET' && trackerRequest(url)) {
      event.respondWith(trackerAnswer(request))
      return
    }
    // Left to the browser's own HTTP cache. It answers without a request, which
    // is what this costs the daily budget, and its life is set by the Worker's
    // cache-control rather than by a cache this worker has to maintain.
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
    const ttl = publicApiTtl(url)
    if (ttl > 0) {
      event.respondWith(cachedApi(event, request, ttl))
      return
    }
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
