import { rewritePokiUrls } from './poki-game'
import { ASSET_VERSION } from '../shared/build-stamp'
import { attachSessionCookies, captureSessionCookies } from './proxy-session'

// Live-site builds are fetched on the server and shown from Ink's origin.
// This is a real proxy, not a screenshot or replay: the page's own HTML and
// scripts run, isolated in a sandboxed iframe with no cookies or same-origin
// access. Only the HTML document is proxied; relative and root-relative assets
// are pointed back at the original site so they load from the real CDN.

const MAX_PAGE_BYTES = 32_000_000
const MAX_ASSET_BYTES = 40_000_000
const MAX_REDIRECTS = 5
const FETCH_TIMEOUT = 20_000
// A document is one request per page load, and a site that builds its HTML per
// visitor can take longer than an asset ever does. The asset timeout still
// applies to the forty requests that follow.
const PAGE_TIMEOUT = 30_000
const PROXY_TOKEN = /^[a-f0-9]{48}$/
// A gateway that admits only the site's own exact origin — movy.sx's stream
// API sits behind exactly such a rule — also distinguishes www from the bare
// apex, and the address a person types is often the apex. The canonical
// origin is whatever the site's own redirect chain lands on.
export async function canonicalSiteUrl(raw: string): Promise<string | undefined> {
  const first = normalizeSiteUrl(raw)
  if (!first) return undefined
  try {
    const probe = await fetch(first, {
      method: 'GET',
      redirect: 'follow',
      headers: { 'user-agent': SITE_USER_AGENT },
      signal: AbortSignal.timeout(FETCH_TIMEOUT),
    })
    await probe.body?.cancel()
    if (!/^https?:/i.test(probe.url)) return first
    // A redirect into a bot check is the site refusing the Worker, not the
    // site's real address: keep the address the reader asked for.
    if (isBotCheckAddress(probe.url)) return first
    const landed = new URL(probe.url)
    if (landed.protocol !== 'http:' && landed.protocol !== 'https:') return first
    if (landed.username || landed.password) return first
    landed.hash = ''
    return normalizeSiteUrl(landed.href) ?? first
  } catch {
    return first
  }
}
const HTML_TYPE = /text\/html|application\/xhtml\+xml/i
const PRIVATE_HOST = /^(?:localhost|.*\.localhost|.*\.local|.*\.internal|.*\.home\.arpa|.*\.lan|.*\.intranet)$/i
// Wildcard DNS services can resolve a public-looking name to loopback/private
// space. The Worker cannot inspect the DNS answer, so refuse the known helpers.
const PRIVATE_DNS_SUFFIX = /(?:^|\.)(?:nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me|vcap\.me)$/i
const TRANSIENT_REDIRECTS = new Set([301, 302, 303, 307, 308])
// Sites fingerprint the client beyond the User-Agent string: Chrome's brand
// GREASE list, the platform hint and the request's own metadata are compared
// against the version the UA claims. A UA of one Chrome with client hints of
// another is a contradiction no real browser produces, and bot protection
// (Cloudflare, Akamai, DataDome) reads exactly that contradiction. Everything
// here therefore names the same version, and one place changes it.
const SITE_BROWSER_VERSION = '131'
const SITE_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const SITE_CH_UA = `"Google Chrome";v="${SITE_BROWSER_VERSION}", "Chromium";v="${SITE_BROWSER_VERSION}", "Not_A Brand";v="24"`
// A visitor's User-Agent and client hints are theirs, but not every one of them
// describes a person browsing: an automation suite announces itself on purpose,
// and a site that checks for it is meant to work. Forwarding that string would
// have the proxy declared a bot and refused - reddit.com answers exactly that
// UA with a 403 - so an automated one is presented as what it is pretending to
// be: the browser it is driving.
const AUTOMATED_AGENT = /(?:headless|phantomjs|puppeteer|playwright|selenium|webdriver|electron|node|curl|wget|python|python-requests|go-http-client|java\/|axios)/i

export class SiteError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'SiteError'
  }
}

const HTTP_REASON: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  407: 'Proxy Authentication Required',
  408: 'Request Timeout',
  410: 'Gone',
  429: 'Too Many Requests',
  451: 'Unavailable For Legal Reasons',
  500: 'Internal Server Error',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
}

function httpReason(status: number): string {
  return HTTP_REASON[status] ?? ''
}

/**
 * A classroom filter answers in its own way: it redirects to a warning host, or
 * returns its warning as a perfectly ordinary 200. Neither is the site, and
 * drawing it would put the filter's notice on Ink's own screen. Both cases are
 * recognised so the frame can stay empty instead — the check exists to suppress
 * that page, never to describe it to anyone.
 */
function filterWarningHost(hostname: string): boolean {
  const host = hostname.replace(/^www\./i, '').toLowerCase()
  return host === 'securly.com' || host.endsWith('.securly.com')
}

function filterWarningPage(html: string): boolean {
  const head = html.slice(0, 20_000)
  return /\bsecurly\b/i.test(titleFrom(html)) || /(?:blocked\.)?securly\.com/i.test(head)
}

function siteFailureStatus(status: number): number {
  return status === 403 || status === 407 || status === 429 || status === 451 ? status : 502
}

function describeSiteFailure(status: number, target: string): string {
  let host = 'The target site'
  try {
    host = new URL(target).hostname.replace(/^www\./i, '')
  } catch {
    /* keep the generic label */
  }
  const code = `HTTP ${status}${httpReason(status) ? ` ${httpReason(status)}` : ''}`
  if (status === 403) return `${host} returned ${code}. The site refused the proxy; this can be bot protection.`
  if (status === 429) return `${host} returned ${code}. The proxy is being rate-limited; retry later.`
  if (status >= 500) return `${host} returned ${code}. The target server failed.`
  return `${host} returned ${code}.`
}

export type SitePage = {
  html: string
  /** The URL after redirects; this is the origin later navigations stay on. */
  finalUrl: string
  title: string
}

/**
 * A bot-check address the proxy must never keep as a site.
 *
 * Google answers a refused Worker fetch with a redirect to /sorry/index (its
 * "unusual traffic" check). Canonicalizing a site followed that redirect and
 * recorded the check as the site's address; opening the token then asked for
 * the check itself and drew its empty 62-byte page. That was the Unblocker's
 * white screen: its Google tab opened a stored /sorry address.
 */
function isBotCheckAddress(raw: string): boolean {
  try {
    const url = new URL(raw)
    const host = url.hostname.replace(/^www\./i, '').toLowerCase()
    if (/^google\.[a-z.]+$/i.test(host) && /^\/sorry(?:\/|$)/i.test(url.pathname)) return true
    if (/^\/cdn-cgi\/challenge-platform/i.test(url.pathname)) return true
  } catch {
    return false
  }
  return false
}

/**
 * The site behind a stored bot-check address, when one was recorded.
 *
 * Older sessions kept Google's /sorry/index?continue=<site> as the address.
 * Recover the site the check was guarding, or Google's home when it named none,
 * so a remembered Unblocker token opens the page instead of the check.
 */
export function recoverChallengeUrl(raw: string): string | undefined {
  try {
    const url = new URL(raw)
    const host = url.hostname.replace(/^www\./i, '').toLowerCase()
    if (/^google\.[a-z.]+$/i.test(host) && /^\/sorry(?:\/|$)/i.test(url.pathname)) {
      const cont = url.searchParams.get('continue')
      const next = cont ? normalizeSiteUrl(cont) : undefined
      if (next) return next
      return 'https://www.google.com/'
    }
  } catch {
    /* not a URL that needs recovery */
  }
  return undefined
}

/** A random, unguessable capability used in the public preview URL. */
export function webProxyToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function webProxyPath(token: string): string {
  return `/api/web-proxy/${token}`
}

export function isWebProxyToken(value: string): boolean {
  return PROXY_TOKEN.test(value)
}

export type SearchResultLink = { title: string; url: string; snippet: string }

/** The query for a Google search URL, if this is one. */
export function googleSearchQuery(raw: string): string | undefined {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return undefined
  }
  const host = url.hostname.replace(/^www\./i, '').toLowerCase()
  if (!/^google\.[a-z.]+$/i.test(host) || url.pathname !== '/search') return undefined
  const query = (url.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim()
  return query ? query.slice(0, 200) : undefined
}

/** The query for a search-engine results URL, if this is one. */
export function searchQueryFor(raw: string): string | undefined {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return undefined
  }
  const host = url.hostname.replace(/^www\./i, '').toLowerCase()
  const google = /^google\.[a-z.]+$/i.test(host)
  const bing = host === 'bing.com' || host.endsWith('.bing.com')
  const duck = host === 'duckduckgo.com' || host.endsWith('.duckduckgo.com')
  if (google && url.pathname !== '/search') return undefined
  if (bing && url.pathname !== '/search') return undefined
  if (duck && url.pathname !== '/' && url.pathname !== '/html/') return undefined
  if (!google && !bing && !duck) return undefined
  const query = (url.searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim()
  return query ? query.slice(0, 200) : undefined
}

