import { Hono, type Context } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'

import { aiConfigured } from './ai'
import { migrateAttachmentObjects } from './attachment-storage'
import {
  allowsMutation,
  appOrigin,
  authMode,
  getAuth,
  GUEST_COOKIE,
  isCodespacesRequest,
  isDeploymentOwner,
  isGuestId,
  requireUser,
} from './auth'
import { ensureSchema, requireDb } from './db'
import { publicLanes } from './public-ai'
import { RATE_WINDOWS, rateLimit, tooManyRequests } from './rate-limit'
import { sessionHasCookie } from './proxy-session'
import { sandboxConfigured } from './sandbox'
import { SPONSORED_OFFER_2_URL, SPONSORED_OFFER_URL } from '../shared/ads'
import { BUILD_STAMP } from '../shared/build-stamp'
import { hostForIconCode } from '../shared/sites'
import type { AppContext, Env } from './env'
import { gameWorkerResponse } from './game-sw'
import { findPokiGameWrapper, installPokiAutostart, isPokiAssetHost, isPokiGameId, isPokiGameWrapperUrl, isPokiPage, isSafeGameSegment, pokiGameFromPage, pokiGamePublicPath, pokiGameWrapperResponse, proxyPokiCdnAsset, proxyPokiGameAsset, rewritePokiUrls } from './poki-game'
import { serviceFallbackResponse } from './service-fallback'
import { fetchArchivedPicture, fetchSitePage, fetchSiteRequest, fetchSiteStream, primeMovieSiteCookies, readCachedAsset, fetchWebSearchResults, googleSearchQuery, googleTopResult, installFrameBridge, isChallengeWall, isIsolatedSiteUrl, isTrackerTarget, isWebProxyToken, normalizeSiteUrl, recoverChallengeUrl, renderChallengePage, renderProxyPage, renderSearchResults, resolveProxyTarget, rewriteAssetContent, rewriteGameDocument, SiteError, webProxyPath } from './site-proxy'
import { account } from './routes/account'
import { analytics } from './routes/analytics'
import { analysis } from './routes/analysis'
import { artifacts } from './routes/artifacts'
import { attachments } from './routes/attachments'
import { browser } from './routes/browser'
import { browserGateway } from './routes/browser-gateway'
import { buffy } from './routes/buffy'
import { butter } from './routes/butter'
import { butterDive } from './routes/butter-dive'
import { butterPacks } from './routes/butter-packs'
import { chat } from './routes/chat'
import { conections } from './routes/conections'
import { nordle } from './routes/nordle'
import { humanizer } from './routes/humanizer'
import { localAuth } from './routes/local-auth'
import { conversations } from './routes/conversations'
import { messages } from './routes/messages'
import { pages, pageView } from './routes/pages'
import { player } from './routes/player'
import { plays } from './routes/plays'
import { requestBox } from './routes/request'
import { proof } from './routes/proof'
import { projects } from './routes/projects'
import { proxy as proxyTool } from './routes/proxy'
import { providers } from './routes/providers'
import { review } from './routes/review'
import { duel } from './routes/duel'
import { room } from './routes/room'
import { settings } from './routes/settings'
import { shares } from './routes/shares'
import { strands } from './routes/strands'
import { traffic } from './routes/traffic'
import { contentOriginCandidates, isContentHost } from '../shared/proxy-origin'
import { isTalkHost } from '../shared/talk-host'

const app = new Hono<AppContext>()

const APP_CSP = [
  "default-src 'self'",
  // The generated page previews use srcdoc and may include inline scripts and
  // remote libraries. They stay inside a sandboxed frame; the app shell itself
  // is React-rendered and never injects untrusted HTML.
  // 'unsafe-eval' is required by the Browser page: Ultraviolet's runtime
  // compiles rewritten scripts with eval/new Function, and without it the
  // proxy refuses to start and every proxied site fails to open.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https:",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https: wss: ws:",
  "media-src 'self' data: blob: https:",
  "worker-src 'self' blob:",
  "frame-src 'self' blob: https:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self' https:",
  "frame-ancestors 'none'",
  "manifest-src 'self'",
].join('; ')

// These responses are intentionally embeddable or need their own policy:
// live-site previews, Poki assets, and the Pyodide runner pages.
const SECURITY_EXEMPT_PREFIXES = ['/api/web-proxy/', '/api/poki-game/', '/api/poki-play/', '/api/poki-cdn/', '/api/frame-host', '/analysis-runner.html', '/proof-runner.html']

/**
 * True when this request is being served on the host that carries proxied
 * pages. Pages forwards the original host, so the request URL and the forwarded
 * host are both checked.
 */
function contentHostRequest(request: Request): boolean {
  const forwarded = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  return [new URL(request.url).hostname, forwarded].some((host) => (host ? isContentHost(host) : false))
}

/**
 * Camera and microphone are delegated to the content origin, and only there.
 * A proxied page on Ink's own origin is sandboxed to an opaque origin, which
 * Chrome can never grant either permission to, so the app keeps them closed.
 */
function permissionsPolicy(env: Env, request: Request): string {
  const closed = 'geolocation=(), payment=(), usb=()'
  // DRM video (Tubi and the other film sites) asks for a key system with the
  // encrypted-media feature. It has to be granted here as well as on the frame,
  // or the player refuses the title and the page says it is unavailable.
  if (contentHostRequest(request)) return `camera=(self), microphone=(self), encrypted-media=(self), ${closed}`
  // Every frame host is listed: a filter can block the first one, and a frame
  // moved to the next still needs to be allowed to ask for the camera.
  const contents = contentOriginCandidates(appOrigin(env, request))
  if (!contents.length) return `camera=(), microphone=(), ${closed}`
  const listed = contents.map((origin) => `"${origin}"`).join(' ')
  return `camera=(self ${listed}), microphone=(self ${listed}), encrypted-media=(self ${listed}), ${closed}`
}

/**
 * One sampled count per path.
 *
 * The daily allowance is one number, and the dashboard does not say which path
 * spent it. This keeps a small, sampled tally so the question "where did the
 * 100,000 go" has an answer that is not a guess. One request in thirty-two is
 * counted, into one row per day and path: about 1,500 writes a day against a
 * 100,000 budget, and no row per visitor. One in eight cost about 6,000 writes
 * and 6,000 reads a day, which is a large share of the database budget spent
 * measuring itself; 47,000 daily requests still leave 1,500 samples, enough to
 * see every path that matters.
 */
const REQUEST_SAMPLE = 1 / 32
let sampleTableReady = false

/** A path with its per-session ids folded, so rows stay few and readable. */
function samplePath(path: string): string {
  return path
    .replace(/^\/api\/web-proxy\/[0-9a-f]{48}/, '/api/web-proxy/:t')
    .replace(/^\/api\/poki-game\/[0-9a-f]{48}/, '/api/poki-game/:t')
    .replace(/^\/api\/web-proxy\/[^/]+/, '/api/web-proxy/:t')
    .slice(0, 80)
}

