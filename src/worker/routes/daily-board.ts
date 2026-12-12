import { Hono } from 'hono'

import { dayBefore } from '../../shared/case-stats'
import { DAILY_ROWS, DAILY_TOTAL, cleanName, madeName, type DailyBoard, type DailyBoardRow } from '../../shared/daily-board'
import { dayKey } from '../../shared/daily'
import { privateJson } from '../auth'
import type { AppContext } from '../env'

/**
 * The daily leaderboard: one row per browser.
 *
 * The browser sends the day it is playing and how many dailies it finished.
 * The Worker keeps the longest run of days it has seen, so the streak does not
 * depend on the device keeping its own history, and reads back the top rows in
 * one query. No account and no cookie are involved.
 */

export const dailyBoard = new Hono<AppContext>()

const DEVICE = /^[a-z0-9-]{8,64}$/i
const DAY = /^\d{4}-\d{2}-\d{2}$/

type Row = {
  device: string
  name: string
  day: string
  done: number
  streak: number
  updated_at: number
}

async function readBoard(db: D1Database, device: string, day: string): Promise<DailyBoard> {
  const result = await db
    .prepare(
      `SELECT device, name, day, done, streak, updated_at
         FROM daily_players
        ORDER BY streak DESC, done DESC, updated_at DESC
        LIMIT ${DAILY_ROWS}`,
    )
    .all<Row>()

  const rows: DailyBoardRow[] = result.results.map((row, index) => ({
    rank: index + 1,
    name: row.name,
    // A row last seen on another day has finished nothing today, and saying so
    // is more honest than showing yesterday's count.
    done: row.day === day ? Math.min(DAILY_TOTAL, Number(row.done ?? 0)) : 0,
    streak: Math.max(0, Number(row.streak ?? 0)),
    you: row.device === device,
  }))

  const mine = rows.find((row) => row.you)
  if (mine) return { day, rows, you: mine }

  const own = await db
    .prepare(`SELECT name, day, done, streak FROM daily_players WHERE device = ?`)
    .bind(device)
    .first<{ name: string; day: string; done: number; streak: number }>()
  if (!own) return { day, rows, you: null }

  // A row below the cut still comes back, so the reader always sees their own
  // streak on the page.
  const ahead = await db
    .prepare(
      `SELECT COUNT(*) AS ahead
         FROM daily_players
        WHERE streak > ? OR (streak = ? AND done > ?)`,
    )
    .bind(Number(own.streak ?? 0), Number(own.streak ?? 0), Number(own.done ?? 0))
    .first<{ ahead: number }>()

  return {
    day,
    rows,
    you: {
      rank: Number(ahead?.ahead ?? 0) + 1,
      name: own.name,
      done: own.day === day ? Math.min(DAILY_TOTAL, Number(own.done ?? 0)) : 0,
      streak: Math.max(0, Number(own.streak ?? 0)),
      you: true,
    },
  }
}

dailyBoard.get('/', async (c) => {
  const device = c.req.header('x-ink-device') ?? c.req.query('device') ?? ''
  const day = dayKey()
  return privateJson(c, await readBoard(c.get('db'), DEVICE.test(device) ? device.toLowerCase() : '', day))
})

dailyBoard.post('/', async (c) => {
  const body = (await c.req.json().catch(() => null)) as
    | { device?: unknown; name?: unknown; day?: unknown; done?: unknown }
    | null
  const rawDevice = typeof body?.device === 'string' ? body.device.toLowerCase() : ''
  if (!DEVICE.test(rawDevice)) {
    return privateJson(c, { error: 'bad_device', message: 'Open the board in a browser with storage on.' }, 400)
  }
  const device = rawDevice
  const today = dayKey()
  const day = typeof body?.day === 'string' && DAY.test(body.day) && body.day <= today ? body.day : today
  const done = Math.max(0, Math.min(DAILY_TOTAL, Math.round(Number(body?.done ?? 0)) || 0))
  const name = cleanName(typeof body?.name === 'string' ? body.name : '') || madeName(device)

  const db = c.get('db')
  const row = await db
    .prepare(`SELECT device, name, day, done, streak, updated_at FROM daily_players WHERE device = ?`)
    .bind(device)
    .first<Row>()

  if (!row) {
    if (done > 0) {
      await db
        .prepare(
          `INSERT INTO daily_players (device, name, day, done, streak, updated_at) VALUES (?, ?, ?, ?, 1, ?)`,
        )
        .bind(device, name, day, done, Date.now())
        .run()
    }
    return privateJson(c, await readBoard(db, device, today))
  }

  if (done === 0) {
    // A name change on a day with nothing finished keeps the streak intact.
    await db.prepare(`UPDATE daily_players SET name = ? WHERE device = ?`).bind(name, device).run()
    return privateJson(c, await readBoard(db, device, today))
  }

  const streak = row.day === day ? Math.max(1, Number(row.streak ?? 0)) : row.day === dayBefore(day) ? Number(row.streak ?? 0) + 1 : 1

  await db
    .prepare(`UPDATE daily_players SET name = ?, day = ?, done = ?, streak = ?, updated_at = ? WHERE device = ?`)
    .bind(name, day, done, streak, Date.now(), device)
    .run()

  return privateJson(c, await readBoard(db, device, today))
})
