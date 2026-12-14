/**
 * Shortcuts for the Ink Browser.
 *
 * Every tile opens inside Ink's own proxy. A tile never sends the tab to the
 * real domain, so a network filter never sees the site,
 * and it never uses the cloud browser, which belongs to the AI Agent alone
 * (see AGENTS.md).
 */
import { CLASSICS } from './games-extra'
import { SPONSORS } from './sponsors'

export type InkSite = {
  id: string
  name: string
  /** The website this tile opens, through Ink's own proxy. */
  url?: string
  /** An Ink page this tile opens instead of a website. */
  app?: string
  /** Tile colour, so a row is recognisable before the name is read. */
  color: string
  /** A bundled app icon; otherwise the site's favicon is used. */
  icon?: string
}

export const INK_SITES: InkSite[] = [
  { id: 'unblocker', name: 'Unblocker', app: '/proxy', color: '#4285F4' },
  // Films that play in the proxy. Tubi, Pluto TV and Xumo all load their
  // catalogue here, but each one's player refuses to start inside the frame
  // ("no internet connection", or it waits for a key system that never
  // arrives), so a tile on them is a tile that never shows a film. This
  // library is free, legal and serves ordinary video files, which play.
  { id: 'movies', name: 'Movies', url: 'https://publicdomainmovie.net/', color: '#FA541C', icon: '/apps/movies.png' },
  { id: 'poki', name: 'Poki', url: 'https://poki.com/', color: '#8B5CF6' },
  { id: 'florr', name: 'florr.io', url: 'https://florr.io/', color: '#2FA84F' },
  { id: 'freenova', name: 'FreeNova', url: 'https://freezenova.com/', color: '#22C55E' },
  // The stranger-chat client is served from Ink itself (`/talk/`), not proxied.
  // Its own page is a static file whose only outside call is a websocket to the
  // server that matches the strangers; proxying the page put a second layer in
  // front of that socket for no benefit, and a proxied copy needed the Worker
  // (and its daily requests) just to show a page that never changes.
  { id: 'omegle', name: 'Omegle', app: '/talk/', color: '#3B5BFE', icon: '/apps/video-chat.png' },
  { id: 'steam', name: 'Steam', url: 'https://store.steampowered.com/', color: '#1B2838' },
  { id: 'spotify', name: 'Spotify', url: 'https://open.spotify.com/', color: '#1DB954' },
  // The dive game. It opens Ink's own build from the mirrored client rather than
  // the site: the mirror holds the game's pages, chunks and art, but grading
  // happens on the site's server, so the copy that can actually be played is the
  // one Ink serves. The tile carries the name Ink gives it, not the site's.
  {
    id: 'krillion',
    name: 'Butter',
    app: '/butter',
    color: '#0EA5E9',
    icon: '/krillion/gen/optimized/v1/cards/classic.webp',
  },
  // Ink's own game, served as a static page like /talk/: no proxy, no worker,
  // no account. It is listed here so the Library can find it.
  // The Simsbury High campus, built from the real footprints.
  { id: 'shs', name: 'Simsbury High', app: '/shs/', color: '#123f2c' },
  // Two-player rooms for Ink's own games: hide and seek on the campus, a
  // bounce fight and a sumo ring. Both players need no account, only the
  // four-letter code the host reads out.
  { id: 'duel', name: 'Play a friend', app: '/duel/', color: '#7c2230' },
  { id: 'youtube', name: 'YouTube', url: 'https://www.youtube.com/', color: '#FF0000' },
  { id: 'twitch', name: 'Twitch', url: 'https://www.twitch.tv/', color: '#9146FF' },
  { id: 'reddit', name: 'Reddit', url: 'https://www.reddit.com/', color: '#FF4500' },
  { id: 'roblox', name: 'Roblox', url: 'https://www.roblox.com/', color: '#E11D48' },
  { id: 'ometv', name: 'ome.tv', url: 'https://ome.tv/', color: '#0F766E' },
]

/**
 * An opaque handle for a site's address.
 *
 * A shortcut used to carry the address itself in Ink's URL, so the browser's
 * own address bar and history read `…/proxy?url=https%3A%2F%2Fpoki.com%2F` and a
 * network filter could read the site from it. A short hash of the address is
 * enough for Ink to look the site up, and tells an observer nothing.
 */
export function siteCode(url: string): string {
  let hash = 0x811c9dc5
  for (let index = 0; index < url.length; index += 1) {
    hash ^= url.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36).padStart(7, '0')
}

/**
 * The opaque handle an app's opens are counted under.
 *
 * A game is counted by the address it plays (`gameCode`), and an app is counted
 * the same way so one table answers for both: a proxied app hashes its site, and
 * an app Ink serves itself hashes its own route. Nothing a network filter reads
 * is in the number.
 */
export function appCode(site: InkSite): string {
  return siteCode(site.url ?? `app:${site.id}`)
}

const SITE_BY_CODE: Record<string, string> = {}
for (const site of INK_SITES) {
  if (site.url) SITE_BY_CODE[siteCode(site.url)] = site.url
}

