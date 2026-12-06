// First-party, aggregate-only traffic counts. A visitor is a random browser
// id kept in a first-party cookie; only a one-way hash of that id is stored,
// and no query string or share token is kept.
//
// site_visits keeps one raw row per (day, visitor, path). The dashboard never
// reads it: D1 bills rows *scanned*, so a query over that table cost more every
// day it was kept and eventually exhausted the free daily row-read allowance.
// Everything the dashboard shows is written here, as each visit is counted,
// into tables whose size depends on calendar days and people instead of on
// history — so a read costs the same on day 400 as on day 1.

import { ensureSchema } from './db'

export const VISITOR_COOKIE = 'stet_visitor'

const BOT = /(?:bot|crawler|spider|headless|monitoring|uptime|preview|facebookexternalhit|slackbot|curl|wget|python-requests)/i

function base64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function dayKey(at = Date.now()): string {
  return new Date(at).toISOString().slice(0, 10)
}

function isBot(request: Request): boolean {
  const agent = request.headers.get('user-agent') ?? ''
  return !agent || BOT.test(agent)
}

/**
 * A visitor is identified by the stable browser cookie, not by the request
 * address. IP-based hashes split one person across networks, VPNs, IPv6
 * privacy addresses and time. The cookie survives those changes; only its
 * hash is persisted.
 */
async function visitorHash(visitorId: string): Promise<string> {
  const source = `visitor:${visitorId}\nstet-traffic-v2`
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source))
  return base64Url(new Uint8Array(digest)).slice(0, 32)
}

