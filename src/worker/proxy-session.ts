// A capability preview is a browsing session, so it needs the one thing a
// sandboxed document cannot keep: a cookie jar. The page runs in an opaque
// origin where document.cookie, localStorage and IndexedDB are either absent or
// per-frame memory, so a site that logs in, dismisses a consent dialog or starts
// a game from a session cookie sees a different session in every frame.
//
// The jar lives here, keyed by the capability token: one browsing session, one
// jar, shared by the page and every frame it creates, and never visible to
// another token. Cookies are attached on the way out and captured on the way
// back, so they behave like a browser's own store for the target site. Each
// change is also written to the Worker cache, because the next request of the
// same page can land on another isolate and an in-memory jar alone would make
// the site see a stranger there.

export type ProxyCookie = {
  name: string
  value: string
  /** The domain the cookie was scoped to, without a leading dot. */
  domain: string
  /** A cookie with no Domain attribute only matches its exact host. */
  hostOnly: boolean
  path: string
  secure: boolean
  httpOnly: boolean
  /** Epoch milliseconds; Infinity for a session cookie. */
  expiresAt: number
  createdAt: number
}

type Jar = {
  touchedAt: number
  cookies: Map<string, ProxyCookie>
}

type StoredJar = {
  touchedAt: number
  cookies: ProxyCookie[]
}

/** A session that has not been used for this long is forgotten entirely. */
const SESSION_IDLE_MS = 30 * 60_000
/** A runaway site cannot grow one preview's jar without bound. */
const MAX_COOKIES_PER_SESSION = 240
const MAX_COOKIE_VALUE_CHARS = 4_096
const COOKIE_CACHE_KEY = 'https://ink-proxy-cookies-v1.invalid/'
const COOKIE_STORE = 'ink-proxy-cookies-v1'
const COOKIE_CACHE_TTL_SECONDS = Math.floor(SESSION_IDLE_MS / 1_000)

const jars = new Map<string, Jar>()

/** The edge cache, or null where the runtime has none (a unit test, a script). */
async function cookieStore(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open(COOKIE_STORE)
  } catch {
    return null
  }
}

function cookieCacheKey(token: string): Request {
  return new Request(`${COOKIE_CACHE_KEY}${encodeURIComponent(token)}`)
}

function rememberJar(token: string, jar: Jar): void {
  // Cheap sweep: a preview that ended leaves its jar behind otherwise.
  if (jars.size > 64) {
    for (const [key, existing] of jars) {
      if (Date.now() - existing.touchedAt > SESSION_IDLE_MS) jars.delete(key)
    }
  }
  jars.set(token, jar)
}

async function readStoredJar(token: string): Promise<Jar | null> {
  const store = await cookieStore()
  if (!store) return null
  try {
    const response = await store.match(cookieCacheKey(token))
    if (!response) return null
    const stored = (await response.json()) as StoredJar
    const now = Date.now()
    if (!stored || !Number.isFinite(stored.touchedAt) || now - stored.touchedAt > SESSION_IDLE_MS) return null
    if (!Array.isArray(stored.cookies)) return null
    const jar: Jar = { touchedAt: stored.touchedAt, cookies: new Map() }
    for (const cookie of stored.cookies) {
      if (
        !cookie ||
        typeof cookie.name !== 'string' ||
        typeof cookie.value !== 'string' ||
        typeof cookie.domain !== 'string' ||
        typeof cookie.path !== 'string'
      )
        continue
      const expiresAt =
        cookie.expiresAt === null || cookie.expiresAt === undefined ? Number.POSITIVE_INFINITY : Number(cookie.expiresAt)
      if (!Number.isFinite(expiresAt) && expiresAt !== Number.POSITIVE_INFINITY) continue
      if (expiresAt <= now) continue
      const normalized: ProxyCookie = {
        name: cookie.name,
        value: cookie.value,
        domain: cookie.domain,
        hostOnly: cookie.hostOnly !== false,
        path: cookie.path,
        secure: cookie.secure === true,
        httpOnly: cookie.httpOnly === true,
        expiresAt,
        createdAt: Number.isFinite(cookie.createdAt) ? cookie.createdAt : now,
      }
      jar.cookies.set(cookieKey(normalized), normalized)
    }
    return jar
  } catch {
    return null
  }
}

