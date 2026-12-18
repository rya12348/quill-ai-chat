/**
 * The service worker for a proxied game's own files.
 *
 * It registers from `src/worker/site-proxy.ts` with the whole game host as its
 * scope, because the files arrive under several prefixes there
 * (`/api/web-proxy/…/p/`, `/api/poki-game/…`, `/api/poki-cdn/…`). Its fetch
 * handler ignores every address that is not one of those shapes, so a page, an
 * API call or a navigation never passes through it. That scope matters: the
 * app's own service worker cannot help here, because a game runs on the game
 * host (pxy.…) rather than on the site's origin, and the app worker never sees
 * those requests at all.
 *
 * It is a static file on purpose. The browser re-fetches a worker's script
 * whenever it looks for an update, and serving that from the Worker would spend
 * a counted request per visit; a static asset costs nothing. The old address
 * (`/api/web-proxy/sw/v2.js`) is still answered by the Worker, so a browser that
 * registered there keeps working and simply moves over on its next update.
 *
 * The problem it solves is the daily request budget. Every session mints a new
 * capability token, so the same texture has a different address each visit and
 * the browser's own cache never gets to answer. A file is therefore fetched
 * through the Worker again and again, and on the free plan each of those is a
 * counted request. This worker keys on the address with that token removed —
 * the rest of the path already names the site's own file — keeps what it
 * fetched for two weeks, and answers the next play from the device instead of
 * the network.
 *
 * What it will not do: touch a navigation, a POST, a range request (a video
 * seek), or anything outside its scope. Anything it does not recognise is
 * passed through untouched, so a game it has never seen behaves exactly as it
 * did before this worker existed.
 *
 * Kill switch: the browser re-fetches this script on navigation. Replacing it
 * with a version that unregisters and empties the caches switches the whole
 * thing off without asking anyone to clear anything.
 */