/** One page view from somebody already counted: the two rows it changes. */
async function addView(db: D1Database, day: string, path: string): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO traffic_daily (day, visitors, views) VALUES (?, 0, 1)
         ON CONFLICT(day) DO UPDATE SET views = traffic_daily.views + 1`,
      )
      .bind(day),
    db
      .prepare(
        `INSERT INTO traffic_paths (day, path, visitors, views) VALUES (?, ?, 0, 1)
         ON CONFLICT(day, path) DO UPDATE SET views = traffic_paths.views + 1`,
      )
      .bind(day, path),
  ])
}

/**
 * The first time a browser counts as a person its earlier page views were never
 * rolled up, so its whole history is added at once. Every statement below is
 * scoped to this visitor's own indexed rows, so the cost does not depend on how
 * many other people have ever visited.
 */
async function rollUpVisitor(db: D1Database, visitor: string): Promise<void> {
  await db.batch([
    db
      .prepare(
        `INSERT INTO traffic_daily (day, visitors, views)
         SELECT day, 1, SUM(hits) FROM site_visits WHERE visitor_hash = ? AND confirmed = 1 GROUP BY day
         ON CONFLICT(day) DO UPDATE SET
           visitors = traffic_daily.visitors + excluded.visitors,
           views = traffic_daily.views + excluded.views`,
      )
      .bind(visitor),
    db
      .prepare(
        `INSERT INTO traffic_paths (day, path, visitors, views)
         SELECT day, path, 1, SUM(hits) FROM site_visits WHERE visitor_hash = ? AND confirmed = 1 GROUP BY day, path
         ON CONFLICT(day, path) DO UPDATE SET
           visitors = traffic_paths.visitors + excluded.visitors,
           views = traffic_paths.views + excluded.views`,
      )
      .bind(visitor),
    db
      .prepare(
        `INSERT OR IGNORE INTO traffic_day_people (day, visitor_hash)
         SELECT DISTINCT day, ? FROM site_visits WHERE visitor_hash = ? AND confirmed = 1`,
      )
      .bind(visitor, visitor),
    db
      .prepare(
        `INSERT OR IGNORE INTO traffic_people (visitor_hash, first_day)
         SELECT ?, MIN(day) FROM site_visits WHERE visitor_hash = ? AND confirmed = 1`,
      )
      .bind(visitor, visitor),
  ])
}

/** Record one anonymous page view from the app's beacon. Failures are non-fatal. */
export async function recordTrafficVisit(db: D1Database, request: Request, path: string, visitorId: string): Promise<void> {
  if (isBot(request)) return
  // The beacon can be the first request after a cold start, so make sure the
  // schema exists before the first insert.
  await ensureSchema(db)
  const visitor = await visitorHash(visitorId)
  const at = Date.now()
  const day = dayKey(at)

  await db
    .prepare(
      `INSERT INTO site_visits (day, visitor_hash, path, hits, last_seen)
       VALUES (?, ?, ?, 1, ?)
       ON CONFLICT(day, visitor_hash, path) DO UPDATE SET
         hits = site_visits.hits + 1,
         last_seen = excluded.last_seen`,
    )
    .bind(day, visitor, path, at)
    .run()

  // A browser that loads more than one page — the same path twice or two
  // different paths — is a person. A single page load under a fresh cookie is
  // what a scanner looks like, so those rows stay uncounted until it reads on.
  // Confirming the visitor marks every row it owns, first page included.
  const flipped = await db
    .prepare(
      `UPDATE site_visits SET confirmed = 1
        WHERE visitor_hash = ? AND confirmed = 0
          AND (SELECT SUM(hits) FROM site_visits WHERE visitor_hash = ?) > 1`,
    )
    .bind(visitor, visitor)
    .run()

  if (Number(flipped.meta.changes ?? 0) > 0) {
    await rollUpVisitor(db, visitor)
  } else {
    const counted = await db
      .prepare('SELECT 1 AS ok FROM site_visits WHERE visitor_hash = ? AND confirmed = 1 LIMIT 1')
      .bind(visitor)
      .first<{ ok: number }>()
    if (counted) await addView(db, day, path)
  }

  // Keep every table bounded without a scheduled job. Each delete is a seek on
  // the table's own day column.
  if (Math.random() < 0.01) {
    const cutoff = dayKey(at - 400 * 24 * 60 * 60 * 1_000)
    await db
      .batch([
        db.prepare('DELETE FROM site_visits WHERE day < ?').bind(cutoff),
        db.prepare('DELETE FROM traffic_daily WHERE day < ?').bind(cutoff),
        db.prepare('DELETE FROM traffic_paths WHERE day < ?').bind(cutoff),
        db.prepare('DELETE FROM traffic_day_people WHERE day < ?').bind(cutoff),
      ])
      .catch(() => undefined)
  }
}

/**
 * Rebuild the rollups from the raw rows, once, for the traffic that was counted
 * before they existed.
 *
 * The counters use MAX, not addition: a rollup can only ever be a subset of the
 * raw rows for the same day (it counts confirmed views that came through this
 * code), so the larger of the two is the exact figure. That makes the backfill
 * safe to repeat — no day is doubled if the marker is lost — and it also fixes
 * the day of the deploy itself, where rows were already counting before the
 * history was added.
 *
 * The marker is written in the same batch, so a failed attempt is retried later.
 */
export async function ensureTrafficRollups(db: D1Database): Promise<void> {
  const done = await db
    .prepare(`SELECT value FROM traffic_meta WHERE key = 'rollup_backfill'`)
    .first<{ value: string }>()
  if (done) return
  await db.batch([
    db.prepare(
      `INSERT INTO traffic_daily (day, visitors, views)
       SELECT day, COUNT(DISTINCT visitor_hash), SUM(hits) FROM site_visits WHERE confirmed = 1 GROUP BY day
       ON CONFLICT(day) DO UPDATE SET
         visitors = MAX(traffic_daily.visitors, excluded.visitors),
         views = MAX(traffic_daily.views, excluded.views)`,
    ),
    db.prepare(
      `INSERT INTO traffic_paths (day, path, visitors, views)
       SELECT day, path, COUNT(DISTINCT visitor_hash), SUM(hits) FROM site_visits WHERE confirmed = 1 GROUP BY day, path
       ON CONFLICT(day, path) DO UPDATE SET
         visitors = MAX(traffic_paths.visitors, excluded.visitors),
         views = MAX(traffic_paths.views, excluded.views)`,
    ),
    db.prepare(
      `INSERT OR IGNORE INTO traffic_day_people (day, visitor_hash)
       SELECT day, visitor_hash FROM site_visits WHERE confirmed = 1 GROUP BY day, visitor_hash`,
    ),
    db.prepare(
      `INSERT OR IGNORE INTO traffic_people (visitor_hash, first_day)
       SELECT visitor_hash, MIN(day) FROM site_visits WHERE confirmed = 1 GROUP BY visitor_hash`,
    ),
    db.prepare(`INSERT OR IGNORE INTO traffic_meta (key, value) VALUES ('rollup_backfill', ?)`).bind(String(Date.now())),
  ])
}

export { dayKey }
