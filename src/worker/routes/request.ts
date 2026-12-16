import { Hono } from 'hono'

import type { AppContext } from '../env'

/**
 * The request box at the top of the shelf: what a person wants added or
 * changed, delivered to davehall1248@gmail.com without a mail client.
 *
 * GForms is a small form relay that emails one address with no account. The
 * action here is its alias for that inbox, so the address stays out of the
 * source; the inbox was confirmed once when the form was made live.
 */
const ENDPOINT = 'https://gforms.org/ajax/1fn9vq7494vrkyvb7adzg5d2'

/** Notes one visitor may send in ten minutes. */
const WINDOW_MS = 10 * 60_000
const WINDOW_LIMIT = 5

/** Recent notes per visitor, pruned as it is read. One isolate's memory is enough. */
const recent = new Map<string, number[]>()

function allowed(ip: string): boolean {
  const now = Date.now()
  const kept = (recent.get(ip) ?? []).filter((at) => now - at < WINDOW_MS)
  if (kept.length >= WINDOW_LIMIT) {
    recent.set(ip, kept)
    return false
  }
  kept.push(now)
  recent.set(ip, kept)
  if (recent.size > 5000) recent.clear()
  return true
}

export const requestBox = new Hono<AppContext>()

requestBox.post('/', async (c) => {
  c.header('Cache-Control', 'no-store')
  // A browser sets this on same-origin POSTs; a foreign page cannot use the box
  // to fill the owner's inbox through a cross-site form or fetch.
  const site = c.req.header('sec-fetch-site')
  if (site && site !== 'same-origin') return c.json({ error: 'Not allowed.' }, 403)

  const raw = await c.req.text()
  if (raw.length > 4096) return c.json({ error: 'That note is too long.' }, 413)
  let message = ''
  try {
    const body = JSON.parse(raw) as { message?: unknown } | null
    if (body && typeof body.message === 'string') message = body.message.trim()
  } catch {
    return c.json({ error: 'That note could not be read.' }, 400)
  }
  if (!message) return c.json({ error: 'Type what you want added or changed.' }, 400)
  if (message.length > 1000) return c.json({ error: 'Keep it under 1,000 characters.' }, 400)

  const ip = c.req.header('cf-connecting-ip') || 'unknown'
  if (!allowed(ip)) return c.json({ error: 'A few notes is enough for now. Try again in a few minutes.' }, 429)

  try {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        message,
        _subject: 'Ink request',
        _template: 'table',
        _url: c.req.header('origin') || 'https://www.inkbrowser.dpdns.org/',
      }),
      signal: AbortSignal.timeout(10_000),
    })
    const result = (await response.json().catch(() => null)) as { success?: unknown; message?: unknown } | null
    if (!response.ok || result?.success !== true) {
      return c.json({ error: 'That note could not be sent. Try again in a minute.' }, 502)
    }
    return c.json({ ok: true })
  } catch {
    return c.json({ error: 'That note could not be sent. Try again in a minute.' }, 502)
  }
})
