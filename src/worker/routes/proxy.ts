import { Hono } from 'hono'

import type { ProxySession } from '../../shared/types'
import { privateJson } from '../auth'
import { now } from '../db'
import { RATE_WINDOWS, rateLimit, tooManyRequests } from '../rate-limit'
import type { AppContext } from '../env'
import { canonicalSiteUrl, normalizeSiteUrl, webProxyPath, webProxyToken } from '../site-proxy'

export const proxy = new Hono<AppContext>()

type SessionBody = { url?: unknown }

/**
 * The standalone Web Proxy uses the same token-scoped capability routes as a
 * live Build. build_embeds is the lookup table those routes already share, so
 * a session only needs to create one unguessable row; the fetched page, assets,
 * frames and runtime requests then work through the existing proxy.
 */
proxy.post('/session', async (c) => {
  // Account, not address: GeoWeb opens five sessions a game and replays reset
  // it, while a class behind one network would spend a shared address bucket.
  const limit = await rateLimit(c.get('db'), 'proxy:session', c.req.raw, 120, RATE_WINDOWS.proxy, c.get('user').sub)
  if (!limit.allowed) return tooManyRequests(c, limit)
  let body: SessionBody
  try {
    const value = await c.req.json<unknown>()
    body = value && typeof value === 'object' ? (value as SessionBody) : {}
  } catch {
    return privateJson(c, { error: 'invalid_request', message: 'Enter a website address.' }, 400)
  }

  const requested = typeof body.url === 'string' ? body.url.slice(0, 2_000) : ''
  let target = normalizeSiteUrl(requested)
  if (!target) {
    return privateJson(c, { error: 'invalid_url', message: 'Enter a website address.' }, 400)
  }
  // The site's pages really live wherever its own redirect chain lands:
  // movy.sx answers the apex with a redirect to https://www.movy.sx/, and a
  // gateway that admits only the page's exact origin — its stream API does —
  // answers the apex with a wall. Canonicalize once, when the session is
  // recorded; the token lookup below then also reuses tokens per real site.
  const canonical = await canonicalSiteUrl(target)
  if (canonical) target = canonical

  // The capability route fetches the page when it is opened, so a session only
  // records the address. Google gets its own title because /proxy opens on
  // Google; every other site is named by its host.
  const host = new URL(target).hostname.replace(/^www\./i, '').toLowerCase()
  const page = { finalUrl: target, title: host === 'google.com' ? 'Google' : host }

  const db = c.get('db')
  const createdAt = now()
  // One capability per person and site for a week. Every file a site loads
  // carries the token in its address, so a fresh token on every visit gave the
  // same texture a new address and the browser's cache could never answer: a
  // replay of a game downloaded it all again, one counted Worker request per
  // file. Reusing the token keeps those addresses the same, and the cache
  // headers already on the file routes then do the work. Six days sits inside
  // the seven-day cleanup below, so a reused row is never one about to vanish.
  const owner = c.get('user').sub
  const existing = await db
    .prepare(
      `SELECT token FROM build_embeds
        WHERE owner_sub = ? AND url = ?
          AND message_id >= 'proxy-tool:' AND message_id < 'proxy-tool;'
          AND created_at > ?
        ORDER BY created_at DESC LIMIT 1`,
    )
    .bind(owner, page.finalUrl, createdAt - 6 * 24 * 60 * 60 * 1_000)
    .first<{ token: string }>()
  const token = existing?.token ?? webProxyToken()
  if (!existing) {
    await db
      .prepare(`INSERT INTO build_embeds (token, message_id, owner_sub, url, created_at) VALUES (?, ?, ?, ?, ?)`)
      .bind(token, `proxy-tool:${crypto.randomUUID()}`, owner, page.finalUrl, createdAt)
      .run()
  }
  // Standalone proxy capabilities are not tied to a saved message, so expire
  // them instead of keeping every visited URL valid forever. Build tokens stay
  // attached to their message and are removed with it.
  if (Math.random() < 0.02) {
    // A range, not LIKE: SQLite will not use an index for a case-insensitive
    // LIKE, so the prefix test scanned the whole table before. ':' is 0x3A and
    // ';' is 0x3B, so this covers exactly the tokens that start with the prefix.
    await db
      .prepare(
        `DELETE FROM build_embeds
          WHERE message_id >= 'proxy-tool:' AND message_id < 'proxy-tool;'
            AND created_at < ?`,
      )
      .bind(createdAt - 7 * 24 * 60 * 60 * 1_000)
      .run()
      .catch(() => undefined)
  }

  const session: ProxySession = {
    url: page.finalUrl,
    title: page.title,
    proxyPath: webProxyPath(token),
  }
  return privateJson(c, { session }, 201)
})
