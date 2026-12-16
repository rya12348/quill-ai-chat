import { Hono, type Context } from 'hono'
import { getCookie, setCookie } from 'hono/cookie'

import { isVisitorId } from '../../shared/traffic'
import { requireDb } from '../db'
import type { AppContext } from '../env'
import { dayKey, visitorHash, VISITOR_COOKIE } from '../traffic'

/**
 * Streaks and the leaderboard, keyed to the same anonymous browser the traffic
 * counts use. A visitor hash is all a row carries — no account, no address,
 * and a name only when the person picks one. The server, not the browser,
 * rolls the streak, so two tabs or a shifted clock cannot count a day twice.
 *
 * Caps keep one honest-looking browser from walking a board: a ping adds at
 * most two plays and five minutes, and the day's totals stop counting past a
 * full waking day. A leaderboard that can be fed with a loop is worse than
 * none, but every counter here is also a D1 write, so the caps stay blunt.
 */
const PING_BODY = 512
const MAX_PLAYS_PER_PING = 2
const MAX_SECONDS_PER_PING = 300
const MAX_PLAYS_PER_DAY = 400
const MAX_SECONDS_PER_DAY = 12 * 60 * 60
const NAME_MAX = 24

/** The row the person sees about themselves, straight from the stats table. */
type PlayerRow = {
  name: string | null
  current_streak: number
  best_streak: number
  last_day: string
  days: number
  total_plays: number
  total_seconds: number
}

export const player = new Hono<AppContext>()

player.use('*', requireDb)

/** The hashed browser id for this request, claiming the cookie if it is new. */
async function visitorFrom(c: Context<AppContext>, claimedId?: string): Promise<string | null> {
  const existing = getCookie(c, VISITOR_COOKIE)
  if (!isVisitorId(existing) && !claimedId) return null
  const visitorId = isVisitorId(existing) ? existing : claimedId!
  if (existing !== visitorId) {
    setCookie(c, VISITOR_COOKIE, visitorId, {
      httpOnly: true,
      secure: new URL(c.req.url).protocol === 'https:',
      sameSite: 'Lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
    })
  }
  return visitorHash(visitorId)
}

/**
 * One heartbeat from an open tab, and the one write that marks today as a
 * played day. The response is this person's own numbers, so the shelf's chip
 * reads its streak from the same request that updated it.
 */
player.post('/ping', async (c) => {
  c.header('Cache-Control', 'private, no-store')
  // Same-origin only, the same bar the plays and traffic beacons clear.
  const site = c.req.header('sec-fetch-site')
  if (site && site !== 'same-origin') return c.body(null, 204)

  // One read of the body: this ping's deltas and, when the cookie is missing,
  // the visitor id the beacon claims. A storage-restricted browser keeps its
  // streak through the body id, the same way the traffic beacon does.
  let deltas: { plays?: number; seconds?: number; visitorId?: unknown } = {}
  try {
    const raw = await c.req.text()
    if (raw.length <= PING_BODY) {
      const body = JSON.parse(raw)
      if (body && typeof body === 'object') deltas = body as typeof deltas
    }
  } catch {
    // A broken heartbeat still marks presence; only its numbers are lost.
  }
  const claimed = typeof deltas.visitorId === 'string' && isVisitorId(deltas.visitorId) ? deltas.visitorId : undefined
  const visitor = await visitorFrom(c, claimed)
  if (!visitor) return c.body(null, 204)

  const day = dayKey()
  const db = c.get('db')

  // The day's counters first: they cap what this ping may add, and they carry
  // the "is this the first ping today" answer the streak needs.
  const dayRow = await db
    .prepare(`SELECT plays, seconds FROM player_days WHERE day = ? AND visitor_hash = ?`)
    .bind(day, visitor)
    .first<{ plays: number; seconds: number }>()
  const dayPlays = Number(dayRow?.plays ?? 0)
  const daySeconds = Number(dayRow?.seconds ?? 0)

  const plays = Math.max(0, Math.min(MAX_PLAYS_PER_PING, Math.floor(Number(deltas.plays) || 0)))
  const seconds = Math.max(0, Math.min(MAX_SECONDS_PER_PING, Math.floor(Number(deltas.seconds) || 0)))
  const addPlays = Math.min(plays, Math.max(0, MAX_PLAYS_PER_DAY - dayPlays))
  const addSeconds = Math.min(seconds, Math.max(0, MAX_SECONDS_PER_DAY - daySeconds))

  const stats = await db
    .prepare(
      `SELECT name, current_streak, best_streak, last_day, days, total_plays, total_seconds
       FROM player_stats WHERE visitor_hash = ?`,
    )
    .bind(visitor)
    .first<PlayerRow>()

  // The streak moves once a day. Yesterday's row continues it; anything older
  // starts a new one; a second ping today only refreshes the numbers.
  const streakStart = !stats || stats.last_day !== day
  const yesterday = dayKey(Date.now() - 24 * 60 * 60 * 1000)
  const continues = Boolean(stats && stats.last_day === yesterday)
  const currentStreak = streakStart ? (continues ? stats!.current_streak + 1 : 1) : (stats?.current_streak ?? 0)
  const bestStreak = Math.max(stats?.best_streak ?? 0, currentStreak)

  if (!stats) {
    await db
      .prepare(
        `INSERT INTO player_stats (visitor_hash, name, current_streak, best_streak, last_day, days, total_plays, total_seconds, updated_at)
         VALUES (?, NULL, ?, ?, ?, 1, ?, ?, ?)`,
      )
      .bind(visitor, currentStreak, bestStreak, day, addPlays, addSeconds, Date.now())
      .run()
  } else {
    await db
      .prepare(
        `UPDATE player_stats SET
           current_streak = ?, best_streak = ?, last_day = ?,
           days = days + ?, total_plays = total_plays + ?, total_seconds = total_seconds + ?,
           updated_at = ?
         WHERE visitor_hash = ?`,
      )
      .bind(
        currentStreak,
        bestStreak,
        day,
        streakStart ? 1 : 0,
        addPlays,
        addSeconds,
        Date.now(),
        visitor,
      )
      .run()
  }

  if (streakStart || addPlays > 0 || addSeconds > 0) {
    await db
      .prepare(
        `INSERT INTO player_days (day, visitor_hash, plays, seconds) VALUES (?, ?, ?, ?)
         ON CONFLICT(day, visitor_hash) DO UPDATE SET
           plays = player_days.plays + excluded.plays,
           seconds = player_days.seconds + excluded.seconds`,
      )
      .bind(day, visitor, addPlays, addSeconds)
      .run()
  }

  return c.json({
    currentStreak,
    bestStreak,
    days: (stats?.days ?? 0) + (streakStart ? 1 : 0),
    todayPlays: dayPlays + addPlays,
    todaySeconds: daySeconds + addSeconds,
    totalPlays: (stats?.total_plays ?? 0) + addPlays,
    totalSeconds: (stats?.total_seconds ?? 0) + addSeconds,
    name: stats?.name ?? null,
  })
})

