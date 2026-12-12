import { Hono } from 'hono'

import { requireDb } from '../db'
import type { AppContext } from '../env'
import { dayKey } from '../traffic'

/**
 * How many people opened each game today.
 *
 * The shelf was a wall of covers with nothing on it saying anyone else was
 * here. The traffic rollups cannot answer this: `trafficPath` drops the query
 * string by design, and a game's handle lives there. So a play is counted by
 * the handle itself — the opaque hash the URL already carries, never a game's
 * name or address — in one row per (day, handle). That table is bounded by the
 * catalogue and the calendar, not by history, so reading it stays cheap.
 *
 * A play is a start, not a page view: the shelf posts once when the game
 * actually opens, after the gate. Opening a tile and backing out is not a play.
 */
const HANDLE = /^[0-9a-zA-Z]{4,64}$/

export const plays = new Hono<AppContext>()

plays.use('*', requireDb)

plays.post('/', async (c) => {
  c.header('Cache-Control', 'private, no-store')
  // A browser sets this on same-origin POSTs. A foreign page cannot inflate a
  // count through a normal cross-site form or fetch.
  const site = c.req.header('sec-fetch-site')
  if (site && site !== 'same-origin') return c.body(null, 204)

  const raw = await c.req.text()
  if (raw.length > 512) return c.body(null, 204)
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return c.body(null, 204)
  }
  const code = body && typeof body === 'object' ? (body as Record<string, unknown>).code : null
  if (typeof code !== 'string' || !HANDLE.test(code)) return c.body(null, 204)

  await c
    .get('db')
    .prepare(
      `INSERT INTO game_plays (day, code, plays) VALUES (?, ?, 1)
       ON CONFLICT(day, code) DO UPDATE SET plays = game_plays.plays + 1`,
    )
    .bind(dayKey(), code)
    .run()
  return c.body(null, 204)
})

/** Today's counts. Public: the shelf shows them before anybody signs in. */
plays.get('/', async (c) => {
  const db = c.get('db')
  const day = dayKey()
  const [rows, total] = await Promise.all([
    db
      // Apps are counted in the same table, and a tile only knows its own count
      // if its row is in this list. A day is bounded by the catalogue plus the
      // apps, so a few hundred rows is a few kilobytes and every tile that was
      // opened today is in it.
      .prepare(`SELECT code, plays FROM game_plays WHERE day = ? ORDER BY plays DESC, code ASC LIMIT 200`)
      .bind(day)
      .all<{ code: string; plays: number }>(),
    db
      .prepare(`SELECT COALESCE(SUM(plays), 0) AS plays FROM game_plays WHERE day = ?`)
      .bind(day)
      .first<{ plays: number }>(),
  ])
  // Five minutes: the shelf is the same for everyone, and a count that lags by
  // a few seconds is still a live count. The browser, not the Worker, answers a
  // repeat read, and every repeat read is one counted request.
  // A play count can be a quarter of an hour old without anyone noticing, and
  // the shelf is read on every visit to the arcade.
  c.header('Cache-Control', 'public, max-age=900')
  return c.json({
    day,
    plays: Number(total?.plays ?? 0),
    games: (rows.results ?? []).map((row) => ({ code: String(row.code), plays: Number(row.plays ?? 0) })),
  })
})
