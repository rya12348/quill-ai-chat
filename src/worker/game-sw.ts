/**
 * The game host's own service worker lives in `public/game-sw.js` so the
 * browser can fetch it as a static asset: an update check happens on every
 * visit, and answering it from the Worker spent a counted request each time.
 *
 * This route still answers the old addresses. A browser that registered there
 * never asks again for a new address on its own, so the source has to remain
 * reachable at the address it knows; the injected registration has moved to
 * `/game-sw.js`, and the next update check picks that up.
 *
 * `service-worker-allowed: /` is still sent: the old address sits under
 * `/api/web-proxy/sw/`, and a registration made there without the header would
 * be scoped to that directory instead of the whole host.
 */
export function gameWorkerResponse(asset: Response | null): Response {
  if (!asset || !asset.ok) {
    // Answering with an empty script would replace a working worker with one
    // that does nothing. A failure leaves the registered worker in place.
    return new Response('Game worker unavailable.', {
      status: 502,
      headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
    })
  }
  return new Response(asset.body, {
    status: 200,
    headers: {
      'content-type': 'text/javascript; charset=utf-8',
      'cache-control': 'no-cache',
      'service-worker-allowed': '/',
    },
  })
}