async function storeJar(token: string, jar: Jar): Promise<void> {
  const store = await cookieStore()
  if (!store) return
  const now = Date.now()
  const cookies = [...jar.cookies.values()].filter((cookie) => cookie.expiresAt > now)
  try {
    await store.put(
      cookieCacheKey(token),
      new Response(JSON.stringify({ touchedAt: jar.touchedAt, cookies }), {
        headers: {
          'content-type': 'application/json',
          'cache-control': `max-age=${COOKIE_CACHE_TTL_SECONDS}`,
        },
      }),
    )
  } catch {
    // The site still works in this isolate; a copy that could not be kept costs
    // only a stranger's jar on the next isolate.
  }
}

function cookieKey(cookie: Pick<ProxyCookie, 'name' | 'domain' | 'path'>): string {
  return `${cookie.name}|${cookie.domain}|${cookie.path}`
}

function defaultPath(pathname: string): string {
  if (!pathname.startsWith('/')) return '/'
  const cut = pathname.lastIndexOf('/')
  return cut <= 0 ? '/' : pathname.slice(0, cut)
}

function pathMatches(requestPath: string, cookiePath: string): boolean {
  if (cookiePath === '/' || requestPath === cookiePath) return true
  const prefix = cookiePath.endsWith('/') ? cookiePath : `${cookiePath}/`
  return requestPath.startsWith(prefix)
}

function hostMatches(host: string, cookie: ProxyCookie): boolean {
  if (cookie.hostOnly) return host === cookie.domain
  return host === cookie.domain || host.endsWith(`.${cookie.domain}`)
}

/**
 * Parses one Set-Cookie line. Attributes are honoured the way a browser honours
 * them for a server-side jar: Domain widens the scope, Path widens the request
 * paths, Max-Age/Expires set or end the lifetime, and Secure keeps the value off
 * plain HTTP. SameSite is a browser/protection concern and is not applied here.
 */
export function parseSetCookie(raw: string, requestUrl: URL): ProxyCookie | null {
  const segments = raw.split(';')
  const pair = (segments.shift() ?? '').trim()
  const equals = pair.indexOf('=')
  if (equals <= 0) return null
  const name = pair.slice(0, equals).trim()
  const value = pair.slice(equals + 1).trim().slice(0, MAX_COOKIE_VALUE_CHARS)
  if (!name) return null

  const host = requestUrl.hostname.toLowerCase()
  let domain = host
  let hostOnly = true
  let path = defaultPath(requestUrl.pathname)
  let secure = false
  let httpOnly = false
  let expiresAt = Number.POSITIVE_INFINITY
  let deleted = false

  for (const segment of segments) {
    const at = segment.indexOf('=')
    const key = (at === -1 ? segment : segment.slice(0, at)).trim().toLowerCase()
    const attribute = at === -1 ? '' : segment.slice(at + 1).trim()
    if (key === 'domain' && attribute) {
      const next = attribute.replace(/^\./, '').toLowerCase()
      // A cookie may only widen to its own host or a parent of it.
      if (next && (host === next || host.endsWith(`.${next}`))) {
        domain = next
        hostOnly = false
      }
    } else if (key === 'path' && attribute.startsWith('/')) {
      path = attribute
    } else if (key === 'secure') {
      secure = true
    } else if (key === 'httponly') {
      httpOnly = true
    } else if (key === 'max-age') {
      const seconds = Number(attribute)
      if (Number.isFinite(seconds)) {
        deleted = seconds <= 0
        expiresAt = deleted ? 0 : Date.now() + seconds * 1_000
      }
    } else if (key === 'expires') {
      const at = Date.parse(attribute)
      if (Number.isFinite(at) && expiresAt === Number.POSITIVE_INFINITY) {
        deleted = at <= Date.now()
        expiresAt = at
      }
    }
  }

  return { name, value, domain, hostOnly, path, secure, httpOnly, expiresAt, createdAt: deleted ? 0 : Date.now() }
}

