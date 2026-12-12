import { Hono } from 'hono'

import { privateJson } from '../auth'
import { id, now, requireDb } from '../db'
import type { AppContext } from '../env'

/**
 * A page somebody built in Build, given a door.
 *
 * Build's output used to die in the reply it arrived in: it could be previewed
 * and downloaded, and then it was gone. Publishing keeps the document, gives
 * it a short public address (`/p/<id>`) and puts it on its author's shelf, so a
 * game made in a chat can be sent to a friend and opened on a phone.
 *
 * The address is random and carries no owner, title or date, for the same
 * reason a shortcut carries a handle: the address is the whole page.
 */
export const pages = new Hono<AppContext>()

const MAX_HTML = 400_000
const MAX_TITLE = 70
const MAX_PAGES = 30

const ID = /^[0-9a-z]{16}$/

function cleanTitle(value: unknown): string {
  const title = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE) : ''
  return title || 'Untitled page'
}

/** A document, not a fragment: a reply can arrive as a bare `<div>` chain. */
function looksLikePage(html: string): boolean {
  return /<(?:!doctype|html|body|main|div|section|canvas|svg)\b/i.test(html)
}

pages.get('/', async (c) => {
  const rows = await c
    .get('db')
    .prepare(
      `SELECT id, title, created_at
         FROM published_pages
        WHERE owner_sub = ?
        ORDER BY created_at DESC
        LIMIT ?`,
    )
    .bind(c.get('user').sub, MAX_PAGES)
    .all<{ id: string; title: string; created_at: number }>()
  // The app shell reads this on every load. A minute of grace for a page that
  // was just published is invisible, and a reload answers from the device.
  return privateJson(c, {
    pages: (rows.results ?? []).map((row) => ({
      id: String(row.id),
      title: String(row.title),
      url: `/p/${row.id}`,
      createdAt: Number(row.created_at ?? 0),
    })),
  }, 200, 60)
})

pages.post('/', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { title?: unknown; html?: unknown } | null
  const html = typeof body?.html === 'string' ? body.html : ''
  if (!looksLikePage(html)) {
    return privateJson(c, { error: 'empty_page', message: 'That page has nothing in it yet.' }, 400)
  }
  if (html.length > MAX_HTML) {
    return privateJson(c, { error: 'page_too_big', message: 'That page is too big to publish (400 KB is the limit).' }, 413)
  }

  const db = c.get('db')
  const owner = c.get('user').sub
  const count = await db
    .prepare(`SELECT COUNT(*) AS n FROM published_pages WHERE owner_sub = ?`)
    .bind(owner)
    .first<{ n: number }>()
  if (Number(count?.n ?? 0) >= MAX_PAGES) {
    return privateJson(
      c,
      { error: 'too_many_pages', message: `You can keep ${MAX_PAGES} pages. Delete one to publish another.` },
      409,
    )
  }

  const pageId = id().replace(/-/g, '').slice(0, 16)
  const title = cleanTitle(body?.title)
  await db
    .prepare(`INSERT INTO published_pages (id, owner_sub, title, html, created_at) VALUES (?, ?, ?, ?, ?)`)
    .bind(pageId, owner, title, html, now())
    .run()
  return privateJson(c, { page: { id: pageId, title, url: `/p/${pageId}` } }, 201)
})

pages.delete('/:id', async (c) => {
  const pageId = c.req.param('id')
  if (!ID.test(pageId)) return privateJson(c, { error: 'not_found', message: 'No such page.' }, 404)
  await c
    .get('db')
    .prepare(`DELETE FROM published_pages WHERE id = ? AND owner_sub = ?`)
    .bind(pageId, c.get('user').sub)
    .run()
  return privateJson(c, { ok: true })
})

/**
 * The published page itself, for anyone with the link.
 *
 * It is served as a top-level document with its own policy: inline scripts and
 * styles (a game needs both) but no network, no forms, no base and no access to
 * Ink's own routes — `connect-src 'none'` is what keeps a generated page from
 * calling `/api/*` with the visitor's cookie.
 */
export const pageView = new Hono<AppContext>()

pageView.use('*', requireDb)

const PAGE_POLICY = [
  "default-src 'none'",
  "img-src https: data: blob:",
  "media-src https: data: blob:",
  "style-src 'unsafe-inline'",
  "script-src 'unsafe-inline'",
  "font-src https: data:",
  "connect-src 'none'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ')

function missingPage(message: string): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not found</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f7f6f2;color:#1c1a17;font:15px/1.5 ui-sans-serif,system-ui,sans-serif;text-align:center;padding:24px}p{color:#6c665d;max-width:28rem}</style></head><body><div><h1 style="font-size:20px;margin:0 0 8px">${message}</h1><p>This page was never published, or its author removed it.</p></div></body></html>`
}

pageView.get('/:id', async (c) => {
  const pageId = c.req.param('id')
  if (!ID.test(pageId)) {
    return c.body(missingPage('Page not found'), 404, { 'content-type': 'text/html; charset=utf-8' })
  }
  const row = await c
    .get('db')
    .prepare(`SELECT html FROM published_pages WHERE id = ?`)
    .bind(pageId)
    .first<{ html: string }>()
  if (!row) {
    return c.body(missingPage('Page not found'), 404, { 'content-type': 'text/html; charset=utf-8' })
  }
  return c.body(row.html, 200, {
    'content-type': 'text/html; charset=utf-8',
    'content-security-policy': PAGE_POLICY,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'cache-control': 'public, max-age=60',
  })
})
