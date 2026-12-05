/**
 * The origin that serves proxied pages.
 *
 * A proxied page has to run on an origin of its own. On Ink's own origin the
 * proxy document is sandboxed with `Content-Security-Policy: sandbox` and no
 * `allow-same-origin`, which leaves it an opaque origin — and Chrome refuses
 * `navigator.mediaDevices.getUserMedia` there with `SecurityError: Invalid
 * security origin` before any permission prompt can appear. A camera or
 * microphone site can therefore never work in a frame served from the app
 * origin, however the frame is marked up.
 *
 * The Pages project behind the custom domain also answers on its `.pages.dev`
 * hostname: the same Worker, the same D1, a different origin. Proxied pages load
 * there instead, so they keep a real origin to ask for a camera from while
 * Ink's own origin, cookies and session stay out of their reach.
 *
 * A deployment without a second hostname (a preview `*.pages.dev` build, or the
 * project's own `pages.dev` address) keeps proxied pages on the app origin,
 * sandboxed, exactly as before.
 */
// The frame host is a first-party subdomain of Ink's own domain, not a free host.
// A network filter keeps `.pages.dev` and `*.workers.dev` in its proxy bucket, so
// a frame served from either is blocked as an embed even when the page around it
// loads. `pxy` is the same Pages project (same Worker, same D1) reached through a
// hostname the filter has no verdict on.
const CONTENT_ORIGINS: Record<string, string> = {
  'https://www.inkbrowser.dpdns.org': 'https://pxy.inkbrowser.dpdns.org',
  'https://inkbrowser.dpdns.org': 'https://pxy.inkbrowser.dpdns.org',
  // The second hostname on the same domain. Same app, same D1, so it frames its
  // games from the same isolated host.
  'https://play.inkbrowser.dpdns.org': 'https://pxy.inkbrowser.dpdns.org',
  // The alternate hostnames on the same domain frame their games from the same
  // isolated host, so a blocked `www` or `play` still plays. Same app, same D1.
  'https://app.inkbrowser.dpdns.org': 'https://pxy.inkbrowser.dpdns.org',
  'https://go.inkbrowser.dpdns.org': 'https://pxy.inkbrowser.dpdns.org',
  'https://hub.inkbrowser.dpdns.org': 'https://pxy.inkbrowser.dpdns.org',
  'https://open.inkbrowser.dpdns.org': 'https://pxy.inkbrowser.dpdns.org',
  'https://arc.inkbrowser.dpdns.org': 'https://pxy.inkbrowser.dpdns.org',
  'https://games.inkbrowser.dpdns.org': 'https://pxy.inkbrowser.dpdns.org',
  // The free `.dev` address: a TLD a school filter does not block as a group,
  // so this host keeps working when the whole dpdns.org domain is filtered. It
  // frames its games from the same isolated host as the others.
  'https://ink.is-cool.dev': 'https://pxy.inkbrowser.dpdns.org',
  // The free name on a `.ci` root: same app, same D1, its own origin for the
  // frames so proxied games keep a real origin to ask for a camera from.
  'https://inkgames.us.ci': 'https://pxy.inkbrowser.dpdns.org',
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1'])

/** The origin proxied pages should load from, when this deployment has one. */
export function contentOriginFor(origin: string): string | undefined {
  const fixed = CONTENT_ORIGINS[origin]
  if (fixed) return fixed
  // Any other hostname on the free domain is the same app, so it frames its
  // games from the isolated host too; new hostnames need no edit here.
  if (/^https:\/\/[a-z0-9-]+\.inkbrowser\.dpdns\.org$/i.test(origin)) {
    return 'https://pxy.inkbrowser.dpdns.org'
  }
  // Loopback development already runs an isolated hostname for exactly this
  // reason (`ISOLATED_PREVIEW_HOST`); it is the same app on a different origin.
  try {
    const url = new URL(origin)
    if (LOOPBACK_HOSTS.has(url.hostname)) {
      return `${url.protocol}//stet-preview.localhost${url.port ? `:${url.port}` : ''}`
    }
  } catch {
    // A malformed origin has no content origin.
  }
  return undefined
}

/**
 * Other hostnames a proxied page may load from, tried when the first is blocked.
 *
 * A network filter blocks a host by name, and Ink frames every game and every
 * site from one host, so a block on that host used to take the whole shelf with
 * it. Each of these is the same Worker and the same database on a different
 * origin, so a frame moved to one still has an origin of its own.
 */
const CONTENT_FALLBACKS = ['https://ink-harbor-2f9.pages.dev']

/**
 * The frame hosts to try, best first. Empty when this deployment has none, in
 * which case frames stay on Ink's own origin.
 */
export function contentOriginCandidates(origin: string): string[] {
  const primary = contentOriginFor(origin)
  if (!primary) return []
  const seen = new Set<string>()
  const candidates: string[] = []
  for (const candidate of [primary, ...CONTENT_FALLBACKS]) {
    if (candidate === origin || seen.has(candidate)) continue
    seen.add(candidate)
    candidates.push(candidate)
  }
  return candidates
}

/**
 * True for a request on the host that serves proxied pages.
 *
 * That host answers proxy routes only: if it served the app shell too, a
 * proxied page would share an origin with Ink's own document and could read it.
 */
export function isContentHost(hostname: string): boolean {
  return (
    hostname === 'pxy.inkbrowser.dpdns.org' ||
    // Frames opened before the move still point at these hosts.
    hostname === 'ink-live.cadoffryan.workers.dev' ||
    // Older frames (and preview deployments of this project) still point here.
    hostname === 'ink-harbor-2f9.pages.dev' ||
    hostname === 'stet-preview.localhost'
  )
}