const CACHE = 'ink-pxy-files-v3'
// Same reasoning as the app's own worker: a game file does not change under its
// address, thirty days outlasts any school week, and a build's data file is
// routinely larger than a dozen megabytes.
const TTL = 30 * 24 * 60 * 60 * 1000
const MAX_FILE = 32 * 1024 * 1024
const MAX_FILES = 1200
const TARGET_FILES = 960
const AT = 'x-ink-kept-at'
// How long an entry may be reused. The art and the engine binaries live a
// month; a script or a stylesheet only the three days the Worker itself already
// allows it (REWRITTEN_CACHE in src/worker/index.ts), because a site can ship a
// new one under the address the old one had.
const TTL_HEADER = 'x-ink-ttl'
const CODE_TTL = 3 * 24 * 60 * 60 * 1000
// A script with no hash or version in its address can change under that same
// address, so it is kept for half a day rather than a month.
const MODULE_CODE_TTL = 12 * 60 * 60 * 1000
// A JSON, text or XML file on a site's own path is usually game data, and it is
// asked for again on every launch. One day keeps it fresh while cutting repeats.
const DATA_TTL = 24 * 60 * 60 * 1000
// A font, sound or Wasm response with no file extension in its address.
const MEDIA_TTL = 7 * 24 * 60 * 60 * 1000
// A proxied page's own API reads: a minute is long enough to absorb a poll or
// a burst of identical reads, and short enough that nobody sees stale data.
const LIVE_TTL = 60 * 1000
const DATA_FILE = /\.(?:json|xml|txt|csv)$/i
const MEDIA_TYPE = /^(?:image|font|audio|video)\/|^application\/(?:wasm|vnd\.ms-fontobject|x-font)/i
const TYPE_CODE = /javascript|ecmascript|text\/css/i
// A content hash in a file name, such as Vite's `index-BX3k9aQ1.js` or Poki's
// `client~4d~182950c95fd652cd.css`. The file cannot change under that name.
const HASHED_NAME = /[.~_-](?:[0-9a-f]{8,}|(?=[A-Za-z0-9_-]*[0-9])(?=[A-Za-z0-9_-]*[A-Z])[A-Za-z0-9_-]{8,})(?=[.~_-]|$)/
// Engine binaries, models, fonts, images and audio: the large, content-addressed
// files that make up most of a site's payload and practically never change
// under a fixed address. Scripts, styles and data (js, css, json, txt, xml) are
// deliberately absent for a browsed site: a site that ships a new app.js must
// never be served an old one.
const FILE = /\.(?:wasm|data|unityweb|bin|atlas|pack|bytes|mem|symbols|glb|gltf|ktx2|basis|woff2?|ttf|otf|eot|png|jpe?g|gif|svg|webp|avif|ico|swf|mp3|ogg|wav|m4a)$/i
// A proxied game's own code. Without this every launch downloaded the whole
// engine again — eleven of a game's seventeen requests were its scripts and
// styles, because each launch mints a new capability token and the token is
// part of the file's address. It is kept for as long as the Worker's own
// cache-control already says it may be, so nothing is held past that promise.
const CODE = /\.(?:js|mjs|css)(?:\.gz)?$/i
// A Poki release is served under its own version segment, so nothing below it
// can change under the same address: there, its scripts and data are as
// keepable as its art.
const VERSIONED_FILE = /\.(?:wasm|data|unityweb|bin|atlas|pack|bytes|mem|symbols|glb|gltf|ktx2|basis|woff2?|ttf|otf|eot|png|jpe?g|gif|svg|webp|avif|ico|mp3|ogg|wav|m4a|js|mjs|css|json|txt|xml)$/i
const TOKEN_LENGTH = 48
// Ad and analytics hosts, copied at build time from AD_HOSTS in
// src/worker/site-proxy.ts (scripts/postbuild.mjs does the copy). The Worker
// answers these requests itself, but each one that reaches it is a counted
// request off the free plan's daily budget; an answer from this worker is free,
// and nothing a person can see depends on it.
// The pattern's own source, written here at build time. A dev server serves this
// file as it is, and the text then matches no hostname, which is exactly the
// behaviour before this was added.
const TRACKER_SOURCE = '__INK_TRACKERS__'
const TRACKER_HOSTS = new RegExp(TRACKER_SOURCE, 'i')
// A site's own logging paths, copied at build time from TELEMETRY in
// src/worker/site-proxy.ts. A video page pings the same logging address every
// few seconds — one YouTube visit asked `att/log` eleven times — and each one
// was a counted Worker request. Nothing a person can see depends on them.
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
  if (url.pathname.indexOf('/api/web-proxy/') !== 0 && url.pathname.indexOf('/api/poki-cdn/') !== 0) return false
  const host = proxiedHost(url)
  if (!host) return false
  if (TRACKER_HOSTS.test(host)) return true
  // The site's own logging path, not its whole host: a video's own page lives
  // on the same host the pings go to.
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

/**
 * The address a file is kept under: the same path with the session token cut
 * out, so tomorrow's session finds today's copy.
 */
function keyFor(url) {
  const path = url.pathname
  let start = -1
  if (path.indexOf('/api/web-proxy/') === 0) start = '/api/web-proxy/'.length
  else if (path.indexOf('/api/poki-game/') === 0) start = '/api/poki-game/'.length
  let kept = path
  if (start > 0) {
    const token = path.slice(start, start + TOKEN_LENGTH)
    if (token.length === TOKEN_LENGTH && !/[^0-9a-f]/.test(token)) kept = path.slice(0, start) + path.slice(start + TOKEN_LENGTH)
  }
  return url.origin + kept + url.search
}

function proxiedSearch(url) {
  const q = url.searchParams.get('q')
  return q === null ? url.search : q
}

function versioned(url) {
  return /(?:^|[?&])(?:v|ver|version|rev|hash|h|build|kit)=[^&]+/i.test(proxiedSearch(url))
}

function hashed(url) {
  return HASHED_NAME.test(url.pathname)
}

