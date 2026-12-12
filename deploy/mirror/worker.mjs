/**
 * The mirror, as a Cloudflare Worker.
 *
 * Same job as `server.mjs`, for the route that needs no new account: the
 * Worker sits on a hostname of its own and forwards every request to the Pages
 * project, so a browser only ever talks to this address. `x-forwarded-host`
 * carries the address the browser used, because the Worker builds absolute
 * URLs, redirects and its cross-origin check from it — otherwise a form post or
 * a redirect would name the blocked `www.inkbrowser.dpdns.org`.
 *
 * Deploy from this folder:
 *   node ../node_modules/wrangler/bin/wrangler.js deploy
 */

const FALLBACK_UPSTREAM = 'https://ink-harbor-2f9.pages.dev'

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  // Body encoding and length describe the connection to this Worker, not the
  // bytes it hands back.
  'content-encoding',
  'content-length',
])

export default {
  async fetch(request, env) {
    // Set in wrangler.jsonc. A Worker may not fetch a host on its own zone
    // (error 1042), so the upstream is the Pages host of the same build, not
    // the `www` address on the custom domain.
    const upstream = env.UPSTREAM || FALLBACK_UPSTREAM
    const upstreamHost = new URL(upstream).host
    const incoming = new URL(request.url)
    const target = new URL(incoming.pathname + incoming.search, upstream)

    const headers = new Headers()
    for (const [name, value] of request.headers) {
      if (HOP_BY_HOP.has(name.toLowerCase())) continue
      headers.set(name, value)
    }
    headers.set('x-forwarded-host', incoming.host)
    headers.set('x-forwarded-proto', 'https')

    const hasBody = request.method !== 'GET' && request.method !== 'HEAD'
    const answer = await fetch(target.toString(), {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
      // The upstream is another Cloudflare zone: do not follow its redirects,
      // the browser has to see them so it can rewrite them onto this address.
      cf: { resolveOverride: undefined },
    })

    const out = new Headers()
    for (const [name, value] of answer.headers) {
      if (HOP_BY_HOP.has(name.toLowerCase())) continue
      if (name.toLowerCase() === 'location') continue
      if (name.toLowerCase() === 'set-cookie') continue
      out.set(name, value)
    }
    // A redirect on the Pages host must point at this host instead.
    const location = answer.headers.get('location')
    if (location) {
      try {
        const url = new URL(location, upstream)
        if (url.host === upstreamHost) {
          out.set('location', `${incoming.origin}${url.pathname}${url.search}`)
        } else {
          out.set('location', location)
        }
      } catch {
        out.set('location', location)
      }
    }
    for (const cookie of answer.headers.getSetCookie?.() ?? []) out.append('set-cookie', cookie)

    return new Response(hasBody || answer.body ? answer.body : null, {
      status: answer.status,
      statusText: answer.statusText,
      headers: out,
    })
  },
}
