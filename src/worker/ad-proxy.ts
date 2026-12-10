/**
 * The ad tags, served from Ink's own origin.
 *
 * A blocker is a domain list, so `nap5k.com/tag.min.js` is refused before it is
 * ever requested and the network never sees the impression. Both networks sell
 * an "anti-adblock" zone for this, but only the zone name changes: the tag still
 * arrives from a host on the list, so a school Chromebook still refuses it.
 * Serving the file from `www.inkbrowser.dpdns.org/m/...` is a host the list has
 * no entry for, and a first-party request is what every anti-block vendor
 * actually does. Not `/ad/`: EasyList carries the plain rule `.org/ad/`, which
 * matched this `.org` host and refused the whole namespace.
 *
 * A loader alone is not enough. The script's next move is a second script, an
 * image or an iframe on the network's CDN, and those hosts are on the same list.
 * So the text of a tag is rewritten on the way out: every address on an allowed
 * host becomes an address back here. The page then talks to one host only, which
 * is the whole point.
 *
 * This stays a pass-through, not a copy. Nothing is stored, nothing is trimmed,
 * no id is invented: a rewritten request lands on the same file the dashboard's
 * tag names, so an impression the network counts here is the impression it would
 * have counted directly.
 */

import { isAdHost } from '../shared/ads'

/** The words of a tag that name an address: absolute, and `//` protocol-relative. */
const ADDRESS = /(https?:)?\/\/([a-z0-9.-]+\.[a-z]{2,})(:\d+)?(\/[^\s"'`<>\\)]*)?/gi

/**
 * Rewrites every address on an allowed host to the same path under `/m/`.
 *
 * A bare host held in a variable (`'//' + host`) is left alone: rewriting the
 * string alone would break the `https:` a tag often puts back in front of it,
 * and the request it builds is still one the page made, so it fails soft.
 */
function rewriteAddresses(body: string): string {
  return body.replace(ADDRESS, (match, _scheme: string | undefined, host: string, port: string | undefined, path: string | undefined) => {
    if (!isAdHost(host)) return match
    return `/m/${host}${port ?? ''}${path ?? '/'}`
  })
}

/** Types whose text is worth rewriting; everything else is streamed as it came. */
const TEXT_TYPE = /^(?:text\/|application\/(?:javascript|json|xml|x-javascript|ecmascript))/i

/** A tag is a few kilobytes; this only bounds a runaway response. */
const MAX_REWRITE_BYTES = 512_000

const CACHE = 'public, max-age=300'

/**
 * One ad asset, fetched from `https://<host><path>` and served from here.
 *
 * `path` is everything after `/m/`, so the host is part of the address the
 * browser asks for and the tag's own paths survive unchanged.
 */
export async function adAsset(request: Request, path: string, referer: string): Promise<Response> {
  const cut = path.indexOf('/')
  const host = (cut === -1 ? path : path.slice(0, cut)).toLowerCase()
  const rest = cut === -1 ? '/' : path.slice(cut)
  if (!host || !isAdHost(host) || !/^[a-z0-9.-]+$/.test(host)) {
    return new Response('Not an ad host.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } })
  }

  // A tag reports what the page did with its unit by POSTing a beacon. That
  // beacon is the impression, so it is carried over with its body, not dropped.
  const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer()
  const sentType = request.headers.get('content-type')

  let upstream: Response
  try {
    upstream = await fetch(`https://${host}${rest}`, {
      method: request.method,
      body,
      headers: {
        // The network's own referrer checks are why this is passed on: some
        // zones answer an empty one with an empty file that pays nothing.
        referer,
        accept: request.headers.get('accept') ?? '*/*',
        'accept-language': request.headers.get('accept-language') ?? 'en',
        'user-agent': request.headers.get('user-agent') ?? 'Mozilla/5.0',
        ...(sentType ? { 'content-type': sentType } : {}),
      },
      redirect: 'follow',
    })
  } catch {
    return new Response('Ad host unreachable.', { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } })
  }

  const type = upstream.headers.get('content-type') ?? 'application/octet-stream'
  const headers = new Headers({
    'content-type': type,
    // Same-origin, so the page never needs a grant; kept for a tag that loads a
    // file with `crossorigin`, which would otherwise fail on a missing header.
    'access-control-allow-origin': '*',
    'cache-control': upstream.ok ? CACHE : 'no-store',
    'x-content-type-options': 'nosniff',
  })

  if (!upstream.ok || !TEXT_TYPE.test(type) || !upstream.body) {
    return new Response(request.method === 'HEAD' ? null : upstream.body, { status: upstream.status, headers })
  }

  const length = Number(upstream.headers.get('content-length') ?? '0')
  if (length > MAX_REWRITE_BYTES) {
    return new Response(upstream.body, { status: upstream.status, headers })
  }
  // `fetch` hands back the unfolded text but keeps the header that says it was
  // compressed, and a browser that decompresses twice shows garbage.
  headers.delete('content-encoding')
  return new Response(rewriteAddresses(await upstream.text()), { status: upstream.status, headers })
}
