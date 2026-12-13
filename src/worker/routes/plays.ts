import { Hono } from 'hono'

import { cleanName, madeName } from '../../shared/daily-board'
import { requireDb } from '../db'
import type { AppContext } from '../env'
import { dayKey } from '../traffic'

/** The day before the one named, in the server's calendar. */
function dayBefore(key: string, step = -1): string {
  const [year, month, day] = key.split('-').map(Number)
  const date = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1))
  date.setUTCDate(date.getUTCDate() + step)
  return date.toISOString().slice(0, 10)
}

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
const DEVICE = /^[a-z0-9-]{8,64}$/i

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
  const fields = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const code = fields.code
  // One request carries either a start (`code`) or the seconds a game stayed
  // open (`seconds`), and sometimes both. A start counts a play; seconds only
  // add to the time. Six hours is the cap, so a tab left open overnight cannot
  // put a fake day on the board.
  const counted = typeof code === 'string' && HANDLE.test(code)
  const seconds = Math.max(0, Math.min(21_600, Math.round(Number(fields.seconds ?? 0)) || 0))
  if (!counted && seconds === 0) return c.body(null, 204)

  const day = dayKey()
  const db = c.get('db')
  const statements: D1PreparedStatement[] = []
  if (counted) {
    statements.push(
      db
        .prepare(
          `INSERT INTO game_plays (day, code, plays) VALUES (?, ?, 1)
           ON CONFLICT(day, code) DO UPDATE SET plays = game_plays.plays + 1`,
        )
        .bind(day, code),
    )
  }

  // The same request also puts a name on the leaderboard, so the home page's
  // "who played the most" costs no extra request. A device is optional: the
  // count above still works without one.
  const device = typeof fields.device === 'string' ? fields.device.toLowerCase() : ''
  if (DEVICE.test(device)) {
    const name = cleanName(typeof fields.name === 'string' ? fields.name : '') || madeName(device)
    if (counted) {
      statements.push(
        db
          .prepare(
            `INSERT INTO player_runs (device, name, day, plays, seconds, streak, updated_at)
             VALUES (?, ?, ?, 1, 0, 1, ?)
             ON CONFLICT(device) DO UPDATE SET
               name = excluded.name,
               plays = CASE WHEN player_runs.day = excluded.day THEN player_runs.plays + 1 ELSE 1 END,
               seconds = CASE WHEN player_runs.day = excluded.day THEN player_runs.seconds ELSE 0 END,
               streak = CASE
                 WHEN player_runs.day = excluded.day THEN MAX(1, player_runs.streak)
                 WHEN player_runs.day = ? THEN player_runs.streak + 1
                 ELSE 1 END,
               day = excluded.day,
               updated_at = excluded.updated_at`,
          )
          .bind(device, name, day, Date.now(), dayBefore(day)),
      )
    }
    if (seconds > 0) {
      // A tab left open past midnight starts a new day's time; it does not
      // carry yesterday's seconds over.
      statements.push(
        db
          .prepare(
            `INSERT INTO player_runs (device, name, day, plays, seconds, streak, updated_at)
             VALUES (?, ?, ?, 0, ?, 0, ?)
             ON CONFLICT(device) DO UPDATE SET
               name = excluded.name,
               plays = CASE WHEN player_runs.day = excluded.day THEN player_runs.plays ELSE 0 END,
               seconds = CASE WHEN player_runs.day = excluded.day THEN player_runs.seconds + excluded.seconds ELSE excluded.seconds END,
               streak = CASE WHEN player_runs.day = excluded.day THEN player_runs.streak ELSE 0 END,
               day = excluded.day,
               updated_at = excluded.updated_at`,
          )
          .bind(device, name, day, seconds, Date.now()),
      )
    }
  }

  if (statements.length > 0) await db.batch(statements)
  return c.body(null, 204)
})

/** Today's counts. Public: the shelf shows them before anybody signs in. */
plays.get('/', async (c) => {
  const db = c.get('db')
  const day = dayKey()
  const [rows, players] = await Promise.all([
    db
      // Apps are counted in the same table, and a tile only knows its own count
      // if its row is in this list. A day is bounded by the catalogue plus the
      // apps, so a few hundred rows is a few kilobytes and every tile that was
      // opened today is in it.
      // The day's total comes back on the same rows through a window function,
      // so the shelf costs one read instead of two. It is summed before LIMIT,
      // so a day with more tiles than the list still reports its whole total.
      .prepare(
        `SELECT code, plays, SUM(plays) OVER () AS total FROM game_plays
          WHERE day = ? ORDER BY plays DESC, code ASC LIMIT 200`,
      )
      .bind(day)
      .all<{ code: string; plays: number; total: number }>(),
    db
      // The whole board, not just the head of it: the panel lists every player,
      // and a hundred rows is still a few kilobytes on a response that is cached
      // for a quarter of an hour.
      .prepare(
        `SELECT name, plays, seconds, streak FROM player_runs
          WHERE day = ? ORDER BY plays DESC, seconds DESC, updated_at DESC LIMIT 100`,
      )
      .bind(day)
      .all<{ name: string; plays: number; seconds: number; streak: number }>(),
  ])
  // Five minutes: the shelf is the same for everyone, and a count that lags by
  // a few seconds is still a live count. The browser, not the Worker, answers a
  // repeat read, and every repeat read is one counted request.
  // A play count can be a quarter of an hour old without anyone noticing, and
  // the shelf is read on every visit to the arcade.
  c.header('Cache-Control', 'public, max-age=900')
  return c.json({
    day,
    plays: Number(rows.results?.[0]?.total ?? 0),
    games: (rows.results ?? []).map((row) => ({ code: String(row.code), plays: Number(row.plays ?? 0) })),
    players: (players.results ?? []).map((row) => ({
      name: String(row.name),
      plays: Number(row.plays ?? 0),
      seconds: Number(row.seconds ?? 0),
      streak: Number(row.streak ?? 0),
    })),
  })
})
