import { Hono } from 'hono'

import type { TrafficDay, TrafficPage, TrafficSummary } from '../../shared/types'
import { isLocalTunnelHost } from '../../shared/traffic'
import { isGuestUser, isOwner, privateJson, requireUser } from '../auth'
import { requireDb } from '../db'
import type { AppContext } from '../env'
import { dayKey, ensureTrafficRollups } from '../traffic'

export const analytics = new Hono<AppContext>()

analytics.use('*', requireDb, requireUser)

analytics.get('/summary', async (c) => {
  const user = c.get('user')
  // Aggregate traffic is for signed-in people (email or Freebuff), including
  // the configured owner, but not anonymous guests. A local development tunnel
  // has no hosted sign-in, so its guest session may read the same aggregate
  // counts; this does not apply to a normal deployment.
  const tunnel = isLocalTunnelHost(new URL(c.req.url).hostname)
  if (isGuestUser(user) && !tunnel && !isOwner(c.env, user, c.req.raw)) {
    return privateJson(c, { error: 'forbidden', message: 'Sign in to view traffic.' }, 403)
  }

  const db = c.get('db')
  // Every figure below comes from the rollup tables, never from site_visits.
  // Each of these reads a number of rows bounded by the days and people in the
  // window — 30 daily rows, a few hundred path rows — so this dashboard cannot
  // spend D1's daily row-read allowance no matter how much history exists.
  await ensureTrafficRollups(db).catch(() => undefined)

  const today = dayKey()
  const weekStart = dayKey(Date.now() - 6 * 24 * 60 * 60 * 1_000)
  const monthStart = dayKey(Date.now() - 29 * 24 * 60 * 60 * 1_000)

  // The week before the window, used for the week-over-week retention count.
  const previousWeekStart = dayKey(Date.now() - 13 * 24 * 60 * 60 * 1_000)
  const [dailyResult, totalResult, weekResult, pagesResult, returningResult, retainedResult] = await Promise.all([
    db
      .prepare(
        `SELECT day, visitors, views
           FROM traffic_daily
          WHERE day >= ?
          ORDER BY day DESC`,
      )
      .bind(monthStart)
      .all<{ day: string; visitors: number; views: number }>(),
    db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM traffic_people) AS visitors,
                (SELECT COALESCE(SUM(views), 0) FROM traffic_daily) AS views`,
      )
      .first<{ visitors: number; views: number }>(),
    db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM (
                   SELECT visitor_hash FROM traffic_day_people WHERE day >= ? GROUP BY visitor_hash
                 )) AS visitors,
                (SELECT COALESCE(SUM(views), 0) FROM traffic_daily WHERE day >= ?) AS views`,
      )
      .bind(weekStart, weekStart)
      .first<{ visitors: number; views: number }>(),
    db
      .prepare(
        `SELECT path, SUM(visitors) AS visitors, SUM(views) AS views
           FROM traffic_paths
          WHERE day >= ?
          GROUP BY path
          ORDER BY views DESC, path ASC
          LIMIT 8`,
      )
      .bind(monthStart)
      .all<{ path: string; visitors: number; views: number }>(),
    // A visitor who came back: counted this week, first seen before it. The
    // people table is one row per person, so this reads a bounded table rather
    // than grouping every visit ever recorded.
    db
      .prepare(
        `SELECT COUNT(*) AS visitors
           FROM traffic_people p
          WHERE p.first_day < ?
            AND EXISTS (
                  SELECT 1 FROM traffic_day_people d
                   WHERE d.visitor_hash = p.visitor_hash AND d.day >= ?
                )`,
      )
      .bind(weekStart, weekStart)
      .first<{ visitors: number }>(),
    // A retained visitor: present in the window and in the 7 days before it.
    db
      .prepare(
        `SELECT COUNT(*) AS visitors
           FROM (SELECT DISTINCT visitor_hash FROM traffic_day_people WHERE day >= ?) current_week
           JOIN (SELECT DISTINCT visitor_hash FROM traffic_day_people WHERE day >= ? AND day < ?) prior_week
             ON prior_week.visitor_hash = current_week.visitor_hash`,
      )
      .bind(weekStart, previousWeekStart, weekStart)
      .first<{ visitors: number }>(),
  ])

  const days: TrafficDay[] = dailyResult.results.map((row) => ({
    day: String(row.day),
    visitors: Number(row.visitors ?? 0),
    views: Number(row.views ?? 0),
  }))
  const topPages: TrafficPage[] = pagesResult.results.map((row) => ({
    path: String(row.path),
    visitors: Number(row.visitors ?? 0),
    views: Number(row.views ?? 0),
  }))
  const todayRow = days.find((row) => row.day === today)
  const body: TrafficSummary = {
    today: { visitors: todayRow?.visitors ?? 0, views: todayRow?.views ?? 0 },
    last7Days: {
      visitors: Number(weekResult?.visitors ?? 0),
      views: Number(weekResult?.views ?? 0),
      returning: Number(returningResult?.visitors ?? 0),
      retained: Number(retainedResult?.visitors ?? 0),
    },
    allTime: { visitors: Number(totalResult?.visitors ?? 0), views: Number(totalResult?.views ?? 0) },
    days,
    topPages,
    updatedAt: Date.now(),
  }
  return privateJson(c, body)
})