/** Records every Set-Cookie from an upstream response in the token's jar. */
export async function captureSessionCookies(token: string, requestUrl: URL, response: Response): Promise<void> {
  const lines =
    typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : (() => {
          const raw = response.headers.get('set-cookie')
          return raw ? raw.split(/,(?=[^;,]+=)/) : []
        })()
  if (!lines.length) return
  let jar = jars.get(token)
  if (!jar) {
    jar = (await readStoredJar(token)) ?? { touchedAt: Date.now(), cookies: new Map() }
    rememberJar(token, jar)
  }
  jar.touchedAt = Date.now()
  for (const line of lines) {
    const cookie = parseSetCookie(line, requestUrl)
    if (!cookie) continue
    const key = cookieKey(cookie)
    if (cookie.expiresAt <= Date.now()) jar.cookies.delete(key)
    else jar.cookies.set(key, cookie)
  }
  if (jar.cookies.size > MAX_COOKIES_PER_SESSION) {
    const ordered = [...jar.cookies.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt)
    for (const [key] of ordered.slice(0, jar.cookies.size - MAX_COOKIES_PER_SESSION)) jar.cookies.delete(key)
  }
  await storeJar(token, jar)
}

/** Adds the cookies that apply to a request, like a browser would. */
export async function attachSessionCookies(token: string, requestUrl: URL, headers: Headers): Promise<void> {
  let jar = jars.get(token)
  if (!jar) {
    jar = (await readStoredJar(token)) ?? undefined
    if (!jar) return
    rememberJar(token, jar)
  }
  if (Date.now() - jar.touchedAt > SESSION_IDLE_MS) {
    jars.delete(token)
    return
  }
  jar.touchedAt = Date.now()
  const host = requestUrl.hostname.toLowerCase()
  const https = requestUrl.protocol === 'https:'
  const kept: string[] = []
  for (const [key, cookie] of jar.cookies) {
    if (cookie.expiresAt <= Date.now()) {
      jar.cookies.delete(key)
      continue
    }
    if (cookie.secure && !https) continue
    if (!hostMatches(host, cookie)) continue
    if (!pathMatches(requestUrl.pathname, cookie.path)) continue
    kept.push(`${cookie.name}=${cookie.value}`)
  }
  if (!kept.length) return
  // Longest path first, as a browser orders them, so a site's own precedence
  // rules still pick the same cookie.
  kept.sort((a, b) => b.length - a.length)
  const existing = headers.get('cookie')
  headers.set('cookie', existing ? `${existing}; ${kept.join('; ')}` : kept.join('; '))
}

/** True when the token's jar already holds a live cookie for this host. */
export async function sessionHasCookie(token: string, hostname: string, name: string): Promise<boolean> {
  let jar = jars.get(token)
  if (!jar) {
    jar = (await readStoredJar(token)) ?? undefined
    if (!jar) return false
    rememberJar(token, jar)
  }
  if (Date.now() - jar.touchedAt > SESSION_IDLE_MS) {
    jars.delete(token)
    return false
  }
  const host = hostname.toLowerCase()
  for (const cookie of jar.cookies.values()) {
    if (cookie.name === name && cookie.expiresAt > Date.now() && hostMatches(host, cookie)) return true
  }
  return false
}

/** Drops a session's jar when its preview ends. */
export function clearSessionCookies(token: string): void {
  jars.delete(token)
}

/** How many cookies a session is holding, for diagnostics only. */
export function sessionCookieCount(token: string): number {
  return jars.get(token)?.cookies.size ?? 0
}