async function countRequestSample(c: Context<AppContext>, path: string): Promise<void> {
  const db = c.env.DB
  if (!db) return
  try {
    if (!sampleTableReady) {
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS request_sample (day TEXT NOT NULL, path TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, path))`,
        )
        .run()
      sampleTableReady = true
    }
    const day = new Date().toISOString().slice(0, 10)
    await db
      .prepare(`INSERT INTO request_sample (day, path, n) VALUES (?, ?, 1) ON CONFLICT(day, path) DO UPDATE SET n = n + 1`)
      .bind(day, samplePath(path))
      .run()
  } catch {
    /* counting is never worth failing a request for */
  }
}

app.use('*', async (c, next) => {
  const url = new URL(c.req.url)
  const path = url.pathname
  if (Math.random() < REQUEST_SAMPLE) {
    const task = countRequestSample(c, path)
    try {
      c.executionCtx.waitUntil(task)
    } catch {
      /* no execution context in a test: the count is skipped */
    }
  }
  const baseHeaders: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'X-Permitted-Cross-Domain-Policies': 'none',
    'X-Download-Options': 'noopen',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Permissions-Policy': permissionsPolicy(c.env, c.req.raw),
    ...(url.protocol === 'https:' ? { 'Strict-Transport-Security': 'max-age=31536000' } : {}),
  }
  // Vite's development client uses its own inline bootstrap and HMR sockets;
  // keep the local loopback preview usable and apply the hardened document
  // policy to deployed origins.
  const appDocument = !SECURITY_EXEMPT_PREFIXES.some((prefix) => path.startsWith(prefix)) && authMode(c.env, c.req.raw) !== 'development'
  const documentHeaders: Record<string, string> = appDocument
    ? {
        'Content-Security-Policy': APP_CSP,
        'X-Frame-Options': 'DENY',
        'Cross-Origin-Resource-Policy': 'same-origin',
        // The shell is a private application document: it should never be
        // indexed, and no other origin should be able to read it.
        'X-Robots-Tag': 'noindex, nofollow',
      }
    : {}
  for (const [name, value] of Object.entries({ ...baseHeaders, ...documentHeaders })) c.header(name, value)
  await next()
  const policy = { ...baseHeaders, ...documentHeaders }
  // Static-asset responses from the ASSETS binding often have immutable header
  // guards, so mutate a clone instead of relying on c.header surviving the
  // fetcher's response. API and SSE responses already carry the context headers
  // and are left untouched.
  if (!path.startsWith('/api/')) {
    try {
      const current = c.res
      const headers = new Headers(current.headers)
      for (const [name, value] of Object.entries(policy)) headers.set(name, value)
      // Static assets come back from Pages with a wildcard CORS grant. The app
      // shell is nobody's cross-origin asset, so drop the grant on documents
      // and keep it only on the routes that legitimately serve other origins.
      if (appDocument) headers.delete('access-control-allow-origin')
      c.res = new Response(current.body, {
        status: current.status,
        statusText: current.statusText,
        headers,
      })
    } catch {
      /* a locked or already-consumed stream keeps its context headers */
    }
  } else {
    try {
      for (const [name, value] of Object.entries(policy)) c.res.headers.set(name, value)
    } catch {
      /* SSE streams already carry the context headers */
    }
  }
})

// One address for the stranger chat. Its root hands off to the page Ink serves
// itself under `/talk/`, so the link someone shares needs no path and nothing
// passes through the proxy. Pages forwards the original host, so the forwarded
// host counts as well.
app.use('*', async (c, next) => {
  const request = c.req.raw
  if (request.method !== 'GET' && request.method !== 'HEAD') return next()
  const url = new URL(request.url)
  const forwarded = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const talk = isTalkHost(url.hostname) || Boolean(forwarded && isTalkHost(forwarded))
  if (talk && (url.pathname === '/' || url.pathname === '/index.html')) return c.redirect('/talk/', 302)
  return next()
})

// The content hostnames exist only to isolate browsed sites from the app
// origin. They must not serve Ink itself: a proxied page that shared an origin
// with the app document could read it, and development auth needs no cookie, so
// exposing app APIs there would defeat the isolation.
app.use('*', async (c, next) => {
  if (!isIsolatedPreviewRequest(c.req.raw) && !contentHostRequest(c.req.raw)) return next()
  const path = new URL(c.req.url).pathname
  // A proxied Poki page runs on this host, and every asset it needs was
  // rewritten to `/api/poki-cdn/` here: without it the page arrived with no
  // stylesheet, every icon broken and its own scripts failing. Both routes only
  // pass public Poki files through, with no session and no user data.
  if (
    path.startsWith('/api/web-proxy/') ||
    path.startsWith('/api/poki-game/') ||
    path.startsWith('/api/poki-cdn/') ||
    path.startsWith('/api/poki-play/') ||
    // The bare route hands a frame host's visitor the game document: a Poki game
    // plays from this host, so it has to answer here and not only on the app
    // origin. It returns a redirect to a public game path and no user data.
    path === '/api/poki-play' ||
    // The app asks a frame host whether it is reachable before framing it, and
    // a filter's block is the only answer the app needs to tell apart. The route
    // returns nothing but that.
    path === '/api/frame-host'
  )
    return next()
  // A plain 404, never the app shell: notFound() answers with Ink's HTML, and
  // a proxied page moved to the frame host's root would then draw Ink inside
  // its own frame (or hand a script an HTML page).
  return c.body('Not found.', 404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
})

// jo3.org serves Ink again. This used to be a hard gate that answered every
// *.jo3.org host with an "Ink has moved" page and a 410 for /api/*, which is
// why the old address could not run the app. Those origins are already in
// PUBLIC_ORIGINS in `auth.ts`, so the shell and its APIs work there again.
app.get('/api/auth/status', (c) => {
  c.header('Cache-Control', 'private, no-store')
  return c.json({ mode: authMode(c.env, c.req.raw), database: Boolean(c.env.DB), ai: aiConfigured(c.env) })
})
app.post('/api/auth/guest', requireDb, async (c) => {
  if (!allowsMutation(c.env, c.req.raw)) return c.json({ error: 'Cross-origin request refused.' }, 403)
  const limit = await rateLimit(c.get('db'), 'auth:guest', c.req.raw, 20, RATE_WINDOWS.guest)
  if (!limit.allowed) return tooManyRequests(c, limit)
  const form = (await c.req.parseBody().catch(() => ({}))) as Record<string, string | File>
  const requested = typeof form.returnTo === 'string' ? form.returnTo : '/'
  const returnTo = requested.startsWith('/') && !requested.startsWith('//') && !/[\r\n]/.test(requested) ? requested.slice(0, 2048) : '/'
  const secure = new URL(appOrigin(c.env, c.req.raw)).protocol === 'https:'
  // Reuse an existing guest identity so repeated guest entries count as one
  // person, and create the analytics-visible user row now rather than waiting
  // for the app shell to call /api/me.
  const existingGuest = getCookie(c, GUEST_COOKIE)
  const guestId = isGuestId(existingGuest) ? existingGuest : crypto.randomUUID()
  await c
    .get('db')
    .prepare(`INSERT OR IGNORE INTO users (owner_sub, created_at) VALUES (?, ?)`)
    .bind(`guest:${guestId}`, Date.now())
    .run()
    .catch(() => undefined)
  setCookie(c, GUEST_COOKIE, guestId, {
    httpOnly: true,
    secure,
    sameSite: 'Lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  })
  return c.redirect(returnTo, 303)
})
// Invite links are public entry points: a first-time visitor gets a guest
// identity here, then the room page redeems the token without a password.
app.get('/join', requireDb, async (c) => {
  const roomId = (c.req.query('room') ?? '').trim()
  const invite = (c.req.query('invite') ?? '').trim().toLowerCase()
  if (!roomId || roomId.length > 64 || !/^[a-f0-9]{32}$/.test(invite)) {
    return c.redirect('/room', 303)
  }

  const existingGuest = getCookie(c, GUEST_COOKIE)
  if (!isGuestId(existingGuest)) {
    const limit = await rateLimit(c.get('db'), 'auth:guest', c.req.raw, 20, RATE_WINDOWS.guest)
    if (!limit.allowed) return tooManyRequests(c, limit)
    const guestId = crypto.randomUUID()
    await c
      .get('db')
      .prepare(`INSERT OR IGNORE INTO users (owner_sub, created_at) VALUES (?, ?)`)
      .bind(`guest:${guestId}`, Date.now())
      .run()
      .catch(() => undefined)
    const secure = new URL(appOrigin(c.env, c.req.raw)).protocol === 'https:'
    setCookie(c, GUEST_COOKIE, guestId, {
      httpOnly: true,
      secure,
      sameSite: 'Lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    })
  }

  const target = new URL('/room', appOrigin(c.env, c.req.raw))
  target.searchParams.set('room', roomId)
  target.searchParams.set('invite', invite)
  return c.redirect(`${target.pathname}${target.search}`, 303)
})
app.route('/api/auth', localAuth)
app.get('/api/health', (c) => {
  c.header('Cache-Control', 'private, no-store')
  return c.json({ ok: true })
})
// Which commit is serving. Public and uncached on purpose: an editor or agent
// that can only see the repository can compare `git rev-parse origin/main` with
// this answer and know whether the site is the code it is reading. The stamp is
// filled in at upload (scripts/stamp-worker.mjs), so a local build says `dev`.
/**
 * Whether this host answers at all.
 *
 * A network filter blocks a host by name, and a blocked host is silent: nothing
 * comes back. The app asks this question of each frame host before it frames
 * anything, so one blocked host moves the frames to the next instead of leaving
 * every game and every site stuck. It is the one route on a frame host that
 * another origin may read, and it carries no data of its own.
 */
app.get('/api/frame-host', (c) => {
  c.header('Access-Control-Allow-Origin', '*')
  c.header('Cross-Origin-Resource-Policy', 'cross-origin')
  c.header('Cache-Control', 'no-store')
  return c.body('ok', 200, { 'content-type': 'text/plain; charset=utf-8' })
})
app.get('/api/version', (c) => {
  c.header('Cache-Control', 'no-store')
  let stamp: { commit?: unknown; builtAt?: unknown } = {}
  try {
    stamp = JSON.parse(BUILD_STAMP) as { commit?: unknown; builtAt?: unknown }
  } catch {
    // Unstamped build (local dev, or an upload that skipped the stamp step).
  }
  return c.json({
    ok: true,
    site: 'ink',
    commit: typeof stamp.commit === 'string' ? stamp.commit : 'dev',
    builtAt: typeof stamp.builtAt === 'string' ? stamp.builtAt : null,
  })
})
// Aggregate 5xx count for the external monitor. It contains route names and
// counts only; no user, query string, or body is stored.
app.get('/api/health/errors', requireDb, async (c) => {
  c.header('Cache-Control', 'private, no-store')
  const since = Date.now() - 60 * 60 * 1000
  // One grouped read answers both the total and the per-route list. Two reads
  // scanned the same hour of rows for a monitor that only needs the number.
  const rows = await c
    .get('db')
    .prepare(`SELECT path, COUNT(*) AS count FROM http_errors WHERE created_at >= ? GROUP BY path ORDER BY count DESC`)
    .bind(since)
    .all<{ path: string; count: number }>()
  const paths = rows.results ?? []
  const errors = paths.reduce((sum, row) => sum + Number(row.count ?? 0), 0)
  return c.json({ ok: true, windowMinutes: 60, errors, paths: paths.slice(0, 5) })
})
// Liveness above stays cheap. Readiness is for deploys and monitors: it
// proves the database schema exists and that at least one model lane can run.
app.get('/api/ready', async (c) => {
  c.header('Cache-Control', 'private, no-store')
  const checks = { database: false, schema: false, models: false }
  let detail: string | undefined
  if (c.env.DB) {
    checks.database = true
    try {
      await ensureSchema(c.env.DB)
      const row = await c.env.DB.prepare(
        `SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('users', 'conversations', 'messages', 'auth_users', 'auth_sessions', 'guest_daily_usage')`,
      ).first<{ n: number }>()
      checks.schema = Number(row?.n) === 6
      if (!checks.schema) detail = 'The database schema is incomplete.'
    } catch {
      detail = 'The database schema could not be verified.'
    }
  } else {
    detail = 'No DB binding is attached.'
  }
  // Only the deployment owner may spend a probe: it is reachable from the open
  // internet otherwise, and every call costs allowance.
  let aiProbe: { status: number; body: string } | undefined
  if (c.req.query('probe') === 'ai' && c.env.CLOUDFLARE_AI_TOKEN && c.env.CLOUDFLARE_ACCOUNT_ID) {
    const owner = isDeploymentOwner(c.env, c.get('user') ?? ({ sub: '', name: 'Guest' } as never), c.req.raw)
    if (owner) {
      const response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${c.env.CLOUDFLARE_ACCOUNT_ID}/ai/v1/chat/completions`,
        {
          method: 'POST',
          headers: { authorization: `Bearer ${c.env.CLOUDFLARE_AI_TOKEN}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            model: '@cf/openai/gpt-oss-20b',
            messages: [{ role: 'user', content: 'Reply with the single word ok.' }],
            max_tokens: 8,
          }),
        },
      ).catch(() => null)
      aiProbe = response
        ? { status: response.status, body: (await response.text()).slice(0, 220) }
        : { status: 0, body: 'network error' }
    }
  }
  const lanes = publicLanes(c.env)
  checks.models = aiConfigured(c.env) || lanes.length > 0
  if (!checks.models) detail = 'No model lane or API key is configured.'
  const ok = checks.database && checks.schema && checks.models
  return c.json(
    {
      ok,
      checks,
      auth: authMode(c.env, c.req.raw),
      models: { api: aiConfigured(c.env), freeLanes: lanes.length },
      // Whether the coding agent can drive a real Chrome. False is not an
      // outage: the agent simply has no browser tool on this deployment.
      browser: Boolean(c.env.BROWSER),
      // True while AGENT_UNLIMITED=1: the agent's caps are lifted for the owner.
      agentUnlimited: c.env.AGENT_UNLIMITED === '1',
      // Whether agent mode can start its sandbox here. A deployment with
      // VERCEL_TOKEN or VERCEL_PROJECT_ID missing answers every agent request
      // with a 503, and without this the only way to see that was to try one.
      sandbox: sandboxConfigured(c.env),
      // The caller's own address, so the owner can allowlist it. Nothing secret:
      // it is the address this very request came from.
      callerIp: c.req.header('cf-connecting-ip') ?? null,
      // ?probe=ai asks Workers AI one word and reports what came back, so a lane
      // that silently fails can be diagnosed without reading any secret. Owner
      // only: it spends a subrequest and a few neurons.
      ...(aiProbe ? { aiProbe } : {}),
      // Whether *this* caller gets the lifted caps. False for everyone except the
      // owner, which is the whole point of the gate.
      agentUnlimitedForCaller:
        c.env.AGENT_UNLIMITED === '1' &&
        isDeploymentOwner(c.env, c.get('user') ?? ({ sub: '', name: 'Guest' } as never), c.req.raw),
      ...(detail ? { detail } : {}),
    },
    ok ? 200 : 503,
  )
})

const ASSET_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS',
  'access-control-allow-headers': '*, authorization, content-type, accept, x-requested-with, x-api-key, range',
  'cross-origin-resource-policy': 'cross-origin',
  // Live preview assets can change between deploys; never let a browser keep
  // an old game script that still redirects an embedded frame to an ad wrapper.
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
}

/**
 * The capability token in the URL is the secret, so the response must not be
 * readable by other sites: `access-control-allow-origin: *` would let any page
 * that learns a token read the proxied content. Sandboxed previews identify as
 * `null`, and the app calls the gateway from its own origin; only those are
 * echoed back. Vary keeps a cache from reusing one answer for another origin.
 */
function capabilityHeaders(request: Request): Record<string, string> {
  // No `vary: origin` on purpose. These answers are `cache-control: private`,
  // so no shared cache may keep them, and the only reader is the one browser
  // that owns the token. Vary did real harm: a plain image or script tag asks
  // without an Origin header while a fetches with one, so the same file landed
  // in two cache entries and the browser re-fetched it either way. That turned
  // every warm visit back into a cold one.
  const headers: Record<string, string> = {}
  for (const [name, value] of Object.entries(ASSET_HEADERS)) {
    if (name !== 'access-control-allow-origin') headers[name] = value
  }
  const origin = request.headers.get('origin')
  const self = new URL(request.url).origin
  const allow = !origin ? self : origin === 'null' || origin === self ? origin : ''
  if (allow) headers['access-control-allow-origin'] = allow
  // A site's own XHR often sets withCredentials (YouTube's data calls do). A
  // browser refuses that answer unless the response names it, and the error
  // looks like a blocked page, not a proxy fault. The origin above is never
  // '*', so naming credentials here cannot hand a page more than it has.
  if (allow) headers['access-control-allow-credentials'] = 'true'
  // A wildcard in this list does not match a credentialed request, so a site
  // that sent its own header (x-youtube-client-name) had its preflight refused
  // and its data call never ran. Echo the headers the browser asked for.
  const asked = request.headers.get('access-control-request-headers')
  if (asked) headers['access-control-allow-headers'] = asked
  return headers
}

/** Response headers that must survive a streamed pass-through. */
const STREAM_HEADERS = [
  'content-type',
  'content-range',
  'accept-ranges',
  'etag',
  'last-modified',
  'content-disposition',
  'content-language',
]

/** A rewritten asset is a small document, script or stylesheet, never a game. */
const MAX_REWRITE_BYTES = 4_000_000

/**
 * Art, fonts, audio, video and Wasm do not change under the same address, and
 * they are the bulk of a proxied page: one WebGL game is hundreds of them. The
 * free plan's daily budget is spent per request, so letting the browser keep
 * them for a week is the difference between a handler costing forty requests on
 * every play and costing forty once. Scripts and stylesheets are rewritten on
 * the way out, so they get an hour rather than a week; documents stay `no-store`.
 */
const ASSET_CACHE = 'private, max-age=604800, immutable'
// One hour, not three days, and never `immutable`. The address holds the
// capability token, so a new preview session gets a new URL — but the CONTENT
// behind a given URL is the Worker's own rewrite of the site's file, and that
// changes every time Ink's proxy code ships. An immutable long cache made
// every proxy fix take days to reach a browser that had already visited
// (a Next.js runtime served before the chunk-root fix kept a site dead for
// three days no matter what the Worker sent afterwards). An hour bounds how
// stale a rewritten file can be while still sparing a repeat play most of
// its requests.
const REWRITTEN_CACHE = 'private, max-age=3600, must-revalidate'
// `application/octet-stream` is in the first list on purpose: a game engine's
// data files are usually served as a bare binary, not as wasm or an image, and
// those are the largest things a WebGL game asks for. A day for code, a week for
// everything that cannot change under its own address.
const CACHEABLE_ASSET_TYPE =
  /^(?:image|font|audio|video)\/|^application\/(?:wasm|x-font|octet-stream|gltf-binary|vnd\.unityweb)/i
const REWRITTEN_ASSET_TYPE = /text\/css|javascript|ecmascript/i
/**
 * A JSON or text file that names itself in the address is game data, a
 * manifest or a level: it cannot change under that address. An API answer can,
 * so the allowance is a day and the path must end in a file name.
 */
const DATA_CACHE = 'private, max-age=86400, immutable'
const DATA_ASSET_TYPE = /^(?:application\/json|text\/plain)/i
const DATA_ASSET_PATH = /\.[a-z\d]{2,6}$/i

/** True when the address being proxied names a file, not an endpoint. */
function namedFile(url: string): boolean {
  try {
    return DATA_ASSET_PATH.test(new URL(url).pathname)
  } catch {
    return false
  }
}

function streamHeaders(upstream: Headers): Record<string, string> {
  const out: Record<string, string> = {}
  for (const name of STREAM_HEADERS) {
    const value = upstream.get(name)
    if (value) out[name] = value
  }
  return out
}

/** A short, ASCII-safe reason for the request that failed. */
function failureTag(target: string, failure: SiteError): string {
  let host = target
  try {
    host = new URL(target).host
  } catch {
    // A target that cannot be parsed still needs a label.
  }
  return `${failure.status} ${host}`.replace(/[^\x20-\x7e]/g, '')
}

/**
 * What a preview shows when its site cannot be loaded: nothing. No card, no
 * explanation, no Ink branding, and no error status for the browser to paint
 * over.
 */
const BLANK_DOCUMENT = '<!doctype html><meta name="color-scheme" content="light dark">'

const PROXY_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'private, no-store',
  'content-security-policy':
    // No frame-ancestors: the unguessable token is the capability, and a
    // sandboxed (opaque-origin) document cannot match 'self' reliably.
    // form-action used to list google.com only, which silently blocked the
    // preview's own search form: the submit went to the capability URL and the
    // browser dropped it. A sandboxed document has an opaque origin, so 'self'
    // matches nothing here and the scheme has to be allowed outright.
    // The preview navigates only through its parent: no top navigation, and the
    // frame bridge posts the address it wants instead.
    // Popups stay, because a portal launcher opens its game in a window it then
    // writes into (`let w = window.open(); w.document…`). That only works when
    // the new window leaves the sandbox: two opaque origins never match, so
    // `window.open().document` would throw. The trade-off is deliberate and
    // narrow — a popup gets Ink's origin, the frame itself stays opaque and
    // still cannot reach the app, top-navigate, or use allow-same-origin.
    "sandbox allow-scripts allow-forms allow-pointer-lock allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox; default-src * data: blob:; script-src * 'unsafe-inline' 'unsafe-eval' data: blob:; style-src * 'unsafe-inline'; img-src * data: blob:; font-src * data:; connect-src * data: blob:; media-src * data: blob:; frame-src *; worker-src * blob: data:; object-src 'none'; base-uri *; form-action 'self' https: http:",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'x-robots-tag': 'noindex, nofollow',
}

/**
 * Loopback development serves the same app on a second hostname so the live
 * preview is a different origin from Ink (and from its session). Only that
 * hostname may keep a real origin inside the sandbox: sites such as FreezeNova
 * write their game into an about:blank frame, which needs same-origin access,
 * and remote code there then still cannot reach the app origin.
 */
const ISOLATED_PREVIEW_HOST = 'stet-preview.localhost'

function isIsolatedPreviewRequest(request: Request): boolean {
  try {
    return new URL(request.url).hostname === ISOLATED_PREVIEW_HOST
  } catch {
    return false
  }
}

function proxyPageHeaders(request: Request, isolated = false): Record<string, string> {
  const sandboxless = PROXY_HEADERS['content-security-policy'].replace(/^sandbox [^;]+; /, '')
  // The frame keeps its own sandbox. A CSP sandbox on top of it makes Chrome
  // leave requestFullscreen() pending forever, so the game's fullscreen button
  // never completes. The isolated host is still cross-origin from Ink and the
  // iframe sandbox still blocks top navigation, popup escape and native storage
  // access outside the preview.
  const headers: Record<string, string> =
    isIsolatedPreviewRequest(request) || contentHostRequest(request)
      ? { ...PROXY_HEADERS, 'content-security-policy': sandboxless }
      : { ...PROXY_HEADERS }
  // A top-level isolated game runs its own document, so it can be
  // cross-origin isolated: COOP is already sent on every answer, and COEP
  // require-corp makes SharedArrayBuffer and the game's own workers available.
  if (isolated) headers['cross-origin-embedder-policy'] = 'require-corp'
  return headers
}

/** Keep every generated frame URL on the isolated host the browser visited. */
function proxyOriginFor(env: Env, request: Request): string {
  // A request on either isolated host stays on the origin that answered it: the
  // page it is serving lives there, and appOrigin would name the app instead.
  return isIsolatedPreviewRequest(request) || contentHostRequest(request)
    ? new URL(request.url).origin
    : appOrigin(env, request)
}

/**
 * Frame diagnostics, per capability token. A proxied frame is an opaque origin:
 * the page that shows it cannot read its DOM or console, and a game that blocks
 * its own main thread cannot even post a message. Each frame therefore beacons
 * what failed here, and the Browser page (or the owner, with curl) can read the
 * last reports for that token afterwards.
 */
const MAX_PROXY_DIAGNOSTICS = 40
const PROXY_DIAGNOSTICS_TTL = 60 * 60_000

/**
 * A preview token and the address saved with it, remembered inside one isolate.
 *
 * A proxied page asks about its own token once for every file it loads — about
 * 30,000 times a day, more than every other read query together — and neither
 * answer changes once the token is written. One map answers both the "does this
 * token exist" check and the "which page does it open" check, so a token is
 * read from the database once per isolate instead of once per file. A deleted
 * token keeps working for at most five minutes, the same grace the signed-in
 * session cache uses.
 */
const LIVE_EMBED_TTL = 5 * 60_000
const liveEmbeds = new Map<string, { url: string | null; until: number }>()

async function liveEmbedUrl(db: D1Database, token: string): Promise<string | null> {
  const now = Date.now()
  const held = liveEmbeds.get(token)
  if (held && held.until > now) return held.url
  const row = await db.prepare(`SELECT url FROM build_embeds WHERE token = ?`).bind(token).first<{ url: string }>()
  const url = row?.url ?? null
  if (liveEmbeds.size > 2_000) liveEmbeds.clear()
  liveEmbeds.set(token, { url, until: now + LIVE_EMBED_TTL })
  return url
}

async function isLiveEmbed(db: D1Database, token: string): Promise<boolean> {
  return (await liveEmbedUrl(db, token)) !== null
}

app.post('/api/web-proxy/:token/diag', requireDb, async (c) => {
  const token = c.req.param('token')
  if (!isWebProxyToken(token)) return c.body(null, 404)
  const db = c.get('db')
  if (!(await isLiveEmbed(db, token))) return c.body(null, 404)
  // A frame sends one batch of the kinds it hit instead of one beacon per kind:
  // every beacon is a counted Worker request, and a page that blocked five
  // things used to spend five of them on diagnostics alone.
  const payload = await c.req.json().catch(() => null)
  const reports = (Array.isArray(payload) ? payload : [payload])
    .filter(
      (item): item is { kind: string; href?: unknown; detail?: unknown } =>
        Boolean(item) && typeof item === 'object' && typeof (item as { kind?: unknown }).kind === 'string',
    )
    .slice(0, 8)
  if (!reports.length) return c.body(null, 204)
  const at = Date.now()
  // Diagnostics outlive one isolate. A capability visit spans several, and the
  // frame that reports is rarely the one that answers the read, so the report
  // is stored rather than kept in memory. The table and its indexes are part of
  // the schema pass: creating them here ran on every report.
  await db
    .prepare(`INSERT INTO proxy_diagnostics (token, at, kind, href, detail) VALUES (?, ?, ?, ?, ?)`)
    .bind(
      token,
      at,
      reports[0].kind.slice(0, 40),
      String(reports[0].href ?? '').slice(0, 200),
      // The detail is data the frame produced, never markup the server renders.
      JSON.stringify(reports[0].detail ?? null).slice(0, 600),
    )
    .run()
    .catch(() => undefined)
  // The rest of the batch shares the first report's timestamp; they arrive
  // together and nothing reads them in order.
  for (const report of reports.slice(1)) {
    await db
      .prepare(`INSERT INTO proxy_diagnostics (token, at, kind, href, detail) VALUES (?, ?, ?, ?, ?)`)
      .bind(token, at, report.kind.slice(0, 40), String(report.href ?? '').slice(0, 200), JSON.stringify(report.detail ?? null).slice(0, 600))
      .run()
      .catch(() => undefined)
  }
  // Expiring old rows is a janitor's job, not a report's. This deletes by age
  // for every preview at once, on the `at` index, so it is one range seek and
  // the table stays the size of an hour. The earlier prune only deleted the
  // reporting token's rows, so every other preview's rows stayed: the one-hour
  // log reached 26,669 rows over three weeks, and every count of it cost that
  // many row reads.
  if (Math.random() < 0.1) {
    await db
      .prepare(`DELETE FROM proxy_diagnostics WHERE at < ?`)
      .bind(at - PROXY_DIAGNOSTICS_TTL)
      .run()
      .catch(() => undefined)
  }
  return c.body(null, 204)
})

/**
 * The sponsored click-through.
 *
 * A school filter and an ad blocker both work off a domain list. An ad frame is
 * blocked before it is ever requested, so an impression-style unit earns nothing
 * for this audience. A click is different: the reader clicks a link on Ink, the
 * browser goes to Ink, and Ink answers with a redirect. Nothing about the URL
 * they see names the network.
 *
 * Each destination is a network Smartlink that picks its own landing page. There
 * are two, one per network, and the page alternates the path it links to; this
 * route answers both, so a click works whichever the Worker or the static asset
 * server answers first.
 */
const SPONSORED_OFFERS: Record<string, string> = {
  offer: SPONSORED_OFFER_URL,
  offer2: SPONSORED_OFFER_2_URL,
}

app.get('/go/:id', (c) => {
  const target = SPONSORED_OFFERS[c.req.param('id')]
  if (!target) return c.redirect('/', 302)
  c.header('Cache-Control', 'no-store')
  c.header('Referrer-Policy', 'no-referrer')
  return c.redirect(target, 302)
})

app.get('/api/web-proxy/:token/diag', requireDb, async (c) => {
  const token = c.req.param('token')
  const rows = await c
    .get('db')
    .prepare(`SELECT at, kind, href, detail FROM proxy_diagnostics WHERE token = ? ORDER BY at DESC LIMIT ?`)
    .bind(token, MAX_PROXY_DIAGNOSTICS)
    .all<{ at: number; kind: string; href: string; detail: string }>()
    .catch(() => ({ results: [] as Array<{ at: number; kind: string; href: string; detail: string }> }))
  return c.json({ entries: rows.results ?? [] }, 200, { 'cache-control': 'no-store' })
})

app.options('/api/web-proxy/:token/p/*', (c) => c.body(null, 204, capabilityHeaders(c.req.raw)))
app.options('/api/web-proxy/:token/net', (c) => c.body(null, 204, capabilityHeaders(c.req.raw)))

/**
 * HLS playlists name their next playlist, key and segments by relative or
 * root-relative paths. The stream is fetched through `/net?url=…`, so those
 * paths resolved against that route (not the stream's own host) and the
 * player's next request missed the proxy and failed with 401. Point every
 * entry at the same proxy route with its real upstream address.
 */
function rewriteHlsPlaylist(text: string, base: string, netUrl: string): string {
  const rewrite = (raw: string): string => {
    try {
      if (!raw || /^(?:data|blob|skd):/i.test(raw)) return raw
      const absolute = new URL(raw, base)
      if (absolute.protocol !== 'http:' && absolute.protocol !== 'https:') return raw
      return `${netUrl}?url=${encodeURIComponent(absolute.href)}`
    } catch {
      return raw
    }
  }
  return text
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim()
      if (!trimmed) return line
      if (trimmed.startsWith('#')) {
        return line.replace(/URI="([^"]+)"/g, (_match, uri: string) => `URI="${rewrite(uri)}"`)
      }
      return rewrite(trimmed)
    })
    .join('\n')
}

/**
 * Runtime network route for proxied pages. Same-site fetch/XHR calls cannot
 * reach the site directly from the preview, so the injected page shim sends
 * them here. The token is the capability; private hosts are refused and the
 * preview host's cookies are never forwarded.
 */
app.all('/api/web-proxy/:token/net', requireDb, async (c) => {
  const token = c.req.param('token')
  if (!isWebProxyToken(token)) return c.body('Live preview not found.', 404, { 'content-type': 'text/plain; charset=utf-8' })
  const live = await liveEmbedUrl(c.get('db'), token)
  if (live === null) return c.body('Live preview not found.', 404, { 'content-type': 'text/plain; charset=utf-8' })
  const coep: Record<string, string> = isIsolatedSiteUrl(live ?? '')
    ? { 'cross-origin-embedder-policy': 'require-corp' }
    : {}
  const target = normalizeSiteUrl(c.req.query('url') ?? '')
  if (!target) return c.body('That address is not on a public website.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  // Ad and analytics beacons: answered here, never fetched. Nothing draws them
  // and the page is written to ignore a failure, so the only thing an upstream
  // call bought was a counted request off the free plan's daily budget.
  if (isTrackerTarget(target)) {
    return c.body(null, 204, { 'cache-control': 'private, max-age=3600', ...capabilityHeaders(c.req.raw) })
  }
  // A page loads dozens of assets at once, so this is a brake on a runaway or
  // abusive preview rather than a per-request quota. It is keyed by the token
  // so one shared address cannot exhaust another preview's budget.
  const limit = await rateLimit(c.get('db'), 'proxy:net', c.req.raw, 4_000, RATE_WINDOWS.proxy, token, 25)
  if (!limit.allowed) return tooManyRequests(c, limit)
  try {
    // The same copy the file route keeps answers a runtime request too, so a
    // page whose scripts re-read a JSON file, a level or a sprite does not ask
    // the site for it again on every visit.
    const kept = await readCachedAsset(target, c.req.raw)
    const keptHtmlAsset = kept && /\.(?:js|mjs|css)(?:$|\?)/i.test(target) && /text\/html/i.test(kept.contentType)
    if (kept && !keptHtmlAsset) {
      const type = kept.contentType.toLowerCase()
      return new Response(kept.body, {
        status: 200,
        headers: {
          ...capabilityHeaders(c.req.raw),
          ...coep,
          'content-type': kept.contentType,
          'cache-control':
            CACHEABLE_ASSET_TYPE.test(type) ? ASSET_CACHE : DATA_ASSET_TYPE.test(type) ? DATA_CACHE : 'private, max-age=3600',
          'x-ink-cache': 'hit',
        },
      })
    }
    // API calls, media ranges and game assets are streamed: buffering them
    // capped a game at 40 MB and made every byte arrive at the end.
    const siteOrigin = live ? new URL(live).origin : undefined
    // A movie site's API can refuse to hand out a stream when the session's
    // cookie jar has gone empty. Refill it from the site's page before asking.
    if (token) {
      let movieApi = false
      try {
        const wanted = new URL(target)
        movieApi = /(^|\.)pluto\.tv$/i.test(wanted.hostname) && wanted.pathname.includes('/graphql')
      } catch {
        /* an unusable target fails in fetchSiteStream */
      }
      if (movieApi && !(await sessionHasCookie(token, 'pluto.tv', 'CBS_COM'))) {
        await primeMovieSiteCookies(token, c.req.raw)
      }
    }
    const result = await fetchSiteStream(target, c.req.raw, token, siteOrigin, live ?? undefined)
    const type = result.contentType.toLowerCase()
    const finalTarget = result.finalUrl || target
    let isHls = false
    try {
      isHls = /\.m3u8$/i.test(new URL(finalTarget).pathname)
    } catch {
      /* a bad final address is not a playlist */
    }
    if (result.stream && !result.headers.get('content-range') && (/mpegurl/i.test(type) || isHls)) {
      const playlist = await new Response(result.stream).text()
      const netUrl = `${new URL(webProxyPath(token), proxyOriginFor(c.env, c.req.raw)).href}/net`
      return new Response(rewriteHlsPlaylist(playlist, finalTarget, netUrl), {
        status: result.status,
        headers: {
          ...capabilityHeaders(c.req.raw),
          ...coep,
          'content-type': /mpegurl/i.test(result.contentType) ? result.contentType : 'application/vnd.apple.mpegurl',
          'cache-control': 'private, no-store',
        },
      })
    }
    // A portal that fetches a game's page and writes it into a frame itself
    // never passes through a document route, so the page kept its own
    // addresses and the engine's loader, Wasm and data files went straight to
    // the site's CDN. Rewrite the page here, so those files are fetched
    // through the proxy too.
    if (type.startsWith('text/html') && result.stream && !result.headers.get('content-range')) {
      const length = Number(result.headers.get('content-length') ?? '0')
      if (length === 0 || length <= MAX_REWRITE_BYTES) {
        const body = await new Response(result.stream).arrayBuffer()
        const proxyUrl = new URL(webProxyPath(token), proxyOriginFor(c.env, c.req.raw)).href
        return new Response(rewriteGameDocument(new TextDecoder().decode(body), target, proxyUrl), {
          status: result.status,
          headers: {
            ...capabilityHeaders(c.req.raw),
            ...coep,
            ...streamHeaders(result.headers),
            'content-type': result.contentType,
            'cache-control': 'private, no-store',
          },
        })
      }
    }
    // Art, fonts, audio and video are the bulk of a proxied page and never
    // change under one address. Letting the browser keep them means a replay of
    // the same page costs no Worker request, which matters on the free plan's
    // daily budget. Scripts, stylesheets and documents stay uncached: they are
    // rewritten on the way out and must never go stale.
    const keep =
      result.status !== 200 || c.req.method === 'POST'
        ? 'private, no-store'
        : CACHEABLE_ASSET_TYPE.test(type)
          ? ASSET_CACHE
          : REWRITTEN_ASSET_TYPE.test(type)
            ? REWRITTEN_CACHE
            : DATA_ASSET_TYPE.test(type) && namedFile(target)
              ? DATA_CACHE
              : 'private, no-store'
    return new Response(result.stream, {
      status: result.status,
      headers: {
        ...capabilityHeaders(c.req.raw),
        ...coep,
        ...streamHeaders(result.headers),
        'content-type': result.contentType,
        'cache-control': keep,
      },
    })
  } catch (error) {
    if (!(error instanceof SiteError)) console.error(error)
    const failure = error instanceof SiteError ? error : new SiteError(502, 'That request could not be completed.')
    const wantsScript = c.req.header('sec-fetch-dest') === 'script'
    // A page reads a failed call's body as the site's answer. "Internal Server
    // Error" is not one, and Reddit's own feed scripts threw on it and stopped
    // building the page; a one-word line reads as the empty answer it is.
    return new Response(wantsScript ? null : 'Request failed.', {
      status: failure.status,
      headers: {
        'content-type': wantsScript ? 'text/javascript; charset=utf-8' : 'text/plain; charset=utf-8',
        'x-ink-proxy-error': failureTag(target, failure),
        ...capabilityHeaders(c.req.raw),
      },
    })
  }
})

/**
 * A path-preserving asset proxy for live pages. A module's relative imports
 * and a stylesheet's relative url() lookups stay under this path, while root
 * references are rewritten by the renderer. The response is cross-origin so a
 * sandboxed (opaque-origin) document can load its own scripts and styles.
 */
app.get('/api/web-proxy/:token/p/*', requireDb, async (c) => {
  const token = c.req.param('token')
  if (!isWebProxyToken(token)) return c.body('Live preview not found.', 404, { 'content-type': 'text/plain; charset=utf-8' })
  const requestUrl = new URL(c.req.url)
  const marker = `/api/web-proxy/${token}/p/`
  if (!requestUrl.pathname.startsWith(marker)) return c.body('That asset is not available.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  let raw: string
  try {
    raw = decodeURIComponent(requestUrl.pathname.slice(marker.length))
  } catch {
    return c.body('That asset address is invalid.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  }
  const firstSlash = raw.indexOf('/')
  if (firstSlash <= 0) return c.body('That asset address is invalid.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  const scheme = raw.slice(0, firstSlash)
  const rest = raw.slice(firstSlash + 1)
  const hostEnd = rest.indexOf('/')
  const host = hostEnd === -1 ? rest : rest.slice(0, hostEnd)
  const assetPath = hostEnd === -1 ? '/' : rest.slice(hostEnd)
  if ((scheme !== 'http' && scheme !== 'https') || !host) return c.body('That asset address is invalid.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  const assetQuery = requestUrl.searchParams.get('q')
  // The path was percent-decoded above, so an address that held an encoded
  // space ("Run%20Games.png") arrives with a real space in it and was refused
  // as "not on a public website" - the image 404'd, and Chrome then blocked the
  // plain-text answer as an opaque response. Put back the characters a URL
  // cannot hold before the address is checked.
  const encodablePath = assetPath.replace(/[\s"'<>\\^`{|}]/g, (char) => encodeURIComponent(char))
  // Pluto's player script builds its skin and hls.js asset URLs from its own
  // origin. Behind the proxy that origin looks like the page's host (pluto.tv),
  // but those files live on player-services.pluto.tv, where the direct site
  // fetches them. Send this known asset shape to that host.
  // The site's own page chunks (/assets/bundle/…, /assets/scripts/…) live on
  // pluto.tv itself: sending them to player-services answered 404 and the
  // Movies page kept its empty loading screen. Only the player's own asset
  // paths go to the player host.
  const assetHost =
    host === 'pluto.tv' && /^\/(?:assets\/(?!bundle\/|scripts\/)|1\.\d+\.\d+)\//.test(assetPath) ? 'player-services.pluto.tv' : host
  const target = normalizeSiteUrl(`${scheme}://${assetHost}${encodablePath}${assetQuery ? `?${assetQuery}` : ''}`)
  if (!target) return c.body('That asset is not on a public website.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  // The document route strips ad tags, but a script of theirs that a page loads
  // anyway still came here, was fetched upstream and spent a counted request on
  // an answer nothing draws. Answer it here instead: an empty body is a valid
  // script, image and stylesheet, and the page already tolerates a failure.
  if (isTrackerTarget(target)) {
    // An empty answer with no type is refused as a script — "MIME type ('') is
    // not executable" — and that refusal is logged as a page error. Naming the
    // type keeps the console as clean as it was before the request was free.
    const script = c.req.header('sec-fetch-dest') === 'script'
    return c.body(null, 204, {
      'cache-control': 'private, max-age=86400',
      ...(script ? { 'content-type': 'text/javascript; charset=utf-8' } : {}),
      ...capabilityHeaders(c.req.raw),
    })
  }
  const proxyOrigin = proxyOriginFor(c.env, c.req.raw)
  const proxyUrl = new URL(webProxyPath(token), proxyOrigin).href
  // The page's own path, so a root-absolute path in its scripts
  // ("/web-gta/assets/…") is pointed at the proxy's copy of that file.
  const page = await liveEmbedUrl(c.get('db'), token)
  const isolated = isIsolatedSiteUrl(page ?? '') || isIsolatedSiteUrl(target)
  const coep: Record<string, string> = isolated ? { 'cross-origin-embedder-policy': 'require-corp' } : {}
  let sitePath = '/'
  let siteOrigin: string | undefined
  let siteReferer: string | undefined
  try {
    const pageUrl = new URL(page ?? '')
    sitePath = pageUrl.pathname
    siteOrigin = pageUrl.origin
    siteReferer = pageUrl.href
  } catch {
    /* an unknown page path leaves the root alone */
  }
  // A file nobody has to be signed in for is answered from the Worker's own copy
  // when there is one: the upstream request is the slow part and the flaky part,
  // and a page that used to load keeps loading after the site starts refusing.
  const cached = await readCachedAsset(target, c.req.raw)
  // Documents need the full render, so a cached upstream copy of one is skipped.
  if (cached && !/text\/html/i.test(cached.contentType)) {
    const type = cached.contentType.toLowerCase()
    const rewritten = REWRITTEN_ASSET_TYPE.test(type)
    const headers: Record<string, string> = {
      ...capabilityHeaders(c.req.raw),
      ...coep,
      'content-type': cached.contentType,
      'cache-control': rewritten
        ? REWRITTEN_CACHE
        : CACHEABLE_ASSET_TYPE.test(type)
          ? ASSET_CACHE
          : 'private, max-age=3600',
      'x-ink-cache': 'hit',
    }
    // The copy is the site's own bytes, before any rewriting. Scripts and
    // stylesheets still need their links pointed at this proxy; returning the
    // raw copy broke a site's second visit (a Next.js runtime asked for chunks
    // on this origin's root and got Ink's HTML).
    const body = rewritten
      ? rewriteAssetContent(cached.body, cached.contentType, target, proxyUrl, sitePath)
      : cached.body
    return new Response(body, { status: 200, headers })
  }
  try {
    const result = await fetchSiteStream(target, c.req.raw, token, siteOrigin, siteReferer)
    const finalTarget = result.finalUrl || target
    const type = result.contentType.toLowerCase()
    const length = Number(result.headers.get('content-length') ?? '0')
    // Only documents, stylesheets and scripts are rewritten. An image, font,
    // video, audio file, Wasm module or any large response is passed straight
    // through, so a game build is not held to a page-sized limit.
    const rewritable = /text\/(?:css|html)|javascript|ecmascript/.test(type)
    const ranged = Boolean(result.headers.get('content-range'))
    if (rewritable && !ranged && result.stream && (length === 0 || length <= MAX_REWRITE_BYTES)) {
      const body = await new Response(result.stream).arrayBuffer()
      // A subpage a proxied site navigates to (a "Play" button that loads the
      // player page) arrives here as text/html. rewriteAssetContent passes HTML
      // through untouched — it is an asset rewriter — so that document went out
      // raw: its root-relative images resolved against the proxy's own origin
      // and 404'd, its absolute links pointed at the real domain, and none of
      // the runtime shims were installed. A document gets the same render the
      // capability root gives its own page.
      if (/text\/html/.test(result.contentType.toLowerCase())) {
        const documentNavigation =
          isCodespacesRequest(c.env, c.req.raw) || c.req.header('sec-fetch-dest')?.toLowerCase() === 'iframe'
        const pageHtml = installFrameBridge(new TextDecoder().decode(body), {
          proxyUrl,
          siteOrigin: new URL(finalTarget).origin,
          gameStartUrl: new URL(`/api/poki-game/start/${token}`, proxyOrigin).href,
          gameHosts: ['games.poki.com'],
          parentNavigation: documentNavigation,
        })
        return new Response(
          renderProxyPage(pageHtml, finalTarget, proxyUrl, documentNavigation, isIsolatedPreviewRequest(c.req.raw) || contentHostRequest(c.req.raw), false, isolated),
          {
            status: result.status,
            headers: {
              ...capabilityHeaders(c.req.raw),
              ...proxyPageHeaders(c.req.raw, isolated),
              'content-type': 'text/html; charset=utf-8',
              'cache-control': 'private, no-store',
            },
          },
        )
      }
      return new Response(rewriteAssetContent(body, result.contentType, finalTarget, proxyUrl, sitePath), {
        status: result.status,
        headers: {
          ...capabilityHeaders(c.req.raw),
          ...coep,
          ...streamHeaders(result.headers),
          'content-type': result.contentType,
          'cache-control': result.status === 200 ? REWRITTEN_CACHE : 'private, no-store',
        },
      })
    }
    const headers: Record<string, string> = {
      ...capabilityHeaders(c.req.raw),
      ...coep,
      ...streamHeaders(result.headers),
      'content-type': result.contentType,
    }
    if (result.status === 200 && !ranged) {
      if (CACHEABLE_ASSET_TYPE.test(type)) headers['cache-control'] = ASSET_CACHE
      else if (REWRITTEN_ASSET_TYPE.test(type)) headers['cache-control'] = REWRITTEN_CACHE
      else if (DATA_ASSET_TYPE.test(type) && namedFile(finalTarget)) headers['cache-control'] = DATA_CACHE
      else if (/text\/html/i.test(type)) headers['cache-control'] = 'private, no-store'
    }
    return new Response(result.stream, { status: result.status, headers })
  } catch (error) {
    const failure = error instanceof SiteError ? error : new SiteError(502, 'The asset could not be loaded.')
    if (!(error instanceof SiteError)) console.error(error)
    const wantsScript = c.req.header('sec-fetch-dest') === 'script' || /javascript|ecmascript/i.test(c.req.header('accept') ?? '')
    // A script request answered with an HTML error page is cached as code and
    // reported as a syntax error far from its cause. Keep the upstream status,
    // send an empty body and name the failed request in a header.
    if (wantsScript) {
      return new Response(null, {
        status: failure.status,
        headers: {
          'content-type': 'text/javascript; charset=utf-8',
          'x-ink-proxy-error': failureTag(target, failure),
          ...capabilityHeaders(c.req.raw),
          ...coep,
        },
      })
    }
    return c.body(failure.message, failure.status === 413 ? 413 : failure.status === 504 ? 504 : failure.status === 404 ? 404 : 502, {
      'content-type': 'text/plain; charset=utf-8',
      'x-ink-proxy-error': failureTag(target, failure),
      ...capabilityHeaders(c.req.raw),
    })
  }
})

/**
 * A socket tunnel for a proxied page.
 *
 * A chat client opens its socket at its own host (`wss://site/ws`), which inside
 * the proxy is the content host and accepts nothing. The page shim points those
 * sockets here instead, so the site's real host never reaches the network — and
 * a network filter therefore has nothing to block. The capability token is
 * checked before the tunnel opens, so this is not an open relay.
 */
app.get('/api/web-proxy/:token/ws', requireDb, async (c) => {
  const token = c.req.param('token')
  const missing = () => c.body('Live preview not found.', 404, { 'content-type': 'text/plain; charset=utf-8' })
  if (!isWebProxyToken(token)) return missing()
  if (!(await isLiveEmbed(c.get('db'), token))) return missing()
  if ((c.req.header('upgrade') ?? '').toLowerCase() !== 'websocket') {
    return c.body('This route only accepts a WebSocket.', 426, { 'content-type': 'text/plain; charset=utf-8' })
  }
  let target: URL
  try {
    target = new URL(c.req.query('url') ?? '')
  } catch {
    return c.body('That socket address is invalid.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  }
  if (target.protocol !== 'wss:' && target.protocol !== 'ws:') {
    return c.body('That socket address is invalid.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  }
  // Only the tunnel's own request headers go upstream. The browser's handshake
  // (its key, version and extensions) describes a connection to the content
  // host, and passing it on makes the target answer the wrong handshake, which
  // reaches the page as an immediate 1006 close.
  const headers = new Headers()
  for (const [name, value] of c.req.raw.headers) {
    if (name === 'host' || name === 'origin' || name === 'referer' || name === 'connection' || name === 'upgrade') continue
    if (name.startsWith('sec-websocket-') && name !== 'sec-websocket-protocol') continue
    headers.set(name, value)
  }
  headers.set('upgrade', 'websocket')
  headers.set('connection', 'Upgrade')
  headers.set('origin', target.origin)
  const upstream = await fetch(target.href.replace(/^ws(s?):/i, 'http$1:'), { headers })
  if (upstream.status !== 101) {
    console.error('proxy socket:', target.host, upstream.status)
    return c.body('That server did not accept the connection.', 502, { 'content-type': 'text/plain; charset=utf-8' })
  }
  return upstream
})

/**
 * A token-scoped live-site proxy. The token is the capability: it lets a
 * sandboxed preview load a saved site, follow its public links, load its
 * embedded frames and submit its GET forms, all without sending the signed-in
 * app's cookies. Private hosts and non-HTML responses are refused.
 */
/**
 * The game host's own service worker (see public/game-sw.js). It is served from
 * the scope it claims, so it only ever sees a proxied game's files. A browser
 * refuses silently when it cannot register, in which case the game simply
 * fetches what it always fetched.
 *
 * The source is a static asset and the page registers it directly, so this
 * route exists only for browsers that registered at the old address: updating
 * the Worker's own script is a counted request on every visit, a static file is
 * not.
 */
const serveGameWorker = async (c: Context) => {
  const asset = await c.env.ASSETS.fetch(
    new Request(new URL('/game-sw.js', c.req.url), { headers: { 'accept-encoding': 'identity' } }),
  ).catch(() => null)
  return gameWorkerResponse(asset)
}

// A versioned address, because a browser keeps the scope a script was first
// registered under: moving that script to a wider scope needs a new address.
// The version is therefore also the kill switch — serving a worker that
// unregisters itself at this address switches the whole cache off.
app.get('/api/web-proxy/sw/v2.js', serveGameWorker)
app.get('/api/web-proxy/sw.js', serveGameWorker)

/**
 * Fold a page's own small stylesheets into its document.
 *
 * Every file a proxied page loads is one counted Worker request against the
 * free daily allowance. A stylesheet is already fetched here to be rewritten,
 * so putting its text in the document costs one subrequest (subrequests are
 * not counted) and removes one counted request from every visit to the page.
 * The sheet is taken only when it is small, free of `@import`, and not driven
 * by an onload handler; anything else is left as a link, exactly as before.
 */
const INLINE_CSS_MAX_BYTES = 32_000
const INLINE_CSS_TOTAL_BYTES = 96_000
const INLINE_CSS_MAX_SHEETS = 4

async function inlineStylesheets(
  html: string,
  finalUrl: string,
  proxyUrl: string,
  token: string,
  signal: AbortSignal,
): Promise<string> {
  const tags = [...html.matchAll(/<link\b[^>]*>/gi)]
    .map((match) => match[0])
    .filter(
      (tag) =>
        /rel\s*=\s*["']?stylesheet/i.test(tag) &&
        /href\s*=/i.test(tag) &&
        !/\bonload\s*=/i.test(tag) &&
        !/\bdisabled\b/i.test(tag),
    )
    .slice(0, INLINE_CSS_MAX_SHEETS)
  if (!tags.length) return html
  let sitePath = '/'
  try {
    sitePath = new URL(finalUrl).pathname
  } catch {
    /* a page with no path folds them all the same way */
  }
  // A sheet that is slow must not hold the document: it gets two seconds, and
  // the link stays when it does not make it. The browser would have waited for
  // that sheet before painting anyway, so this adds no wait of its own.
  const sheetSignal = AbortSignal.any([signal, AbortSignal.timeout(2_000)])
  const sheets = await Promise.all(
    tags.map(async (tag) => {
      const href = /href\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] ?? ''
      if (!href || /^(?:data:|javascript:)/i.test(href)) return null
      let absolute: string
      try {
        absolute = new URL(href, finalUrl).href
      } catch {
        return null
      }
      if (!/^https?:/i.test(absolute)) return null
      try {
        const sheet = await fetchSiteRequest(absolute, new Request(absolute, { method: 'GET', signal: sheetSignal }), token)
        if (sheet.status !== 200 || !/text\/css/i.test(sheet.contentType)) return null
        if (sheet.body.byteLength > INLINE_CSS_MAX_BYTES) return null
        const text = new TextDecoder().decode(sheet.body)
        if (/@import/i.test(text) || /<\/style/i.test(text)) return null
        const rewritten = new TextDecoder().decode(
          rewriteAssetContent(sheet.body, 'text/css', absolute, proxyUrl, sitePath),
        )
        const media = /\bmedia\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]
        return {
          tag,
          size: sheet.body.byteLength,
          style: `<style${media ? ` media="${media}"` : ''}>${rewritten}</style>`,
        }
      } catch {
        return null
      }
    }),
  )
  let out = html
  let spent = 0
  for (const sheet of sheets) {
    if (!sheet) continue
    if (spent + sheet.size > INLINE_CSS_TOTAL_BYTES) continue
    spent += sheet.size
    out = out.replace(sheet.tag, sheet.style)
  }
  return out
}

/**
 * A cheap "is this capability still good" check.
 *
 * The app keeps a proxied site's address per browser for twelve hours so the
 * files a visit already fetched come from the browser's cache instead of the
 * Worker. Before reusing that address the app asks here, which reads one row and
 * answers no body, rather than opening the site to find out.
 */
app.get('/api/web-proxy/:token/alive', requireDb, async (c) => {
  const token = c.req.param('token')
  // The frame lives on the frame host, so an app on Ink's own origin asks here
  // across origins and the browser discards the answer without this. That made
  // every visit mint a new token, which meant every file of the site had a new
  // address and the browser's cache could never answer one of them — the
  // counted requests this check exists to avoid.
  const headers = { 'cache-control': 'no-store', ...capabilityHeaders(c.req.raw) }
  if (!isWebProxyToken(token)) return c.body(null, 404, headers)
  return c.body(null, (await isLiveEmbed(c.get('db'), token)) ? 204 : 404, headers)
})

/**
 * A picture a proxied page could not get from the site.
 *
 * The document route gives each picture tag a fallback (see pictureFallback, in
 * site-proxy): if the browser reports that the image failed, the tag asks here
 * instead, and this answers with the Worker's own copy of that file or with the
 * archive's (the original bytes, from the site's own snapshots). Neither is
 * generated, so a picture that never loaded stays that way.
 *
 * No token: the address is the only thing asked for, the answer is the picture
 * itself, and nothing that is not a public image is fetched. It is meant to be
 * reachable from any frame, including a sandboxed one whose opaque origin cannot
 * carry a capability.
 */
app.get('/api/ink-image', async (c) => {
  const target = normalizeSiteUrl(c.req.query('u') ?? '')
  if (!target) return c.body(null, 400, { 'cache-control': 'no-store' })
  // A browser paints this, so the answer must be the picture: an HTML error page
  // would be shown as a broken image with a console error of its own.
  const limited = await rateLimit(c.get('db'), 'ink-image', c.req.raw, 600, RATE_WINDOWS.proxy, 'image', 60)
  try {
    const picture = await fetchArchivedPicture(target, c.req.raw.signal)
    return new Response(picture.body, {
      status: 200,
      headers: {
        'content-type': picture.contentType,
        'cache-control': 'public, max-age=86400',
        'x-content-type-options': 'nosniff',
        'access-control-allow-origin': '*',
      },
    })
  } catch {
    if (!limited.allowed) return c.body(null, 429, { 'cache-control': 'no-store' })
    return c.body(null, 404, { 'cache-control': 'no-store' })
  }
})

app.get('/api/web-proxy/:token', requireDb, async (c) => {
  const token = c.req.param('token')
  if (!isWebProxyToken(token)) return c.body('Live preview not found.', 404, { 'content-type': 'text/plain; charset=utf-8' })
  const db = c.get('db')
  const savedUrl = await liveEmbedUrl(db, token)
  if (!savedUrl) return c.body('Live preview not found.', 404, { 'content-type': 'text/plain; charset=utf-8' })
  // A session recorded before bot-check addresses were refused holds Google's
  // /sorry/index as the site: open the page the check was guarding instead.
  const storedUrl = normalizeSiteUrl(recoverChallengeUrl(savedUrl) ?? savedUrl)
  if (!storedUrl) return c.body('Live preview not found.', 404, { 'content-type': 'text/plain; charset=utf-8' })
  // The token started on one saved site, but it can browse onward to any
  // public HTTP(S) page so search results and ordinary links stay inside the
  // preview. normalizeSiteUrl keeps private hosts and non-web schemes out.
  //
  // A form submitted with ?q= is a search: the locally served Google landing
  // page posts here, so it becomes a Google search instead of an unknown URL.
  const searchTerm = (c.req.query('q') ?? '').trim()
  const target = searchTerm
    ? `https://www.google.com/search?q=${encodeURIComponent(searchTerm)}`
    : resolveProxyTarget(storedUrl, c.req.query('url'))
  if (!target) return c.body('That page is not available.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  const proxyOrigin = proxyOriginFor(c.env, c.req.raw)
  const proxyUrl = new URL(webProxyPath(token), proxyOrigin).href
  // Embedded frames are always driven by their parent, so a sandbox cannot
  // swallow a link or game click. Codespaces separately needs this to carry
  // its forwarded-port authorisation into the next document.
  const parentNavigation =
    isCodespacesRequest(c.env, c.req.raw) || c.req.header('sec-fetch-dest')?.toLowerCase() === 'iframe'
  try {
    // Google's result document is a redirect/challenge shell for server
    // fetches; loading it would leave the proxy on an empty page. Resolve the
    // query to Google's top result and render a usable result instead.
    const query = googleSearchQuery(target)
    if (query) {
      const results = await fetchWebSearchResults(query, c.req.raw.signal)
      if (!results.length) {
        const top = await googleTopResult(query, c.req.raw.signal)
        if (top) {
          results.push({
            title: new URL(top).hostname.replace(/^www\./, ''),
            url: top,
            snippet: `Google's top result for “${query}”. Open it inside this proxy.`,
          })
        }
      }
      return c.body(renderProxyPage(renderSearchResults(query, target, results), target, proxyUrl, parentNavigation, isIsolatedPreviewRequest(c.req.raw) || contentHostRequest(c.req.raw)), 200, proxyPageHeaders(c.req.raw))
    }
    const page = await fetchSitePage(target, c.req.raw.signal, token, c.req.raw)
    // A Poki game page builds its game frame from its own ad-gated loader, and
    // behind the proxy that loader never answers: the page rendered its shell
    // and no game ever appeared, so a tile clicked in the Apps browser looked
    // broken. Resolve the same game the shelf plays and send the frame straight
    // to its document.
    if (isPokiPage(page.finalUrl) && /\/g\/[^/]+\/?$/.test(new URL(page.finalUrl).pathname)) {
      const gameUri = await pokiGameFromPage(page.finalUrl, c.req.raw.signal)
      const path = gameUri ? pokiGamePublicPath(gameUri) : undefined
      if (path) {
        c.header('cache-control', 'private, no-store')
        return c.redirect(path, 302)
      }
    }
    // A page can name Poki hosts directly in its markup (thumbnails, fonts,
    // SDK scripts). Point those at the same-origin asset route; the page shim
    // does the same for the tags its own scripts build later.
    // A Poki game page only builds its game frame after its ad scripts answer.
    // Remember which wrapper it embeds before the rewrite below changes its
    // address, so the page can open the game itself when that never happens.
    const pokiWrapper = isPokiPage(page.finalUrl) ? findPokiGameWrapper(page.html) : undefined
    page.html = rewritePokiUrls(page.html, new URL(proxyUrl).origin)
    // The local Google landing page cannot know this capability URL. Point its
    // search button back here so the query stays inside the preview.
    if (page.html.includes('__ink_proxy_search__')) {
      page.html = page.html.split('__ink_proxy_search__').join(proxyUrl)
    }
    // A stylesheet folded into the document is one fewer counted request on
    // every visit; a sheet this cannot take keeps its link, unchanged.
    if (!page.html.includes('data-ink-landing')) {
      page.html = await inlineStylesheets(page.html, page.finalUrl, proxyUrl, token, c.req.raw.signal)
    }
    // Every page gets the frame bridge, not only Poki. Any iframe a site
    // creates is moved behind the same capability proxy, so a game, map,
    // video or docs frame cannot escape into a new browser tab. The wrapper
    // resolver is only used for hosts whose game assets reject our referrer.
    // The locally served landing page is a plain search form with nothing to
    // rewrite and no frames to keep in the preview. The bridge intercepts
    // submits and links, so injecting it there left the search box inert; the
    // browser submits the form to the capability URL on its own.
    const localLanding = page.html.includes('data-ink-landing')
    const bridged = localLanding
      ? page.html
      : installFrameBridge(page.html, {
          proxyUrl,
          siteOrigin: new URL(page.finalUrl).origin,
          gameStartUrl: new URL(`/api/poki-game/start/${token}`, proxyOrigin).href,
          gameHosts: ['games.poki.com'],
          parentNavigation,
        })
    // The bridge is a head script (it has to exist before the page's own), and
    // the page render inserts a <style> right after <body>. A web server that
    // ignores a <script> in <head> and starts the body at a real tag instead
    // then cut the bridge off before its closing tag, and the page's own first
    // script reported "repairHost is not defined": the browser found the bridge
    // inside the body, after markup, and ran it with its statements truncated.
    // Removing it here and letting installFrameBridge place it again keeps one
    // copy, in front of every tag the page has.
    const bridgedHtml = bridged === page.html ? page.html : bridged.replace(/<script>\(function\(\)\{[\s\S]*?\}\)\(\)<\/script>/g, '')
    const html =
      pokiWrapper && !localLanding
        ? installPokiAutostart(bridgedHtml, `${new URL(`/api/poki-game/start/${token}`, proxyOrigin).href}?url=${encodeURIComponent(pokiWrapper)}`)
        : bridgedHtml
    // A bot-check interstitial cannot be proxied past - it is bound to the site's
    // own origin and cookie. Say that, instead of framing a widget that will spin.
    if (isChallengeWall(page.html))
      return c.body(renderChallengePage(page.finalUrl), 200, proxyPageHeaders(c.req.raw))
    // The same route is where a page's relative stylesheets and modules land
    // (`<base>` points at the capability URL), and the browser asked for a file,
    // not for a document. It gets the stylesheet or the module itself, through
    // the same batching shim the page's own runtime calls use. A browser that
    // navigates to the capability URL says "document" and gets the page.
    const subresource = (c.req.header('sec-fetch-dest') ?? '').toLowerCase()
    if (subresource === 'style' || subresource === 'script') {
      const file = await fetchSiteRequest(page.finalUrl, new Request(page.finalUrl, {
        method: 'GET',
        headers: { 'sec-fetch-dest': subresource, accept: subresource === 'style' ? 'text/css,*/*;q=0.1' : '*/*' },
        signal: c.req.raw.signal,
      }), token).catch(() => null)
      if (file?.status === 200) {
        const type = /javascript|ecmascript/i.test(file.contentType) ? 'text/javascript' : file.contentType
        return new Response(rewriteAssetContent(file.body, type, page.finalUrl, proxyUrl), {
          status: 200,
          headers: {
            ...capabilityHeaders(c.req.raw),
            'content-type': `${subresource === 'style' ? 'text/css' : type.includes('javascript') ? 'text/javascript' : type}; charset=utf-8`,
            'cache-control': REWRITTEN_CACHE,
          },
        })
      }
    }
    // A top-level isolated game runs on the content host, where the document
    // needs COOP/COEP for SharedArrayBuffer and the game's own workers.
    const isolated = isIsolatedSiteUrl(page.finalUrl)
    return c.body(renderProxyPage(html, page.finalUrl, proxyUrl, parentNavigation, isIsolatedPreviewRequest(c.req.raw) || contentHostRequest(c.req.raw), false, isolated), 200, proxyPageHeaders(c.req.raw, isolated))
  } catch (error) {
    if (!(error instanceof SiteError)) console.error(error)
    // A page is never answered with an error status. A bare one is not blank:
    // Chrome replaces it with its own page — "Access to <host> was denied" /
    // "You don't have authorization to view this page" / HTTP ERROR 403 — which
    // names Ink's own address and reads as an authorisation failure. A device
    // with the app already cached had that masked by its service worker; a
    // first visit on a new device did not. The frame is left blank instead,
    // which is what a blocked site gets anyway: nothing is drawn in its place.
    //
    // The reason rides in a header, the same way a failed asset names its own
    // cause: the frame shows nothing, but a check of the capability URL can tell
    // a site that refused the proxy (403) from a slow one (504) instead of
    // guessing at a blank page.
    const failure = error instanceof SiteError ? error : new SiteError(502, 'That request could not be completed.')
    return c.body(BLANK_DOCUMENT, 200, {
      ...proxyPageHeaders(c.req.raw),
      'x-ink-proxy-error': `${failureTag(target, failure)} :: ${failure.message}`,
    })
  }
})

/**
 * The Apps browser opens Poki through Ultraviolet. Poki serves that page in a
 * bot "playground" mode that renders the game shell but never creates its
 * frame, so a click on a game would sit at "Preparing..." forever. Resolve the
 * same game through Poki's wrapper and load the game document directly.
 */
app.get('/api/poki-play', async (c) => {
  const target = normalizeSiteUrl(c.req.query('url') ?? '')
  if (!target) return c.body('Game not found.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  const gameUri = await pokiGameFromPage(target, c.req.raw.signal)
  const path = gameUri ? pokiGamePublicPath(gameUri) : undefined
  if (!path) return c.body('That Poki game is not available through the proxy.', 502, { 'content-type': 'text/plain; charset=utf-8' })
  c.header('cache-control', 'private, no-store')
  return c.redirect(path, 302)
})

app.get('/api/poki-play/:gameId/:version/:path{.*}', async (c) => {
  const gameId = c.req.param('gameId')
  const version = c.req.param('version')
  if (!isPokiGameId(gameId) || !isSafeGameSegment(version)) {
    return c.body('Game not found.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  }
  try {
    return await proxyPokiGameAsset(
      gameId,
      version,
      c.req.param('path'),
      new URL(c.req.url).search,
      c.req.header('accept'),
      c.req.raw.signal,
      new URL(c.req.url).origin,
    )
  } catch (error) {
    if (!(error instanceof Error) || error.name === 'AbortError') throw error
    console.error('poki game:', error)
    return c.body('Game asset unavailable.', 502, { 'content-type': 'text/plain; charset=utf-8' })
  }
})

/**
 * The page shell, game CDN, SDK, fonts and telemetry a Poki game needs all sit
 * on Poki hostnames, so a network filter blocks the game even when its document
 * is proxied. Game files are rewritten to this route, which fetches the asset
 * here with the Poki referer those hosts require.
 */
app.on(['GET', 'POST'], '/api/poki-cdn/:host/:path{.*}', async (c) => {
  const host = c.req.param('host')
  if (!isPokiAssetHost(host)) return c.body('Asset not found.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  const path = c.req.param('path')
  if (!path) return c.body('Asset not found.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  try {
    // Games post telemetry (level progress, session events) to these hosts, so
    // the method and body have to travel with the request.
    const isBodyless = c.req.method === 'GET' || c.req.method === 'HEAD'
    return await proxyPokiCdnAsset(
      host,
      path,
      new URL(c.req.url).search,
      c.req.header('accept'),
      c.req.raw.signal,
      new URL(c.req.url).origin,
      {
        method: c.req.method,
        body: isBodyless ? undefined : await c.req.arrayBuffer(),
        contentType: c.req.header('content-type'),
      },
    )
  } catch (error) {
    if (!(error instanceof Error) || error.name === 'AbortError') throw error
    console.error('poki cdn:', error)
    return c.body('Asset unavailable.', 502, { 'content-type': 'text/plain; charset=utf-8' })
  }
})

/**
 * Poki's game files reject requests whose Referer is not on poki.com, so they
 * cannot be iframed directly from a preview. Fetch the game wrapper and its
 * assets server-side with a Poki Referer, and serve them from this scoped path.
 */
app.get('/api/poki-game/start/:token', requireDb, async (c) => {
  const token = c.req.param('token')
  if (!isWebProxyToken(token)) return c.body('Game preview not found.', 404, { 'content-type': 'text/plain; charset=utf-8' })
  const wrapperUrl = c.req.query('url') ?? ''
  if (!isPokiGameWrapperUrl(wrapperUrl)) {
    return c.body('Game not found.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  }
  if (!(await isLiveEmbed(c.get('db'), token))) return c.body('Game preview not found.', 404, { 'content-type': 'text/plain; charset=utf-8' })
  try {
    return await pokiGameWrapperResponse(wrapperUrl, token, proxyOriginFor(c.env, c.req.raw), c.req.raw.signal)
  } catch (error) {
    if (!(error instanceof Error) || error.name === 'AbortError') throw error
    console.error('poki wrapper:', error)
    return c.body('Game unavailable.', 502, { 'content-type': 'text/plain; charset=utf-8' })
  }
})

app.get('/api/poki-game/:token/:gameId/:version/:path{.*}', requireDb, async (c) => {
  const token = c.req.param('token')
  if (!isWebProxyToken(token)) return c.body('Game preview not found.', 404, { 'content-type': 'text/plain; charset=utf-8' })
  const gameId = c.req.param('gameId')
  const version = c.req.param('version')
  if (!isPokiGameId(gameId) || !isSafeGameSegment(version)) {
    return c.body('Game not found.', 400, { 'content-type': 'text/plain; charset=utf-8' })
  }
  if (!(await isLiveEmbed(c.get('db'), token))) return c.body('Game preview not found.', 404, { 'content-type': 'text/plain; charset=utf-8' })
  try {
    return await proxyPokiGameAsset(
      gameId,
      version,
      c.req.param('path'),
      new URL(c.req.url).search,
      c.req.header('accept'),
      c.req.raw.signal,
      new URL(c.req.url).origin,
    )
  } catch (error) {
    console.error(error)
    return c.body('Game unavailable.', 502, { 'content-type': 'text/plain; charset=utf-8' })
  }
})

const api = new Hono<AppContext>()
// The database must be ready before the session lookup. Email/password
// sessions live in D1; a guest can still use the API when no account cookie is
// present.
api.use('*', requireDb, requireUser)
// Move legacy D1 attachment blobs to R2 in the background. Reads fall back to
// D1 until each row has been copied, so this never blocks a request.
api.use('*', async (c, next) => {
  const migration = migrateAttachmentObjects(c.env.FILES, c.get('db'))
  try {
    c.executionCtx.waitUntil(migration)
  } catch {
    // Local route checks may not provide an execution context.
  }
  await next()
})
api.route('/', account)
api.route('/analytics', analytics)
api.route('/analysis', analysis)
api.route('/artifacts', artifacts)
api.route('/attachments', attachments)
api.route('/browser', browser)
// The in-app browser relays every request it makes through this gateway.
api.route('/browser-gateway', browserGateway)
api.route('/buffy', buffy)
api.route('/conversations', conversations)
api.route('/chat', chat)
api.route('/humanize', humanizer)
api.route('/messages', messages)
// A page built in Build, published under its author's account.
api.route('/pages', pages)
api.route('/proof', proof)
api.route('/projects', projects)
api.route('/proxy', proxyTool)
api.route('/providers', providers)
api.route('/review', review)
api.route('/', room)
api.route('/settings', settings)
// Public read-only links live outside the authenticated /api subapp. The
// random token is scoped to one conversation and only GET is implemented.
app.route('/api/share', shares)

/**
 * A site's icon, fetched by the Worker instead of by the page.
 *
 * The Apps page used to ask Google's favicon service for each tile, which put
 * every app's own domain (`spotify.com`, `discord.com`, …) in a request made
 * from the browser. A network filter logs those domains as sites the visitor
 * opened, so the icons travel through Ink and the page only ever talks to Ink.
 */
app.get('/api/app-icon/:code', async (c) => {
  // The tile asks for an opaque handle, so the request never names the app. A
  // hostname-shaped request is a page cached before the handle existed.
  const code = c.req.param('code').toLowerCase()
  const host = hostForIconCode(code) || (code.includes('.') ? code : '')
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(host) || host.length > 120) {
    return c.body(null, 404)
  }
  try {
    const response = await fetch(`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`, {
      headers: { accept: 'image/*' },
      cf: { cacheTtl: 86_400, cacheEverything: true },
    })
    const type = (response.headers.get('content-type') || '').split(';')[0]
    if (!response.ok || !type.startsWith('image/')) return c.body(null, 404)
    const icon = await response.arrayBuffer()
    if (icon.byteLength === 0 || icon.byteLength > 200_000) return c.body(null, 404)
    return c.body(icon, 200, {
      'content-type': type,
      // A favicon does not change, so a browser that has seen it should never
      // ask again: a month keeps the fallback as rare as the built files make it.
      'cache-control': 'public, max-age=2592000',
      'cache-tag': `app-icon-${code}`,
    })
  } catch {
    // A missing icon only costs the tile its picture; its monogram covers it.
    return c.body(null, 404)
  }
})
// The page-view beacon is public and aggregate-only; it must stay outside the
// authenticated API subapp so the sign-in screen can be counted too.
app.all('/api/krillion/*', async (c) => {
  const url = new URL(c.req.url)
  const path = url.pathname.slice('/api/krillion'.length)
  // The room list and the activity counter live on their party server, not on
  // krillion.io: that host answers those two paths `410 Gone`. The mirror's own
  // client asks for them through this prefix, so the prefix follows them there.
  const onParty = path === '/party/rooms' || path.startsWith('/party/rooms/') || path === '/party/activity'
  const target = onParty
    ? `https://party.krillion.io${path.slice('/party'.length)}${url.search}`
    : `https://krillion.io/api${path}${url.search}`
  const headers = new Headers()
  const type = c.req.header('content-type')
  if (type) headers.set('content-type', type)
  headers.set('accept', 'application/json')
  // Their POST routes check where a submission came from, so the call is made
  // as the site's own client makes it. The copy is the site's build; this is
  // its address, not a disguise.
  headers.set('origin', 'https://krillion.io')
  headers.set('referer', 'https://krillion.io/')
  // Naming ourselves keeps the call legible in their logs.
  headers.set('user-agent', 'Ink-Krillion/1.0 (+https://www.inkbrowser.dpdns.org/krillion)')
  // The party room is a WebSocket: hand the upgrade straight through.
  if (c.req.header('upgrade')) {
    try {
      return await fetch(target, { headers: c.req.raw.headers })
    } catch {
      return new Response('Upstream unavailable.', { status: 502 })
    }
  }
  try {
    const res = await fetch(target, {
      method: c.req.method,
      headers,
      body: c.req.method === 'GET' || c.req.method === 'HEAD' ? undefined : await c.req.text(),
      cache: 'no-store',
    })
    const body = await res.text()
    return new Response(body, {
      status: res.status,
      headers: {
        'content-type': res.headers.get('content-type') ?? 'application/json',
        'cache-control': 'no-store',
      },
    })
  } catch {
    return c.json({ error: 'The dive is unreachable right now.' }, 502)
  }
})

app.route('/api/traffic', traffic)
// Public, because the shelf counts a game before anybody has signed in.
app.route('/api/plays', plays)
// The shelf's request box: a note to the owner's inbox, no sign-in needed.
app.route('/api/request', requestBox)
// Streaks and the boards, keyed to the anonymous visitor like the traffic counts.
app.route('/api/player', player)
// Today's real Connections board, carried same-origin so the browser never
// touches the source behind a filter.
app.route('/api/conections', conections)
app.route('/api/nordle', nordle)
app.route('/api/strands', strands)
// The published page itself: a short random address, no auth, its own policy.
app.route('/p', pageView)
// Mounted before the party router: the dive is public and needs no database,
// and `/api/butter` would otherwise claim the whole path.
app.route('/api/butter-dive', butterDive)
app.route('/api/butter-packs', butterPacks)
app.route('/api/butter', butter)
app.route('/api/duel', duel)
/**
 * Butter is the copy. `/butter` serves the mirrored site's own pages — the same
 * files that answer at `/krillion` — so the game under Butter's name is the
 * game, not a lookalike. Assets stay at their captured paths; only the page a
 * visitor lands on moves.
 */
/**
 * The mirrored page for a path, with its canonicalising redirect followed here
 * rather than handed to the browser: the host answers `/krillion/index.html`
 * with a 308 to the pretty URL, and a browser that saw it would leave Butter
 * for the copy's own address.
 */
async function mirrorPage(c: Context<AppContext>, path: string): Promise<Response> {
  let res = await c.env.ASSETS.fetch(new Request(new URL(path, c.req.url), c.req.raw))
  for (let hop = 0; hop < 3 && res.status >= 300 && res.status < 400; hop += 1) {
    const location = res.headers.get('location')
    if (!location) break
    res = await c.env.ASSETS.fetch(new Request(new URL(location, c.req.url), { headers: c.req.raw.headers }))
  }
  return res
}

app.get('/butter', (c) => mirrorPage(c, '/krillion/index.html'))
app.get('/butter/*', async (c) => {
  const rest = new URL(c.req.url).pathname.slice('/butter'.length)
  if (rest === '' || rest === '/') return mirrorPage(c, '/krillion/index.html')
  // The party is Butter's own table, not the mirrored one: same reef and same
  // puffer art, but the rooms, turns and judging are ours, so there is no
  // third-party verification between a player and a seat. The mirror's party
  // page cannot open a room from this domain at all — its seat is issued by
  // their server against a Turnstile token bound to their hostname, which
  // fails here with "invalid domain".
  if (rest === '/party' || rest.startsWith('/party/')) {
    return c.env.ASSETS.fetch(new URL('/', c.req.url).toString())
  }
  // A route is a file on disk: `/butter/packs` is `packs.html`, and the host
  // only resolves that for `/krillion/packs` when the Worker is not in front of
  // it. Ask for the file by name first, then the captured path as it stands.
  const page = rest.endsWith('/') || rest.includes('.') ? null : `/krillion${rest}.html`
  if (page) {
    const res = await mirrorPage(c, page)
    if (res.status !== 404) return res
  }
  return mirrorPage(c, `/krillion${rest}`)
})

app.route('/api', api)

/**
 * `/service/` normally belongs to the browser's proxy worker. A frame the site
 * sandboxed cannot be controlled by a service worker, so its requests land here
 * and used to get a 404 — a game's own frame stayed empty. Serve those from the
 * Worker instead. The worker's runtime files stay real static assets.
 */
app.get('/service/*', async (c) => {
  const path = c.req.path
  if (path === '/service/sw.js' || path.startsWith('/service/__uv/')) return c.env.ASSETS.fetch(c.req.raw)
  return serviceFallbackResponse(path, c.req.raw)
})

app.onError((error, c) => {
  console.error(error)
  return c.json({ error: 'Something went wrong.' }, 500)
})
app.notFound(async (c) => {
  if (c.req.path.startsWith('/api/')) return c.json({ error: 'Not found.' }, 404)
  // A self-hosted game lives at `/play/<slug>/`. The static host answers every
  // unknown path with the app shell, so a missing game would come back 200 and
  // look like a working URL: a mistyped slug, or a licence bundle that never
  // shipped, would pass any status-code check. Under `/play` the shell means the
  // game is not there, and that is a 404.
  if (c.req.path === '/play' || c.req.path.startsWith('/play/')) {
    const asset = await c.env.ASSETS.fetch(c.req.raw)
    const type = asset.headers.get('content-type') || ''
    if (!type.includes('text/html')) return asset
    // Identify the shell by its entity tag instead of reading the body: HTML
    // here arrives brotli-encoded, and rebuilding a Response from `text()`
    // would send decompressed bytes under the original `content-encoding`
    // header. A real game page has its own tag and is returned untouched.
    const shell = await c.env.ASSETS.fetch(new URL('/', c.req.url).toString())
    const shellTag = shell.headers.get('etag')
    const assetLength = asset.headers.get('content-length')
    const isShell = shellTag
      ? asset.headers.get('etag') === shellTag
      : Boolean(assetLength) && assetLength === shell.headers.get('content-length')
    if (!isShell) return asset
    return new Response('Game not found.', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    })
  }
  const response = await c.env.ASSETS.fetch(c.req.raw)
  const type = response.headers.get('content-type') || ''
  if (!type.includes('text/html')) return response
  // The static host answers an unknown path with the app's own page. That is
  // right for an app route and wrong for anything else: a proxied request is
  // served by the browser's proxy worker, never by this Worker, so one that
  // arrives here means that worker is not in control. Answering with Ink's
  // HTML puts a page in a script, style or font slot, the browser refuses it
  // ("MIME type text/html is not executable") and the site's own code — a game
  // loader, typically — never runs. A plain 404 is honest and keeps the site
  // running; real static files are served above with their own type.
  const looksLikeFile = /\.[a-z\d]{2,5}$/i.test(c.req.path)
  if (c.req.path.startsWith('/service/') || looksLikeFile) {
    return new Response('Not found.', {
      status: 404,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    })
  }
  return response
})

function recordServerError(env: Env, ctx: ExecutionContext, request: Request, response: Response): void {
  if (!env.DB || response.status < 500) return
  try {
    const path = new URL(request.url).pathname.slice(0, 200)
    const now = Date.now()
    ctx.waitUntil(
      env.DB.prepare(`INSERT INTO http_errors (path, status, created_at) VALUES (?, ?, ?)`)
        .bind(path, response.status, now)
        .run()
        .catch(() => undefined),
    )
    // Keep the table bounded without a scheduled job. Expired rows are not
    // useful to the one-hour monitor and contain no user data.
    if (Math.random() < 0.05) {
      ctx.waitUntil(
        env.DB.prepare(`DELETE FROM http_errors WHERE created_at < ?`)
          .bind(now - 30 * 24 * 60 * 60 * 1000)
          .run()
          .catch(() => undefined),
      )
    }
  } catch {
    // Error recording must never replace the original response.
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // Sign in with Freebuff owns /auth/freebuff/* and keeps sessions fresh.
    // Without a client ID the app falls back to the loopback development user.
    const auth = getAuth(env, request)
    const handler = (req: Request) => Promise.resolve(app.fetch(req, env, ctx))
    const response = auth ? await auth.wrap(handler)(request) : await handler(request)
    recordServerError(env, ctx, request, response)
    return response
  },
}