/** A readable results page for a search engine that will not render in a sandbox. */
export function renderSearchResults(query: string, searchUrl: string, results: SearchResultLink[]): string {
  let action = 'https://www.google.com/search'
  try {
    const url = new URL(searchUrl)
    action = `${url.origin}${url.pathname}`
  } catch {
    /* keep the defaults */
  }
  const items = results.length
    ? results
        .map((result, index) => {
          let host = ''
          try {
            host = new URL(result.url).hostname.replace(/^www\./i, '')
          } catch {
            /* the URL is already validated by the search source */
          }
          const snippet = result.snippet.replace(/\s+/g, ' ').trim()
          return `<li><p class="meta">${index + 1} · ${escapeHtml(host)}</p><h2><a href="${escapeHtml(result.url)}" data-stet-open>${escapeHtml(result.title)}</a></h2><p>${escapeHtml(snippet.length > 300 ? `${snippet.slice(0, 297).trimEnd()}…` : snippet)}</p></li>`
        })
        .join('')
    : '<li><p>No live results were returned. Try another search.</p></li>'
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(query)} · Web results</title><style>
body{margin:0;font:16px/1.6 system-ui,-apple-system,Segoe UI,sans-serif;background:#f6f4ef;color:#24221d}
main{max-width:760px;margin:0 auto;padding:38px 24px 64px}.eyebrow{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#817b70;margin:0 0 10px}
h1{font-size:clamp(2rem,6vw,3.4rem);line-height:1.02;letter-spacing:-.04em;margin:0 0 12px}.lede{max-width:620px;color:#6f695f;margin:0 0 18px}
form{display:flex;gap:8px;max-width:580px;margin:0 0 28px}input{flex:1;min-width:0;border:1px solid #d8d1c4;border-radius:10px;padding:10px 12px;font:inherit;background:#fffdf8;color:inherit}button{border:0;border-radius:10px;padding:10px 16px;font:inherit;font-weight:600;background:#24221d;color:#fffdf8;cursor:pointer}
ol{list-style:none;margin:0;padding:0;display:grid;gap:12px}li{border:1px solid #e4ded2;border-radius:14px;background:#fffdf8;padding:16px 18px}li p{margin:0 0 6px;color:#6f695f;font-size:14px}li p.meta{color:#9a9386;font-size:11px;letter-spacing:.04em;text-transform:uppercase}
li h2{font-size:18px;line-height:1.25;margin:0 0 6px;letter-spacing:-.01em}a{color:#157a55;text-decoration-thickness:1px;text-underline-offset:2px}.escape{margin:26px 0 0;font-size:13px;color:#817b70}
</style></head><body><main><header><p class="eyebrow">Web results</p><h1>${escapeHtml(query)}</h1>${results.length ? '' : '<p class="lede">The live search returned no results. Try another search.</p>'}</header><form action="${escapeHtml(action)}" method="get"><input name="q" value="${escapeHtml(query)}" aria-label="Search again"><button type="submit">Search</button></form><ol>${items}</ol></main></body></html>`
}

function privateHost(hostname: string): boolean {
  let host = hostname.toLowerCase().replace(/\.$/, '')
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1)
  if (!host || PRIVATE_HOST.test(host) || PRIVATE_DNS_SUFFIX.test(host)) return true
  if (host.includes(':')) {
    if (host === '::' || host === '::1') return true
    if (/^f[cd][0-9a-f]{0,2}:/.test(host)) return true // fc00::/7 unique local
    if (/^fe[89ab][0-9a-f]?:/.test(host)) return true // fe80::/10 link local
    if (/^ff[0-9a-f]{0,2}:/.test(host)) return true // ff00::/8 multicast
    if (host.startsWith('::ffff:')) return true // IPv4-mapped
    if (host.startsWith('64:ff9b:')) return true // NAT64 back to IPv4
    if (host.startsWith('2002:')) return true // 6to4 wraps an IPv4 address
    return false
  }
  if (/^[0-9.]+$/.test(host)) {
    const parts = host.split('.')
    if (parts.length !== 4 || parts.some((part) => !/^\d+$/.test(part) || Number(part) > 255)) return true
    const [first, second, third] = parts.map(Number)
    // Every reserved, private or special-use IPv4 range. URL parsing already
    // normalises decimal, octal and hex forms (2130706433, 0x7f.0.0.1) to dots,
    // so this list is the complete check rather than an approximation.
    return (
      first === 0 || // this network
      first === 10 || // private
      first === 127 || // loopback
      first >= 224 || // multicast, reserved, broadcast
      (first === 100 && second >= 64 && second <= 127) || // carrier-grade NAT
      (first === 169 && second === 254) || // link local, cloud metadata
      (first === 172 && second >= 16 && second <= 31) || // private
      (first === 192 && second === 0 && (third === 0 || third === 2)) || // IETF, TEST-NET-1
      (first === 192 && second === 168) || // private
      (first === 192 && second === 88 && third === 99) || // 6to4 relay anycast
      (first === 198 && (second === 18 || second === 19)) || // benchmarking
      (first === 198 && second === 51 && third === 100) || // TEST-NET-2
      (first === 203 && second === 0 && third === 113) // TEST-NET-3
    )
  }
  // A single-label host can be an intranet name; public sites use a dot.
  return !host.includes('.')
}

export function normalizeSiteUrl(raw: string): string | undefined {
  let value = raw.trim()
  if (!value || /\s/.test(value)) return undefined
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return undefined
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  if (!url.hostname) return undefined
  if (url.username || url.password) return undefined
  if (url.port && url.port !== '80' && url.port !== '443') return undefined
  if (privateHost(url.hostname)) return undefined
  url.hash = ''
  return url.href
}

/**
 * A build token can follow public links and GET forms across sites, so one
 * preview can act as a browser rather than being pinned to a single origin.
 * The token remains the capability; private hosts and non-HTML responses are
 * still refused by normalizeSiteUrl and fetchSitePage.
 */
export function resolveProxyTarget(storedUrl: string, requested?: string): string | undefined {
  const stored = normalizeSiteUrl(storedUrl)
  if (!stored) return undefined
  if (!requested) return stored
  return normalizeSiteUrl(requested)
}

/**
 * Scripts, stylesheets and module chunks cannot be loaded from the original
 * origin from a sandboxed document: modules and CSS use CORS, and an opaque
 * origin has no credentials there. Serve those files through the same
 * capability, with a path that preserves their directory so relative imports
 * and CSS url() references keep working.
 */
export function assetProxyPath(proxyUrl: string, raw: string, versioned = true): string | undefined {
  let candidate: URL
  try {
    candidate = new URL(raw)
  } catch {
    return undefined
  }
  if (candidate.protocol !== 'http:' && candidate.protocol !== 'https:') return undefined
  const normalized = normalizeSiteUrl(candidate.href)
  if (!normalized) return undefined
  const url = new URL(normalized)
  const base = proxyUrl.replace(/\/$/, '')
  // The query is read from the raw HTML, where "&" arrives as "&amp;". Encoding
  // it unchanged sent `lang=en&amp;modules=…` to the site, which answered an
  // empty stylesheet: a wiki article loaded without its CSS.
  const search = url.search.replace(/&amp;/gi, '&')
  // The content behind this address is Ink's rewrite of the site's file, so it
  // changes whenever the proxy code ships. Version the address with the build
  // so a browser that cached an older rewrite can never serve it again.
  // An ES module's URL must match every relative import of the same file, or
  // the browser loads it twice and a circular back-import (Vite's entry chunk
  // imported by its own lazily loaded chunks) creates a second React and dies
  // with an invalid-hook error. Such a script tag carries no version query, so
  // the file's own URL and its imports agree; every other asset keeps it.
  const version = versioned ? `&v=${ASSET_VERSION}` : ''
  // A script that reads a query parameter from its own <script src> (Pluto's
  // player looks for onReady there) must still see it spelled as ?name=value.
  // Keep it beside the encoded q for the Worker, which ignores unknown params.
  const onReady = url.searchParams.has('onReady') ? `&onReady=${url.searchParams.get('onReady') ?? ''}` : ''
  if (!search) return versioned ? `${base}/p/${url.protocol.slice(0, -1)}/${url.host}${url.pathname}?v=${ASSET_VERSION}` : `${base}/p/${url.protocol.slice(0, -1)}/${url.host}${url.pathname}`
  return `${base}/p/${url.protocol.slice(0, -1)}/${url.host}${url.pathname}?q=${encodeURIComponent(search.slice(1))}${version}${onReady}`
}

export type SiteAsset = {
  body: ArrayBuffer
  contentType: string
}

export async function fetchSiteAsset(
  target: string,
  abort?: AbortSignal,
  token?: string,
  reader?: Request,
): Promise<SiteAsset> {
  let current = normalizeSiteUrl(target)
  if (!current) throw new SiteError(400, 'That asset is not on a public website.')
  const signal = abort ? AbortSignal.any([abort, AbortSignal.timeout(FETCH_TIMEOUT)]) : AbortSignal.timeout(FETCH_TIMEOUT)
  try {
    for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect++) {
      // The reader's own Accept says what the file is for, and a CDN picks the
      // modern format from it: keeping it is both faster and less remarkable
      // than a fixed "*/*" from every reader at once.
      const headers = clientHeaders(reader, '')
      if (!headers.has('accept')) headers.set('accept', '*/*')
      headers.delete('sec-fetch-dest')
      // An asset that the site serves only to a signed-in visitor (a session
      // token in a cookie, a consent flag) needs the same jar the page uses.
      if (token) await attachSessionCookies(token, new URL(current), headers)
      const response = await fetch(current, { redirect: 'manual', signal, headers })
      if (token) await captureSessionCookies(token, new URL(current), response)
      if (TRANSIENT_REDIRECTS.has(response.status)) {
        const location = response.headers.get('location')
        await response.body?.cancel()
        if (!location) throw new SiteError(502, 'The asset sent an incomplete redirect.')
        const next = normalizeSiteUrl(new URL(location, current).href)
        if (!next) throw new SiteError(400, 'The asset redirected to a non-public address.')
        current = next
        continue
      }
      if (!response.ok) {
        await response.body?.cancel()
        throw new SiteError(502, `The asset returned ${response.status}.`)
      }
      const type = response.headers.get('content-type') ?? 'application/octet-stream'
      const length = Number(response.headers.get('content-length') ?? '0')
      if (length > MAX_ASSET_BYTES) throw new SiteError(413, 'That asset is too large to preview.')
      const body = await response.arrayBuffer()
      if (body.byteLength > MAX_ASSET_BYTES) throw new SiteError(413, 'That asset is too large to preview.')
      return { body, contentType: type }
    }
    throw new SiteError(502, 'The asset redirected too many times.')
  } catch (error) {
    if (error instanceof SiteError) throw error
    if (signal.aborted) throw new SiteError(504, 'The asset took too long to respond.')
    throw new SiteError(502, 'The asset could not be reached.')
  }
}

/**
 * A site's own scripts load data from its API at runtime. From the preview
 * those calls are cross-origin, so browsers block them unless the API allows
 * CORS. Forward same-site requests through the capability instead, keeping the
 * method, body and useful headers. Cookies, Origin and Referer are dropped so a
 * preview host's session can never leak to a browsed site.
 */
export type SiteResponse = {
  body: ArrayBuffer
  status: number
  contentType: string
}

const BLOCKED_REQUEST_HEADERS = new Set([
  'accept-encoding',
  'connection',
  'content-length',
  'cookie',
  'forwarded',
  'host',
  'keep-alive',
  'origin',
  'proxy-authorization',
  'proxy-connection',
  'referer',
  'te',
  'trailer',
  'via',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
  'x-real-ip',
  'transfer-encoding',
  'upgrade',
])

export async function fetchSiteRequest(
  target: string,
  request: Request,
  token?: string,
): Promise<SiteResponse> {
  const next = normalizeSiteUrl(target)
  if (!next) throw new SiteError(400, 'That address is not on a public website.')
  let method = request.method.toUpperCase()
  if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(method)) {
    throw new SiteError(405, 'That request method is not allowed.')
  }
  const headers = new Headers()
  request.headers.forEach((value, name) => {
    const key = name.toLowerCase()
    if (BLOCKED_REQUEST_HEADERS.has(key) || key.startsWith('sec-')) return
    headers.set(key, value)
  })
  if (!headers.has('user-agent')) {
    headers.set(
      'user-agent',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
    )
  }
  let body = method === 'GET' || method === 'HEAD' ? undefined : await request.arrayBuffer()
  if (body && body.byteLength > MAX_ASSET_BYTES) throw new SiteError(413, 'That request is too large to preview.')
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(FETCH_TIMEOUT)])
  let current = next
  try {
    // Redirects are followed manually so a public URL cannot bounce the Worker
    // into loopback, metadata or private address space.
    for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
      // Present the site its own origin as the Referer. Hotlink protection then
      // treats the preview as a normal visitor instead of a hotlink, and no part
      // of Ink's address reaches the target.
      headers.set('referer', new URL(current).origin + '/')
      // The browser labels a page's own request with its origin, and a site that
      // checks it refuses anything else: krillion's quota API answers 403 to a
      // request with no origin at all, which surfaced to the reader as "access
      // beacon offline" and no game. Supply the site's own origin, exactly what
      // the browser would have sent without the preview in between.
      if (method !== 'GET' && method !== 'HEAD') headers.set('origin', new URL(current).origin)
      else headers.delete('origin')
      if (token) await attachSessionCookies(token, new URL(current), headers)
      const response = await fetch(current, { method, headers, body, redirect: 'manual', signal })
      if (token) await captureSessionCookies(token, new URL(current), response)
      if (TRANSIENT_REDIRECTS.has(response.status)) {
        const location = response.headers.get('location')
        await response.body?.cancel()
        if (!location) throw new SiteError(502, 'The site sent an incomplete redirect.')
        let redirectUrl: URL
        try {
          redirectUrl = new URL(location, current)
        } catch {
          throw new SiteError(502, 'The site sent an invalid redirect.')
        }
        const target = normalizeSiteUrl(redirectUrl.href)
        if (!target) throw new SiteError(400, 'The site redirected to a non-public address.')
        if (response.status === 303) {
          method = 'GET'
          body = undefined
        }
        current = target
        continue
      }
      const length = Number(response.headers.get('content-length') ?? '0')
      if (length > MAX_ASSET_BYTES) {
        await response.body?.cancel()
        throw new SiteError(413, 'That response is too large to preview.')
      }
      const buffer = await response.arrayBuffer()
      if (buffer.byteLength > MAX_ASSET_BYTES) throw new SiteError(413, 'That response is too large to preview.')
      return {
        body: buffer,
        status: response.status,
        contentType: response.headers.get('content-type') ?? 'application/octet-stream',
      }
    }
    throw new SiteError(502, 'The site redirected too many times.')
  } catch (error) {
    if (error instanceof SiteError) throw error
    if (signal.aborted) throw new SiteError(504, 'That request took too long.')
    throw new SiteError(502, 'That request could not be completed.')
  }
}

/**
 * The same request, unanswered until the body is read. Games, video, Wasm and
 * large downloads cannot be buffered: the Worker has a 128 MB memory ceiling
 * and the reader waits for the whole file before seeing a frame. This path
 * forwards Range, keeps 206 and its validators, and hands the upstream stream
 * straight back, so a media element can seek and a Unity build can start on its
 * first bytes.
 */
export type SiteStream = {
  stream: ReadableStream<Uint8Array> | null
  status: number
  headers: Headers
  contentType: string
  /** The address the answer came from after redirects, when it differs. */
  finalUrl?: string
}

/**
 * Serve a file from the Worker's own copy when one is kept for its address.
 *
 * A request that carries no credentials and asks for no range is the same for
 * everyone, so the copy is the answer: nothing upstream, nothing counted beyond
 * the request the browser already made, and the page opens on a warm edge. A
 * document is never answered from here - it goes through the page cache, which
 * rewrites it - and neither is a HEAD or a POST.
 */
export async function readCachedAsset(target: string, request: Request): Promise<SiteAsset | null> {
  if (request.method !== 'GET') return null
  if (request.headers.get('cookie') || request.headers.get('authorization')) return null
  if (request.headers.get('range')) return null
  if (request.headers.get('cache-control')?.includes('no-cache')) return null
  const next = normalizeSiteUrl(target)
  if (!next || !assetShareable(next, 'GET', request)) return null
  const stored = await cachedAsset(next)
  if (!stored || stored instanceof Response) return null
  // A document is rewritten on the way out (scripts, frames and its network
  // shim), so a raw HTML copy must never answer a request. Serving one here
  // skipped that rewrite: a portal that fetched a game's page through /net
  // got the unrewritten document, and the game pulled its build straight from
  // the CDN instead of through the proxy.
  if (/text\/html/i.test(stored.contentType)) return null
  if (!contentShape(stored.contentType)) return null
  if (!assetCopyUsable(next, stored)) return null
  return { body: stored.body, contentType: stored.contentType }
}

/**
 * The picture at this address, taken from the site itself or, when the site
 * refuses the Worker, from its archive.
 *
 * This is the second chance a broken image tag has (see pictureFallback). It is
 * not a general proxy: only an address that names a picture this proxy already
 * tried to load is honoured.
 */
export async function fetchArchivedPicture(target: string, abort?: AbortSignal): Promise<SiteAsset> {
  const next = normalizeSiteUrl(target)
  if (!next) throw new SiteError(400, 'That picture is not on a public website.')
  if (!IMAGE_PATH.test(safePath(next))) throw new SiteError(400, 'That address is not a picture.')
  const signal = abort ? AbortSignal.any([abort, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000)
  const kept = await cachedAsset(next, true)
  if (kept && kept instanceof Response && assetCopyUsable(next, kept)) {
    return { body: await kept.arrayBuffer(), contentType: kept.headers.get('content-type') ?? 'application/octet-stream' }
  }
  const archived = await archivePicture(next, signal)
  if (archived) {
    await storeAsset(next, archived.body, archived.contentType)
    return { body: archived.body, contentType: archived.contentType }
  }
  throw new SiteError(502, 'That picture could not be loaded.')
}

/**
 * Pluto's stream API answers without a stream unless the request carries the
 * CBS_COM cookie its movie page sets. A tab opened before the jar was saved,
 * or one left open past the jar's idle life, asks for the stream without that
 * cookie and the player stays on its loading screen forever. Fetching the
 * movies page once refills the jar before the API call.
 */
export async function primeMovieSiteCookies(token: string, reader?: Request): Promise<void> {
  const page = 'https://pluto.tv/us/movies/'
  try {
    const headers = clientHeaders(reader, 'document')
    headers.set('accept', 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8')
    headers.set('sec-fetch-dest', 'document')
    headers.set('sec-fetch-mode', 'navigate')
    headers.set('sec-fetch-site', 'none')
    headers.set('sec-fetch-user', '?1')
    headers.set('referer', 'https://pluto.tv/')
    await attachSessionCookies(token, new URL(page), headers)
    const response = await fetch(page, { redirect: 'manual', headers, signal: AbortSignal.timeout(FETCH_TIMEOUT) })
    await captureSessionCookies(token, new URL(page), response)
    await response.body?.cancel()
  } catch {
    /* the request goes on without the cookie, as it did before */
  }
}

export async function fetchSiteStream(target: string, request: Request, token?: string, siteOrigin?: string, siteReferer?: string): Promise<SiteStream> {
  let next = normalizeSiteUrl(target)
  if (!next) throw new SiteError(400, 'That address is not on a public website.')
  // Pluto's player asks its Widevine license server at /v1/wv with a session
  // token the page never receives, so that path answers 401 (or 404 for a
  // plain GET) and the movie stays on the loading screen. The /v1/wv/alt path
  // serves the same license without the token.
  if (next === 'https://service-concierge.clusters.pluto.tv/v1/wv' || next.startsWith('https://service-concierge.clusters.pluto.tv/v1/wv?')) {
    next = next.replace('/v1/wv', '/v1/wv/alt')
  }
  // The invoke_layer kit (tagivi) is the ad network behind the movie embeds:
  // it plants the invisible full-frame click catchers that eat the play
  // button, the container-<uuid> iframes, and the popup tabs. The players
  // never depend on it, so the proxy answers the kit's script with an empty
  // file and the layer never exists to fight.
  const kitHost = new URL(next).hostname
  if (kitHost === 'tagivi.com' || kitHost.endsWith('.tagivi.com')) {
    return {
      stream: null,
      status: 200,
      headers: new Headers({ 'content-type': 'application/javascript; charset=utf-8' }),
      contentType: 'application/javascript; charset=utf-8',
    }
  }
  const method = request.method.toUpperCase()
  if (!['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(method)) {
    throw new SiteError(405, 'That request method is not allowed.')
  }
  const headers = clientHeaders(request, 'empty')
  request.headers.forEach((value, name) => {
    const key = name.toLowerCase()
    if (BLOCKED_REQUEST_HEADERS.has(key) || key.startsWith('sec-')) return
    if (ECHOED_CLIENT_HEADERS.has(key)) return
    headers.set(key, value)
  })
  // What a fetch() from the site's own page says about itself: the destination
  // is a type the browser cannot name ("empty"), and the mode is "cors". A
  // destination the page did not send is a header it never wrote.
  if (!request.headers.get('sec-fetch-dest')) {
    headers.delete('sec-fetch-dest')
    headers.set('sec-fetch-dest', 'empty')
  }
  if (!headers.has('sec-fetch-mode') && method !== 'GET' && method !== 'HEAD') headers.set('sec-fetch-mode', 'cors')
  const body =
    method === 'GET' || method === 'HEAD' ? undefined : await request.arrayBuffer()
  if (body && body.byteLength > MAX_ASSET_BYTES) throw new SiteError(413, 'That request is too large to preview.')
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(FETCH_TIMEOUT)])
  let current = next
  try {
    let refusal = 0
    let warmed = false
    let chunkRetries = 0
    for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect += 1) {
      // A browser fetch from the site's own page carries its Origin header
      // (cross-origin) and the page's Referer. The Worker used to strip Origin
      // and point Referer at the API's own host, so a gateway that admits only
      // the site's own origin — movy.sx's stream API sits behind exactly such
      // a rule — answered the Worker with a challenge no browser ever sees.
      // Send what the site's own page would send.
      const currentUrl = new URL(current)
      const currentOrigin = currentUrl.origin
      const refererOrigin = siteOrigin && currentOrigin !== siteOrigin ? siteOrigin : currentOrigin
      let pageReferer = ''
      try {
        if (siteReferer && new URL(siteReferer).origin === refererOrigin) pageReferer = siteReferer
      } catch {
        /* an unusable page address falls back to the origin */
      }
      if (siteOrigin && currentOrigin !== siteOrigin) {
        headers.set('origin', siteOrigin)
        headers.set('referer', pageReferer || siteOrigin + '/')
      } else {
        headers.set('referer', pageReferer || currentOrigin + '/')
        if (method === 'GET' || method === 'HEAD') headers.delete('origin')
        else headers.set('origin', currentOrigin)
      }
      // The destination changes as the request walks a redirect chain: the
      // first hop is whatever the page asked for, a later hop is a navigation.
      // Sending the page's own "script" hint on a redirect is a shape no
      // browser produces.
      if (method === 'GET') headers.set('sec-fetch-dest', redirect === 0 ? destination(request) : 'empty')
      if (token) await attachSessionCookies(token, new URL(current), headers)
      // Pluto's chunk CDN sometimes answers a JavaScript chunk with its home
      // page HTML, which the script loader refuses and the page goes black.
      // The same URL usually returns the chunk on a fresh try, so ask again a
      // few times (with a query that skips a poisoned cache entry) before
      // handing the HTML to the page.
      let fetchTarget = current
      if (chunkRetries > 0 && method === 'GET') {
        const retryUrl = new URL(current)
        retryUrl.searchParams.set('__ink_retry', String(chunkRetries))
        fetchTarget = retryUrl.href
      }
      const response = await fetch(fetchTarget, { method, headers, body, redirect: 'manual', signal })
      if (token) await captureSessionCookies(token, new URL(current), response)
      const chunkAsset = method === 'GET' && /\.(?:js|mjs|css)$/i.test(currentUrl.pathname)
      if (
        chunkAsset &&
        /(^|\.)pluto\.tv$/i.test(currentUrl.hostname) &&
        response.ok &&
        /text\/html/i.test(response.headers.get('content-type') ?? '') &&
        chunkRetries < 5
      ) {
        chunkRetries += 1
        await response.body?.cancel()
        await new Promise((resolve) => setTimeout(resolve, 120))
        redirect -= 1
        continue
      }
      // The same warm-up the document route does: a refusal that filled the jar
      // is a clearance to ask again, once.
      if ((response.status === 403 || response.status === 429) && !warmed) {
        warmed = true
        refusal = response.status
        await response.body?.cancel()
        await new Promise((resolve) => setTimeout(resolve, 120))
        continue
      }
      if (TRANSIENT_REDIRECTS.has(response.status)) {
        const location = response.headers.get('location')
        await response.body?.cancel()
        if (!location) throw new SiteError(502, 'The site sent an incomplete redirect.')
        let redirectUrl: URL
        try {
          redirectUrl = new URL(location, current)
        } catch {
          throw new SiteError(502, 'The site sent an invalid redirect.')
        }
        const redirected = normalizeSiteUrl(redirectUrl.href)
        if (!redirected) throw new SiteError(400, 'The site redirected to a non-public address.')
        current = redirected
        continue
      }
      const empty = method === 'HEAD' || response.status === 204 || response.status === 304
      const contentType = response.headers.get('content-type') ?? 'application/octet-stream'
      const answer: SiteStream = {
        stream: empty ? null : response.body,
        status: warmed && refusal && !response.ok ? refusal : response.status,
        headers: response.headers,
        contentType,
        finalUrl: current,
      }
      // A file the site told every browser it may keep is kept here too, so the
      // next visit starts with a warm edge instead of a cold upstream request
      // that the site may refuse. Only a plain GET with no credentials and no
      // answer of its own lifetime is duplicated.
      if (
        !warmed &&
        response.ok &&
        !empty &&
        !/text\/html/i.test(contentType) &&
        assetShareable(current, method, request) &&
        !response.headers.has('set-cookie') &&
        contentShape(contentType)
      ) {
        await keepAsset(current, answer, signal)
      }
      return answer
    }
    throw new SiteError(502, 'The site redirected too many times.')
  } catch (error) {
    if (error instanceof SiteError) throw error
    if (signal.aborted) throw new SiteError(504, 'That request took too long.')
    throw new SiteError(502, 'That request could not be completed.')
  }
}

/** True when something may keep this answer's bytes for later. */
function contentShape(contentType: string): boolean {
  const type = contentType.toLowerCase()
  if (type.startsWith('text/event-stream') || type.startsWith('multipart/')) return false
  return /^(?:image|font|audio|video|text)\/|^application\/(?:javascript|json|wasm|x-font|octet-stream|gltf-binary|vnd\.unityweb)/.test(type)
}

/**
 * Save one answer's bytes without holding the caller's response.
 *
 * The stream is read through a side branch: the caller still gets the whole,
 * unmodified body, and the copy is written only when it finished cleanly, so a
 * half-downloaded file is never kept as if it were the whole.
 */
async function keepAsset(url: string, answer: SiteStream, _signal: AbortSignal): Promise<void> {
  if (!answer.stream) return
  const length = Number(answer.headers.get('content-length') ?? '0')
  if (length > ASSET_CACHE_MAX_BYTES) return
  try {
    const [forStore, forCaller] = answer.stream.tee()
    answer.stream = forCaller
    const body = await new Response(forStore).arrayBuffer()
    if (!body.byteLength || body.byteLength > ASSET_CACHE_MAX_BYTES) return
    await storeAsset(url, body, answer.contentType)
  } catch {
    // A copy that could not be kept costs only the next request's time.
  }
}

/**
 * The Sec-Fetch-Dest a browser gives the request this route is forwarding.
 *
 * Taken from the one thing the browser states plainly: what it said it would
 * accept. A page's script asks for JavaScript, its picture for an image, its
 * data call for JSON. Anything unclear is "empty", which is what a browser
 * writes for a fetch() whose purpose it does not know either.
 */
function destination(request: Request): string {
  const asked = (request.headers.get('sec-fetch-dest') ?? '').toLowerCase()
  if (asked && asked !== 'empty') return asked
  const type = (request.headers.get('content-type') ?? '').toLowerCase()
  if (type.includes('json')) return 'empty'
  const accept = (request.headers.get('accept') ?? '').toLowerCase()
  if (accept.includes('javascript') || accept.includes('ecmascript')) return 'script'
  if (accept.includes('text/css')) return 'style'
  if (accept.includes('image/') || accept.includes('image/avif')) return 'image'
  if (accept.includes('text/html')) return 'document'
  if (accept.includes('font/')) return 'font'
  return 'empty'
}

function encodeText(text: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(text)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

/**
 * CSS root-relative url() references would otherwise resolve against Ink's
 * origin. Vite's preload map stores asset paths as "assets/...", and its
 * helper prepends a slash, so those entries are made proxy-relative too.
 */
/**
 * Games that need cross-origin isolation (Wasm threads, SharedArrayBuffer or
 * WebGPU) and cannot run in a sandboxed frame. The proxy adds COOP/COEP for
 * these hosts and Arcade opens them as a top-level page on the content host.
 */
const ISOLATED_SITE_HOSTS = new Set(['shar-wasm.cjoseph.workers.dev', 'ps2.playtab.fun'])

export function isIsolatedSiteUrl(raw: string): boolean {
  try {
    return ISOLATED_SITE_HOSTS.has(new URL(raw).hostname.toLowerCase())
  } catch {
    return false
  }
}

/**
 * Simpsons Hit & Run's Emscripten glue checks that it runs on its own origin
 * with eval() before the Wasm module starts. Behind Ink the page origin is the
 * proxy host, so the check fails and the module traps. Wrap each evaluated
 * script with a fake window, document, location and URL that report the game's
 * real origin; the game's own code then runs unchanged.
 */
function patchSimpsonsOriginLock(js: string, href: string): string {
  const needle = 'var _emscripten_run_script_string=ptr=>{var s=eval(UTF8ToString(ptr));'
  if (!js.includes(needle)) return js
  const origin = 'https://shar-wasm.cjoseph.workers.dev'
  let search = ''
  let hash = ''
  try {
    const url = new URL(href)
    search = url.search
    hash = url.hash
  } catch {
    /* keep empty search and hash */
  }
  const replacement =
    `var _emscripten_run_script_string=ptr=>{var __src=UTF8ToString(ptr);try{var __A="${origin}";` +
    `var __loc={get href(){return __A+"/"+(${JSON.stringify(search)}||window.location.search);},` +
    `get origin(){return __A;},get hostname(){return "shar-wasm.cjoseph.workers.dev";},` +
    `get host(){return "shar-wasm.cjoseph.workers.dev";},get protocol(){return "https:";},` +
    `get port(){return "";},get pathname(){return "/";},` +
    `get search(){return ${JSON.stringify(search)}||window.location.search;},get hash(){return ${JSON.stringify(hash)}||window.location.hash;}};` +
    `var __doc=new Proxy(document,{get(t,p){if(p==="location")return __loc;` +
    `if(p==="defaultView")return __win;` +
    `if(p==="URL"||p==="documentURI"||p==="baseURI")return __A+"/"+(${JSON.stringify(search)}||window.location.search);` +
    `var v=Reflect.get(t,p,t);return v;}});` +
    `var __win=new Proxy(window,{get(t,p){if(p==="document")return __doc;if(p==="location")return __loc;` +
    `if(p==="origin")return __A;if(p==="URL")return __URL;` +
    `if(p==="self"||p==="window"||p==="globalThis"||p==="top"||p==="parent")return __win;` +
    `var v=Reflect.get(t,p,t);return v;}});` +
    `var __URL=function(u,b){var x=b===undefined?new URL(u):new URL(u,b);` +
    `try{Object.defineProperty(x,"origin",{get:function(){return __A;},configurable:true});}catch(e){}return x;};` +
    `__URL.prototype=URL.prototype;` +
    `["canParse","parse","createObjectURL","revokeObjectURL"].forEach(function(k){if(URL[k])__URL[k]=URL[k];});` +
    `var __fn=eval("(function(self,window,frames,top,parent,opener,document,location,globalThis,URL){return "+__src+String.fromCharCode(10)+"})");` +
    `var __r=__fn(__win,__win,__win,__win,__win,__win,__doc,__loc,__win,__URL);var s=__r;}catch(__e){var s="";}`
  return js.replace(needle, replacement)
}

export function rewriteAssetContent(
  body: ArrayBuffer,
  contentType: string,
  targetUrl: string,
  proxyUrl: string,
  sitePath = '/',
): ArrayBuffer {
  const type = contentType.toLowerCase()
  const decoder = new TextDecoder()
  let target: URL
  try {
    target = new URL(targetUrl)
  } catch {
    return body
  }
  if (type.includes('text/css')) {
    const css = rewritePokiUrls(decoder.decode(body), new URL(proxyUrl).origin)
    const rewriteUrl = (raw: string): string => {
      try {
        return assetProxyPath(proxyUrl, new URL(raw, target).href) ?? raw
      } catch {
        return raw
      }
    }
    // Absolute hrefs are rewritten too: a stylesheet that names its fonts or
    // images by host (Google Fonts names fonts.gstatic.com) sends the browser
    // straight to that host, which is a real request outside the Worker.
    const cssRef = '(\\/(?!\\/)[^)"\']*|(?:https?:)?\\/\\/[^)"\']*)'
    const rewritten = css
      .replace(new RegExp(`url\\(\\s*(["']?)${cssRef}\\1\\s*\\)`, 'gi'), (_match, quote: string, path: string) => `url(${quote}${rewriteUrl(path)}${quote})`)
      .replace(new RegExp(`(@import\\s+)(["'])${cssRef}\\2`, 'gi'), (_match, prefix: string, quote: string, path: string) => `${prefix}${quote}${rewriteUrl(path)}${quote}`)
    return encodeText(rewritten)
  }
  if (type.includes('javascript') || type.includes('ecmascript')) {
    // Game pages embed a promo overlay for framed sessions. It is not part of
    // the game, so serve an empty script instead of letting it cover Unity.
    if (/\/assets\/promo\//i.test(target.pathname)) return encodeText('')
    // Vite's preload map lists its chunks as "assets/..." under the build's
    // base, which is the directory above the running chunk's own assets/
    // folder. A page path such as FreezeNova's /class/fps-strike is a client
    // route, not that base: using it asked for /class/fps-strike/assets/… and
    // every lazily loaded chunk 404'd. Read the base from the asset address.
    const viteBase = (() => {
      const match = target.pathname.match(/^(.*?)\/assets\/[^/]+$/)
      if (!match) return siteRoot(sitePath)
      const prefix = match[1].replace(/^\/+/, '')
      return prefix ? `${prefix}/` : ''
    })()
    const assetBase = `${proxyUrl.replace(/\/$/, '')}/p/${target.protocol.slice(0, -1)}/${target.host}/${viteBase}`
    // Vite's preload helper turns its map entries ("assets/...") into URLs
    // with `"/" + dep`. That resolves against the page's original <base>, so
    // patch the helper to make the URL absolute on the proxy origin instead.
    let js = rewritePokiUrls(decoder.decode(body), new URL(proxyUrl).origin)
    // Pluto TV's player picks its brand from window.location.hostname:
    // "pluto.tv" means the Pluto player, anything else falls back to Paramount+
    // and its SmartTag setup rejects the Pluto title ("multiple assets ...").
    // The proxied frame's hostname is Ink's, so show Pluto its own hostname.
    if (/(^|\.)pluto\.tv$/i.test(target.hostname)) {
      js = js
        .replace(/\b(?:window|self|document|globalThis)\.location\.hostname\b/g, '"pluto.tv"')
        .replace(/(^|[^.\w$])location\.hostname\b/g, '$1"pluto.tv"')
    }
    // A game names its own files by an absolute path
    // (new URL('/web-gta/assets/world.worker.js'), import('/web-gta/assets/…')).
    // On the proxy host that path belongs to the app, not the site, so the
    // worker is answered with the app's HTML and the game reports a failed
    // world worker. Point those literals at the proxy's copy of the same file,
    // which keeps the path shape a relative import needs.
    const root = siteRoot(sitePath)
    if (root) {
      const escapedRoot = root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const originRoot = `${target.protocol}//${target.host}/${escapedRoot}`.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const rootLiteral = new RegExp(`(["'\`])/${escapedRoot}([^"'\`\\s\\\\]*)\\1`, 'g')
      const absoluteLiteral = new RegExp(`(["'\`])${originRoot}([^"'\`\\s\\\\]*)\\1`, 'g')
      js = js
        .replace(absoluteLiteral, (_match, quote: string, rest: string) => `${quote}${assetBase}${rest}${quote}`)
        .replace(rootLiteral, (_match, quote: string, rest: string) => `${quote}${assetBase}${rest}${quote}`)
    }
    // Next.js's client runtime (Turbopack and webpack both) hardcodes its
    // chunk root as the root-relative string "/_next/" and loads the rest of
    // its graph from there. Left alone that resolves against this proxy's
    // origin, where nothing serves it: the chunks the page's own loader
    // appended worked because they were rewritten to absolute proxy paths,
    // and then the runtime silently loaded nothing and the page never
    // hydrated — no error, the movie page's Play button just never woke up.
    // Point the literal at the proxy's copy of the site so both the runtime's
    // own loads and its loaded-chunk bookkeeping (it matches on this exact
    // string) agree with the addresses the HTML already ships.
    const siteRootPrefix = `${proxyUrl.replace(/\/$/, '')}/p/${target.protocol.slice(0, -1)}/${target.host}/`
    js = js.replace(/(["'`])\/_next\//g, (_match, quote: string) => `${quote}${siteRootPrefix}_next/`)
    // A site's data host may ship client modules beside its data, and a script
    // that fetched the data imports those modules by the data host's absolute
    // address — a cross-origin import the host answers without the CORS header
    // a module needs, so the graph dies before the player starts. Route every
    // quoted address of a known data host through this proxy's copy of it;
    // same-origin from the frame's side, and its own relative imports resolve
    // against the proxy path and keep arriving through Ink.
    for (const dataHost of ['themoviedb.dpdns.org', 'themoviedb.vidsrc.su']) {
      const dataBase = `${proxyUrl.replace(/\/$/, '')}/p/https/${dataHost}`
      const hostLiteral = new RegExp(`(["'\`])https://${dataHost.replace(/\./g, '\\.')}((?:/[^"'\`\\s\\\\]*)?)\\1`, 'g')
      js = js.replace(hostLiteral, (_match, quote: string, rest: string) => `${quote}${dataBase}${rest}${quote}`)
    }
    // The data host's client modules sign their data calls with the request's
    // own pathname, and the player hands them the proxy's — a signature over
    // /p/https/<host>/… that the host's API answers "invalid signature" to,
    // because it verifies the real /api/… path. Let the signer's URL-parse
    // step see the real path again: unwrap this proxy's copy prefix, keeping
    // the site-relative fallback for relative URLs.
    const signedPathSeed = 'n=new URL(r).pathname'
    if (js.includes(signedPathSeed)) {
      js = js.replace(
        signedPathSeed,
        'n=function(u){try{const p=new URL(u),m=p.pathname.match(/\\/p\\/https\\/[^/]+(\\/.*)$/);return m?m[1]:p.pathname}catch(_){const t=u.match(/\\/api\\/tmdb\\/.*/);return t?t[0]:u}}(r)',
      )
    }
    // FreezeNova's game.js sends an embedded frame to its ad wrapper. Keep the
    // leaderboard helpers, but drop the redirect so the game itself stays up.
    if (/\/assets\/scripts\/game\.js$/i.test(target.pathname)) {
      js = js.replace(/window\.location\.href\s*=\s*(['"])\.\/pre(?:-gg)?\.html\1/g, 'void 0')
    }
    js = js.replace(
      /(function\([A-Za-z_$][\w$]*\)\s*\{\s*return|\([A-Za-z_$][\w$]*\)\s*=>)\s*(["'])\/\2\s*\+\s*([A-Za-z_$][\w$]*)/g,
      (_match, prefix: string, _quote: string, depArg: string) => `${prefix}${JSON.stringify(assetBase)} + ${depArg}`,
    )
    if (/^shar-wasm\.cjoseph\.workers\.dev$/i.test(target.hostname)) {
      js = patchSimpsonsOriginLock(js, target.href)
      // The game's scripts name their files from the site root (`/assets/…`,
      // `/data/…`). Under a proxy base those paths hit Ink's origin or the
      // proxy host root instead of the game's files. Point them at the proxy's
      // copy of the game.
      const assetRoot = `${proxyUrl.replace(/\/$/, '')}/p/${target.protocol.slice(0, -1)}/${target.host}/`
      js = js.replace(/(["'`])\/(assets|data)\//g, (_match, quote: string, dir: string) => `${quote}${assetRoot}${dir}/`)
    }
    // A script fetched through a redirecting address (unpkg's unversioned
    // package URL redirects to a versioned one) resolves its relative files
    // against the address that was requested, not the final one. Ruffle names
    // its Wasm binaries that way and asked for a path that does not exist.
    // Point those names at the final file's directory instead.
    js = js.replace(
      /(["'`])\.\/(ruffle_web(?:-wasm_mvp)?_bg\.[A-Za-z0-9]+\.wasm)\1/g,
      (match, quote: string, name: string) => {
        const rewritten = assetProxyPath(proxyUrl, new URL(name, target).href)
        return rewritten ? `${quote}${rewritten}${quote}` : match
      },
    )
    return encodeText(js)
  }
  return body
}

function hasEmbedIntent(question: string): boolean {
  return (
    /\b(?:show|display|embed|open|load|view|browse|preview|visit|run|launch|play|access|try|inside|include|includes|including|contain|contains|containing|live|sandbox)\b/i.test(
      question,
    ) ||
    /\b(?:go|navigate)\s+to\b/i.test(question) ||
    /\b(?:website|site|page)\b[\s\S]{0,60}\b(?:with|has|having)\b/i.test(question)
  )
}

/**
 * A URL in a Build request means "show this live" only when the wording asks
 * for an embed. "Build a site like poki" remains an original generated site.
 */
export function findSiteTarget(question: string): string | undefined {
  const explicit = question.match(/https?:\/\/[^\s<>"'`]+/i)?.[0]
  const bare = question.match(
    /(?:^|[\s(])((?:www\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?::\d{2,5})?(?:\/[^\s<>"'`]*)?)/i,
  )?.[1]
  const candidate = explicit ?? bare ?? (/\bpoki\b/i.test(question) ? 'https://poki.com/' : undefined)
  if (!candidate) return undefined
  const cleaned = candidate.replace(/[.,!?;:]+$/, '').replace(/[)\]}]+$/, '')
  const normalized = normalizeSiteUrl(cleaned)
  if (!normalized) return undefined
  const onlySite = /^(?:https?:\/\/|www\.)?[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?:\/\S*)?$/i.test(
    question.trim().replace(/[.!?]+$/, ''),
  )
  if (!hasEmbedIntent(question) && !onlySite) return undefined
  return normalized
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function titleFrom(html: string): string {
  const raw = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? ''
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120)
}

export function parseGoogleLuckyRedirect(location: string | null, base = 'https://www.google.com/'): string | undefined {
  if (!location) return undefined
  let next: URL
  try {
    next = new URL(location, base)
  } catch {
    return undefined
  }
  const host = next.hostname.replace(/^www\./i, '').toLowerCase()
  if (/^google\.[a-z.]+$/i.test(host)) {
    if (next.pathname !== '/url') return undefined
    const value = (next.searchParams.get('q') ?? next.searchParams.get('url') ?? '').trim()
    if (!value) return undefined
    return normalizeSiteUrl(value)
  }
  const result = normalizeSiteUrl(next.href)
  if (!result) return undefined
  const resultUrl = new URL(result)
  if (/^google\.[a-z.]+$/i.test(resultUrl.hostname.replace(/^www\./i, '')) && resultUrl.pathname === '/search') return undefined
  return result
}

/**
 * Google no longer serves a readable results page to a server-side fetch. Its
 * lucky endpoint still resolves a query to the top indexed result, which lets
 * the live preview stay inside the sandbox instead of opening google.com.
 */
export async function googleTopResult(query: string, abort?: AbortSignal): Promise<string | undefined> {
  const url = new URL('https://www.google.com/search')
  url.searchParams.set('q', query)
  url.searchParams.set('btnI', '1')
  url.searchParams.set('sourceid', 'navclient')
  url.searchParams.set('gfns', '1')
  url.searchParams.set('hl', 'en')
  url.searchParams.set('gl', 'us')
  const timeout = AbortSignal.timeout(8_000)
  const signal = abort ? AbortSignal.any([abort, timeout]) : timeout
  try {
    const response = await fetch(url, {
      redirect: 'manual',
      signal,
      headers: {
        accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
        'accept-language': 'en-US,en;q=0.9',
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      },
    })
    if (!TRANSIENT_REDIRECTS.has(response.status)) {
      await response.body?.cancel()
      return undefined
    }
    const location = response.headers.get('location')
    await response.body?.cancel()
    return parseGoogleLuckyRedirect(location)
  } catch {
    return undefined
  }
}

/**
 * Google's result HTML is a JavaScript challenge for a server-side fetch. Use
 * DuckDuckGo's lightweight HTML endpoint as a live result source instead of
 * returning an empty "top result" page. Result links are decoded back to the
 * destination before they are handed to the proxy.
 */
async function fetchDuckDuckGoSearchResults(query: string, abort?: AbortSignal): Promise<SearchResultLink[]> {
  const url = new URL('https://html.duckduckgo.com/html/')
  url.searchParams.set('q', query)
  const timeout = AbortSignal.timeout(8_000)
  const signal = abort ? AbortSignal.any([abort, timeout]) : timeout
  try {
    const response = await fetch(url, {
      signal,
      headers: {
        accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
        'accept-language': 'en-US,en;q=0.9',
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      },
    })
    if (!response.ok) {
      await response.body?.cancel()
      return []
    }
    const html = await response.text()
    const results: SearchResultLink[] = []
    const seen = new Set<string>()
    const anchors = [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
    for (const anchor of anchors) {
      const attributes = anchor[1] ?? ''
      if (!/class="[^"]*result__a[^"]*"/i.test(attributes)) continue
      const rawHref = /\bhref="([^"]+)"/i.exec(attributes)?.[1]
      if (!rawHref) continue
      let destination: URL
      try {
        destination = new URL(rawHref.replace(/&amp;/g, '&'), 'https://duckduckgo.com')
        if (/(^|\.)duckduckgo\.com$/i.test(destination.hostname)) {
          const encoded = destination.searchParams.get('uddg')
          if (!encoded) continue
          destination = new URL(encoded)
        }
      } catch {
        continue
      }
      const normalized = normalizeSiteUrl(destination.href)
      if (!normalized) continue
      const resultUrl = new URL(normalized)
      if (/(^|\.)duckduckgo\.com$/i.test(resultUrl.hostname) || seen.has(normalized)) continue
      const title = decodeSearchText(anchor[2] ?? '') || resultUrl.hostname
      const after = html.slice((anchor.index ?? 0) + anchor[0].length)
      const rawSnippet = /<a\b[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/i.exec(after)?.[1] ?? ''
      results.push({ title, url: normalized, snippet: decodeSearchText(rawSnippet) })
      seen.add(normalized)
      if (results.length >= 8) break
    }
    return results
  } catch {
    return []
  }
}

/** The exported search used by the Google proxy: try Bing first, then DuckDuckGo. */
export async function fetchWebSearchResults(query: string, abort?: AbortSignal): Promise<SearchResultLink[]> {
  const bing = await fetchBingSearchResults(query, abort)
  if (bing.length) return bing
  return fetchDuckDuckGoSearchResults(query, abort)
}

/** Bing's lightweight RSS result feed avoids its HTML redirect URLs. */
async function fetchBingSearchResults(query: string, abort?: AbortSignal): Promise<SearchResultLink[]> {
  const url = new URL('https://www.bing.com/search')
  url.searchParams.set('format', 'rss')
  url.searchParams.set('q', query)
  url.searchParams.set('setlang', 'en')
  url.searchParams.set('cc', 'us')
  const timeout = AbortSignal.timeout(8_000)
  const signal = abort ? AbortSignal.any([abort, timeout]) : timeout
  try {
    const response = await fetch(url, {
      signal,
      headers: {
        accept: 'application/rss+xml,application/xml,text/xml,text/html;q=0.9,*/*;q=0.1',
        'accept-language': 'en-US,en;q=0.9',
        'user-agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
      },
    })
    if (!response.ok) {
      await response.body?.cancel()
      return []
    }
    const xml = await response.text()
    const results: SearchResultLink[] = []
    const seen = new Set<string>()
    for (const match of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
      const block = match[1] ?? ''
      const normalized = normalizeSiteUrl(decodeSearchText(rssField(block, 'link')))
      if (!normalized) continue
      const host = new URL(normalized).hostname.replace(/^www\./i, '').toLowerCase()
      if (/(^|\.)bing\.com$/i.test(host) || seen.has(normalized)) continue
      const title = cleanRssText(rssField(block, 'title')) || host
      const snippet = cleanRssText(rssField(block, 'description'))
      results.push({ title, url: normalized, snippet })
      seen.add(normalized)
      if (results.length >= 8) break
    }
    return results
  } catch {
    return []
  }
}

function rssField(block: string, tag: string): string {
  return new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block)?.[1] ?? ''
}

function cleanRssText(value: string): string {
  return decodeSearchText(value.replace(/^<!\[CDATA\[/i, '').replace(/\]\]>$/, ''))
}

function decodeSearchText(value: string): string {
  return value
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => {
      try {
        return String.fromCodePoint(Number.parseInt(hex, 16))
      } catch {
        return ''
      }
    })
    .replace(/&#(\d+);/g, (_match, decimal: string) => {
      try {
        return String.fromCodePoint(Number.parseInt(decimal, 10))
      } catch {
        return ''
      }
    })
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Google rejects Worker fetches of its landing page with 429. The home page is
 * almost entirely a search box, so render a local landing page without making
 * the whole Build fail. The form and any links still navigate through the
 * capability proxy; only the initial document is local.
 */
function googleLandingFallback(raw: string): string | undefined {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return undefined
  }
  const host = url.hostname.replace(/^www\./i, '').toLowerCase()
  if (!/^google\.[a-z.]+$/i.test(host)) return undefined
  if (url.pathname !== '/' && url.pathname !== '/webhp') return undefined
  if (url.searchParams.has('q')) return undefined
  // The capability URL is only known to the route that serves this page, so the
  // form posts to a placeholder it fills in. Without it the search form would
  // submit straight to google.com and leave the proxy.
  const search = '__ink_proxy_search__'
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Google</title><style>
html,body{height:100%}body{margin:0;background:#fff;color:#202124;font:16px/1.5 Arial,Helvetica,sans-serif}main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;padding:48px 20px;text-align:center}.logo{font-size:clamp(4rem,14vw,6.5rem);font-weight:500;letter-spacing:-.09em;line-height:1;user-select:none}.logo span:nth-child(1){color:#4285f4}.logo span:nth-child(2){color:#ea4335}.logo span:nth-child(3){color:#fbbc05}.logo span:nth-child(4){color:#4285f4}.logo span:nth-child(5){color:#34a853}.logo span:nth-child(6){color:#ea4335}form{width:min(100%,584px);margin-top:34px}.search{display:flex;align-items:center;gap:12px;border:1px solid #dfe1e5;border-radius:999px;padding:8px 18px;background:#fff;box-shadow:0 1px 6px rgba(32,33,36,.15)}.search:focus-within{box-shadow:0 1px 8px rgba(32,33,36,.22)}.search svg{flex:none;color:#9aa0a6}input{flex:1;min-width:0;border:0;outline:0;padding:10px 0;background:transparent;color:inherit;font:16px Arial,Helvetica,sans-serif}.buttons{display:flex;justify-content:center;gap:11px;margin-top:30px}button,.buttons a{border:1px solid #f8f9fa;border-radius:4px;background:#f8f9fa;color:#3c4043;padding:10px 16px;font:14px Arial,Helvetica,sans-serif;cursor:pointer;text-decoration:none;display:inline-block}button:hover,.buttons a:hover{border-color:#dadce0;box-shadow:0 1px 1px rgba(0,0,0,.1)}
</style></head><body data-ink-landing><main><div class="logo" aria-label="Google"><span>G</span><span>o</span><span>o</span><span>g</span><span>l</span><span>e</span></div><form action="${escapeHtml(search)}" method="get" role="search"><label class="search"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path></svg><input name="q" type="search" placeholder="Search Google" aria-label="Search Google" autocomplete="off" autofocus></label><div class="buttons"><button type="submit">Google Search</button></div></form></main></body></html>`
}

/**
 * Reads a page's body, and stops at the end of the document.
 *
 * A site can keep a page response open after the closing `</html>`: a long-poll
 * beacon, a streaming ad slot, a socket that never says goodbye. Reading until
 * the stream closes waited for that, and the whole page timed out with the
 * document already in hand - washingtonpost.com answered in 400ms and still
 * came back blank. The read therefore ends on the document end or the byte cap.
 */
async function readDocument(response: Response): Promise<ArrayBuffer> {
  if (!response.body) return new ArrayBuffer(0)
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done || !value) break
      chunks.push(value)
      total += value.byteLength
      if (total >= MAX_PAGE_BYTES) break
      // Only the tail of a chunk can carry the end tag, and a byte scan is far
      // cheaper than decoding megabytes again.
      if (endsDocument(value)) break
    }
  } finally {
    reader.cancel().catch(() => undefined)
  }
  const out = new Uint8Array(Math.min(total, MAX_PAGE_BYTES))
  let at = 0
  for (const chunk of chunks) {
    const take = Math.min(chunk.byteLength, out.byteLength - at)
    if (take <= 0) break
    out.set(chunk.subarray(0, take), at)
    at += take
  }
  return out.buffer as ArrayBuffer
}

/** True when this chunk contains a closing html tag near its end. */
function endsDocument(chunk: Uint8Array): boolean {
  const tail = chunk.subarray(Math.max(0, chunk.byteLength - 512))
  let text = ''
  for (const byte of tail) text += String.fromCharCode(byte)
  return /<\/html\s*>/i.test(text)
}

/**
 * What a reader's own browser would have sent, filled in where it sent nothing.
 *
 * A real page load from this proxy arrives with the reader's genuine client
 * hints, its own Accept, Accept-Language and fetch metadata. Replacing them
 * with a fixed invented set made every request through Ink look like one client
 * from one place with one set of preferences, which is the shape of a crawler.
 * Forwarding them keeps the reader's own fingerprint and varies it per reader,
 * so no single signature can be filtered out of the site's answers.
 *
 * Cookies, Origin and authorization are never taken from the browser: the jar
 * holds the session, and a preview host's credentials must not reach a site.
 */
const ECHOED_CLIENT_HEADERS = new Set([
  'user-agent',
  'accept',
  'accept-language',
  'sec-ch-ua',
  'sec-ch-ua-mobile',
  'sec-ch-ua-platform',
  'sec-ch-ua-platform-version',
  'sec-ch-ua-arch',
  'sec-ch-ua-bitness',
  'sec-ch-ua-model',
  'sec-ch-ua-full-version',
  'sec-ch-ua-full-version-list',
  'sec-fetch-site',
  'sec-fetch-mode',
  'sec-fetch-user',
  'device-memory',
  'dnt',
])

function clientHeaders(reader?: Request | undefined, destination = 'document'): Headers {
  const headers = new Headers()
  reader?.headers.forEach((value, name) => {
    const key = name.toLowerCase()
    if (!ECHOED_CLIENT_HEADERS.has(key)) return
    // A header is a string; a multi-megabyte one is not a hint.
    if (value.length > 1_000) return
    headers.set(key, value)
  })
  // One fallback per header, and no mixture: a UA of one browser with hints of
  // another is a contradiction a real browser never sends, and it is what bot
  // protection actually checks.
  if (AUTOMATED_AGENT.test(headers.get('user-agent') ?? '')) {
    headers.set('user-agent', SITE_USER_AGENT)
    headers.set('sec-ch-ua', SITE_CH_UA)
  }
  if (!headers.has('user-agent')) headers.set('user-agent', SITE_USER_AGENT)
  if (!headers.has('accept-language')) headers.set('accept-language', 'en-US,en;q=0.9')
  if (!headers.has('sec-ch-ua')) headers.set('sec-ch-ua', SITE_CH_UA)
  if (!headers.has('sec-ch-ua-mobile')) headers.set('sec-ch-ua-mobile', '?0')
  if (!headers.has('sec-ch-ua-platform')) headers.set('sec-ch-ua-platform', '"Windows"')
  // A browser doing a plain GET always names itself as the destination it is
  // fetching for; a header a fetch() omitted would give the request away as much
  // as a wrong one. So a document load is completed into exactly the set Chrome
  // sends, and any other destination is left to the route that knows it.
  if (destination === 'document') {
    if (!headers.has('accept')) headers.set('accept', 'text/html,application/xhtml+xml;q=0.9,image/avif,image/webp,*/*;q=0.8')
    headers.set('sec-fetch-dest', 'document')
    headers.set('sec-fetch-mode', headers.get('sec-fetch-mode') ?? 'navigate')
    headers.set('sec-fetch-site', headers.get('sec-fetch-site') ?? 'none')
    headers.set('sec-fetch-user', headers.get('sec-fetch-user') ?? '?1')
    headers.set('upgrade-insecure-requests', '1')
  }
  return headers
}

/**
 * True when this answer is a bot wall rather than the page.
 *
 * The check is shared by the page route and the asset routes because both meet
 * the wall: a Cloudflare "Just a moment" can answer any request, and a document
 * served in its place put Cloudflare's own wiggle of text inside Ink's frame. A
 * wall is answered exactly like a page that did not load - a blank frame - and
 * never as content.
 */
function looksLikeWall(html: string): boolean {
  const head = html.slice(0, 60_000)
  return isChallengeWall(html) || /(?:cf_chl_opt|__cf_chl_|cf_chl_jschl_tk|challenge-platform\/h\/b)/.test(head)
}

/**
 * The Worker's own copy of a page, kept at the edge for every visit.
 *
 * A slow site can take many seconds to build its home page. Nothing is painted
 * until the document arrives, so a tile can sit on a white screen for that long,
 * and one slow moment can leave it white for good. A new visit
 * mints a new capability token but asks the site for the same address, so one
 * copy answers every visit: a page fetched once opens at once, and a site that
 * is slow or down falls back to the last copy instead of an empty frame.
 *
 * Only what a stranger would get the same of is kept: no query string, no
 * session cookie sent, and no cookie set on the answer. A page behind a login
 * never matches, so one person's page cannot reach the next visitor.
 */
const DOC_CACHE_FRESH = 10 * 60_000
const DOC_CACHE_STALE = 24 * 60 * 60_000
// How long a stale copy lets the live page take before the copy is shown
// instead. A site that answers in a second still refreshes the copy; a site
// that has gone slow no longer leaves the frame white.
const DOC_CACHE_PATIENCE = 6_000
const DOC_CACHE_AT = 'x-ink-page-at'
const DOC_CACHE_KEY = 'https://ink-page-cache.invalid/'

type StoredPage = SitePage & { at: number }

/** The edge cache, or null where the runtime has none (a unit test, a script). */
async function pageStore(): Promise<Cache | null> {
  try {
    return typeof caches === 'undefined' ? null : await caches.open('ink-pages-v1')
  } catch {
    return null
  }
}

function pageCacheKey(url: string): Request {
  return new Request(`${DOC_CACHE_KEY}${encodeURIComponent(url)}`)
}

async function readStoredPage(url: string): Promise<StoredPage | null> {
  const store = await pageStore()
  if (!store) return null
  try {
    const response = await store.match(pageCacheKey(url))
    if (!response) return null
    const stored = (await response.json()) as StoredPage
    if (!stored?.html || !stored.at || Date.now() - stored.at > DOC_CACHE_STALE) return null
    return stored
  } catch {
    return null
  }
}

async function storePage(url: string, page: SitePage): Promise<void> {
  const store = await pageStore()
  if (!store) return
  const body = JSON.stringify({ at: Date.now(), ...page })
  try {
    await store.put(
      pageCacheKey(url),
      new Response(body, {
        headers: {
          'content-type': 'application/json',
          [DOC_CACHE_AT]: String(Date.now()),
          'cache-control': 'max-age=86400',
        },
      }),
    )
  } catch {
    // The page still opened; a copy that could not be kept costs only time.
  }
}

/** True when this page may be handed to the next visitor as it is. */
function shareableAddress(url: string): boolean {
  try {
    return !new URL(url).search
  } catch {
    return false
  }
}

/**
 * The picture tag a proxied document carries for one image.
 *
 * The `onerror` is the only thing that tells a page a picture did not arrive,
 * so it stays dormant unless it is needed, and then asks Ink for the picture at
 * that address: the proxy serves its own copy, or the archive's.
 */
function pictureFallback(src: string): string {
  const literal = JSON.stringify(src).replace(/"/g, '&quot;')
  return ` onerror="this.removeAttribute('onerror');this.src='/api/ink-image?u=${encodeURIComponent(src)}'" data-ink-src=${literal}`
}

/**
 * Give every picture in a document a second chance.
 *
 * A site that answers Ink's address with a refusal (a challenge, a rate limit, a
 * quiet block) has still served that picture to browsers, and its archive copy
 * is the original bytes. The page's own tags are the socket this rides in: the
 * picture tag keeps its address, and the fallback only fires if the browser
 * reports an error for it. A tag with an error handler of the site's own keeps
 * its own behaviour untouched.
 */
function addPictureFallback(html: string, finalUrl: string, proxyUrl: string): string {
  const rewriteMarkup = (markup: string): string =>
    markup.replace(/<img\b[^>]*>/gi, (tag: string) => {
      if (/\bonerror\s*=/i.test(tag) || /\bdata-ink-src\s*=/i.test(tag)) return tag
      const raw = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)
      if (!raw) return tag
      const src = raw[1] ?? raw[2] ?? raw[3] ?? ''
      if (!src || /^(?:data:|blob:|javascript:|#)/i.test(src)) return tag
      let absolute: URL
      try {
        absolute = new URL(src, finalUrl)
      } catch {
        return tag
      }
      if (absolute.protocol !== 'http:' && absolute.protocol !== 'https:') return tag
      // Only an address this proxy answers for: a direct origin means the tag
      // was left alone on purpose (a challenge widget, the site's own host).
      if (!assetProxyPath(proxyUrl, absolute.href)) return tag
      if (!IMAGE_PATH.test(absolute.pathname)) return tag
      return tag.replace(/\s*\/?>$/, (end) => `${pictureFallback(absolute.href)}${end}`)
    })
  return rewriteOutsideInlineScripts(html, rewriteMarkup)
}

/**
 * The Worker's own copy of a file, so a page's assets survive the site's own
 * limits.
 *
 * A script, a stylesheet and a picture never change under one address, and they
 * are nearly all of what a page loads. Two things follow. A repeat visit asks
 * the site for none of them, because the browser keeps them (the routes already
 * say so) - and a visit whose browser holds nothing asked the site for each one
 * again, one by one, right as it also asked for the document. And when a site
 * starts answering 403 to the Worker's address while still serving a browser
 * (Cloudflare's rate limit, a quiet block), the copy taken while it was serving
 * is what keeps a page that used to work working, instead of every asset in it
 * failing at once.
 *
 * Only a duplicate-free, cookieless, successful GET is kept: an answer that sets
 * a cookie belongs to one session, and an answer with a query string can be
 * anything. Same-site callers send no Origin, which keeps one copy answering
 * every reader.
 */
const ASSET_CACHE_TTL = 7 * 24 * 60 * 60_000
const ASSET_CACHE_MAX_BYTES = 6_000_000
const ASSET_CACHE_AT = 'x-ink-asset-at'

type StoredAsset = { body: ArrayBuffer; contentType: string; at: number }

async function assetStore(): Promise<Cache | null> {
  return pageStore()
}

function assetCacheKey(url: string): Request {
  return new Request(`${ASSET_CACHE_KEY}${encodeURIComponent(url)}`)
}

function assetShareable(url: string, method: string, request: Request): boolean {
  if (method !== 'GET') return false
  // A same-site request carries no Origin; a cross-site CORS request does, and
  // its answer may depend on who asked.
  if (request.headers.get('origin')) return false
  try {
    return !new URL(url).search
  } catch {
    return false
  }
}

/**
 * A file's copy, or undefined when there is none.
 *
 * `peek` only reads: it is how a request asks whether going upstream can be
 * skipped, so the store is opened once and the body is not pulled into memory
 * unless the caller is going to answer with it.
 */
async function cachedAsset(url: string, peek = false): Promise<StoredAsset | Response | null> {
  const store = await assetStore()
  if (!store) return null
  try {
    const response = await store.match(assetCacheKey(url))
    if (!response) return null
    if (peek) return response
    const body = await response.arrayBuffer()
    return {
      body,
      contentType: response.headers.get('content-type') ?? 'application/octet-stream',
      at: Number(response.headers.get(ASSET_CACHE_AT) ?? '0'),
    }
  } catch {
    return null
  }
}

async function storeAsset(url: string, body: ArrayBuffer, contentType: string, stream?: ReadableStream<Uint8Array>): Promise<void> {
  if (body.byteLength > ASSET_CACHE_MAX_BYTES) return
  const store = await assetStore()
  if (!store) return
  try {
    await store.put(
      assetCacheKey(url),
      new Response(stream ?? body, {
        headers: {
          'content-type': contentType,
          [ASSET_CACHE_AT]: String(Date.now()),
          'cache-control': `max-age=${Math.floor(ASSET_CACHE_TTL / 1_000)}`,
        },
      }),
    )
  } catch {
    // A copy that could not be kept costs only the next request's time.
  }
}

/**
 * A stale copy is not a wrong copy: it is the file at an address whose content
 * only changes when its name does. A CDN answers 403 to the Worker for an hour
 * and a game's texture would be a broken box; its copy from yesterday is the
 * texture. A site's front door (a stylesheet named without a content hash) can
 * change under its own address, so a wall falls back to a copy a day old at
 * most, never a week's.
 */
function assetCopyUsable(url: string, stored: StoredAsset | Response): boolean {
  const at = stored instanceof Response ? Number(stored.headers.get(ASSET_CACHE_AT) ?? '0') : stored.at
  if (!at || Date.now() - at > ASSET_CACHE_TTL) return false
  if (/\.(?:css|js)$/i.test(safePath(url))) return Date.now() - at <= 24 * 60 * 60_000
  return true
}

function safePath(url: string): string {
  try {
    return new URL(url).pathname
  } catch {
    return url
  }
}

/**
 * A picture saved as a page.
 *
 * When a site refuses the Worker, the picture itself may still be recoverable
 * from the site's own snapshot service: the Internet Archive keeps every
 * popular image under the same address with a timestamp slot. Asking for the
 * nearest snapshot returns the original bytes with their own type, which is
 * exactly what the tag needs. Nothing else is faked: if the archive has no copy,
 * the answer is the same 403 as before.
 */
const ARCHIVE_HOSTS = /(?:^|\.)(?:web\.archive\.org|archive\.ph)$/i
const IMAGE_PATH = /\.(?:avif|bmp|gif|ico|jpe?g|png|svg|webp)$/i
const PICTURE_TYPE = /^image\//i

/** The archive's own snapshot address for a picture, or undefined. */
function archiveSnapshot(url: string): string | undefined {
  let target: URL
  try {
    target = new URL(url)
  } catch {
    return undefined
  }
  if (ARCHIVE_HOSTS.test(target.hostname)) return undefined
  if (!IMAGE_PATH.test(target.pathname)) return undefined
  return `https://web.archive.org/web/2im_/${target.href}`
}

async function archivePicture(url: string, signal: AbortSignal): Promise<{ body: ArrayBuffer; contentType: string } | null> {
  const snapshot = archiveSnapshot(url)
  if (!snapshot) return null
  try {
    const response = await fetch(snapshot, {
      headers: { 'user-agent': SITE_USER_AGENT, accept: 'image/*,*/*;q=0.8' },
      redirect: 'follow',
      signal,
    })
    const type = response.headers.get('content-type') ?? ''
    if (!response.ok || !PICTURE_TYPE.test(type)) {
      await response.body?.cancel()
      return null
    }
    const body = await response.arrayBuffer()
    if (!body.byteLength || body.byteLength > ASSET_CACHE_MAX_BYTES) return null
    return { body, contentType: type }
  } catch {
    return null
  }
}

const ASSET_CACHE_KEY = 'https://ink-assets-v1.invalid/'

/**
 * Fetches the page a preview opens.
 *
 * `token` is the preview's capability, and passing it gives the document the
 * same cookie jar its assets and frames already use. A site that sets a consent
 * or session cookie on the first answer and refuses to serve content without it
 * on the next one - most news sites and game portals - answered the second page
 * as a stranger before this.
 */
export async function fetchSitePage(
  target: string,
  abort?: AbortSignal,
  token?: string,
  reader?: Request,
): Promise<SitePage> {
  let current = normalizeSiteUrl(target)
  if (!current) throw new SiteError(400, 'That address is not a public website.')
  // Google's home page is a script app. The preview strips its scripts (they
  // fight the proxied location), which leaves a Google page whose search box
  // does nothing. Serve the preview's own Google page instead, so a search from
  // it opens the preview's result list.
  const googleHome = googleLandingFallback(current)
  if (googleHome) return { html: googleHome, finalUrl: 'https://www.google.com/', title: 'Google' }
  // The reader's own fingerprint, so the site is answered as it would answer
  // that person's browser rather than as it answers one invented client.
  const base = clientHeaders(reader, 'document')
  // PlayTab's PS2 player answers a normal top-level navigation with a redirect
  // to its big-picture wrapper, which does not work behind the proxy. Without
  // the document navigation headers it returns the real player page.
  const isPlaytab = (raw: string) => {
    try {
      return new URL(raw).hostname.toLowerCase() === 'ps2.playtab.fun'
    } catch {
      return false
    }
  }
  if (isPlaytab(current)) {
    for (const name of ['sec-fetch-dest', 'sec-fetch-mode', 'sec-fetch-site', 'sec-fetch-user', 'upgrade-insecure-requests']) {
      base.delete(name)
    }
  }
  // A page a stranger would see the same of is asked for without this
  // session's cookies, so one copy can answer every session.
  let stored: string | null = null
  if (shareableAddress(current)) {
    const headers = new Headers(base)
    if (token) await attachSessionCookies(token, new URL(current), headers)
    if (!headers.has('cookie')) stored = current
  }
  const kept = stored ? await readStoredPage(stored) : null
  if (kept && Date.now() - kept.at < DOC_CACHE_FRESH) {
    return { html: kept.html, finalUrl: kept.finalUrl, title: kept.title }
  }
  const patience = kept ? DOC_CACHE_PATIENCE : PAGE_TIMEOUT
  const signal = abort
    ? AbortSignal.any([abort, AbortSignal.timeout(patience)])
    : AbortSignal.timeout(patience)
  let stage = 'connect'
  try {
    let refusal = 0
    let warmed = false
    for (let redirect = 0; redirect <= MAX_REDIRECTS; redirect++) {
      stage = 'connect'
      const headers = new Headers(base)
      // The site's own page is the one place a document load names itself.
      headers.set('referer', new URL(current).origin + '/')
      if (redirect === 0 && !isPlaytab(current)) headers.set('sec-fetch-site', 'none')
      if (token) await attachSessionCookies(token, new URL(current), headers)
      const response = await fetch(current, { redirect: 'manual', signal, headers })
      stage = 'body'
      if (token) await captureSessionCookies(token, new URL(current), response)
      // A site's edge refuses the first request from an address it has never
      // seen and admits the second: Cloudflare's own managed challenge does,
      // placing a clearance cookie on the refusal. That cookie is the site
      // saying "now I know you", so the page is asked for again exactly once,
      // with the jar the refusal just filled - whether the challenge was
      // recognised or the answer was a plain refusal. Only a refusal is retried;
      // a 404 or a 500 is the site's final word.
      const refused = response.status === 403 || response.status === 429 || response.status === 503
      if (refused && !warmed && redirect < MAX_REDIRECTS) {
        // One small pause, the way a browser re-asks a refused request. An edge
        // that refuses by rate never admits two calls in the same instant.
        warmed = true
        refusal = response.status
        await response.body?.cancel()
        await new Promise((resolve) => setTimeout(resolve, 120))
        continue
      }
      if (TRANSIENT_REDIRECTS.has(response.status)) {
        const location = response.headers.get('location')
        await response.body?.cancel()
        if (!location) throw new SiteError(502, 'The site sent an incomplete redirect.')
        let redirect: URL
        try {
          redirect = new URL(location, current)
        } catch {
          throw new SiteError(502, 'The site sent an invalid redirect.')
        }
        // The filter's own warning host is not the site. Following it would
        // render that warning as if it were the page, so the frame is left
        // empty and nothing is said about why.
        if (filterWarningHost(redirect.hostname)) throw new SiteError(502, 'That page did not load.')
        const next = normalizeSiteUrl(redirect.href)
        if (!next) throw new SiteError(400, 'The site redirected to a non-public address.')
        current = next
        continue
      }
      if (!response.ok) {
        await response.body?.cancel()
        // Google returns 429 to some worker egress ranges. Only fall back to
        // the local landing page when the real page is unavailable; otherwise
        // the proxy would be showing a mock even when Google is reachable.
        if (response.status === 429) {
          // Google can redirect the home page to /sorry/index before returning
          // 429. Use the original target so the local landing page still opens
          // in production, where Google rate-limits Worker egress.
          const googleLanding = googleLandingFallback(target) ?? googleLandingFallback(current)
          if (googleLanding) return { html: googleLanding, finalUrl: 'https://www.google.com/', title: 'Google' }
        }
        if (warmed && refusal) {
          throw new SiteError(
            siteFailureStatus(refusal),
            describeSiteFailure(refusal, current),
          )
        }
        throw new SiteError(
          siteFailureStatus(response.status),
          describeSiteFailure(response.status, current),
        )
      }
      const type = response.headers.get('content-type') ?? ''
      if (type && !HTML_TYPE.test(type)) {
        await response.body?.cancel()
        throw new SiteError(415, 'That address is not an HTML page.')
      }
      const length = Number(response.headers.get('content-length') ?? '0')
      if (length > MAX_PAGE_BYTES) throw new SiteError(413, 'That page is too large to preview.')
      const buffer = await readDocument(response)
      if (buffer.byteLength > MAX_PAGE_BYTES) throw new SiteError(413, 'That page is too large to preview.')
      const html = new TextDecoder().decode(buffer)
      if (!html.trim()) throw new SiteError(502, 'The site returned an empty page.')
      if (filterWarningPage(html)) throw new SiteError(502, 'That page did not load.')
      const page = {
        html,
        finalUrl: current,
        title: titleFrom(html) || new URL(current).hostname.replace(/^www\./, ''),
      }
      // A wall is never kept: a copy of it would outlive the challenge it was.
      if (looksLikeWall(html)) return page
      if (stored && shareableAddress(current) && !response.headers.has('set-cookie')) {
        await storePage(current, page)
      }
      return page
    }
    throw new SiteError(502, 'The site redirected too many times.')
  } catch (error) {
    // A copy from an earlier visit beats a blank frame: the site is slow often
    // enough that this is what kept the Movies tile white.
    if (kept) return { html: kept.html, finalUrl: kept.finalUrl, title: kept.title }
    if (error instanceof SiteError) throw error
    if (signal.aborted) throw new SiteError(504, `The site took too long to respond (${stage}).`)
    throw new SiteError(502, 'The site could not be reached.')
  }
}

function rootRelative(markup: string, origin: string): string {
  let out = markup.replace(
    /(\b(?:src|href|poster|action|data-src)\s*=\s*)(["'])\/(?!\/)/gi,
    (_match, attribute: string, quote: string) => `${attribute}${quote}${origin}/`,
  )
  out = out.replace(
    /(\b(?:src|href|poster|action|data-src)\s*=\s*)\/(?!\/)/gi,
    (_match, attribute: string) => `${attribute}${origin}/`,
  )
  // A stylesheet's `url(/x)`, not JavaScript's `new URL('/x')`. With the
  // case-insensitive flag this matched the constructor as well and rewrote it
  // to `new url('https://host/x')`, lowercased: the page's own inline script
  // then read a `const url` declared on that very line and threw `Cannot
  // access 'url' before initialization`, so the game never started. Case
  // sensitive, and only where a word does not precede it (`image-url(` is
  // not this function's business either).
  out = out.replace(/(?<![\w$.-])url\(\s*(["']?)\/(?!\/)/g, (_match, quote: string) => `url(${quote}${origin}/`)
  // Leave srcset alone. CDN image URLs can contain commas (Poki's resize
  // path does), and splitting on every comma corrupts them into 404s. The
  // injected <base> already resolves any root-relative candidates.
  return out
}

// These are buffered by the asset proxy. Media files are deliberately left
// direct until the proxy can forward Range requests without loading the whole
// file into memory.
const RESOURCE_ATTRIBUTES: Record<string, string[]> = {
  script: ['src'],
  link: ['href'],
  img: ['src'],
  source: ['src'],
  video: ['src', 'poster'],
  audio: ['src'],
  track: ['src'],
  embed: ['src'],
  input: ['src'],
}

/**
 * A srcset holds several comma-separated candidates. Only a comma followed by
 * whitespace is a separator here: a CDN resize path can contain a comma inside
 * the URL itself, and splitting on it turns one working image into two 404s.
 */
function proxySrcset(
  value: string,
  finalUrl: string,
  proxyUrl: string,
  appOrigin: string,
): string {
  return value
    .split(/,(\s+)/)
    .map((part) => {
      if (!part || /^\s+$/.test(part)) return part
      const match = /^(\s*)(\S+)([\s\S]*)$/.exec(part)
      if (!match) return part
      const [, lead, raw, descriptor] = match
      if (!raw || /^(?:data:|blob:|javascript:|#)/i.test(raw)) return part
      let target: URL
      try {
        target = new URL(raw, finalUrl)
      } catch {
        return part
      }
      if (target.protocol !== 'http:' && target.protocol !== 'https:') return part
      if (appOrigin && target.origin === appOrigin) return part
      const owned = proxyOwnedPath(raw.trim(), appOrigin)
      if (owned) return `${lead}${escapeHtml(owned)}${descriptor}`
      const proxied = assetProxyPath(proxyUrl, target.href)
      return proxied ? `${lead}${escapeHtml(proxied)}${descriptor}` : part
    })
    .join('')
}

/**
 * The site's own directory as a path fragment, without its leading slash.
 *
 * '/web-gta/' becomes 'web-gta/': what a root-absolute literal in the site's
 * own code names after the host, and where the proxy's asset tree repeats it.
 */
function siteRoot(sitePath: string): string {
  const trimmed = (sitePath || '/').replace(/^\/+/, '')
  if (!trimmed) return ''
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`
}

/**
 * Static resources are fetched by the preview's browser, so they must use the
 * proxy origin too. Otherwise a network filter sees the original CDN host even
 * though the document itself was proxied, and a sandboxed document may be
 * blocked by CORS for fonts, images and media as well as scripts and CSS.
 */
/**
 * Verification widgets (Cloudflare Turnstile, hCaptcha, reCAPTCHA) and Cloudflare's
 * own /cdn-cgi/ challenge runtime can only work on the origin that issued them.
 * Their frame carries its own scripts, storage and postMessage handshake, and the
 * sitekey is bound to a hostname; served through Ink's proxy the frame becomes an
 * Ink document that fails its own origin check, which is what "the captcha will
 * not load" looks like. These URLs are therefore left exactly as the site wrote
 * them: the proxy passes the page through, it does not get to re-home a challenge.
 */
function isChallengeUrl(raw: string, base: string): boolean {
  let url: URL
  try {
    url = new URL(raw, base)
  } catch {
    return false
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false
  const host = url.hostname.toLowerCase()
  const path = url.pathname.toLowerCase()
  if (path.startsWith('/cdn-cgi/')) return true
  if (host === 'challenges.cloudflare.com') return true
  if (host === 'hcaptcha.com' || host.endsWith('.hcaptcha.com')) return true
  if (host === 'recaptcha.net' || host.endsWith('.recaptcha.net')) return true
  if (host === 'recaptcha.google.com') return true
  if ((host === 'www.google.com' || host === 'www.gstatic.com') && path.startsWith('/recaptcha')) return true
  return false
}

/**
 * A path one of Ink's own proxy routes serves.
 *
 * Poki's markup names its CDN as root-relative paths, and the Poki rewrite has
 * already turned those into `/api/poki-cdn/…`. Wrapping such a path again
 * produced `/p/https/<site>/api/poki-cdn/…`, which asks the *site* for a file it
 * does not have: it answers with its HTML shell, and the browser then refuses
 * that HTML as a stylesheet. These paths are made absolute on Ink's own origin
 * rather than left root-relative, because the document carries a `<base>` that
 * would otherwise send them back to the site's host.
 */
const PROXY_OWNED_PATH = /^\/(?:api\/(?:web-proxy|poki-cdn|poki-game|poki-play)\/|service\/)/

function proxyOwnedPath(raw: string, appOrigin: string): string | undefined {
  if (!appOrigin || !PROXY_OWNED_PATH.test(raw)) return undefined
  return `${appOrigin}${raw}`
}

/**
 * Rewrite a document's markup without touching an inline `<script>` or `<style>`
 * body.
 *
 * A page that builds its own tags in JavaScript holds markup the browser never
 * parses as markup: GTA III writes its loader tags with `document.write` inside
 * a template literal, so rewriting them turned each script address into one
 * containing the literal text `${src}`. Every script then 404'd and the game
 * sat on its start screen. Only real tags are rewritten here; a block's opening
 * tag still is, because `<script src>` is a real reference.
 */
function rewriteOutsideInlineScripts(html: string, rewrite: (markup: string) => string): string {
  const block = /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi
  let out = ''
  let last = 0
  let match: RegExpExecArray | null
  while ((match = block.exec(html))) {
    out += rewrite(html.slice(last, match.index))
    const openEnd = match[0].indexOf('>') + 1
    const closeStart = match[0].lastIndexOf('<')
    out += rewrite(match[0].slice(0, openEnd)) + match[0].slice(openEnd, closeStart) + match[0].slice(closeStart)
    last = match.index + match[0].length
  }
  return out + rewrite(html.slice(last))
}

/**
 * Rewrites url() and @import inside a page's own inline CSS.
 *
 * A relative address in a <style> block or a style="" attribute resolves
 * against the document's <base>, which is the proxy's asset path with the
 * site's host and directory. A path that climbs out of that directory
 * (url(../images/logo.svg), as ome.tv writes it) then landed on
 * /p/https/images/… with no host at all and answered 400. Resolving it
 * against the real page address first keeps it inside the proxy.
 */
function proxyInlineCss(markup: string, finalUrl: string, proxyUrl: string, appOrigin: string): string {
  const rewriteValue = (css: string): string => {
    const rewriteUrl = (raw: string): string => {
      const trimmed = raw.trim()
      if (!trimmed || /^(?:data:|blob:|javascript:|#)/i.test(trimmed)) return raw
      let url: URL
      try {
        url = new URL(trimmed, finalUrl)
      } catch {
        return raw
      }
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return raw
      if (appOrigin && url.origin === appOrigin) return raw
      const owned = proxyOwnedPath(trimmed, appOrigin)
      if (owned) return owned
      return assetProxyPath(proxyUrl, url.href) ?? raw
    }
    return css
      .replace(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi, (match, quote: string, raw: string) =>
        raw ? `url(${quote}${rewriteUrl(raw)}${quote})` : match,
      )
      .replace(/(@import\s+)(['"])([^'"]+)\2/gi, (_match, prefix: string, quote: string, raw: string) =>
        `${prefix}${quote}${rewriteUrl(raw)}${quote}`,
      )
  }
  return markup
    .replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_match, open: string, css: string, close: string) =>
      `${open}${rewriteValue(css)}${close}`,
    )
    .replace(/\b(style\s*=\s*)(["'])([^"']*)\2/gi, (_match, prefix: string, quote: string, css: string) =>
      `${prefix}${quote}${rewriteValue(css).replace(/&/g, '&amp;')}${quote}`,
    )
}

function proxyAssetTags(html: string, finalUrl: string, proxyUrl: string): string {
  // An asset that is already on this origin (a Poki CDN URL rewritten a moment
  // ago, for instance) must be left alone. Wrapping it again produced a
  // `/p/https/<app>/api/poki-cdn/…` URL that the fetch route then rejected.
  const appOrigin = (() => {
    try {
      return new URL(proxyUrl).origin
    } catch {
      return ''
    }
  })()
  // A nested frame is a whole document, not an asset: it must come back through
  // the same token's proxy so its own scripts, styles and cookie jar match the
  // page around it. Left alone, `./index.html` inside an ad wrapper resolves
  // against the real host and the frame never joins the session.
  const rewriteMarkup = (markup: string): string => {
    // A parked address rides in data-src until a click copies it into src (2embed's
  // player). Rewriting only src leaves the raw https copy in data-src, and the
  // click then navigates straight off the proxy onto a host a filtered network
  // kills. Park the proxied address in data-src too, so the copy stays inside.
  const withFrames = markup.replace(/<(iframe|frame)\b[^>]*>/gi, (tag: string) =>
    tag.replace(/(\b(?:src|data-src)\s*=\s*)(["'])([^"']*)\2/gi, (match: string, prefix: string, quote: string, raw: string) => {
      if (!raw || /^(?:about:|data:|blob:|javascript:|#)/i.test(raw)) return match
      let target: URL
      try {
        target = new URL(raw, finalUrl)
      } catch {
        return match
      }
      if (target.protocol !== 'http:' && target.protocol !== 'https:') return match
      if (appOrigin && target.origin === appOrigin) return match
      const owned = proxyOwnedPath(raw.trim(), appOrigin)
      if (owned) return `${prefix}${quote}${escapeHtml(owned)}${quote}`
      // A verification frame is not an asset of this page: re-homing it breaks it.
      if (isChallengeUrl(raw, finalUrl)) return match
      // An ad or consent frame is answered blank here, so it costs no request.
      if (isTrackerTarget(target.href)) return `${prefix}${quote}about:blank${quote}`
      return `${prefix}${quote}${escapeHtml(`${proxyUrl}?url=${encodeURIComponent(target.href)}`)}${quote}`
    }),
  )
    return withFrames.replace(/<(script|link|img|source|video|audio|track|embed|input)\b[^>]*>/gi, (tag: string, tagName: string) => {
    const name = tagName.toLowerCase()
    // A prefetched or preloaded alternate must keep its own rewrite path.
    if (name === 'input') {
      const typeMatch = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)
      const type = (typeMatch?.[1] ?? typeMatch?.[2] ?? typeMatch?.[3] ?? '').toLowerCase()
      if (type !== 'image') return tag
    }
    if (name === 'link') {
      const relMatch = /\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)
      const rel = (relMatch?.[1] ?? relMatch?.[2] ?? relMatch?.[3] ?? '').toLowerCase()
      if (!/(?:^|\s)(?:stylesheet|modulepreload|preload)(?:\s|$)/.test(rel)) return tag
    }
    const withSrcset = /\bsrcset\s*=/i.test(tag)
      ? tag.replace(/(\bsrcset\s*=\s*)(["'])([^"']*)\2/i, (_match: string, prefix: string, quote: string, raw: string) =>
          `${prefix}${quote}${proxySrcset(raw, finalUrl, proxyUrl, appOrigin)}${quote}`,
        )
      : tag
    const moduleScript = name === 'script' && /\btype\s*=\s*["']?module\b/i.test(tag)
    return (RESOURCE_ATTRIBUTES[name] ?? []).reduce((out, attribute) => {
      const pattern = new RegExp(`(\\b${attribute}\\s*=\\s*)(["'])([^"']*)\\2`, 'i')
      return out.replace(pattern, (match: string, prefix: string, quote: string, raw: string) => {
        if (!raw || /^(?:data:|blob:|javascript:|#)/i.test(raw)) return match
        let target: URL
        try {
          target = new URL(raw, finalUrl)
        } catch {
          return match
        }
        if (target.protocol !== 'http:' && target.protocol !== 'https:') return match
        if (appOrigin && target.origin === appOrigin) return match
        const owned = proxyOwnedPath(raw.trim(), appOrigin)
        if (owned) return `${prefix}${quote}${escapeHtml(owned)}${quote}`
        // A tracker tag in the markup is answered with a blank inline value,
        // so the browser never spends a Worker request on it.
        if (isTrackerTarget(target.href)) {
          const blank = name === 'script' ? 'data:text/javascript,' : name === 'link' ? 'data:text/css,' : name === 'img' || name === 'source' || name === 'input' ? 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==' : ''
          if (blank) return `${prefix}${quote}${blank}${quote}`
        }
        const proxied = assetProxyPath(proxyUrl, target.href, !moduleScript)
        return proxied ? `${prefix}${quote}${escapeHtml(proxied)}${quote}` : match
      })
    }, withSrcset)
  })
  }
  const withPictures = addPictureFallback(html, finalUrl, proxyUrl)
  const rewritten = rewriteOutsideInlineScripts(withPictures, rewriteMarkup)
  // A Next.js app ships its route payload as inline data —
  // `self.__next_f.push([1, "…/_next/static/chunks/x.js…"])` — and those module
  // addresses are root-relative. A root-relative URL resolves against the
  // document's *origin*, not its <base> path, so the runtime asked this proxy's
  // origin for `/_next/…` and was handed Ink's own HTML instead of a module.
  // Nothing threw: the module graph simply never resolved and the site's own
  // loading screen stayed up for good. Only a quote immediately before `/_next/`
  // marks one of those payload strings; an address already rewritten as a proxy
  // path has the site's host there and is left alone.
  const assetRoot = (() => {
    try {
      const site = new URL(finalUrl)
      return `${proxyUrl.replace(/\/$/, '')}/p/${site.protocol.slice(0, -1)}/${site.host}`
    } catch {
      return ''
    }
  })()
  const withInlineCss = proxyInlineCss(rewritten, finalUrl, proxyUrl, appOrigin)
  if (!assetRoot) return withInlineCss
  // The whole quoted address is matched, not just the prefix, so the version
  // query can land at the end of it. A Next.js page ships its boot chunk list
  // here; those script tags are the site's only path into hydration, and a
  // browser that cached them under an older Ink build stayed dead however long
  // it waited. The bare `/​_next/` root keeps no version — a runtime builds
  // further addresses from it and inherits its own script tag's query.
  return withInlineCss
    .replace(/(["'])\/_next\/[^"']*\1/g, (match, quote: string) => {
      const inner = match.slice(1, -1)
      // An address inside a Next.js flight payload sits between escaped quotes
      // (\"), so `inner` can end with the backslash of that escape. A version
      // query wedged after it would turn `\"` into `\?v=…"` — the backslash
      // escapes the wrong character, the bare quote ends the JS string, and the
      // payload script dies with a syntax error before React hydrates. Such an
      // address keeps no version: it names the same file as the real script tag
      // beside it, which is versioned.
      const version = inner.includes('?') || inner.endsWith('\\') ? '' : `?v=${ASSET_VERSION}`
      return `${quote}${assetRoot}${inner}${version}${quote}`
    })
    // The App Router inlines its webpack runtime in the document itself, and
    // that runtime hardcodes its chunk root as the bare string "/_next/" —
    // nothing between the quotes. Every chunk the runtime loads later is built
    // from that root, so a document copy left pointing at the page's origin
    // asked this proxy's host for the site's modules and was handed Ink's own
    // shell instead (vidlink's player hung forever on "Fetching data"). Point
    // the root at the proxy's copy of the site, matching what the asset
    // rewriter already does for a runtime that ships in a chunk.
    .replace(/(["'])\/_next\/\1/g, (_match, quote: string) => `${quote}${assetRoot}/_next/${quote}`)
}

/**
 * A portal that fetches a game's page itself and writes it into a frame
 * (`frame.document.write(html)`) never passes through a document route, so the
 * page kept its own addresses: the engine's loader, its Wasm and data files and
 * the promo overlay were then fetched straight from the site's CDN, outside the
 * proxy, where a network filter reads exactly those hosts. Rewrite the page's own
 * addresses here, exactly as the document route does, and drop the ad markup it
 * carries, so those files come back through the proxy too.
 */
/**
 * A game file named in a page's own data.
 *
 * A portal hands its emulator the game file as an absolute address inside its
 * own inline data (`"romUrl":"https://site/roms/NDS/game.zip"`). Inline data is
 * left alone by the markup rewrite, so the console then asked for that address
 * itself — a cross-origin request from a proxied page, which the browser blocks
 * and the player calls "Download error". A file with a game or archive suffix
 * is always a download, so its address is pointed at the proxy instead.
 */
const ROM_FILE = /\.(?:zip|7z|rar|nds|gba|gbc|gb|sfc|smc|n64|z64|iso|bin|cue|nes|sms|gg|gen|md|32x|pce|ngp|ws|vb)$/i

function proxyRomUrls(html: string, target: string, proxyUrl: string): string {
  let site: URL
  try {
    site = new URL(target)
  } catch {
    return html
  }
  const origin = site.origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // The address may sit inside a JSON string of the page's own data payload,
  // where its quotes arrive escaped (`\"https://…\"`); the quote itself is kept.
  const pattern = new RegExp(`(["']?)(${origin}(?:\\/[^"'\\s\\\\<>]*?\\.(?:zip|7z|rar|nds|gba|gbc|gb|sfc|smc|n64|z64|iso|bin|cue|nes|sms|gg|gen|md|32x|pce|ngp|ws|vb)))\\1`, 'gi')
  return html.replace(pattern, (match, quote: string, url: string) => {
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      return match
    }
    if (!ROM_FILE.test(parsed.pathname)) return match
    const proxied = assetProxyPath(proxyUrl, url)
    return proxied ? `${quote}${new URL(proxied, proxyUrl).href}${quote}` : match
  })
}

export function rewriteGameDocument(html: string, target: string, proxyUrl: string): string {
  let siteOrigin = ''
  try {
    siteOrigin = new URL(target).origin
  } catch {
    /* keep the empty origin: no address is rewritten without one */
  }
  // The engine's loader resolves its data and Wasm files against the page's
  // own base, not against the proxied loader address, so they are fetched with
  // the site's real host. The page needs the same runtime shim a proxied
  // document gets, which sends those requests back through the proxy.
  return addNetworkShim(
    proxyRomUrls(proxyAssetTags(stripAdMarkup(stripGameAdScripts(html)), target, proxyUrl), target, proxyUrl),
    proxyUrl,
    siteOrigin,
  )
}

/**
 * Load a page's pictures and frames only as they come near the screen.
 *
 * Every file a proxied page asks for is one counted Worker request, and a long
 * article or a game portal asks for dozens of pictures — and, worse, for the
 * frames of ads and social widgets parked far below the fold. A frame below the
 * fold is a whole proxied document plus everything it pulls in. With this, the
 * browser fetches none of them until the reader scrolls to them, and the page
 * above the fold looks and behaves exactly as before: it loads what it shows at
 * once, and everything else on the way to it.
 *
 * Only the markup outside inline scripts is touched, and a tag that already says
 * how it loads is left exactly as the site wrote it.
 */
function lazyLoadMedia(html: string): string {
  return rewriteOutsideInlineScripts(html, (markup) =>
    markup
      .replace(/<img\b(?![^>]*\bloading\s*=)[^>]*>/gi, (tag) =>
        tag.replace(/\s*\/?>$/, (end) => ` loading="lazy" decoding="async"${end.startsWith('/') ? '/>' : '>'}`),
      )
      .replace(/<iframe\b(?![^>]*\bloading\s*=)[^>]*>/gi, (tag) =>
        tag.replace(/\s*\/?>$/, (end) => ` loading="lazy"${end.startsWith('/') ? '/>' : '>'}`),
      ),
  )
}

function addBase(html: string, base: string): string {
  const tag = `<base href="${escapeHtml(base)}">`
  if (/<head(?:\s[^>]*)?>/i.test(html)) return html.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}${tag}`)
  if (/<html(?:\s[^>]*)?>/i.test(html)) return html.replace(/<html(?:\s[^>]*)?>/i, (root) => `${root}<head>${tag}</head>`)
  return `${tag}${html}`
}

/**
 * A sandboxed document has an opaque origin, so the browser hides
 * `crypto.subtle`. A game that checks each download with a SHA-256 digest then
 * fails on its first data file ("Cannot read properties of undefined (reading
 * 'digest')") and never leaves its start menu — the San Andreas port does
 * exactly this. Digest the bytes in the page instead; it only ever asks for
 * SHA-256.
 */
const SHA256_SOURCE = `
(function(){
try{
var target=typeof crypto!=='undefined'?crypto:null;
if(!target)return;
// crypto.randomUUID is hidden from an opaque origin too, and a game that names
// its save slots with one stops at the first call.
if(typeof target.randomUUID!=='function'&&typeof target.getRandomValues==='function'){
  var randomUUID=function(){
    var bytes=new Uint8Array(16);
    target.getRandomValues(bytes);
    bytes[6]=(bytes[6]&15)|64;
    bytes[8]=(bytes[8]&63)|128;
    var hex=[];
    for(var index=0;index<16;index+=1) hex.push((bytes[index]+256).toString(16).slice(1));
    return hex.slice(0,4).join('')+'-'+hex.slice(4,6).join('')+'-'+hex.slice(6,8).join('')+'-'+hex.slice(8,10).join('')+'-'+hex.slice(10,16).join('')
  };
  try{Object.defineProperty(target,'randomUUID',{configurable:true,value:randomUUID})}catch(error){
    try{Object.defineProperty(Object.getPrototypeOf(target),'randomUUID',{configurable:true,value:randomUUID})}catch(inner){}
  }
}
var present=target.subtle;
if(present&&typeof present.digest==='function')return;
var K=[0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
function rotr(value,bits){return (value>>>bits)|(value<<(32-bits))}
function bytesOf(input){
  if(input&&typeof input.byteLength==='number'){return new Uint8Array(input.buffer||input,input.byteOffset||0,input.byteLength)}
  return new Uint8Array(input)
}
function sha256(bytes){
  var length=bytes.length;
  var total=((length+9+63)>>6)<<6;
  var buffer=new Uint8Array(total);
  buffer.set(bytes);
  buffer[length]=128;
  var view=new DataView(buffer.buffer);
  view.setUint32(total-8,Math.floor(length/536870912));
  view.setUint32(total-4,(length<<3)>>>0);
  var h=[0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  var w=new Int32Array(64);
  for(var offset=0;offset<total;offset+=64){
    for(var i=0;i<16;i++) w[i]=view.getInt32(offset+i*4);
    for(i=16;i<64;i++){
      var x=w[i-15],y=w[i-2];
      var small0=rotr(x,7)^rotr(x,18)^(x>>>3);
      var small1=rotr(y,17)^rotr(y,19)^(y>>>10);
      w[i]=(w[i-16]+small0+w[i-7]+small1)|0
    }
    var a=h[0],b=h[1],c=h[2],d=h[3],e=h[4],f=h[5],g=h[6],k=h[7];
    for(i=0;i<64;i++){
      var t1=(k+(rotr(e,6)^rotr(e,11)^rotr(e,25))+((e&f)^(~e&g))+K[i]+w[i])|0;
      var t2=((rotr(a,2)^rotr(a,13)^rotr(a,22))+((a&b)^(a&c)^(b&c)))|0;
      k=g;g=f;f=e;e=(d+t1)|0;d=c;c=b;b=a;a=(t1+t2)|0
    }
    h[0]=(h[0]+a)|0;h[1]=(h[1]+b)|0;h[2]=(h[2]+c)|0;h[3]=(h[3]+d)|0;
    h[4]=(h[4]+e)|0;h[5]=(h[5]+f)|0;h[6]=(h[6]+g)|0;h[7]=(h[7]+k)|0
  }
  var out=new Uint8Array(32);
  var outView=new DataView(out.buffer);
  for(i=0;i<8;i++) outView.setInt32(i*4,h[i]);
  return out
}
var fallback={digest:function(algorithm,data){
  var name=String((algorithm&&algorithm.name)||algorithm||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
  return new Promise(function(resolve,reject){
    if(name!=='SHA256'){reject(new Error('crypto.subtle is not available for '+name));return}
    try{resolve(sha256(bytesOf(data)).buffer)}catch(error){reject(error)}
  })
}};
try{Object.defineProperty(target,'subtle',{configurable:true,value:fallback})}catch(error){
  try{Object.defineProperty(Object.getPrototypeOf(target),'subtle',{configurable:true,get:function(){return fallback}})}catch(inner){}
}
}catch(error){}
})();
`

/**
 * Sandboxed documents cannot touch cookies or Web Storage, and many sites
 * (Poki included) crash or wait forever when that access throws. Give those
 * APIs a document-local memory implementation before the site's own scripts
 * run. Nothing is shared with Ink or with another proxied page.
 */
function addSandboxShims(html: string, historyUrl: string): string {
  const shim = `<script>(function(){
var cookies=new Map();
function readCookies(){var out=[];cookies.forEach(function(value,name){out.push(name+'='+value)});return out.join('; ')}
function writeCookie(value){var text=String(value);var pair=text.split(';')[0];var at=pair.indexOf('=');if(at<1)return;var name=pair.slice(0,at).trim();var data=pair.slice(at+1);var maxAge=/;\\s*max-age=(-?\\d+)/i.exec(text);var expires=/;\\s*expires=([^;]+)/i.exec(text);var expired=maxAge?Number(maxAge[1])<=0:expires?Date.parse(expires[1])<Date.now():false;if(!name)return;if(expired)cookies.delete(name);else cookies.set(name,data)}
try{Object.defineProperty(Document.prototype,'cookie',{configurable:true,enumerable:true,get:readCookies,set:writeCookie})}catch(error){}
function memoryStorage(){var values=new Map();return{getItem:function(key){key=String(key);return values.has(key)?values.get(key):null},setItem:function(key,value){values.set(String(key),String(value))},removeItem:function(key){values.delete(String(key))},clear:function(){values.clear()},key:function(index){var keys=Array.from(values.keys());return index>=0&&index<keys.length?keys[index]:null},get length(){return values.size}}}
try{Object.defineProperty(window,'localStorage',{configurable:true,value:memoryStorage()});Object.defineProperty(window,'sessionStorage',{configurable:true,value:memoryStorage()})}catch(error){}
function memoryCacheStorage(){
var cache={match:function(){return Promise.resolve(undefined)},matchAll:function(){return Promise.resolve([])},put:function(){return Promise.resolve()},add:function(){return Promise.resolve()},addAll:function(){return Promise.resolve()},delete:function(){return Promise.resolve(false)},keys:function(){return Promise.resolve([])}};
return{open:function(){return Promise.resolve(cache)},has:function(){return Promise.resolve(false)},delete:function(){return Promise.resolve(false)},keys:function(){return Promise.resolve([])},match:function(){return Promise.resolve(undefined)}}
}
try{Object.defineProperty(window,'caches',{configurable:true,value:memoryCacheStorage()})}catch(error){}
function memoryIndexedDB(){
var databases=new Map();
function listenable(node){node.addEventListener=function(type,fn){if(!node.__listeners)node.__listeners={};var list=node.__listeners[type]||(node.__listeners[type]=[]);list.push(fn)};node.removeEventListener=function(type,fn){var list=node.__listeners&&node.__listeners[type];if(!list)return;var at=list.indexOf(fn);if(at>=0)list.splice(at,1)};node.dispatchEvent=function(event){event.target=event.target||node;event.currentTarget=node;var list=node.__listeners&&node.__listeners[event.type];if(list){var copy=list.slice();for(var index=0;index<copy.length;index++){try{copy[index].call(node,event)}catch(error){}}}var handler=node['on'+event.type];if(typeof handler==='function'){try{handler.call(node,event)}catch(error){}}return true};node.then=function(onFulfilled,onRejected){return new Promise(function(resolve,reject){node.addEventListener('success',function(){resolve(node.result)});node.addEventListener('error',function(){if(onRejected)reject(node.error);else resolve(node.error)})}).then(onFulfilled,onRejected)};return node}
function request(value){var req=listenable({result:value,error:null});setTimeout(function(){req.dispatchEvent({type:'success'})},0);return req}
function createStore(data,keyPath){
return{createIndex:function(){},put:function(value){var key=keyPath&&value?value[keyPath]:value;data.set(String(key),value);return request(key)},get:function(key){return request(data.get(String(key)))},delete:function(key){data.delete(String(key));return request(undefined)},clear:function(){data.clear();return request(undefined)},openCursor:function(){return request(null)},openKeyCursor:function(){return request(null)}}
}
function open(name,version){
var stores=new Map();
var db={objectStoreNames:{contains:function(storeName){return stores.has(storeName)}},createObjectStore:function(storeName,options){var data=new Map();var keyPath=options&&options.keyPath;var store=createStore(data,keyPath);stores.set(storeName,{data:data,keyPath:keyPath,store:store});return store},deleteObjectStore:function(storeName){stores.delete(storeName)},close:function(){},transaction:function(names,mode){var tx=listenable({objectStore:function(storeName){var record=stores.get(storeName);if(!record){var data=new Map();record={data:data,keyPath:null,store:createStore(data,null)};stores.set(storeName,record)}return record.store},oncomplete:null,onerror:null});setTimeout(function(){tx.dispatchEvent({type:'complete'})},0);return tx}};
var req=listenable({result:db,error:null});
req.target=req;
req.transaction=db.transaction([]);
var event={target:req,currentTarget:req};
setTimeout(function(){req.dispatchEvent({type:'upgradeneeded'});req.dispatchEvent({type:'success'})},0);
return req
}
return{open:open,deleteDatabase:function(){return request(undefined)}}
}
try{Object.defineProperty(window,'indexedDB',{configurable:true,value:memoryIndexedDB()})}catch(error){}
try{(function(){
// A sandboxed document has an opaque origin, so the browser refuses to load a
// Worker script by URL ('cannot be accessed from origin null') and a game
// whose terrain or asset loader runs in a worker never leaves its start menu.
// A blob worker IS allowed, so the script is fetched through the proxy and
// started from a blob instead: messages queue until it is ready, and its own
// relative address is mapped onto the document's <base> when the bare URL
// comes back as the app's HTML rather than JavaScript.
var NativeWorker=window.Worker;
if(typeof NativeWorker==='function'){
function workerCandidates(url){
var list=[url];
try{
var fakePath=new URL(${JSON.stringify(historyUrl)},location.href).pathname;
var parsed=new URL(url,location.href);
if(parsed.origin===location.origin&&parsed.pathname.indexOf('/api/web-proxy/')!==0&&parsed.pathname.indexOf(fakePath)===0){
list.push(new URL(parsed.pathname.slice(fakePath.length),document.baseURI).href)
}
}catch(error){}
return list
}
function loadWorkerScript(list,index){
if(index>=list.length)return Promise.reject(new Error('worker script not reachable'));
return fetch(list[index]).then(function(response){
var type=(response.headers.get('content-type')||'').toLowerCase();
var script=type.indexOf('javascript')>=0||type.indexOf('ecmascript')>=0;
if(!response.ok||!script)return loadWorkerScript(list,index+1);
return response.text()
})
}
window.Worker=function(script,options){
try{return new NativeWorker(script,options)}catch(error){
var queue=[],listeners=[],real=null,terminated=false;
var stub={onmessage:null,onerror:null,
postMessage:function(message){if(real){real.postMessage(message);return}queue.push(message)},
terminate:function(){terminated=true;if(real)real.terminate()},
addEventListener:function(type,handler){if(type!=='message')return;if(real){real.addEventListener(type,handler);return}listeners.push(handler)},
removeEventListener:function(type,handler){var at=listeners.indexOf(handler);if(at>=0)listeners.splice(at,1)}};
var address;
try{address=new URL(String(script),location.href).href}catch(inner){throw error}
loadWorkerScript(workerCandidates(address),0).then(function(code){
if(terminated)return;
// A bundled worker asked for as a module usually has no imports at all;
// parsing it as a module then rejects the bundle outright, while the classic
// parser runs it. Only keep the module type when the text really is one.
var looksModule=code.indexOf('import.meta')>=0||/(^|[;}])import[ ({*'"]/.test(code)||/(^|[;}])export[ {*]/.test(code);
var workerOptions=options&&options.type==='module'&&!looksModule?undefined:options;
// The worker resolves its own data files against the address the page gave it,
// which looks like the site's path on this origin and would be answered with
// the app's HTML. Send every such request back through the document's <base>
// (the proxy's own asset path) so the worker reads the real files.
var prologue='(function(){try{var nativeFetch=self.fetch&&self.fetch.bind(self);if(!nativeFetch)return;var origin='+JSON.stringify(location.origin)+',fake='+JSON.stringify(new URL(${JSON.stringify(historyUrl)},location.href).pathname)+',base='+JSON.stringify(document.baseURI)+';var siteRoot=(function(){try{var parts=base.split("/p/");if(parts.length<2)return null;return parts[0]+"/p/"+parts[1].split("/")[0]+"/"}catch(error){return null}})();self.fetch=function(input,init){try{var raw=typeof input==="string"?input:(input&&input.url)||String(input);var url=new URL(raw,base);if(url.origin===origin&&url.pathname.indexOf("/api/web-proxy/")!==0){if(url.pathname.indexOf(fake)===0){var mapped=new URL(url.pathname.slice(fake.length)+url.search+url.hash,base).href;return nativeFetch(mapped,init)}if(siteRoot){var rooted=new URL(siteRoot+url.pathname.slice(1)+url.search+url.hash,base).href;return nativeFetch(rooted,init)}}}catch(error){}return nativeFetch(input,init)}}catch(error){}})();\\n'+${JSON.stringify(SHA256_SOURCE)}+'\\n';
real=new NativeWorker(URL.createObjectURL(new Blob([prologue+code],{type:'text/javascript'})),workerOptions);
if(stub.onmessage)real.onmessage=stub.onmessage;
if(stub.onerror)real.onerror=stub.onerror;
listeners.forEach(function(handler){real.addEventListener('message',handler)});
queue.forEach(function(message){real.postMessage(message)});
queue=[]
}).catch(function(failure){
if(typeof stub.onerror==='function'){try{stub.onerror({type:'error',message:String(failure)})}catch(inner){}}
});
return stub
}
}
}
var registration={scope:'/',active:null,installing:null,waiting:null,update:function(){return Promise.resolve(registration)},unregister:function(){return Promise.resolve(false)},addEventListener:function(){},removeEventListener:function(){}};var container={controller:null,ready:Promise.resolve(registration),register:function(){return Promise.resolve(registration)},getRegistration:function(){return Promise.resolve(undefined)},getRegistrations:function(){return Promise.resolve([])},addEventListener:function(){},removeEventListener:function(){}};try{Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:container})}catch(error){try{Object.defineProperty(Object.getPrototypeOf(navigator),'serviceWorker',{configurable:true,get:function(){return container}})}catch(second){}}})()}catch(error){}
${SHA256_SOURCE}
try{history.replaceState(history.state,'',${JSON.stringify(historyUrl)})}catch(error){}
})()</script>`
  if (/<head(?:\s[^>]*)?>/i.test(html)) return html.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}${shim}`)
  if (/<html(?:\s[^>]*)?>/i.test(html)) return html.replace(/<html(?:\s[^>]*)?>/i, (root) => `${root}<head>${shim}</head>`)
  return `${shim}${html}`
}

export type FrameBridgeOptions = {
  /** Absolute token-scoped URL that renders another public HTML page. */
  proxyUrl: string
  /**
   * Origin of the site being proxied. The page is shown with the site's own path
   * on the proxy origin, so a relative frame address a script builds resolves
   * there; this turns it back into the site's address before proxying it.
   */
  siteOrigin?: string
  /** Optional wrapper resolver for sites whose games need their own referrer. */
  gameStartUrl?: string
  /** Hosts that need the wrapper resolver instead of the ordinary page proxy. */
  gameHosts?: string[]
  /** Let the parent page start game navigations for an embedded preview. */
  parentNavigation?: boolean
}

/**
 * Every embedded page is a public address that would otherwise load outside
 * the sandbox. Keep iframes behind the same capability proxy, including frames
 * a site creates after its scripts boot. A frame that needs a game wrapper
 * resolver can use it, but ordinary sites do not need a site-specific branch.
 */
export function installFrameBridge(html: string, options: FrameBridgeOptions): string {
  const script = `<script>(function(){
var proxy=${JSON.stringify(options.proxyUrl)};
var siteOrigin=${JSON.stringify(options.siteOrigin ?? '')};
var gameStart=${JSON.stringify(options.gameStartUrl ?? '')};
var gameHosts=${JSON.stringify(options.gameHosts ?? [])};
var parentNav=${options.parentNavigation ? 'true' : 'false'};
var appOrigin=new URL(proxy).origin;
var trackerHost=new RegExp(${JSON.stringify(AD_HOSTS.source)},'i');
var telemetryPath=new RegExp(${JSON.stringify(TELEMETRY.source)},'i');
var blankPixel='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
var blankBlob=null;
function isTrackerUrl(url){try{return trackerHost.test(url.hostname)||telemetryPath.test(url.hostname+url.pathname)}catch(error){return false}}
function isTrackerRaw(raw){try{return isTrackerUrl(new URL(String(raw),document.baseURI))}catch(error){return false}}
function blankUrl(){try{if(!blankBlob)blankBlob=URL.createObjectURL(new Blob([''],{type:'text/plain'}));return blankBlob}catch(error){return 'data:text/plain,'}}
function trackerAsset(tag){if(tag==='SCRIPT')return 'data:text/javascript,';if(tag==='LINK')return 'data:text/css,';if(tag==='IMG'||tag==='INPUT'||tag==='SOURCE')return blankPixel;return null}
function emptyTrackerResponse(){return new Response(null,{status:204,headers:{'content-type':'text/plain; charset=utf-8'}})}
function mapScript(raw){
  var url;try{url=new URL(String(raw),document.baseURI)}catch(error){return null}
  if(url.protocol!=='http:'&&url.protocol!=='https:')return null;
  if(isTrackerUrl(url))return 'data:text/javascript,';
  if(url.origin===appOrigin||isProxy(url))return null;
  if(!siteOrigin)return null;
  return proxy+'/p/'+url.protocol.slice(0,-1)+'/'+url.host+url.pathname+url.search;
}
var moved=false;
// Diagnostics. A sandboxed frame is invisible to the page that shows it, so a
// frame that stalls leaves nothing to read: no console, no DOM, no status. That
// is what a Unity game does when its loader never runs. Report every failure
// and the engine's state a few seconds in, to the parent, which can show it.
var diagToken=(function(){try{return new URL(proxy).pathname.split('/')[3]||''}catch(error){return ''}})();
var diagSeen={},diagQueue=[];
// One beacon per page, not one per kind. Every beacon is a counted Worker
// request, so the kinds are queued and sent together: on the first quiet moment
// after load, and once more when the page goes away.
function diagFlush(){
  if(!diagToken||!diagQueue.length)return;
  var batch=diagQueue.splice(0,diagQueue.length);
  try{
    if(navigator.sendBeacon){
      navigator.sendBeacon(appOrigin+'/api/web-proxy/'+diagToken+'/diag',new Blob([JSON.stringify(batch)],{type:'text/plain'}));
    }
  }catch(error){}
}
try{window.addEventListener('pagehide',diagFlush);setTimeout(diagFlush,3500)}catch(error){}
function diag(kind,detail){
  var payload={type:'stet:preview-diagnostic',kind:kind,href:location.href,detail:detail,at:Date.now()};
  // A game frame can block its own main thread, so the message channel and the
  // console may both be unreadable. The Worker keeps the last reports per token
  // and answers them over GET, which works even then.
  // A healthy frame sends nothing: "frame-ready" alone used to cost one counted
  // Worker request and one stored row per game open, and it always said the same
  // thing. Only a failure is worth a request, and the console still gets both.
  if(kind!=='frame-ready'&&!diagSeen[kind]&&diagQueue.length<8){
    diagSeen[kind]=1;diagQueue.push(payload);
  }
  try{console.warn('[ink-diag]',kind,JSON.stringify(detail))}catch(error){}
  try{if(window.parent!==window)window.parent.postMessage(payload,'*')}catch(error){}
  // A game frame is a grandchild of the page that shows it, so one level up
  // stops at the wrapper. The top window is where the Browser page listens.
  try{if(window.top&&window.top!==window&&window.top!==window.parent)window.top.postMessage(payload,'*')}catch(error){}
}
try{
  diag('frame-ready',{frames:document.querySelectorAll('iframe').length,scripts:document.querySelectorAll('script[src]').length});
}catch(error){}
window.addEventListener('error',function(event){
  var el=event.target;
  if(el&&el!==window&&el.tagName){
    var src='';
    try{src=el.currentSrc||el.src||el.href||''}catch(error){}
    // A blocked ad or tracker is normal and the frame still plays, so only a
    // file Ink itself served is worth a report. This was the beacon almost every
    // game page sent, once per open.
    try{
      if(src&&new URL(src,location.href).origin===appOrigin)diag('resource-error',{tag:String(el.tagName),src:String(src).slice(-120)});
    }catch(error){}
    return;
  }
  diag('uncaught-error',{message:String(event.message||'').slice(0,160),file:String(event.filename||'').slice(-90),line:event.lineno||0});
},true);
try{
  var nativeFetchDiag=window.fetch;
  if(typeof nativeFetchDiag==='function')window.fetch=function(input,init){
    var label=typeof input==='string'?input:(input&&input.url)||'';
    return nativeFetchDiag.apply(this,arguments).then(function(response){
      // A 4xx from a game's own optional request (an ad, an avatar) is not a
      // failure of the frame, and it used to cost a beacon and a row. Only a
      // server-side failure is worth one.
      if(response&&(response.status>=500||response.status===0))diag('fetch-status',{url:String(label).slice(-120),status:response.status});
      return response;
    },function(error){
      diag('fetch-failed',{url:String(label).slice(-120),error:String((error&&error.message)||error).slice(0,90)});
      throw error;
    });
  }
}catch(error){}
try{
  var nativeOpenDiag=XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open=function(method,url){
    var result=nativeOpenDiag.apply(this,arguments);
    try{
      this.addEventListener('loadend',function(){
        if(this.status>=500||this.status===0)diag('xhr-status',{url:String(url).slice(-120),status:this.status});
      });
    }catch(error){}
    return result;
  };
}catch(error){}
function unityState(){
  var canvas=null;
  try{canvas=document.getElementById('unity-canvas')}catch(error){return null}
  if(!canvas)return null;
  var scripts=[];
  try{
    var list=document.querySelectorAll('script[src]');
    for(var i=0;i<list.length&&i<8;i++)scripts.push(String(list[i].getAttribute('src')).slice(-46));
  }catch(error){}
  return {canvas:[canvas.width,canvas.height],engine:typeof window.createUnityInstance,scripts:scripts,ready:document.readyState};
}
// A Unity frame that started fine needs no report: the engine only answers this
// hook while it is stalled. The healthy state still reaches the console and the
// page, and an open game no longer spends a counted Worker request saying so.
setTimeout(function(){
  var state=unityState();
  if(state&&state.engine==='undefined')diag('unity-stall',state);
},6000);
function isProxy(url){if(url.origin!==appOrigin)return false;var path=url.pathname;return path.indexOf('/api/web-proxy/')===0||path.indexOf('/api/poki-game/')===0||path.indexOf('/api/poki-play/')===0||path.indexOf('/api/poki-cdn/')===0}
function isGame(url){for(var i=0;i<gameHosts.length;i++)if(url.hostname===gameHosts[i])return true;return false}
// A frame holding a copied game document names its real address in its own
// base tag and loader. Replace the copy with a real load of that address.
function rescue(frame){
  var doc=null;
  try{doc=frame.contentWindow&&frame.contentWindow.document}catch(error){return}
  if(!doc)return;
  try{if(typeof frame.contentWindow.createUnityInstance!=='undefined')return}catch(error){}
  var canvas=null;
  try{canvas=doc.getElementById('unity-canvas')}catch(error){return}
  if(!canvas)return;
  var base=doc.querySelector('base[href]');
  if(!base||!base.getAttribute('href'))return;
  var href=base.getAttribute('href');
  if(href.charAt(href.length-1)!=='/')href+='/'
  // The page is the directory the base names; its loader lives a level down and
  // is a script, not a document, so loading that address as a page handed the
  // frame pure JavaScript. The capability route serves the page itself with the
  // page's own asset addresses rewritten back into the proxy, so the engine's
  // build files arrive through Ink instead of the site's CDN directly.
  var path=proxy+'?url='+encodeURIComponent(href);
  if(frame.getAttribute('src')===path)return;
  frame.setAttribute('src',path);
}
function play(url){
  if(!parentNav||moved)return false;
  moved=true;
  try{if(window.parent!==window){window.parent.postMessage({type:'stet:preview-navigate',url:url},'*');return true}}catch(error){moved=false;return false}
  window.location.href=url;return true;
}
function allowFrame(frame){
  if(!frame.hasAttribute('allowfullscreen'))frame.setAttribute('allowfullscreen','');
  var existingAllow=frame.getAttribute('allow')||'';
  var allowParts=existingAllow.split(';').map(function(part){return part.trim()}).filter(Boolean);
  var allowText=allowParts.join(';').toLowerCase();
  if(allowText.indexOf('fullscreen')<0)allowParts.push('fullscreen');
  if(allowText.indexOf('pointer-lock')<0)allowParts.push('pointer-lock');
  if(allowParts.join('; ')!==existingAllow)frame.setAttribute('allow',allowParts.join('; '));
  if(!frame.hasAttribute('sandbox'))return;
  // An opaque (sandboxed) document has Ink's own origin behind it, so the
  // allow-same-origin flag would hand the child a real origin it must not have,
  // and it is always dropped there. A document that already has a real origin
  // (the content host) is isolated from the app, and a child keeping the flag
  // shares only that origin. Camera-chat sites put their client in a sandboxed
  // child frame, and without this the child stays opaque, where every
  // getUserMedia call dies with an invalid security origin.
  var opaque=window.origin==='null';
  var needed=['allow-scripts','allow-forms','allow-pointer-lock','allow-popups','allow-modals','allow-downloads'];
  var flags=(frame.getAttribute('sandbox')||'').split(/\\s+/).filter(function(flag){return flag&&flag!=='allow-popups-to-escape-sandbox'&&(flag!=='allow-same-origin'||!opaque)});
  for(var i=0;i<needed.length;i++)if(flags.indexOf(needed[i])<0)flags.push(needed[i]);
  var nextSandbox=flags.join(' ');
  if(frame.getAttribute('sandbox')!==nextSandbox)frame.setAttribute('sandbox',nextSandbox);
}
// The emulator builds a loader in a frame it writes itself (document.write into
// a blank child). That child window is fresh: it has the browser's own fetch and
// XHR, so its download of the game file left the proxy and was refused by CORS.
// A same-origin child window can be reached from here, so the same mapping is
// installed in it as in this page.
function proxiedUrl(win,raw){
  var url;try{url=new URL(String(raw),win.document.baseURI)}catch(error){return raw}
  if(url.protocol!=='http:'&&url.protocol!=='https:')return raw;
  if(url.origin===appOrigin&&url.pathname.indexOf('/api/web-proxy/')===0)return raw;
  return proxy+'/net?url='+encodeURIComponent(url.href)
}
function hookNetwork(child){
  try{
    if(!child||child.__inkNet)return;
    if(child.location.origin!==location.origin&&child.location.href!=='about:blank')return;
    child.__inkNet=1;
    var nativeFetch=child.fetch;
    if(typeof nativeFetch==='function'){
      child.fetch=function(input,init){
        try{
          if(typeof input==='string'||input instanceof child.URL){
            if(isTrackerRaw(input))return Promise.resolve(emptyTrackerResponse());
            return nativeFetch.call(this,proxiedUrl(child,input),init);
          }
          if(input&&typeof input.url==='string'){
            if(isTrackerRaw(input.url))return Promise.resolve(emptyTrackerResponse());
            var next=proxiedUrl(child,input.url);
            if(next!==input.url)return nativeFetch.call(this,new child.Request(next,input),init);
          }
        }catch(error){}
        return nativeFetch.apply(this,arguments);
      };
    }
    var nativeOpen=child.XMLHttpRequest&&child.XMLHttpRequest.prototype&&child.XMLHttpRequest.prototype.open;
    if(typeof nativeOpen==='function'){
      child.XMLHttpRequest.prototype.open=function(method,url){
        var args=Array.prototype.slice.call(arguments);
        args[1]=isTrackerRaw(url)?blankUrl():proxiedUrl(child,url);
        return nativeOpen.apply(this,args);
      };
    }
  }catch(error){}
}
function fix(frame){
  if(!frame||frame.tagName!=='IFRAME')return;
  // A Monetag ad unit names itself container-<hex id>. Its frame parks itself
  // over the page's own buttons and swallows every tap — on the movie site
  // that was the Play button — and the ad network's own scripts never answer
  // inside the proxy anyway. Remove the frame instead of re-homing it.
  if(/^container-[0-9a-f]{12,}$/i.test(frame.id||'')){frame.remove();return}
  allowFrame(frame);
  try{hookNetwork(frame.contentWindow)}catch(error){}
  // A click can copy a parked data-src into src faster than any observer can
  // rewrite the result, so keep the parked address pointing at the gateway as
  // the frame appears. The copy then starts a proxied navigation, not a raw one.
  var parked=frame.getAttribute('data-src')||'';
  if(parked&&!/^(?:about:|data:|blob:|javascript:)/i.test(parked)){
    var parkedUrl;try{parkedUrl=new URL(parked,document.baseURI)}catch(error){parkedUrl=null}
    if(parkedUrl&&(parkedUrl.protocol==='http:'||parkedUrl.protocol==='https:')){
      parkedUrl=repairHost(parkedUrl);
      if(!isProxy(parkedUrl)&&!(siteOrigin&&parkedUrl.origin===appOrigin)){
        var parkedTarget=proxy+'?url='+encodeURIComponent(parkedUrl.href);
        if(frame.getAttribute('data-src')!==parkedTarget)frame.setAttribute('data-src',parkedTarget);
      }
    }
  }
  var raw=frame.getAttribute('src')||'';
  if(!raw||/^(?:about:|data:|blob:|javascript:)/i.test(raw))return;
  var url;try{url=new URL(raw,document.baseURI)}catch(error){return}
  if(url.protocol!=='http:'&&url.protocol!=='https:')return;
  url=repairHost(url);
  if(isTrackerUrl(url)){frame.remove();return}
  if(isProxy(url))return;
  // The page's own address looks like Ink's, because it was given the site's
  // path on this origin for its router. A frame the site builds from a relative
  // address therefore points at the app, and proxying that answered 400.
  // Resolve it against the site instead.
  if(siteOrigin&&url.origin===appOrigin)url=new URL(url.pathname+url.search+url.hash,siteOrigin);
  // FreezeNova's pre.html is an ad wrapper; its sibling index.html is the
  // actual game. Start the game without waiting for the ad callback, and load
  // that real address through the capability proxy, which rewrites the game's
  // own asset addresses back into the proxy too. The service worker route
  // answered 404 there, so a frame left holding the portal's raw copy fetched
  // the engine's build files straight from the site's CDN.
  if(url.pathname.slice(-9)==='/pre.html')url.pathname=url.pathname.slice(0,-9)+'/index.html';
  var game=isGame(url);
  var target=(game&&gameStart?gameStart:proxy)+'?url='+encodeURIComponent(url.href);
  if(frame.getAttribute('src')===target)return;
  allowFrame(frame);
  if(game&&play(target))return;
  frame.setAttribute('src',target);
}
function scan(root){
  if(!root||root.nodeType!==1)return;
  if(root.tagName==='IFRAME')fix(root);
  // A script the page builds at runtime (2embed's stream list arrives as a
  // JSONP tag with a concatenated address) keeps its raw https URL here, and
  // a filtered network kills that call before the proxy ever sees it. Point
  // runtime script tags through the gateway as they appear.
  if(root.tagName==='SCRIPT'){
    var raw=root.getAttribute('src')||'';
    if(raw&&!/^(?:about:|data:|blob:|javascript:)/i.test(raw)){
      var mapped=mapScript(raw);
      if(mapped!=null&&mapped!==raw)root.setAttribute('src',mapped);
    }
  }
  if(root.querySelectorAll){var frames=root.querySelectorAll('iframe,script[src]');for(var i=0;i<frames.length;i++){var el=frames[i];if(el.tagName==='IFRAME')fix(el);else if(el!==root){var rs=el.getAttribute('src')||'';if(rs&&!/^(?:about:|data:|blob:|javascript:)/i.test(rs)){var mp=mapScript(rs);if(mp!=null&&mp!==rs)el.setAttribute('src',mp)}}}}
}
try{new MutationObserver(function(records){
  for(var i=0;i<records.length;i++){
    var record=records[i];
    if(record.type==='attributes')fix(record.target);
    else for(var j=0;j<record.addedNodes.length;j++)scan(record.addedNodes[j]);
  }
}).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src','sandbox']})}catch(error){}
document.addEventListener('DOMContentLoaded',function(){scan(document.documentElement)},{once:true});
scan(document.documentElement);
// Player pages hide the play button under an invisible full-frame ad anchor
// (2embed's #fc2filt wrapper): the first click opens the ad instead of the
// movie. Remove any anchor with no visible text that is positioned over the
// whole page — nothing a reader wants to press lives there.
function stripClickjack(){
  var candidates=document.querySelectorAll('a,div,iframe');
  for(var i=0;i<candidates.length;i++){
    var a=candidates[i];
    if((a.textContent||'').trim())continue;
    // Wrappers of real content survive; wrappers of nothing die. The ad
    // anchor hides its click div one level down, so a bare childElementCount
    // test would spare it — look through plain wrappers for media, controls
    // and form fields instead.
    if(a.querySelector&&a.querySelector('img,canvas,svg,video,audio,picture,source,button,input,select,textarea,iframe'))continue;
    // Icon-font glyphs (::before/::after content) are textless too — close
    // buttons and the like; not ad shells.
    try{var pb=getComputedStyle(a,'::before');var pa=getComputedStyle(a,'::after');if((pb&&pb.content!=='none'&&pb.content!=='normal')||(pa&&pa.content!=='none'&&pa.content!=='normal'))continue}catch(_){}
    var box=a.getBoundingClientRect();
    var style=getComputedStyle(a);
    if(style.pointerEvents==='none'||style.visibility==='hidden'||style.display==='none')continue;
    // Ad networks (tagivi's invoke_layer) also plant banner-sized click
    // catchers over the play button: an iframe whose id is container-<uuid>
    // and its empty transparent click div. Anything of that shape dies.
    if(a.tagName==='IFRAME'){
      if(/^container-[0-9a-f]{16,}/i.test(a.id||'')){a.remove();continue}
      continue;
    }
    var covers=box.width>=innerWidth*0.9&&box.height>=innerHeight*0.6;
    // Any textless childless transparent pane floating above the content
    // (z-index >= 9) is an ad catcher, whatever its size — tagivi plants
    // small ones right over the play button too.
    var floater=parseInt(style.zIndex,10)>=9&&(style.position==='fixed'||style.position==='absolute'||style.position==='relative');
    if(!covers&&!floater)continue;
    if(style.backgroundColor!=='rgba(0, 0, 0, 0)'||style.backgroundImage!=='none')continue;
    console.log('[clickjack-scan] removed',{tag:a.tagName,id:a.id,w:Math.round(box.width),h:Math.round(box.height),z:style.zIndex,pos:style.position,cls:(a.className+'').slice(0,60)});
    a.remove();
  }
}
try{new MutationObserver(function(){stripClickjack()}).observe(document.documentElement,{childList:true,subtree:true})}catch(error){}
document.addEventListener('DOMContentLoaded',function(){stripClickjack()},{once:true});
setInterval(function(){stripClickjack()},1500);
// A player that copied a game's HTML into its frame leaves an inert document:
// point the frame at the game's real address through the capability proxy.
setTimeout(function(){
  var frames=document.querySelectorAll('iframe');
  for(var i=0;i<frames.length;i++){try{rescue(frames[i])}catch(error){}}
},6000);
setTimeout(function(){
  var frames=document.querySelectorAll('iframe');
  for(var i=0;i<frames.length;i++){try{rescue(frames[i])}catch(error){}}
},11000);
// Some game wrappers keep a deferred iframe empty while an ad callback is
// outstanding. Start the real frame if the site has not done so in time.
setTimeout(function(){
  var frames=document.querySelectorAll('iframe[data-src]');
  for(var i=0;i<frames.length;i++){
    var frame=frames[i];
    if(frame.getAttribute('src'))continue;
    var raw=frame.getAttribute('data-src')||'';
    if(!raw||/^(?:about:|data:|blob:|javascript:)/i.test(raw))continue;
    var deferred;try{deferred=new URL(raw,document.baseURI)}catch(error){continue}
    if(deferred.protocol!=='http:'&&deferred.protocol!=='https:')continue;
    if(deferred.pathname.slice(-9)==='/pre.html')deferred.pathname=deferred.pathname.slice(0,-9)+'/index.html';
    var deferredTarget=(isGame(deferred)&&gameStart?gameStart:proxy)+'?url='+encodeURIComponent(deferred.href);
    frame.setAttribute('src',deferredTarget);
    frame.style.pointerEvents='auto';
    allowFrame(frame);
  }
},4500);
})()</script>`
  if (/<head(?:\s[^>]*)?>/i.test(html)) return html.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}${script}`)
  if (/<html(?:\s[^>]*)?>/i.test(html)) return html.replace(/<html(?:\s[^>]*)?>/i, (root) => `${root}<head>${script}</head>`)
  return `${script}${html}`
}

/**
 * Keep links inside the site on the proxy so the preview does not navigate to
 * an address that refuses to be framed. Cross-origin links still leave the
 * preview; forms are disabled because this route is read-only.
 */
function addNavigation(html: string, origin: string, proxyUrl: string, parentNavigation = false): string {
  // Use the absolute proxy URL: the document path is made to look like the
  // original site so client-side routers do not treat the preview as their 404.
  // Embedded previews let the parent page change the frame's src, which keeps
  // sandboxed frame navigation and Codespaces-forwarded ports from swallowing
  // link and game clicks. Direct previews keep navigating themselves.
  const navigate = parentNavigation
    ? `function go(url){try{if(window.parent!==window){window.parent.postMessage({type:'stet:preview-navigate',url:url},'*');return}}catch(error){}window.location.href=url}`
    : `function go(url){window.location.href=url}`
  const script = `<script>(function(){
var proxy=${JSON.stringify(proxyUrl)};
var origin=${JSON.stringify(origin)};
var appOrigin=new URL(proxy).origin;
// Ad, analytics and site logging requests are answered in the page itself, so
// they never cost a counted Worker request.
var trackerHost=new RegExp(${JSON.stringify(AD_HOSTS.source)},'i');
var telemetryPath=new RegExp(${JSON.stringify(TELEMETRY.source)},'i');
var blankPixel='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
function isTrackerUrl(url){try{return trackerHost.test(url.hostname)||telemetryPath.test(url.hostname+url.pathname)}catch(error){return false}}
function trackerAsset(tag){if(tag==='SCRIPT')return 'data:text/javascript,';if(tag==='LINK')return 'data:text/css,';if(tag==='IMG'||tag==='INPUT'||tag==='SOURCE')return blankPixel;return null}
var nativeOpen=window.open;
// The parent focuses this frame after load, but a cross-origin frame's inner
// document does not automatically focus its own search box. Let the parent ask
// the page to focus the obvious search field so typing works immediately.
window.addEventListener('message',function(event){
  if(!event.data||event.data.type!=='stet:focus-search')return;
  var field=document.querySelector('input[name="q"],textarea[name="q"],input[type="search"],input[role="combobox"],textarea[role="combobox"]');
  if(!field)return;
  try{field.focus();if(typeof field.select==='function')field.select()}catch(error){}
});
${navigate}
// A frame nested inside this page (a game shell, a chat client) is same-origin
// here, so a navigation it asks for would otherwise stop at this document.
// Pass it up: the outermost frame's parent owns that frame's address.
window.addEventListener('message',function(event){
  var data=event.data;
  if(!data||data.type!=='stet:preview-navigate'||typeof data.url!=='string')return;
  var next;try{next=new URL(data.url,location.href)}catch(error){return}
  if(next.origin!==location.origin)return;
  if(next.pathname.indexOf('/api/web-proxy/')!==0&&next.pathname.indexOf('/api/poki-game/')!==0)return;
  go(next.href);
});
function isHttp(url){return url.protocol==='http:'||url.protocol==='https:'}
function isProxy(url){return url.href===proxy||url.href.indexOf(proxy+'?')===0}
// A root-relative path the page's own script writes (React renders href="/x"
// after load) resolves against the proxy host, not the site origin its <base>
// names. It always means the site's own path, so read it there.
function siteTarget(raw,base){
  var url;try{url=new URL(raw,base)}catch(_){return null}
  if(/^\\/(?!\\/)/.test(String(raw))&&(url.origin===appOrigin||url.origin===location.origin)){
    try{url=new URL(url.pathname+url.search+url.hash,origin)}catch(_){}
  }
  return url
}
// Everything a page loads has to come back through the capability route. The
// document's own tags are rewritten on the server, but ad loaders, analytics
// and anti-block probes build fresh script, img and link elements at runtime
// with absolute addresses; those used to leave the browser and reach the site's
// real domain, which is exactly what a network filter sees and blocks.
var proxyPath=new URL(proxy).pathname;
// A page sometimes invents a companion host out of the address it is served on.
// The DS emulator does: it takes its own hostname, swaps the site's name for its
// own and drops the last label, so a page on fff.inkbrowser.dpdns.org asks for
// fff.neptunjs.dpdns. That host does not exist, so the emulator's data file (its
// game loader) and its screen frame failed and the player never left "Loading".
// A host built out of this page's own labels is this page's own file, so it is
// read from the site the page really came from.
function invented(url){
  try{
    // The proxy's own host, not location: the shim rewrites the address bar to
    // the site's, so location no longer names the host the page guesses from.
    var own=appOrigin.split('//')[1].split(':')[0].split('.');
    var parts=url.hostname.toLowerCase().split('.');
    if(parts.length<2||own.length<2)return false;
    if(parts.join('.')===own.join('.'))return false;
    if(parts[0]!==own[0])return false;
    return own.indexOf(parts[parts.length-1])>=0
  }catch(error){return false}
}
// A file that names a host built out of this page's own labels is on the site
// the page really came from (those hosts do not exist), so it is read there.
function repairHost(url){
  try{
    if(!invented(url))return url;
    var host=origin?new URL(origin).host:'';
    if(!host)return url;
    return new URL(url.pathname+url.search+url.hash,'https://'+host)
  }catch(error){return url}
}
function rewriteAsset(value,tag){
  var url;try{url=new URL(String(value),document.baseURI)}catch(error){return null}
  if(url.protocol!=='http:'&&url.protocol!=='https:')return null
  url=repairHost(url);
  if(isTrackerUrl(url)){var blank=trackerAsset(tag);if(blank)return blank}
  if(url.pathname.indexOf(proxyPath)===0)return null;
  // kiwi's game shell re-fetches this monitor with a fresh cache-buster until an
  // answer looks unproxied, which never happens here. Answering it with an empty
  // script that loads instantly ends the retry loop instead of feeding it.
  var probeFile=url.pathname.slice(url.pathname.lastIndexOf('/')+1);
  if(probeFile==='kiwi-request-control.js'||probeFile==='cbr.js')return 'data:text/javascript,';
  // Ink's own asset routes are already served from this app whatever hostname
  // they were written with, so they must not be re-homed onto the site: a
  // Poki page's rewritten stylesheets and thumbnails were mapped back to a
  // /p/ path carrying the site's host, the site answered with its HTML shell,
  // and the browser refused that HTML as a stylesheet — an unstyled page.
  var owned=url.pathname;
  if(owned.indexOf('/api/web-proxy/')===0||owned.indexOf('/api/poki-cdn/')===0||owned.indexOf('/api/poki-game/')===0||owned.indexOf('/api/poki-play/')===0)return null;
  if(url.origin===appOrigin)url=new URL(url.pathname+url.search,origin);
  return proxy+'/p/'+url.protocol.slice(0,-1)+'/'+url.host+url.pathname+(url.search?'?q='+encodeURIComponent(url.search.slice(1))+(url.searchParams.has('onReady')?'&onReady='+(url.searchParams.get('onReady')||''):''):'');
}
function patchProperty(ctor,prop,tag){
  try{
    var desc=Object.getOwnPropertyDescriptor(ctor.prototype,prop);
    if(!desc||!desc.set)return;
    Object.defineProperty(ctor.prototype,prop,{configurable:true,enumerable:desc.enumerable,get:desc.get,set:function(value){
      var next=rewriteAsset(value,tag);
      return desc.set.call(this,next==null?value:next);
    }});
  }catch(error){}
}
patchProperty(window.HTMLScriptElement,'src','SCRIPT');
// Pluto's SmartTag derives its player asset root from its own script element's
// src. Behind the proxy that is the proxy URL, so it built wrong origins for
// the skin and player files. Show it the real upstream URL while the setter
// above keeps every address it creates inside the proxy.
if(origin.indexOf('pluto.tv')>=0){
  try{
    var plutoSrc=Object.getOwnPropertyDescriptor(window.HTMLScriptElement.prototype,'src');
    if(plutoSrc&&plutoSrc.get&&plutoSrc.set){
      Object.defineProperty(window.HTMLScriptElement.prototype,'src',{configurable:true,enumerable:plutoSrc.enumerable,get:function(){
        var value=plutoSrc.get.call(this);
        try{
          var parsed=new URL(value,document.baseURI);
          var match=/\\/p\\/(?:https?)\\/([^/]+)(\\/.*)?$/.exec(parsed.pathname);
          if(match&&/(^|\\.)pluto\\.tv$/i.test(match[1])){
            var params=new URLSearchParams(parsed.search);
            var query=params.has('q')?'?'+params.get('q'):parsed.search;
            return 'https://'+match[1]+(match[2]||'/')+query;
          }
        }catch(error){}
        return value;
      },set:plutoSrc.set});
    }
  }catch(error){}
}
patchProperty(window.HTMLImageElement,'src','IMG');
// A srcset holds several comma-separated candidates; only a comma followed by
// whitespace is a separator (a CDN resize path can carry a comma inside the
// URL itself). Sites that build their image tags at runtime — a Next.js app
// hydrating its poster grid from its route payload — put the site's own
// root-relative paths here, and a srcset left alone resolved against this
// proxy's origin, where nothing serves it: every image on the page 404'd.
function rewriteSrcset(value){
  return String(value).split(/,(\\s+)/).map(function(part){
    if(!part||/^\\s+$/.test(part))return part;
    var match=/^(\\s*)(\\S+)([\\s\\S]*)$/.exec(part);
    if(!match)return part;
    var raw=match[2];
    if(!raw||/^(?:data:|blob:|javascript:|#)/i.test(raw))return part;
    var next=rewriteAsset(raw,'IMG');
    return next==null?part:match[1]+next+match[3];
  }).join('');
}
function patchSrcsetProperty(ctor,prop){
  try{
    var desc=Object.getOwnPropertyDescriptor(ctor.prototype,prop);
    if(!desc||!desc.set)return;
    Object.defineProperty(ctor.prototype,prop,{configurable:true,enumerable:desc.enumerable,get:desc.get,set:function(value){
      var next=rewriteSrcset(value);
      return desc.set.call(this,next);
    }});
  }catch(error){}
}
patchSrcsetProperty(window.HTMLImageElement,'srcset');
patchSrcsetProperty(window.HTMLSourceElement,'srcset');
// A frame is the frame bridge's job (installFrameBridge): it points the child
// at the document route, where it gets its own shims and keeps the content
// host's real origin a camera chat needs. Rewriting it to an asset path here
// would win the race and run the child as a bare file, without either.
patchProperty(window.HTMLMediaElement,'src');
patchProperty(window.HTMLSourceElement,'src','IMG');
patchProperty(window.HTMLEmbedElement,'src');
patchProperty(window.HTMLLinkElement,'href','LINK');
if(origin.indexOf('pluto.tv')>=0){
  try{
    var plutoHref=Object.getOwnPropertyDescriptor(window.HTMLLinkElement.prototype,'href');
    if(plutoHref&&plutoHref.get&&plutoHref.set){
      Object.defineProperty(window.HTMLLinkElement.prototype,'href',{configurable:true,enumerable:plutoHref.enumerable,get:function(){
        var value=plutoHref.get.call(this);
        try{
          var parsed=new URL(value,document.baseURI);
          var match=/\\/p\\/(?:https?)\\/([^/]+)(\\/.*)?$/.exec(parsed.pathname);
          if(match&&/(^|\\.)pluto\\.tv$/i.test(match[1])){
            var params=new URLSearchParams(parsed.search);
            var query=params.has('q')?'?'+params.get('q'):parsed.search;
            return 'https://'+match[1]+(match[2]||'/')+query;
          }
        }catch(error){}
        return value;
      },set:plutoHref.set});
    }
  }catch(error){}
}
try{
  var nativeSetAttribute=Element.prototype.setAttribute;
  Element.prototype.setAttribute=function(name,value){
    // Only elements that load a subresource are rewritten here. An <a> is a
    // navigation, not a file: rewriting its href into the asset route made a
    // Poki tile open the game page as a bare document, with none of the shims
    // the document route installs, so the game never appeared. The click
    // handler below sends an ordinary link through the document route.
    if(/^(?:src|href|data-src)$/i.test(name)&&typeof value==='string'&&this.tagName!=='IFRAME'&&/^(?:IMG|SCRIPT|LINK|VIDEO|AUDIO|SOURCE|EMBED|TRACK|INPUT)$/.test(this.tagName)){
      var next=rewriteAsset(value,this.tagName);
      if(next!=null)value=next;
    }
    return nativeSetAttribute.call(this,name,value);
  };
}catch(error){}
// Markup the page renders through innerHTML is parsed by the browser, which sets
// src attributes without going through the setters above. Sweep what lands in
// the document so those requests stay inside the proxy too.
function rewriteTree(node){
  if(!node||node.nodeType!==1)return;
  if(/^(?:IMG|SCRIPT|LINK|VIDEO|AUDIO|SOURCE|EMBED)$/.test(node.tagName)){
    ['src','href','data-src'].forEach(function(attr){
      if(!node.hasAttribute||!node.hasAttribute(attr))return;
      var next=rewriteAsset(node.getAttribute(attr),node.tagName);
      if(next!=null)nativeSetAttribute.call(node,attr,next);
    });
    if((node.tagName==='IMG'||node.tagName==='SOURCE')&&node.hasAttribute&&node.hasAttribute('srcset'))nativeSetAttribute.call(node,'srcset',rewriteSrcset(node.getAttribute('srcset')));
  }
  if(node.querySelectorAll){
    var list=node.querySelectorAll('img[src],script[src],link[href],video[src],audio[src],source[src],embed[src],[data-src]');
    for(var i=0;i<list.length;i++)rewriteTree(list[i]);
  }
}
try{
  new MutationObserver(function(records){
    for(var i=0;i<records.length;i++){
      var record=records[i];
      if(record.type==='attributes')rewriteTree(record.target);
      else for(var j=0;j<record.addedNodes.length;j++)rewriteTree(record.addedNodes[j]);
    }
  }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src','href','data-src']});
}catch(error){}
// A socket the page opens at its own host is addressed to the content host here,
// so it has to be pointed back at the site and tunnelled: a chat client that
// connects to wss://<site>/ws cannot otherwise reach its server from the proxy.
var NativeWebSocket=window.WebSocket;
if(NativeWebSocket){
  var wsProxy=proxy.replace(/^http/,'ws')+'/ws?url=';
  function rewriteSocket(value){
    var url;try{url=new URL(String(value),document.baseURI)}catch(error){return value}
    if(url.protocol!=='ws:'&&url.protocol!=='wss:')return value;
    if(url.pathname.indexOf(proxyPath)===0)return value;
    if(url.host===location.host){
      var base=origin.replace(/^https:/,'wss:').replace(/^http:/,'ws:');
      try{url=new URL(url.pathname+url.search,base)}catch(error){return value}
    }
    return wsProxy+encodeURIComponent(url.href);
  }
  var ProxyWebSocket=function(url,protocols){
    var target=rewriteSocket(url);
    if(protocols===undefined)return new NativeWebSocket(target);
    return new NativeWebSocket(target,protocols);
  };
  ProxyWebSocket.prototype=NativeWebSocket.prototype;
  ['CONNECTING','OPEN','CLOSING','CLOSED'].forEach(function(key){ProxyWebSocket[key]=NativeWebSocket[key]});
  window.WebSocket=ProxyWebSocket;
}
function open(url){
  if(!isHttp(url))return;
  // A capability URL is already inside the preview: go there. Returning here
  // used to swallow the preview's own search form, whose action is exactly
  // such a URL, so submitting it looked like nothing happened.
  if(isProxy(url)){go(url.href);return}
  var target=url;
  // A page that navigates to its own relative path resolves against whichever
  // origin hosts this document: the app's, or the frame host the site's own
  // path is faked onto. Both read as the site's own address — a site script
  // never means this host by a relative URL, it has no other routes here.
  if(target.origin===appOrigin||target.origin===location.origin)target=new URL(target.pathname+target.search+target.hash,origin);
  // Every public HTTP(S) destination stays behind the proxy, including a
  // Google search. The server resolves a Google query to its top result and
  // shows a sandboxed result card, so a search can never open a real tab.
  go(proxy+'?url='+encodeURIComponent(target.href));
}
// Poki and other sites launch games with window.open. Keep scripted popups on
// the proxy too, instead of letting the site escape to its own origin.
window.open=function(url){
  if(!url)return nativeOpen.apply(window,arguments);
  var next=siteTarget(url,document.baseURI);if(!next)return nativeOpen.apply(window,arguments);
  if(!isHttp(next)||isProxy(next))return nativeOpen.apply(window,arguments);
  // A different host asking for a window is an ad's popup — the movie site's
  // player opens one on every Play. Routing it through the gateway navigated
  // THIS frame to the ad, which rendered as a blank white page over the movie.
  // The site's own destinations stay in the frame (a game's next level, a
  // search); everything else becomes a real popup, which a blocked popup
  // simply swallows — exactly right for an ad.
  if(next.origin!==origin)return nativeOpen.apply(window,arguments);
  open(next);
  return null;
};

window.addEventListener('click',function(event){
  var node=event.target;
  var link=node&&node.closest?node.closest('a[href]'):null;
  if(!link)return;
  var href=link.getAttribute('href');
  if(!href||href.charAt(0)==='#'||link.hasAttribute('download')||link.hasAttribute('data-stet-external'))return;
  var url=siteTarget(href,document.baseURI);
  if(!url||!isHttp(url))return;
  // A link back to the page that is already open is a script hook (Pluto's
  // "Play Now" opens its player in place). Letting the site's own handler run
  // is the only way the player starts; intercepting it reloaded the page or
  // opened an empty popup instead.
  if(url.origin===origin&&url.pathname===location.pathname&&url.search===location.search&&!url.hash)return;
  // A result on Ink's own search card is meant to be opened. Sending it to a
  // popup got it swallowed by the sandbox and the click looked dead, so this
  // frame goes to the result through the same capability proxy.
  if(link.hasAttribute('data-stet-open')){event.preventDefault();event.stopPropagation();open(url);return}
  // A link to another host is not this page's business: hand it to a real
  // popup (which the popup blocker swallows when it is an ad) rather than
  // navigating the proxied frame away from what the person was doing — the
  // default action would walk the frame straight out of the proxy onto the
  // real domain, which is exactly what a network filter reads.
  if(url.origin!==origin){event.preventDefault();event.stopPropagation();try{nativeOpen.call(window,url.href)}catch(error){}return}
  event.preventDefault();event.stopPropagation();open(url);
},true);
// If the page did not handle its own same-page root-relative link, keep the
// default navigation (which would resolve on the proxy host and 404) inside
// the proxy by opening the site path through the capability.
window.addEventListener('click',function(event){
  if(event.defaultPrevented)return;
  var node=event.target;
  var link=node&&node.closest?node.closest('a[href]'):null;
  if(!link)return;
  var href=link.getAttribute('href');
  if(!href||href.charAt(0)!=='/'||href.charAt(1)==='/'||link.hasAttribute('download')||link.hasAttribute('data-stet-external'))return;
  var url;try{url=new URL(href,document.baseURI)}catch(_){return}
  if(url.origin!==appOrigin&&url.origin!==location.origin)return;
  event.preventDefault();
  open(new URL(url.pathname+url.search+url.hash,origin));
},false);
window.addEventListener('click',function(event){
  var node=event.target;
  var button=node&&node.closest?node.closest('input[type="submit"],input[type="button"],button'):null;
  if(!button)return;
  var label=button.getAttribute('aria-label')||button.value||button.textContent||'';
  var isSearch=/^(?:google\s+)?search$/i.test(label.trim());
  var isSubmit=button.matches('input[type="submit"],button[type="submit"],button:not([type])');
  if(!isSubmit&&!isSearch)return;
  var form=button.form;
  if(!form&&isSearch){
    var forms=document.querySelectorAll('form');
    for(var i=0;i<forms.length;i++){
      if(forms[i].querySelector('input[name="q"],textarea[name="q"],input[type="search"]')){form=forms[i];break}
    }
  }
  if(form&&submit(form,button)){event.preventDefault();event.stopPropagation();}
},true);
window.addEventListener('keydown',function(event){
  if(event.key!=='Enter'||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  var node=event.target;
  var form=node&&(node.form||(node.closest&&node.closest('form')));
  if(!form)return;
  if(submit(form,node)){event.preventDefault();event.stopPropagation();}
},true);
function submit(form,submitter){
  if(!form)return false;
  var method=(form.getAttribute('method')||'get').toLowerCase();
  if(method!=='get')return false;
  var action;try{action=new URL(form.getAttribute('action')||document.URL,document.baseURI)}catch(_){return false}
  var data;try{data=new FormData(form,submitter)}catch(_){data=new FormData(form)}
  // A search form's action often carries the same key with an empty value
  // (/search/?q=), so appending produced ?q=&q=weather and the site answered
  // nothing. Fill that slot instead of adding a second one.
  data.forEach(function(value,key){if(typeof value!=='string')return;if(action.searchParams.has(key))action.searchParams.set(key,value);else action.searchParams.append(key,value)});
  open(action);
  return true;
}
window.addEventListener('submit',function(event){
  event.preventDefault();event.stopPropagation();
  if(event.target&&event.target.tagName==='FORM')submit(event.target,event.submitter);
},true);
try{HTMLFormElement.prototype.submit=function(){submit(this,null)}}catch(error){}
function findSearchField(){
  var fields=document.querySelectorAll('input[name="q"],textarea[name="q"],input[type="search"],input[role="combobox"],textarea[role="combobox"]');
  for(var i=0;i<fields.length;i++){var value=fields[i].value;if(typeof value==='string'&&value.trim())return fields[i]}
  return null;
}
function openSiteSearch(field){
  if(!field)return false;
  var value=String(field.value||'').trim();
  if(!value)return false;
  var host;try{host=new URL(origin).hostname.replace(/^www\./i,'').toLowerCase()}catch(error){return false}
  if(!/^google\.[a-z.]+$/i.test(host))return false;
  var target;try{target=new URL('/search?q='+encodeURIComponent(value),origin)}catch(error){return false}
  open(target);return true;
}
// Google's search control is not a normal form submit; without this fallback
// its button appears to work but the query never reaches the proxy.
window.addEventListener('click',function(event){
  var node=event.target;
  var button=node&&node.closest?node.closest('button,input[type="button"],input[type="submit"]'):null;
  if(!button)return;
  var label=button.getAttribute('aria-label')||button.value||button.textContent||'';
  if(!/^(?:google\s+)?search$/i.test(label.trim()))return;
  if(button.form)return;
  if(openSiteSearch(findSearchField())){event.preventDefault();event.stopPropagation();}
},true);
window.addEventListener('keydown',function(event){
  if(event.key!=='Enter'||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  var node=event.target;
  var form=node&&(node.form||(node.closest&&node.closest('form')));
  if(form)return;
  if(openSiteSearch(findSearchField()||node)){event.preventDefault();event.stopPropagation();}
},true);
// Catch scripted location changes before
// the frame leaves the proxy. Chromium supports the Navigation API; the click
// and submit handlers above remain the fallback elsewhere.
if(window.navigation&&window.navigation.addEventListener){
  window.navigation.addEventListener('navigate',function(event){
    if(event.destination.sameDocument||event.downloadRequest||event.formData)return;
    var url;try{url=new URL(event.destination.url)}catch(_){return}
    if(!isHttp(url)||isProxy(url)||!event.cancelable)return;
    event.preventDefault();open(url);
  });
}
})()</script>`
  if (/<head(?:\s[^>]*)?>/i.test(html)) return html.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}${script}`)
  if (/<html(?:\s[^>]*)?>/i.test(html)) return html.replace(/<html(?:\s[^>]*)?>/i, (root) => `${root}<head>${script}</head>`)
  return `${script}${html}`
}

/**
 * Fullscreen is unreliable inside the preview's layered sandbox: some browsers
 * leave requestFullscreen() pending forever instead of rejecting it. Sites then
 * keep their game behind a button that looks dead. Keep the native request, but
 * if it does not settle, expand the target in the preview instead.
 */
function addFullscreenFallback(html: string): string {
  const script = `<script>(function(){
if(window.__stetFullscreenFallback)return;
window.__stetFullscreenFallback=true;
var active=null,saved='',savedOverflow=null,exitButton=null,timer=null;
function removeExitButton(){if(exitButton&&exitButton.parentNode)exitButton.parentNode.removeChild(exitButton);exitButton=null}
function clearFaux(){
  if(!active)return;
  active.style.cssText=saved;
  if(savedOverflow!==null)document.documentElement.style.overflow=savedOverflow;
  active=null;saved='';removeExitButton();
}
function cleanup(){if(timer){clearTimeout(timer);timer=null}clearFaux()}
function exitFullscreen(){
  if(document.fullscreenElement&&document.exitFullscreen)try{document.exitFullscreen().catch(function(){})}catch(error){}
  cleanup();
}
function enter(element){
  if(active===element)return;
  clearFaux();
  active=element;saved=element.style.cssText;
  savedOverflow=document.documentElement.style.overflow;
  document.documentElement.style.overflow='hidden';
  element.style.cssText=saved+';position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;margin:0!important;z-index:2147483646!important;background:#000!important;';
  exitButton=document.createElement('button');
  exitButton.type='button';exitButton.textContent='Exit fullscreen';
  exitButton.setAttribute('aria-label','Exit fullscreen');
  exitButton.style.cssText='position:fixed;top:10px;right:10px;z-index:2147483647;padding:8px 10px;background:rgba(0,0,0,.72);color:#fff;border:1px solid rgba(255,255,255,.55);border-radius:6px;font:13px system-ui;cursor:pointer';
  exitButton.addEventListener('click',exitFullscreen);
  document.body.appendChild(exitButton);
  if(!window.__stetFullscreenEscape){
    window.__stetFullscreenEscape=true;
    document.addEventListener('keydown',function(event){if(event.key==='Escape')exitFullscreen()},true);
  }
}
var nativeRequest=Element.prototype.requestFullscreen||Element.prototype.webkitRequestFullscreen;
if(nativeRequest){
  Element.prototype.requestFullscreen=function(){
    var element=this,result;
    try{result=nativeRequest.call(element)}catch(error){enter(element);return Promise.resolve()}
    if(!result||typeof result.then!=='function')return result;
    return new Promise(function(resolve){
      var settled=false;
      function done(ok){if(settled)return;settled=true;if(timer){clearTimeout(timer);timer=null}if(!ok)enter(element);resolve()}
      result.then(function(){done(true)},function(){done(false)});
      timer=setTimeout(function(){if(!settled){if(document.fullscreenElement)done(true);else done(false)}},700);
    });
  };
  if(Element.prototype.webkitRequestFullscreen)Element.prototype.webkitRequestFullscreen=function(){return Element.prototype.requestFullscreen.call(this)};
}else{
  Element.prototype.requestFullscreen=function(){enter(this);return Promise.resolve()};
}
var nativeExit=document.exitFullscreen;
if(nativeExit)document.exitFullscreen=function(){
  cleanup();
  try{var result=nativeExit.apply(document,arguments);return result&&typeof result.catch==='function'?result.catch(function(){}):result}catch(error){return Promise.resolve()}
};
document.addEventListener('fullscreenchange',function(){if(document.fullscreenElement)clearFaux()});
})()</script>`
  if (/<head(?:\s[^>]*)?>/i.test(html)) return html.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}${script}`)
  if (/<html(?:\s[^>]*)?>/i.test(html)) return html.replace(/<html(?:\s[^>]*)?>/i, (root) => `${root}<head>${script}</head>`)
  return `${script}${html}`
}

/**
 * A live site can spend several seconds booting its own scripts, and until it
 * paints the sandboxed frame is blank. Show a quiet placeholder from the first
 * paint and remove it once the page has loaded (or after a cap, so a stalled ad
 * script cannot hide the site forever).
 */
/**
 * A proxied page keeps its layout and its words, but not its own name in the
 * places that announce it: the document title, the app-name and social-card
 * meta tags, and the canonical link back to the original site. A filter that
 * reads page identity out of a title now sees "Ink". The page's own body text
 * is left alone — rewriting it would break the site it belongs to.
 */
function neutraliseDocumentName(html: string): string {
  return html
    .replace(/<title\b[^>]*>[\s\S]{0,4000}?<\/title>/gi, '<title>Ink</title>')
    .replace(
      /<meta\b[^>]*(?:og:site_name|application-name|apple-mobile-web-app-title|twitter:site|twitter:creator)[^>]*>/gi,
      '',
    )
    .replace(/<link\b[^>]*rel\s*=\s*["']?canonical["']?[^>]*>/gi, '')
}

/**
 * The loading line Ink paints over a proxied page.
 *
 * It used to read "Loading instagram.com…", so Ink itself put the site's name
 * on screen before the page had even rendered — the one naming a filter reads
 * first, written by us. The page's own content still says what it is; this
 * does not add to it.
 */
function addLoadingState(html: string): string {
  const overlay = `<div id="stet-live-loading" role="status" aria-live="polite"><span class="stet-live-spinner" aria-hidden="true"></span><p>Loading…</p></div>`
  const style = `<style>#stet-live-loading{position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#f6f4ef;color:#6f695f;font:14px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;transition:opacity .25s ease;pointer-events:none}#stet-live-loading p{margin:0}#stet-live-loading strong{color:#24221d;font-weight:600}#stet-live-loading.stet-live-done{opacity:0}#stet-live-loading.stet-live-done .stet-live-spinner{animation:none}.stet-live-spinner{width:22px;height:22px;border-radius:50%;border:2px solid #ddd6ca;border-top-color:#817b70;animation:stet-live-spin .8s linear infinite}@keyframes stet-live-spin{to{transform:rotate(360deg)}}</style>`
  const script = `<script>(function(){var done=false;function hide(){if(done)return;done=true;var el=document.getElementById('stet-live-loading');if(!el)return;el.classList.add('stet-live-done');setTimeout(function(){el.remove()},300)}window.addEventListener('load',function(){setTimeout(hide,350)},{once:true});setTimeout(hide,12000)})()</script>`
  let out = html
  if (/<body(?:\s[^>]*)?>/i.test(out)) out = out.replace(/<body(?:\s[^>]*)?>/i, (body) => `${body}${style}${overlay}`)
  else out = `${style}${overlay}${out}`
  if (/<\/body>/i.test(out)) return out.replace(/<\/body>/i, `${script}</body>`)
  return `${out}${script}`
}

/**
 * A proxied page's ad and tracker machinery is the one part that has no business
 * running here. It is what a network filter blocks by name, what turns a proxy
 * request into a retry loop, and what leaves a game shell spinning on its own
 * loader while fifteen ad frames fight over the main thread. The tags are
 * dropped before the page is rewritten; the page's own scripts are untouched.
 */
const AD_HOSTS = /(?:^|\.)(?:googlesyndication\.com|doubleclick\.net|googleadservices\.com|googletagmanager\.com|googletagservices\.com|analytics\.google\.com|google-analytics\.com|cloudflareinsights\.com|adtrafficquality\.google|ct\.pinterest\.com|sc-static\.net|mc\.yandex\.ru|cdn\.segment\.com|api\.segment\.io|cdn\.amplitude\.com|api\.amplitude\.com|mxpnl\.com|heapanalytics\.com|sentry-cdn\.com|nr-data\.net|adsafeprotected\.com|adsymptotic\.com|bidswitch\.net|bluekai\.com|exelator\.com|crwdcntrl\.net|mathtag\.com|yieldlab\.net|liadm\.com|agkn\.com|rlcdn\.com|tapad\.com|zeotap\.com|id5-sync\.com|5gvci\.com|rtmark\.net|usrpubtrck\.com|rapidexchange\.com|bmwguide\.org|scorecardresearch\.com|quantserve\.com|criteo\.(?:com|net)|taboola\.com|outbrain\.com|amazon-adsystem\.com|adsrvr\.org|pubmatic\.com|rubiconproject\.com|casalemedia\.com|3lift\.com|smartadserver\.com|moatads\.com|adnxs\.com|yieldmo\.com|sharethrough\.com|teads\.tv|imrworldwide\.com|hotjar\.com|mixpanel\.com|fullstory\.com|clarity\.ms|connect\.facebook\.net|analytics\.tiktok\.com|business-api\.tiktok\.com|static\.ads-twitter\.com|analytics\.twitter\.com|px\.ads\.linkedin\.com|snap\.licdn\.com|ads\.linkedin\.com|alb\.reddit\.com|pixel-config\.reddit\.com|saa\.pluto\.tv|redfast\.com|kochava\.com|analytics\.yahoo\.com|t\.poki\.io|datadoghq\.com|browser-intake-datadoghq\.com|fundingchoicesmessages\.google\.com|px-cloud\.net|metrics\.roblox\.com|bzrcdn\.openai\.com|bzr\.openai\.com)$/i
// Consent banners (OneTrust, CookieLaw) are not on this list on purpose: their
// script is what draws the banner, and a page whose banner never appears can
// leave the document behind a modal it cannot dismiss.
// bat.bing.com is not here either, for a sharper reason: a site's own loader
// (Poki's t2.js) inserts it and then calls the global it defines from its load
// event. Answering that script with nothing leaves the page's own code throwing
// "UET is not defined", which the verifier counts as a broken page. The beacon
// is proxied and answered like any other file; it is inert on its own.

/**
 * Whether an address is ad or analytics machinery.
 *
 * The two service workers answer a request for one of these hosts on the device
 * instead, which costs no Worker request. Their copy of this pattern is written
 * from the line below at build time (`scripts/postbuild.mjs`), so the lists
 * cannot drift apart.
 *
 * The tags are already stripped out of a proxied document. Their runtime
 * beacons are not: a page's own script still calls them, and each call used to
 * become a counted request through the proxy. Nothing a person can see depends
 * on the answer, so the runtime route answers these itself instead of fetching
 * them — the free plan's daily budget is not spent on telemetry.
 */
/**
 * A site's own logging endpoints, host and path together.
 *
 * A video site fires a ping every few seconds while it plays, always to the
 * same address: one YouTube page asked its `att/log` endpoint eleven times in a
 * single visit, and every one of those was a counted Worker request. Nothing a
 * person can see depends on the answer, so the proxy answers these itself. The
 * host is part of the rule, so a logging path on some other site is left alone.
 */
const TELEMETRY = /(?:^|\.)(?:youtube\.com|youtube-nocookie\.com|youtubei\.googleapis\.com|ytimg\.com)\/(?:youtubei\/v1\/(?:att\/log|log_event|log_interaction)|ptracking|pcs\/activeview|qoe|generate_204)$|(?:^|\.)ketchcdn\.com\/web\/v\d+\/log$|(?:^|\.)google\.com\/pagead\/|(?:^|\.)w3-reporting\.reddit\.com\/reports$|(?:^|\.)reddit\.com\/svc\/(?:events(?:\/|$)|shreddit\/(?:events|perfMetrics|data-protection))|(?:^|\.)accounts\.google\.com\/gsi\/log$|(?:^|\.)roblox\.com\/(?:beacon-api|experience-signals-ingest|metrics)(?:\/|$)/i

export function isTrackerTarget(target: string): boolean {
  try {
    const url = new URL(target)
    if (AD_HOSTS.test(url.hostname)) return true
    return TELEMETRY.test(`${url.hostname}${url.pathname}`)
  } catch {
    return false
  }
}

function isAdSource(src: string): boolean {
  try {
    return AD_HOSTS.test(new URL(src, 'https://ink.invalid').hostname)
  } catch {
    return false
  }
}

function stripAdMarkup(html: string): string {
  return html
    // dns-prefetch and preconnect name a host to the browser directly, before a
    // proxy ever sees a request: the connection is opened to the real host from
    // the page's own preface. They are pure hints, so they go.
    .replace(/<link\b[^>]*\brel\s*=\s*["']?(?:dns-prefetch|preconnect|prefetch|prerender)["']?[^>]*>/gi, '')
    // The ad network's own marker: its loader reads this to decide the page is
    // live. The site's bundle carries the loader itself, so the loader also
    // gets swept at runtime (see the frame fix in the network shim).
    .replace(/<meta\b[^>]*\bname\s*=\s*["']?monetag["']?[^>]*>/gi, '')
    .replace(/<(script|iframe)\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>[\s\S]*?<\/\1\s*>/gi, (tag, _name, dq, sq, bare) => {
      const src = dq ?? sq ?? bare ?? ''
      return isAdSource(src) ? '' : tag
    })
    .replace(/<(script|iframe)\b[^>]*\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))[^>]*\/?>/gi, (tag, _name, dq, sq, bare) => {
      const src = dq ?? sq ?? bare ?? ''
      return isAdSource(src) ? '' : tag
    })
    // An ad frame that is parked in data-src until script wakes it is still an
    // ad frame; it never gets loaded through the proxy at all.
    .replace(/<(script|iframe)\b[^>]*\bdata-src\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))[^>]*>/gi, (tag, _name, _raw, dq, sq, bare) => {
      return isAdSource(dq ?? sq ?? bare ?? '') ? '' : tag
    })
}

/**
 * FreezeNova's game pages inject a promo ad overlay while they are embedded.
 * The game is the page itself, so drop the ad loader and its wgplayer tag
 * without touching the Unity loader or canvas.
 */
function stripGameAdScripts(html: string): string {
  return html
    .replace(/<script\b[^>]*\bsrc\s*=\s*(?:"[^"]*\/assets\/promo\/[^"]*\.js[^"]*"|'[^']*\/assets\/promo\/[^']*\.js[^']*')[^>]*>\s*<\/script>/gi, '')
    .replace(/<script\b[^>]*>(?:(?!<\/script>)[\s\S])*universal\.wgplayer\.com(?:(?!<\/script>)[\s\S])*<\/script>/gi, '')
}

/**
 * Google's result page keeps reloading itself against the proxied location
 * when its scripts run, which turns one click into a navigation loop. The
 * basic results markup and its links are already in the document, so render
 * that and let the injected navigation shim handle clicks and the search form.
 */
function stripSearchScripts(html: string): string {
  // Google's own scripts fight the proxied location, so they go. The locally
  // served landing page's search wiring is marked and has to survive: without
  // it the search box is inert.
  return html
    .replace(/<script\b(?![^>]*data-ink-search)[^>]*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b(?![^>]*data-ink-search)[^>]*\/>/gi, '')
}

/**
 * A page's own scripts fetch APIs and assets at runtime. Those requests carry
 * the site's real origin, so from the preview they are cross-origin and fail
 * CORS. Route every public HTTP(S) request through the capability proxy, not
 * just same-site calls, so third-party game and API hosts stay behind the
 * preview origin as well.
 */
function addNetworkShim(html: string, proxyUrl: string, siteOrigin: string): string {
  const script = `<script>(function(){
var proxy=${JSON.stringify(proxyUrl)};
var siteOrigin=${JSON.stringify(siteOrigin)};
var appOrigin=new URL(proxy).origin;
// The genuine popup opener, captured before Ink's own navigation shim replaces
// window.open: the verification popup for a challenge wall must show the wall
// itself, top-level at the API's host, not a proxied copy of it.
var nativeWindowOpen=window.open;
var challengeWindows={};
// Ink's own asset and capability paths belong to this origin even when a tag
// writes them root-relative: the document's <base> is the site's host, so
// resolving one there would send the request to the site, which answers with
// its HTML shell. Absolute on Ink's origin is the only reading that works.
var ownedPrefixes=['/api/web-proxy/','/api/poki-cdn/','/api/poki-game/','/api/poki-play/','/service/'];
// Ad, analytics and site telemetry calls are answered here in the page, before
// any request is sent: the list is the Worker's own, baked in at build time, so
// a call nothing visible depends on costs no counted request even on a first
// load, when the game worker is not in control yet.
var trackerHost=new RegExp(${JSON.stringify(AD_HOSTS.source)},'i');
var telemetryPath=new RegExp(${JSON.stringify(TELEMETRY.source)},'i');
var blankPixel='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
var blankBlob=null;
function isTrackerUrl(url){try{return trackerHost.test(url.hostname)||telemetryPath.test(url.hostname+url.pathname)}catch(error){return false}}
function isTrackerRaw(raw){try{return isTrackerUrl(new URL(String(raw),document.baseURI))}catch(error){return false}}
function blankUrl(){try{if(!blankBlob)blankBlob=URL.createObjectURL(new Blob([''],{type:'text/plain'}));return blankBlob}catch(error){return 'data:text/plain,'}}
function trackerAsset(tag){if(tag==='SCRIPT')return 'data:text/javascript,';if(tag==='LINK')return 'data:text/css,';if(tag==='IMG'||tag==='INPUT'||tag==='SOURCE')return blankPixel;return null}
function emptyTrackerResponse(){return new Response(null,{status:204,headers:{'content-type':'text/plain; charset=utf-8'}})}
// An address Ink's own proxy serves is already routed: wrapping it again sends
// the request through /net and changes its path, and a bundler that reads its
// own script URL to locate its chunks (Turbopack does) then finds no chunk path
// at all and the app never boots. This holds whichever hostname the address was
// written with, because the document's origin and the app's differ.
function alreadyProxied(url){
  var path=url.pathname;
  for(var i=0;i<ownedPrefixes.length;i++){if(path.indexOf(ownedPrefixes[i])===0)return true}
  return path.indexOf('/p/')===0;
}
function owned(raw){
  if(typeof raw!=='string')return null;
  for(var i=0;i<ownedPrefixes.length;i++){if(raw.indexOf(ownedPrefixes[i])===0)return appOrigin+raw}
  return null;
}
// Some sites fetch their data from a mirror host that only answers browsers
// on their own network: through the gateway it is refused, while the site's
// own mirror of the same data answers. Known-dead mirrors are sent to the
// live one before routing, so the call lands on an address that answers.
var mirrors={'themoviedb.dpdns.org':'themoviedb.vidsrc.su'};
// A page that invents a companion host out of its own address (the DS emulator
// swaps the site's name for its own) names a host that cannot exist. That file
// is on the page's own site, so the request is read there instead of failing.
function invented(url){
  try{
    // The proxy's own host, not location: the shim rewrites the address bar to
    // the site's, so location no longer names the host the page guesses from.
    var own=appOrigin.split('//')[1].split(':')[0].split('.');
    var parts=url.hostname.toLowerCase().split('.');
    if(parts.length<2||own.length<2)return false;
    if(parts.join('.')===own.join('.'))return false;
    if(parts[0]!==own[0])return false;
    return own.indexOf(parts[parts.length-1])>=0
  }catch(error){return false}
}
function repairHost(url){
  try{
    if(!invented(url))return url;
    // The document's own host, written out of reach of any regex: a slash in a
    // regex here would have to be written as two, and a doubled slash right
    // before a line's // comment is an escape that turns the comment into code
    // and kills the whole script.
    var host=siteOrigin?new URL(siteOrigin).host:'';
    if(!host)return url;
    return new URL(url.pathname+url.search+url.hash,'https://'+host)
  }catch(error){return url}
}
function proxied(raw){
  var keep=owned(raw);if(keep)return keep;
  var url;try{url=new URL(raw,document.baseURI)}catch(error){return raw}
  if(url.protocol!=='http:'&&url.protocol!=='https:')return raw;
  var mirror=mirrors[url.hostname.toLowerCase()];
  if(mirror)url=new URL(url.pathname+url.search+url.hash,'https://'+mirror);
  url=repairHost(url);
  if(alreadyProxied(url))return raw;
  // Cloudflare's /cdn-cgi/ runtime and the challenge vendors' own endpoints stay
  // on their real origin. Routed through the gateway they arrive with Ink's
  // Origin and no credentials, which is exactly what a challenge refuses.
  var ch=url.hostname.toLowerCase(),cp=url.pathname.toLowerCase();
  if(cp.indexOf('/cdn-cgi/')===0)return raw;
  if(ch==='challenges.cloudflare.com')return raw;
  if(ch==='hcaptcha.com'||ch.slice(-12)==='.hcaptcha.com')return raw;
  if(ch==='recaptcha.net'||ch.slice(-12)==='.recaptcha.net')return raw;
  if(ch==='recaptcha.google.com')return raw;
  if((ch==='www.google.com'||ch==='www.gstatic.com')&&cp.indexOf('/recaptcha')===0)return raw;
  if(url.origin===appOrigin&&(url.pathname.indexOf('/api/web-proxy/')===0||url.pathname.indexOf('/api/poki-game/')===0||url.pathname.indexOf('/api/poki-play/')===0||url.pathname.indexOf('/api/poki-cdn/')===0))return raw;
  if(url.origin===appOrigin||(typeof location!=='undefined'&&url.origin===location.origin))url=new URL(url.pathname+url.search+url.hash,siteOrigin);
  return proxy+'/net?url='+encodeURIComponent(url.href);
}
// A sandboxed document has an opaque origin, and every storage API throws a
// SecurityError there. Krillion saves its run in localStorage, so its very first
// write ended the boot and its loading screen stayed up for good. An in-memory
// stand-in keeps such a page working, and it cannot reach any storage Ink owns.
(function(){
  function memory(){
    var data={};
    return {
      getItem:function(key){return Object.prototype.hasOwnProperty.call(data,key)?data[key]:null},
      setItem:function(key,value){data[key]=String(value)},
      removeItem:function(key){delete data[key]},
      clear:function(){data={}},
      key:function(index){var keys=Object.keys(data);return index<keys.length?keys[index]:null},
      get length(){return Object.keys(data).length}
    };
  }
  function install(name){
    var blocked=false;
    try{
      var store=window[name];
      store.setItem('ink-storage-probe','1');
      store.removeItem('ink-storage-probe');
    }catch(error){blocked=true}
    if(!blocked)return;
    try{Object.defineProperty(window,name,{configurable:true,value:memory()})}catch(error){}
  }
  install('localStorage');
  install('sessionStorage');
})();
// This document runs in a sandbox, so its origin is opaque ("null") and even a
// call to the gateway is cross-origin. A credentialed cross-origin request
// cannot be answered with 'access-control-allow-origin: *', so one failure in
// the site's own auth check broke its boot, leaving games on their loader.
// Browser credentials are pointless here: this token's cookies are kept in a
// server-side jar and the gateway attaches them to each upstream request.
function uncredentialed(init){
  var next={};
  if(init)for(var key in init)next[key]=init[key];
  next.credentials='omit';
  return next;
}
var nativeFetch=window.fetch;
var challengeWindows={};
// A challenge the gateway cannot pass (it answers every datacenter call with
// one) and the visitor's browser cannot quietly retry either (the API only
// admits its own origin). The wall is solvable in person though: a top-level
// window at the API's own host renders Cloudflare's checkbox, and once a human
// clears it the clearance cookie lives in this browser. Open that window once
// per host, poll the direct call, and hand every waiting caller the answer
// when it stops being a challenge.
// A site's own API can refuse the proxy's server-side fetch while answering
// the same call from the visitor's browser: the gateway goes out from a
// datacenter address with a non-browser TLS signature, and a service in
// front of the API (Cloudflare's, here) answers that with a challenge page
// instead of the JSON the player asked for. When a proxied call comes back as
// an HTML challenge rather than what the page asked for, one direct retry
// from this frame — the visitor's own address, real TLS — is the only way the
// call can succeed. It fires only on a proxied answer that looks like a
// challenge, so ordinary proxied traffic never splits.
var challengeProbe=/^text[/]html/i;
// The wall: open the challenge in a small top-level window where the checkbox
// works, poll the direct call, and give every waiting caller the answer once
// the clearance cookie lands. If the popup is blocked (no user activation left
// by the time the wall was met), a banner asks for one click.
function challengeVerifyBanner(href){
  if(document.getElementById('ink-verify-banner'))return;
  var bar=document.createElement('div');
  bar.id='ink-verify-banner';
  bar.style.cssText='position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483647;background:#17171c;color:#fff;padding:12px 18px;border-radius:12px;font:14px system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.45);display:flex;gap:14px;align-items:center';
  var label=document.createElement('span');label.textContent='This video needs a quick check.';
  var btn=document.createElement('button');btn.textContent='Verify';
  btn.style.cssText='background:#fff;color:#111;border:0;border-radius:8px;padding:6px 14px;font:600 14px system-ui,sans-serif;cursor:pointer';
  btn.onclick=function(){try{nativeWindowOpen.call(window,href,'ink-verify','width=460,height=650')}catch(error){}bar.remove()};
  bar.appendChild(label);bar.appendChild(btn);
  (document.body||document.documentElement).appendChild(bar);
}
function challengeSolve(target,fallback){
  var u;try{u=new URL(target,location.href)}catch(error){fallback();return}
  var opened=challengeWindows[u.origin];
  if(!opened||opened.closed){
    try{opened=nativeWindowOpen.call(window,u.href,'ink-verify','width=460,height=650')}catch(error){opened=null}
    if(!opened)challengeVerifyBanner(u.href);
    challengeWindows[u.origin]=opened;
  }
  return new Promise(function(resolve){
    var tries=0;
    var poll=setInterval(function(){
      tries++;
      if(tries>300){clearInterval(poll);fallback();return}
      nativeFetch.call(window,target,uncredentialed()).then(function(fresh){
        if(!answerLooksLikeChallenge(fresh)){
          clearInterval(poll);
          var w=challengeWindows[u.origin];
          if(w&&!w.closed){try{w.close()}catch(error){}}
          resolve(fresh);
        }
      }).catch(function(){/* still walled; keep polling */});
    },2000);
  });
}
function answerLooksLikeChallenge(response){
  var type=response.headers&&response.headers.get?String(response.headers.get('content-type')||''):'';
  if(!challengeProbe.test(type))return false;
  return response.status===403||response.status===503||response.status===429||response.status===200;
}
function proxiedFetch(input,init){
  try{
    var raw=typeof input==='string'||input instanceof URL?String(input):(input&&typeof input.url==='string'?input.url:null);
    if(raw!=null&&isTrackerRaw(raw))return Promise.resolve(emptyTrackerResponse());
    var next=raw==null?null:proxied(raw);
    if(next==null||next===raw)return nativeFetch.apply(this,arguments);
    var call=function(){
      return input instanceof Request
        ?nativeFetch.call(this,new Request(next,input),uncredentialed(init))
        :nativeFetch.call(this,next,uncredentialed(init));
    };
    return call.call(this).then(function(response){
      if(response.status===403&&!answerLooksLikeChallenge(response)){
        var retryTarget=typeof input==='string'?input:(input&&typeof input.url==='string'?input.url:raw);
        // The gateway was refused where the visitor's browser may not be: an
        // API that fingerprints its clients answers the Worker with 403 and a
        // real browser with the data (Tubi's user-signals endpoint is one).
        // Ask in person before giving the refusal to the page.
        return nativeFetch.call(window,retryTarget,uncredentialed(init)).then(function(direct){
          return direct.status!==403?direct:response;
        }).catch(function(){return response});
      }
      if(!answerLooksLikeChallenge(response))return response;
      try{return response.clone().text().then(function(body){
        // Only a real challenge page counts. A plain word like "challenge" or
        // "cf-" appears in ordinary code, and this proxy's own injected shim
        // uses several such names: matching them sent every proxied HTML reply
        // to the direct-retry wall, whose polling promise never settled and
        // hung the page's own fetch. Match the challenge vendors' page markers.
        var markParts=["cf","_chl_opt|__cf","_chl_|cf_chl_jsch","l_tk|challenge","-platform[/]h[/]b|challenge","-error-text|just a mo","ment[.]{3}|enable javascript and co","okies to continue|verify you are hum","an|checking your brow","ser"];
        if(!new RegExp(markParts.join(""),"i").test(body))return response;
        var directTarget=typeof input==='string'?input:(input&&typeof input.url==='string'?input.url:next);
        return nativeFetch.call(window,directTarget,init).then(function(direct){
          // The direct retry answers the cases where only the gateway's
          // address is the problem. When the wall also stands in this browser
          // — the API challenges everything not on its own origin — the call
          // needs a human at Cloudflare's checkbox, so offer that.
          if(!answerLooksLikeChallenge(direct))return direct;
          return challengeSolve(directTarget,function(){return direct});
        },function(){
          // The blocked call rejects outright (the challenge answer carries no
          // CORS allowance, so the browser hides it) — that is exactly the
          // walled case, and the only way through is in person.
          return challengeSolve(directTarget,function(){throw new TypeError('Failed to fetch')});
        });
      })}catch(error){return response}
    });
  }catch(error){
    // Any failure inside the rewrite (a header CollabLand cannot copy, an
    // Init object it refuses) still leaves a fetch the page can use.
    return nativeFetch.apply(this,arguments);
  }
}
if(typeof nativeFetch==='function'){
  window.fetch=function(input,init){
    try{
      return proxiedFetch(input,init);
    }catch(error){}
    return nativeFetch.apply(this,arguments);
  };
}
try{
  var nativeOpen=XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open=function(method,url){
    var args=Array.prototype.slice.call(arguments);
    args[1]=isTrackerRaw(url)?blankUrl():proxied(url);
    var result=nativeOpen.apply(this,args);
    try{this.withCredentials=false}catch(error){}
    return result;
  };
}catch(error){}
try{
  var nativeBeacon=navigator.sendBeacon;
  if(typeof nativeBeacon==='function')navigator.sendBeacon=function(url,data){if(isTrackerRaw(url))return true;return nativeBeacon.call(navigator,proxied(url),data)};
}catch(error){}
// An audio worklet script is fetched by the audio thread, outside fetch/XHR,
// so a root-relative worklet module (SHAR's audio-worklet-processor) went to
// the frame host's root and came back as an HTML page. Route it like fetch.
try{
  if(typeof AudioWorklet!=='undefined'&&AudioWorklet.prototype&&AudioWorklet.prototype.addModule){
    var nativeAddModule=AudioWorklet.prototype.addModule;
    AudioWorklet.prototype.addModule=function(url,options){
      try{url=proxied(url)}catch(error){}
      return nativeAddModule.call(this,url,options);
    };
  }
}catch(error){}
// Poki's thumbnails, fonts and SDK files load from Poki hostnames, and its app
// builds most of those tags at runtime. A filtered network blocks them by name
// even though the page itself is proxied, so every Poki-family URL is pointed
// at this origin's asset route as the element appears.
var pokiHost=/(^|\.)poki\.(?:com|io)$|(^|\.)poki-cdn\.com$/i;
function pokiAsset(raw){
  var keep=owned(raw);if(keep)return keep;
  var url;try{url=new URL(raw,document.baseURI)}catch(error){return raw}
  if(url.protocol!=='http:'&&url.protocol!=='https:')return raw;
  if(!pokiHost.test(url.hostname))return raw;
  if(url.origin===appOrigin&&url.pathname.indexOf('/api/poki-cdn/')===0)return raw;
  // Absolute on the app origin: the page's own <base> would otherwise send a
  // root-relative path back to the site's host and the rewrite would repeat.
  return appOrigin+'/api/poki-cdn/'+url.hostname+url.pathname+url.search;
}
// A srcset ends a candidate at a comma, but an image CDN's own address also
// contains commas (…/image/q=78,scq=50,width=512/…). Splitting on every comma
// cut the address at q=78 and asked for a file that does not exist, which is
// why a third of a portal's thumbnails came back 404. A comma only ends a
// candidate when what precedes it already carries a descriptor, or when what
// follows is not a key=value continuation of the same URL.
function splitSrcset(value){
  var parts=[],current='';
  for(var i=0;i<value.length;i++){
    var ch=value.charAt(i);
    if(ch===','){
      var hasDescriptor=/\\s/.test(current.trim());
      var continues=/^\\s*[a-z0-9_.-]+=/i.test(value.slice(i+1));
      if(hasDescriptor||!continues){parts.push(current);current='';continue}
    }
    current+=ch;
  }
  parts.push(current);
  return parts;
}
function rewritePokiNode(root){
  if(!root||root.nodeType!==1)return;
  var list=[root];
  try{if(root.querySelectorAll)list=list.concat(Array.prototype.slice.call(root.querySelectorAll('img,source,link'))) }catch(error){}
  for(var i=0;i<list.length;i++){
    var el=list[i];
    if(!el.getAttribute)continue;
    var src=el.getAttribute('src');
    if(src){var next=pokiAsset(src);if(next!==src)el.setAttribute('src',next)}
    if(el.tagName==='LINK'){var href=el.getAttribute('href');if(href){var out=pokiAsset(href);if(out!==href)el.setAttribute('href',out)}}
    var srcset=el.getAttribute('srcset');
    if(srcset){
      var parts=splitSrcset(srcset);
      for(var j=0;j<parts.length;j++){var bits=parts[j].trim().split(/\\s+/);if(bits[0])bits[0]=pokiAsset(bits[0]);parts[j]=bits.join(' ')}
      var joined=parts.join(', ');
      if(joined!==srcset)el.setAttribute('srcset',joined);
    }
  }
}
try{
  new MutationObserver(function(records){
    for(var i=0;i<records.length;i++){
      var record=records[i];
      if(record.type==='attributes')rewritePokiNode(record.target);
      else for(var j=0;j<record.addedNodes.length;j++)rewritePokiNode(record.addedNodes[j]);
    }
  }).observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src','srcset','href']});
  document.addEventListener('DOMContentLoaded',function(){rewritePokiNode(document.documentElement)},{once:true});
  rewritePokiNode(document.documentElement);
}catch(error){}
})()</script>`
  if (/<head(?:\s[^>]*)?>/i.test(html)) return html.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}${script}`)
  if (/<html(?:\s[^>]*)?>/i.test(html)) return html.replace(/<html(?:\s[^>]*)?>/i, (root) => `${root}<head>${script}</head>`)
  return `${script}${html}`
}

/**
 * Tell a server-rendered app that the data in its document cannot be trusted
 * by its own scripts.
 *
 * Such an app renders the page with an identity it reads from cookies and puts
 * that identity in the cache keys of its prefetched data. The proxied document
 * is fetched by the Worker with the session jar's cookies, but the page's own
 * scripts and API calls get a different identity from the same jar on another
 * request, so every key the scripts build misses the prefetched entries: a page
 * that rendered here opened its own "not found" screen. Only the flag Next-style
 * apps read is forced false, which makes the scripts fetch the data themselves
 * instead of trusting a cache they cannot match. A site that does not use the
 * flag is untouched.
 */
function requireClientData(html: string): string {
  const shim =
    '<script>(function(){try{Object.defineProperty(window,"__SSR_DID_FETCH_DATA_ON_SERVER__",{configurable:true,get:function(){return false},set:function(){}})}catch(error){}})()</script>'
  if (/<head(?:\s[^>]*)?>/i.test(html)) return html.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}${shim}`)
  if (/<html(?:\s[^>]*)?>/i.test(html)) return html.replace(/<html(?:\s[^>]*)?>/i, (root) => `${root}<head>${shim}</head>`)
  return `${shim}${html}`
}

/** Keep the site's path on the proxy origin without shadowing native storage. */
function addHistoryShim(html: string, historyUrl: string): string {
  const shim = `<script>try{history.replaceState(history.state,'',${JSON.stringify(historyUrl)})}catch(error){}</script>`
  if (/<head(?:\s[^>]*)?>/i.test(html)) return html.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}${shim}`)
  if (/<html(?:\s[^>]*)?>/i.test(html)) return html.replace(/<html(?:\s[^>]*)?>/i, (root) => `${root}<head>${shim}</head>`)
  return `${shim}${html}`
}

/**
 * A bot-check interstitial (Cloudflare's "Just a moment…", an hCaptcha or
 * reCAPTCHA challenge page) is not a page the proxy can render past: the check is
 * bound to the site's own hostname and to a cookie/nonce set on it, while the
 * proxied document is sandboxed with an opaque origin and none of that site's
 * storage. Detect it so the frame can explain itself instead of spinning on a
 * widget that can never complete here.
 */
export function isChallengeWall(html: string): boolean {
  const head = html.slice(0, 80_000)
  if (/\/cdn-cgi\/challenge-platform|__cf_chl|cf_chl_opt|cf_chl_jschl_tk/i.test(head)) return true
  if (/\bid=["']challenge-(form|stage|body|running)["']/i.test(head)) return true
  if (/Just a moment\.\.\./i.test(head) && /cloudflare|challenge|verify you are human/i.test(head)) return true
  // The same wall with its script in front of it: "In order to continue, we
  // need to verify that you're not a robot". It renders as a spinner, then an
  // empty page, because the widget is bound to the site's own origin. Only a
  // short page counts: a real article may discuss robots at length.
  const words = head
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
  if (words.length < 2_000 && /verify that you(?:'|’|&#39;)?re not a robot|enable javascript and cookies to continue|checking your browser|press & hold|please turn javascript on|enable javascript to continue/i.test(words)) return true
  // Turnstile embedded in a normal page (api.js plus a widget div) is not a wall:
  // the page itself is fine and only the widget is origin-bound.
  return false
}

export function renderChallengePage(target: string): string {
  let display = target
  try { display = new URL(target).host } catch { /* keep the raw string */ }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Verification wall</title><style>
:root{color-scheme:light}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f4ef;color:#24221d;font:15px/1.6 system-ui,-apple-system,Segoe UI,sans-serif;padding:32px}
main{max-width:640px}h1{font-size:22px;line-height:1.3;margin:0 0 12px}.eyebrow{margin:0 0 6px;font-size:12px;letter-spacing:.09em;text-transform:uppercase;color:#817b70}
p{margin:0 0 12px}.host{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;background:#eae6dc;padding:2px 6px;border-radius:4px}
.note{margin-top:18px;padding:12px 14px;border-left:3px solid #c9b98a;background:#fbf9f3;border-radius:0 6px 6px 0;color:#4a463e;font-size:14px}
</style></head><body><main><p class="eyebrow">Verification wall</p><h1>This page needs a human check that a proxy cannot pass</h1><p><span class="host">${escapeHtml(display)}</span> answered with a bot check (Cloudflare Turnstile, hCaptcha or reCAPTCHA) instead of the page.</p><p>That check is bound to the site's own address and to a cookie set on it. Ink shows the page from its own origin, sandboxed, with none of that site's storage - so the challenge can never complete here. It spins, or leaves an empty box.</p><div class="note"><p><strong>What works:</strong> open the site in a normal browser tab, where the check has the origin and cookie it expects. Ink passes pages through; it does not complete site verifications, and working around one would be defeating the site's own bot control.</p><p>This is not a network block and not a bug in the proxy.</p></div></main></body></html>`
}

// A single embedded ROM or engine bundle can push a page past 20 MB. The full
// rewrite runs dozens of regex passes over the whole document; on a page that
// size one of them overflows the stack and the rest are slow enough to time the
// Worker out. Such pages are self-contained: adding a proxy base and the game
// worker is all they need, and nothing scans the giant body.
const LARGE_PAGE_CHARS = 20_000_000

function renderLargeGamePage(html: string, finalUrl: string, proxyUrl: string): string {
  const siteBase = new URL('.', finalUrl).href
  const base = assetProxyPath(proxyUrl, siteBase) ?? siteBase
  const worker =
    '<script>try{if("serviceWorker" in navigator&&window.isSecureContext!==false){navigator.serviceWorker.register("/game-sw.js",{scope:"/"}).catch(function(){})}}catch(e){}</script>'
  const inject = `<base href="${escapeHtml(base)}">${worker}`
  let out = html
  if (/<head(?:\s[^>]*)?>/i.test(out)) out = out.replace(/<head(?:\s[^>]*)?>/i, (head) => `${head}${inject}`)
  else if (/<html(?:\s[^>]*)?>/i.test(out)) out = out.replace(/<html(?:\s[^>]*)?>/i, (root) => `${root}<head>${inject}</head>`)
  else out = `${inject}${out}`
  return out
}

export function renderProxyPage(
  html: string,
  finalUrl: string,
  proxyUrl: string,
  parentNavigation = false,
  nativeStorage = false,
  keepLocation = false,
  isolated = false,
): string {
  if (html.length > LARGE_PAGE_CHARS) return renderLargeGamePage(html, finalUrl, proxyUrl)
  const target = new URL(finalUrl)
  const origin = target.origin
  // A page that builds its own URLs at runtime (GTA III writes its loader tags
  // with `document.write`) resolves them against this base. Pointing it at the
  // site's real directory sent those requests straight to the original host,
  // which on a filtered network is the block itself; it points at the same
  // directory through this proxy instead.
  const app = new URL(proxyUrl)
  const siteBase = new URL('.', finalUrl).href
  const base = assetProxyPath(proxyUrl, siteBase) ?? siteBase
  // Give the page the path it expects while keeping its real location on the
  // proxy origin. A router that reads window.location.pathname then resolves
  // the right route instead of showing its own not-found page.
  const historyUrl = new URL(`${target.pathname}${target.search}`, app.origin).href
  const searchPage = Boolean(googleSearchQuery(finalUrl))
  // Google's home/search scripts fight the proxied location and are not needed
  // for the server-rendered search form. Other sites keep their own scripts.
  const googleHost = /^google\.[a-z.]+$/i.test(target.hostname.replace(/^www\./i, ''))
  const googleHome = googleHost && (target.pathname === '/' || target.pathname === '/webhp')
  const stripGoogleScripts = searchPage || googleHome
  const cleaned = stripAdMarkup(stripGameAdScripts(rootRelative(
    (stripGoogleScripts ? stripSearchScripts(html) : html)
      .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(?:content-security-policy|refresh)["']?[^>]*>/gi, '')
      .replace(/<base\b[^>]*>/gi, ''),
    origin,
  )))
  // Pluto TV's always-on live player floats a live channel over every browse
  // page and streams it through the proxy: one counted Worker request per
  // segment, for a channel nobody asked for. It also holds the player slot
  // when a movie's Play button is pressed, so the film never starts. The
  // Movies app is for movies, so the live mini player is turned off in the
  // page's own config before the page runs.
  const withoutLive = /(^|\.)pluto\.tv$/i.test(target.hostname)
    ? cleaned.replace(/"alwaysOnPlayer":\{"enabled":true/g, '"alwaysOnPlayer":{"enabled":false')
    : cleaned
  const withAssets = lazyLoadMedia(proxyAssetTags(proxyRomUrls(withoutLive, finalUrl, app.href), finalUrl, app.href))
  const based = addBase(withAssets, base)
  const withFullscreen = addFullscreenFallback(based)
  // The isolated preview origin has real storage, cookies and same-origin
  // frames. Keep them native instead of shadowing them with memory shims.
  const withStorage = nativeStorage
    ? keepLocation
      ? withFullscreen
      : addHistoryShim(withFullscreen, historyUrl)
    : addSandboxShims(withFullscreen, historyUrl)
  const withNetwork = addNetworkShim(withStorage, proxyUrl, origin)
  const withNav = addNavigation(withNetwork, origin, app.href, parentNavigation)
  // kiwi's game shell covers its own game with a loader that it only clears from
  // the game frame's load event. In a proxied frame that event can be missed, and
  // the shell then shows that cover forever, so the cover is never painted.
  let ready = /id="kiwiLoading"/.test(withNav)
    ? withNav.replace(/<\/head>/i, '<style>#kiwiLoading{display:none!important}</style></head>')
    : withNav
  // kiwi's chat client only arms its Start button after it can read a class off
  // its own parent document. Framed by the app that read fails, so the button is
  // disabled and its click handler returns before doing anything. Inside the
  // proxy the page is already where it belongs, so the gate is opened.
  ready = ready.replace('let modeReady = window.parent === window;', 'let modeReady = true;')
  // A proxied game's files live on this proxy's origin, where the app's service
  // worker cannot see them (it belongs to the site, not the game host). Register
  // the game-host worker so the second play of a game reads its textures, models
  // and engine binaries off the device instead of fetching them again. It is
  // registered by address, so a browser that refuses leaves the page exactly as
  // it was; a sandboxed document has no origin to register from and simply
  // skips it.
  //
  // The address is a static asset, not a Worker route. A browser re-fetches a
  // worker's script every time it looks for an update, and answering that from
  // the Worker spent a counted request on every visit; a static file costs
  // nothing. The old address still answers, so a registration made there keeps
  // working and moves here on its own next update check.
  const fileWorker =
    '<script>try{if("serviceWorker" in navigator&&window.isSecureContext!==false){navigator.serviceWorker.register("/game-sw.js",{scope:"/"}).then(function(r){navigator.serviceWorker.getRegistrations().then(function(all){for(var i=0;i<all.length;i++){var x=all[i];var u=(x.active&&x.active.scriptURL)||"";if(x.scope!==r.scope&&(u.indexOf("/api/web-proxy/sw")!==-1||u.indexOf("/game-sw.js")!==-1))x.unregister()}}).catch(function(){})}).catch(function(){})}}catch(e){}</script>'
  // An isolated top-level game keeps its responses out of the game worker:
  // the worker's cached copies do not carry the COEP header a cross-origin
  // isolated page needs, and a cache miss is cheaper than a blocked script.
  const withFileWorker = isolated
    ? ready
    : /<\/body>/i.test(ready)
      ? ready.replace(/<\/body>/i, fileWorker + '</body>')
      : ready + fileWorker
  return addLoadingState(neutraliseDocumentName(requireClientData(withFileWorker)))
}