/** This person's numbers, without counting anything. */
player.get('/me', async (c) => {
  c.header('Cache-Control', 'private, no-store')
  const existing = getCookie(c, VISITOR_COOKIE)
  if (!isVisitorId(existing)) return c.json({ currentStreak: 0, bestStreak: 0, days: 0, totalPlays: 0, totalSeconds: 0, name: null })
  const visitor = await visitorHash(existing)
  const row = await c
    .get('db')
    .prepare(
      `SELECT name, current_streak, best_streak, days, total_plays, total_seconds
       FROM player_stats WHERE visitor_hash = ?`,
    )
    .bind(visitor)
    .first<PlayerRow>()
  return c.json({
    currentStreak: row?.current_streak ?? 0,
    bestStreak: row?.best_streak ?? 0,
    days: row?.days ?? 0,
    totalPlays: row?.total_plays ?? 0,
    totalSeconds: row?.total_seconds ?? 0,
    name: row?.name ?? null,
  })
})

/** Pick the name the boards show. The only personal thing a row can hold. */
player.post('/name', async (c) => {
  c.header('Cache-Control', 'private, no-store')
  const site = c.req.header('sec-fetch-site')
  if (site && site !== 'same-origin') return c.json({ error: 'Not allowed here.' }, 403)

  let name = ''
  let claimed: string | undefined
  try {
    const body = (await c.req.json()) as { name?: unknown; visitorId?: unknown }
    if (typeof body.name === 'string') name = body.name
    if (typeof body.visitorId === 'string' && isVisitorId(body.visitorId)) claimed = body.visitorId
  } catch {
    return c.json({ error: 'That name could not be read.' }, 400)
  }
  const visitor = await visitorFrom(c, claimed)
  if (!visitor) return c.json({ error: 'No visitor.' }, 400)
  // Control characters and padding go; everything printable a keyboard gives
  // stays, because a nickname is not the place for a allowlist.
  name = name.replace(/[\p{C}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
  if (!name) return c.json({ error: 'Pick a name first.' }, 400)

  await c
    .get('db')
    .prepare(`UPDATE player_stats SET name = ?, updated_at = ? WHERE visitor_hash = ?`)
    .bind(name, Date.now(), visitor)
    .run()
  return c.json({ name })
})

export type LeaderRow = { name: string | null; value: number }

/** The three boards: most plays, most time, longest streak. */
player.get('/leaderboard', async (c) => {
  // Two minutes: a board is the same for everyone, and lag keeps the read out
  // of every tab's critical path.
  c.header('Cache-Control', 'public, max-age=120')
  const db = c.get('db')
  const TOP = 20
  const [plays, seconds, streaks] = await Promise.all([
    db
      .prepare(`SELECT name, total_plays AS value FROM player_stats WHERE total_plays > 0 ORDER BY total_plays DESC, updated_at ASC LIMIT ?`)
      .bind(TOP)
      .all<{ name: string | null; value: number }>(),
    db
      .prepare(`SELECT name, total_seconds AS value FROM player_stats WHERE total_seconds > 0 ORDER BY total_seconds DESC, updated_at ASC LIMIT ?`)
      .bind(TOP)
      .all<{ name: string | null; value: number }>(),
    db
      .prepare(`SELECT name, best_streak AS value FROM player_stats WHERE best_streak > 0 ORDER BY best_streak DESC, current_streak DESC, updated_at ASC LIMIT ?`)
      .bind(TOP)
      .all<{ name: string | null; value: number }>(),
  ])
  const rows = (list: { results?: LeaderRow[] } | null) =>
    (list?.results ?? []).map((row) => ({ name: row.name ?? null, value: Number(row.value ?? 0) }))
  return c.json({
    plays: rows(plays),
    seconds: rows(seconds),
    streaks: rows(streaks),
  })
})