/** What kind of file this address names: 'file', 'code', 'data' or nothing. */
function keepKind(url) {
  const path = url.pathname
  if (path.indexOf('/api/web-proxy/') === 0) {
    if (path.slice(-4) === '/net') {
      // The runtime network route: the file it names is in `?url=`, and the
      // token sits in the path, which `keyFor` removes.
      try {
        const target = new URL(url.searchParams.get('url') || '')
        if (FILE.test(target.pathname)) return 'file'
        if (DATA_FILE.test(target.pathname)) return 'data'
        return null
      } catch {
        return null
      }
    }
    if (/^\/api\/web-proxy\/[0-9a-f]{48}\/p\//.test(path)) {
      if (FILE.test(path)) return 'file'
      if (CODE.test(path)) return 'code'
      if (DATA_FILE.test(path)) return 'data'
    }
    return null
  }
  // A Poki release lives under its own game id and version, so every file
  // below it is frozen for as long as that release is served. That includes
  // the game engine's own `.pk` packs, which were asked for on every launch.
  if (/^\/api\/poki-game\/[0-9a-f]{48}\//.test(path) || path.indexOf('/api/poki-play/') === 0) {
    return /\.html?$/i.test(path) ? null : 'file'
  }
  if (path.indexOf('/api/poki-cdn/') === 0) {
    if (FILE.test(path)) return 'file'
    if (CODE.test(path)) return 'code'
    if (DATA_FILE.test(path)) return 'data'
    if (path.indexOf('/cdn-cgi/image/') !== -1) return 'file'
  }
  return null
}

function ttlFor(url, kind) {
  if (!kind) return MEDIA_TTL
  if (kind === 'live') return LIVE_TTL
  const path = url.pathname
  if (path.indexOf('/api/poki-game/') === 0 || path.indexOf('/api/poki-play/') === 0) return TTL
  if (hashed(url) || versioned(url)) return TTL
  if (kind === 'code') return path.indexOf('/api/poki-cdn/') === 0 ? CODE_TTL : MODULE_CODE_TTL
  // A data file read at runtime through /net (a level, a menu, a score feed)
  // is kept for a minute rather than a day: bursts and polls stop costing
  // requests, while a file that changes still gets through soon after.
  if (kind === 'data') return path.slice(-4) === '/net' ? LIVE_TTL : DATA_TTL
  return TTL
}

async function keep(cache, key, response, ttl = TTL) {
  if (!response.ok || response.type === 'opaque') return
  const body = await response.blob()
  if (!body.size || body.size > MAX_FILE) return
  const headers = new Headers(response.headers)
  headers.set(AT, String(Date.now()))
  headers.set(TTL_HEADER, String(ttl))
  await cache.put(key, new Response(body, { status: response.status, statusText: response.statusText, headers }))

  const keys = await cache.keys()
  if (keys.length <= MAX_FILES) return
  const dated = []
  for (const request of keys) {
    const held = await cache.match(request)
    dated.push([Number(held && held.headers.get(AT)) || 0, request])
  }
  dated.sort((a, b) => a[0] - b[0])
  for (const entry of dated.slice(0, keys.length - TARGET_FILES)) await cache.delete(entry[1])
}

/**
 * A script, style, image or font tag asks in `no-cors` mode, so a plain
 * `fetch(request)` answers with an opaque response: status 0 and no headers.
 * Nothing can be kept from that, which is why a game's files were still asked
 * for again on every play. Ask again in `cors` mode — the proxy answers every
 * address with the calling origin echoed, so the same bytes come back
 * readable — and keep those.
 */
async function readable(request) {
  // A script, style or image tag sends a no-cors request, and the proxy answers
  // every address with CORS headers. Asking in cors mode first makes the answer
  // readable and keepable in one counted request; the old order spent a second
  // Worker request on the opaque fetch before retrying with cors.
  if (request.mode === 'no-cors') {
    try {
      const cors = await fetch(new Request(request.url, { mode: 'cors', credentials: 'omit', redirect: 'follow' }))
      if (cors.type !== 'opaque') return cors
    } catch {
      /* fall back to the page's own request */
    }
    return fetch(request)
  }
  const response = await fetch(request)
  if (response.type !== 'opaque') return response
  try {
    const cors = await fetch(new Request(request.url, { mode: 'cors', credentials: 'omit', redirect: 'follow' }))
    if (cors.type !== 'opaque') return cors
  } catch {
    /* a host that refuses cors keeps its opaque answer, and nothing is kept */
  }
  return response
}