// A sponsored card opens through the proxy as well, so a filter reading Ink's
// address bar never learns who is paying for the slot.
for (const sponsor of SPONSORS) {
  if (sponsor.url) SITE_BY_CODE[siteCode(sponsor.url)] = sponsor.url
}

// The hand-listed games (GTA, Duckcraft, the FNAF run) are real websites on
// hosts a classroom filter knows by name, so a tile frames them through the
// proxy like any shortcut instead of pointing an iframe at the domain.
for (const game of CLASSICS) {
  SITE_BY_CODE[siteCode(game.url)] = game.url
}

/** The site a shortcut handle points at, if Ink knows it. */
export function siteUrlFromCode(code: string): string | undefined {
  return SITE_BY_CODE[code]
}

/**
 * Where the Apps page sends the Browser to open a proxied site.
 *
 * The handle travels in `?s=` rather than the address: a query survives a hard
 * reload (a path holding an encoded address gets a 404 from the host) and the
 * site's own domain never appears in Ink's URL or history.
 */
export function proxiedSitePath(url: string): string {
  return `/proxy?s=${siteCode(url)}`
}

/** Where a tile goes: an Ink page, or the site through Ink's own proxy. */
export function sitePath(site: InkSite): string {
  if (site.app) return site.app
  if (!site.url) return '/proxy'
  return proxiedSitePath(site.url)
}

/**
 * True when a tile opens a document the host serves itself, not a route in the
 * app.
 *
 * `/talk/` is a static file in `public/`, and the router has no route for it, so
 * a `<Link>` sent the click to the catch-all and straight back to the shelf:
 * tapping Omegle looked like nothing happened. Those tiles have to be real
 * anchors so the host is asked for the page. The trailing slash is the marker —
 * every route in `App.tsx` is slash-less.
 */
export function isStaticAppPath(path: string): boolean {
  return path.endsWith('/')
}

/**
 * The site a "show poki.com" / "open poki.com" line asks for.
 *
 * The command is answered by Ink itself instead of being sent to a model: the
 * tab opens the site through the proxy. The address travels in router state, so
 * Ink's URL, document title and history entry never name the site.
 */
export function commandTarget(text: string): string | undefined {
  const match = /^(?:show|open)\s+(?:me\s+)?(.+)$/i.exec(text.trim())
  if (!match) return undefined
  const raw = match[1].trim().replace(/[.,!?]+$/, '')
  if (!raw || /\s/.test(raw)) return undefined
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`
  try {
    const url = new URL(withScheme)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
    // A bare word ("show poki") is not an address; leave it to the model.
    if (!url.hostname.includes('.')) return undefined
    return url.href
  } catch {
    return undefined
  }
}

/**
 * The site's icon, fetched by Ink rather than by the page.
 *
 * A tile used to ask Google's favicon service for the site's own domain, which
 * put `spotify.com`, `discord.com` and the rest in requests made from the Apps
 * page itself. A network filter reads those as sites the visitor opened, so the
 * icon now comes from Ink's own origin and the browser never names the site.
 */
export function siteIconPath(url = ''): string {
  const host = iconHost(url)
  // A built icon is a static file: the CDN answers it without running the
  // Worker, so a shelf of tiles costs the free plan nothing. `scripts/build-app-icons.ts`
  // writes these; `siteIconFallback` covers a host the build did not cover.
  return host ? `/app-icons/${iconCodeFor(host)}.png` : ''
}

/**
 * The Worker route that fetches an icon on demand.
 *
 * Only worth a counted request when the build did not bake one: a newly added
 * tile, or a build that ran without a network. The page tries this once after
 * the static file fails, then falls back to the tile's monogram.
 */
export function siteIconFallback(url = ''): string {
  const host = iconHost(url)
  return host ? `/api/app-icon/${iconCodeFor(host)}` : ''
}

/** A site's own host, without `www.`, or '' when the tile has no address. */
function iconHost(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    // A tile with no website gets no icon; its monogram covers it.
    return ''
  }
}

/**
 * The opaque handle an app's icon is fetched by.
 *
 * The request used to carry the hostname (`/api/app-icon/instagram.com`), so
 * merely opening the shelf told a filter every site the person was about to
 * open — the same leak the shortcut handles exist to close. A hash of the host
 * is enough for Ink to find the icon, and it names nothing.
 */
export function iconCodeFor(host: string): string {
  return siteCode(`https://${host.toLowerCase().replace(/^www\./, '')}`)
}

const ICON_HOST_BY_CODE = new Map<string, string>()
for (const site of INK_SITES) {
  const host = iconHost(site.url ?? '')
  if (host && !ICON_HOST_BY_CODE.has(iconCodeFor(host))) ICON_HOST_BY_CODE.set(iconCodeFor(host), host)
}

/** The host an icon handle points at, or '' when the shelf does not carry it. */
export function hostForIconCode(code: string): string {
  return ICON_HOST_BY_CODE.get(code.toLowerCase()) ?? ''
}
