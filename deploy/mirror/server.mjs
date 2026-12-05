/**
 * A transparent mirror of Ink for a free host that only hands out a subdomain.
 *
 * A school filter decides by domain, not by site, so Ink's own addresses can be
 * blocked while some other domain a district already trusts is not. This proxy
 * exists to put Ink behind one of those trusted suffixes: a Hugging Face Space,
 * or anything else that can run one small Node process on a public port.
 *
 * It forwards the whole request — method, path, query, cookies, bodies — to the
 * Pages project and streams the answer back unchanged, so the site behind it is
 * the same site: same D1, same games, same proxy, same sign-in.
 *
 * Two things it deliberately does:
 *
 * - It sends `x-forwarded-host` with the address the browser actually used. The
 *   Worker builds absolute URLs, redirects and its cross-origin (CSRF) check
 *   from that address. Without the header the Worker would name the blocked
 *   `www.inkbrowser.dpdns.org` in a form post or a redirect, and the browser
 *   would be sent to a host the filter refuses.
 * - It never follows a redirect itself. Ink's own redirects (a shortcut's
 *   capability path, a game's document, `/go/offer`) have to reach the browser,
 *   because the browser rewrites them onto this address as it does every other
 *   link.
 *
 * Two deployments are needed, not one: the app, and the frame host the games run
 * on (`pxy.…`). A proxied game must not share an origin with the app document,
 * so those are separate origins on purpose. Point the second one at
 * `https://pxy.inkbrowser.dpdns.org` and tell Ink's owner the host name: the
 * Worker only trusts origins it is told about.
 */
import http from 'node:http'
import https from 'node:https'

// `PORT=0` must not be read as "pick any port": a host that sets it to an empty
// or zero value still expects the port the platform routes to.
const PORT = Number(process.env.PORT) || 7860
const UPSTREAM = new URL(process.env.UPSTREAM || 'https://www.inkbrowser.dpdns.org')
const UPSTREAM_BASE = UPSTREAM.origin + UPSTREAM.pathname.replace(/\/+$/, '')

// Hop-by-hop headers describe this connection, not the request, and Node throws
// if one is forwarded. The forwarding headers are set below instead of copied.
const SKIP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'x-forwarded-for',
  'x-forwarded-host',
  'x-forwarded-proto',
])

const server = http.createServer((request, response) => {
  const headers = {}
  for (const [name, value] of Object.entries(request.headers)) {
    if (SKIP.has(name) || typeof value === 'undefined') continue
    headers[name] = value
  }
  headers.host = UPSTREAM.host
  headers['x-forwarded-host'] = request.headers.host || UPSTREAM.host
  headers['x-forwarded-proto'] = 'https'

  const upstream = https.request(
    {
      hostname: UPSTREAM.hostname,
      port: UPSTREAM.port || 443,
      method: request.method,
      path: `${UPSTREAM_BASE}${request.url}`,
      headers,
    },
    (answer) => {
      // Set-Cookie arrives as an array; passing it through unchanged keeps a
      // session, a guest identity and a share cookie all intact.
      response.writeHead(answer.statusCode || 502, answer.headers)
      answer.pipe(response)
    },
  )

  upstream.on('error', () => {
    if (!response.headersSent) response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' })
    response.end('That did not reach Ink. Try again.')
  })

  request.pipe(upstream)
})

// A long chat turn or a streamed game file can idle; the default Node socket
// timeout would cut it off mid-answer.
server.setTimeout(0)
server.listen(PORT, '0.0.0.0', () => {
  console.log(`mirroring ${UPSTREAM_BASE} on port ${PORT}`)
})