/**
 * One fetch per address, even when a page asks for the same address twice at
 * once. YouTube asks for one icon font again while the first answer is still
 * travelling, and each of those was a counted Worker request of its own.
 */
const INFLIGHT = new Map()

async function serve(event, request, url) {
  const kind = keepKind(url)
  // A data file from a browsed site stays keyed with its session token: two
  // sessions can hold different accounts and must never share an answer.
  const key =
    kind === 'data' && url.pathname.indexOf('/api/web-proxy/') === 0
      ? url.origin + url.pathname + url.search
      : keyFor(url)
  const cache = await caches.open(CACHE)
  const held = await cache.match(key)
  if (held) {
    const keptAt = Number(held.headers.get(AT)) || 0
    const life = Number(held.headers.get(TTL_HEADER)) || TTL
    if (keptAt && Date.now() - keptAt < life) return held
  }
  const pending = INFLIGHT.get(key)
  if (pending) {
    try {
      const shared = await pending
      if (shared) return shared.clone()
    } catch {
      /* the shared fetch failed; this caller makes its own */
    }
  }
  const job = (async () => {
    const response = await readable(request)
    if (response.ok) {
      // A file with no extension in its address (Google Fonts' `/l/font`, for
      // one) is still worth keeping when its own type says it never changes.
      const type = (response.headers.get('content-type') || '').toLowerCase()
      const media = !kind && MEDIA_TYPE.test(type)
      const codeByType = !kind && TYPE_CODE.test(type)
      // A JSON or text answer from a proxied page's own API: a one-minute copy
      // stops a tab that polls (or a site that asks for the same panel twice)
      // from spending a counted request on every ask. Authenticated calls are
      // never kept.
      const liveByType =
        !kind &&
        url.pathname.slice(-4) === '/net' &&
        !request.headers.has('authorization') &&
        /^(?:application\/(?:json|xml)|text\/(?:plain|xml|csv))/i.test(type)
      const chosen = kind || (media ? 'media' : codeByType ? 'code' : liveByType ? 'live' : null)
      if (chosen) {
        const ttl = chosen === 'media' ? MEDIA_TTL : ttlFor(url, chosen)
        event.waitUntil(keep(cache, key, response.clone(), ttl).catch(() => {}))
      }
    }
    // Every caller takes a clone, so this answer is never consumed here and the
    // second caller still has something to read.
    return response
  })()
  INFLIGHT.set(key, job)
  try {
    return (await job).clone()
  } finally {
    INFLIGHT.delete(key)
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return
  if (request.headers.get('range')) return
  const url = new URL(request.url)
  if (url.origin !== location.origin) return
  // An ad or analytics request is answered here, so it never reaches the Worker
  // at all. An empty 204 is a valid script, image and stylesheet.
  if (trackerRequest(url)) {
    event.respondWith(trackerAnswer(request))
    return
  }
  // A navigation is the page itself, never a stored game file.
  if (request.mode === 'navigate') return
  const path = url.pathname
  if (path.indexOf('/api/web-proxy/') === 0) {
    if (path.slice(-4) === '/net') {
      // Every runtime GET goes through serve so duplicate in-flight calls share
      // one answer and media or code with an extensionless address is kept on
      // the device. A data call is not kept unless its address names a file.
      event.respondWith(serve(event, request, url))
      return
    }
    if (
      /^\/api\/web-proxy\/[0-9a-f]{48}\/p\//.test(path) &&
      (keepKind(url) ||
        request.destination === 'image' ||
        request.destination === 'font' ||
        request.destination === 'audio' ||
        request.destination === 'video' ||
        request.destination === 'script' ||
        request.destination === 'style')
    ) {
      event.respondWith(serve(event, request, url))
    }
    return
  }
  if (keepKind(url)) event.respondWith(serve(event, request, url))
})
