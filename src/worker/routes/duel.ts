import { Hono, type Context } from 'hono'

import { requireDb } from '../db'
import type { AppContext } from '../env'

/**
 * Play a friend: two-player rooms for Ink's own games.
 *
 * The Pages deployer can host a Worker and D1, not a Durable Object, so the
 * room state lives in D1 and both browsers poll it — the same shape Puffer
 * Party uses. One call does both jobs: a seat posts its input and the answer
 * carries the other seat's input and the host's world snapshot. That halves
 * the traffic a two-way game would cost.
 *
 * The host is the authority. It runs the simulation and publishes a compact
 * snapshot; the guest sends only its input and draws the snapshot it is given.
 * Nothing here knows the rules of a game: `game` is a name, `input` and
 * `state` are small JSON blobs the two pages understand.
 */

export const duel = new Hono<AppContext>()

duel.use('*', requireDb)

const now = () => Date.now()
/** A four-letter code, said out loud: no vowels that make words, no O or I. */
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const CODE_CHARS = 4
const NAME_CHARS = 14
/** A seat that has not polled in this long has left the room. */
const SEAT_STALE_MS = 20_000
/** Rooms that nobody has touched for this long are swept away. */
const ROOM_TTL_MS = 2 * 60 * 60 * 1000
const GAMES = new Set(['seek', 'arena', 'sumo'])
/** Bounds on the JSON blobs, so one page cannot fill the table. */
const INPUT_CHARS = 600
const STATE_CHARS = 2_500

/** The handle `requireDb` put on the context, or a clear error instead of a
 *  crash when the database is not configured. */
function database(c: Context<AppContext>): D1Database {
  return c.get('db') as D1Database
}

let schema: Promise<void> | undefined
function ensureSchema(db: D1Database): Promise<void> {
  schema ??= db
    .batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS duel_rooms (
        id TEXT PRIMARY KEY,
        host TEXT NOT NULL,
        game TEXT NOT NULL DEFAULT 'seek',
        status TEXT NOT NULL DEFAULT 'lobby',
        round INTEGER NOT NULL DEFAULT 0,
        winner TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS duel_seats (
        room TEXT NOT NULL,
        pid TEXT NOT NULL,
        name TEXT NOT NULL,
        seat INTEGER NOT NULL,
        input TEXT NOT NULL DEFAULT '{}',
        state TEXT NOT NULL DEFAULT '{}',
        seen_at INTEGER NOT NULL,
        PRIMARY KEY (room, pid)
      )`),
      db.prepare(`CREATE INDEX IF NOT EXISTS duel_seats_room ON duel_seats(room, seat)`),
    ])
    .then(() => undefined)
  return schema
}

type RoomRow = {
  id: string
  host: string
  game: string
  status: string
  round: number
  winner: string | null
  updated_at: number
}

type SeatRow = {
  room: string
  pid: string
  name: string
  seat: number
  input: string
  state: string
  seen_at: number
}

function cleanName(value: unknown): string {
  return String(value ?? '')
    .replace(/[^\p{L}\p{N} _.'-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_CHARS)
}

function cleanCode(value: unknown): string {
  return String(value ?? '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, CODE_CHARS)
}

function roomCode(): string {
  let out = ''
  for (let index = 0; index < CODE_CHARS; index += 1) {
    out += CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]
  }
  return out
}

/** A blob from the page, cut to size and forced to be an object. */
function cleanBlob(value: unknown, limit: number): string {
  if (!value || typeof value !== 'object') return '{}'
  let text = ''
  try {
    text = JSON.stringify(value)
  } catch {
    return '{}'
  }
  return text.length > limit ? '{}' : text
}

/** The page must be served by Ink: no other site may drive a room. */
function crossSite(c: Context<AppContext>): boolean {
  const origin = c.req.header('origin')
  if (!origin) return false
  try {
    return new URL(origin).host !== new URL(c.req.url).host
  } catch {
    return true
  }
}

async function roomOf(db: D1Database, code: string): Promise<RoomRow | undefined> {
  return db
    .prepare(`SELECT id, host, game, status, round, winner, updated_at FROM duel_rooms WHERE id = ?`)
    .bind(code)
    .first<RoomRow>()
    .then((row) => row ?? undefined)
}

async function seatsOf(db: D1Database, code: string): Promise<SeatRow[]> {
  const rows = await db
    .prepare(`SELECT room, pid, name, seat, input, state, seen_at FROM duel_seats WHERE room = ? ORDER BY seat`)
    .bind(code)
    .all<SeatRow>()
  return rows.results ?? []
}

/** Drop a seat that stopped polling, and the room with it once it is empty. */
async function sweep(db: D1Database, code: string, room: RoomRow): Promise<{ room: RoomRow; seats: SeatRow[] }> {
  const stale = now() - SEAT_STALE_MS
  await db.prepare(`DELETE FROM duel_seats WHERE room = ? AND seen_at < ?`).bind(code, stale).run()
  let seats = await seatsOf(db, code)
  if (!seats.length) {
    await db.prepare(`DELETE FROM duel_rooms WHERE id = ?`).bind(code).run()
    await db.prepare(`DELETE FROM duel_seats WHERE room = ?`).bind(code).run()
    return { room: { ...room, status: 'gone' }, seats }
  }
  // the host leaving ends the table: the guest cannot be the authority
  const hostSeat = seats.find((seat) => seat.pid === room.host)
  if (!hostSeat) {
    const next = seats.find((seat) => seat.seat === 0) ?? seats[0]
    await db.prepare(`UPDATE duel_rooms SET host = ?, status = 'lobby', updated_at = ? WHERE id = ?`).bind(next.pid, now(), code).run()
    room = { ...room, host: next.pid, status: 'lobby' }
  }
  seats = await seatsOf(db, code)
  return { room, seats }
}

/** Old rooms, swept on the way in. A two-hour-old code is nobody's match. */
let lastSweep = 0
async function sweepOldRooms(db: D1Database): Promise<void> {
  if (now() - lastSweep < 60_000) return
  lastSweep = now()
  const cut = now() - ROOM_TTL_MS
  await db.batch([
    db.prepare(`DELETE FROM duel_seats WHERE room IN (SELECT id FROM duel_rooms WHERE updated_at < ?)`).bind(cut),
    db.prepare(`DELETE FROM duel_rooms WHERE updated_at < ?`).bind(cut),
  ])
}

function view(room: RoomRow, seats: SeatRow[], pid: string) {
  const mine = seats.find((seat) => seat.pid === pid)
  const other = seats.find((seat) => seat.pid !== pid)
  return {
    seat: mine?.seat ?? 0,
    alone: !other,
    room: { code: room.id, game: room.game, status: room.status, round: room.round, winner: room.winner, host: room.host === pid },
    you: mine ? { name: mine.name } : null,
    other: other
      ? {
          name: other.name,
          input: safeJson(other.input),
          state: safeJson(other.state),
          ago: Math.max(0, now() - Number(other.seen_at)),
        }
      : null,
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return {}
  }
}

const noStore = { 'cache-control': 'no-store' } as const

duel.post('/create', async (c) => {
  if (crossSite(c)) return c.json({ error: 'Cross-site request refused.' }, 403)
  const db = database(c)
  await ensureSchema(db)
  await sweepOldRooms(db)
  const body = (await c.req.json().catch(() => ({}))) as { name?: string }
  const name = cleanName(body.name) || 'Player'
  let code = roomCode()
  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (!(await roomOf(db, code))) break
    code = roomCode()
  }
  const pid = crypto.randomUUID()
  const stamp = now()
  await db.batch([
    db.prepare(`INSERT INTO duel_rooms (id, host, game, status, round, created_at, updated_at) VALUES (?, ?, 'seek', 'lobby', 0, ?, ?)`).bind(code, pid, stamp, stamp),
    db.prepare(`INSERT INTO duel_seats (room, pid, name, seat, seen_at) VALUES (?, ?, ?, 0, ?)`).bind(code, pid, name, stamp),
  ])
  return c.json({ code, pid, name }, 201, noStore)
})

duel.post('/join', async (c) => {
  if (crossSite(c)) return c.json({ error: 'Cross-site request refused.' }, 403)
  const db = database(c)
  await ensureSchema(db)
  const body = (await c.req.json().catch(() => ({}))) as { code?: string; name?: string }
  const code = cleanCode(body.code)
  if (code.length !== CODE_CHARS) return c.json({ error: 'A room code is four letters.' }, 400)
  const name = cleanName(body.name) || 'Player'
  const found = await roomOf(db, code)
  if (!found) return c.json({ error: 'No room with that code.' }, 404)
  const { room, seats } = await sweep(db, code, found)
  if (room.status === 'gone') return c.json({ error: 'That room has closed.' }, 404)
  if (seats.length >= 2) return c.json({ error: 'That room already has two players.' }, 409)
  const pid = crypto.randomUUID()
  const seat = seats.length ? Math.max(...seats.map((s) => s.seat)) + 1 : 0
  const stamp = now()
  // The room stays in the lobby: the host still has to pick a game, and both
  // screens switch only when that happens.
  await db.batch([
    db.prepare(`INSERT INTO duel_seats (room, pid, name, seat, seen_at) VALUES (?, ?, ?, ?, ?)`).bind(code, pid, name, seat, stamp),
    db.prepare(`UPDATE duel_rooms SET updated_at = ? WHERE id = ?`).bind(stamp, code),
  ])
  return c.json({ code, pid, name }, 201, noStore)
})

duel.post('/pick', async (c) => {
  if (crossSite(c)) return c.json({ error: 'Cross-site request refused.' }, 403)
  const db = database(c)
  await ensureSchema(db)
  const body = (await c.req.json().catch(() => ({}))) as { code?: string; pid?: string; game?: string }
  const code = cleanCode(body.code)
  const pid = String(body.pid ?? '')
  const game = String(body.game ?? '')
  if (!GAMES.has(game)) return c.json({ error: 'Unknown game.' }, 400)
  const found = await roomOf(db, code)
  if (!found) return c.json({ error: 'No room with that code.' }, 404)
  if (found.host !== pid) return c.json({ error: 'Only the host picks the game.' }, 403)
  await db
    .prepare(`UPDATE duel_rooms SET game = ?, status = 'playing', round = round + 1, winner = NULL, updated_at = ? WHERE id = ?`)
    .bind(game, now(), code)
    .run()
  await db.prepare(`UPDATE duel_seats SET state = '{}' WHERE room = ?`).bind(code).run()
  return c.json({ ok: true }, 200, noStore)
})

/**
 * One call per tick: post what this seat is doing, read what the other seat and
 * the room are doing. Both players poll it, so the same route is the write and
 * the read.
 */
duel.post('/sync', async (c) => {
  if (crossSite(c)) return c.json({ error: 'Cross-site request refused.' }, 403)
  const db = database(c)
  await ensureSchema(db)
  const body = (await c.req.json().catch(() => ({}))) as {
    code?: string
    pid?: string
    input?: unknown
    state?: unknown
    over?: boolean
    winner?: string
  }
  const code = cleanCode(body.code)
  const pid = String(body.pid ?? '')
  if (!code || !pid) return c.json({ error: 'Code and player are required.' }, 400)
  const found = await roomOf(db, code)
  if (!found) return c.json({ error: 'That room has closed.' }, 404)

  const stamp = now()
  const input = cleanBlob(body.input, INPUT_CHARS)
  const state = cleanBlob(body.state, STATE_CHARS)
  await db
    .prepare(`UPDATE duel_seats SET input = ?, state = ?, seen_at = ? WHERE room = ? AND pid = ?`)
    .bind(input, state, stamp, code, pid)
    .run()
  // a finished round is recorded once, by the host
  if (body.over === true && found.host === pid) {
    const winner = ['you', 'them', 'draw'].includes(String(body.winner)) ? String(body.winner) : 'draw'
    await db.prepare(`UPDATE duel_rooms SET winner = ?, status = 'over', updated_at = ? WHERE id = ?`).bind(winner, stamp, code).run()
  } else {
    // The only reader of updated_at is the two-hour sweep, so a tick does not
    // need to rewrite it. Once a minute keeps the room alive just as well.
    await db
      .prepare(`UPDATE duel_rooms SET updated_at = ? WHERE id = ? AND updated_at < ?`)
      .bind(stamp, code, stamp - 60_000)
      .run()
  }
  const { room, seats } = await sweep(db, code, found)
  if (room.status === 'gone') return c.json({ error: 'That room has closed.' }, 404)
  return c.json(view(room, seats, pid), 200, noStore)
})

duel.post('/again', async (c) => {
  if (crossSite(c)) return c.json({ error: 'Cross-site request refused.' }, 403)
  const db = database(c)
  await ensureSchema(db)
  const body = (await c.req.json().catch(() => ({}))) as { code?: string; pid?: string }
  const code = cleanCode(body.code)
  const pid = String(body.pid ?? '')
  const found = await roomOf(db, code)
  if (!found) return c.json({ error: 'No room with that code.' }, 404)
  await db
    .prepare(`UPDATE duel_rooms SET status = 'playing', round = round + 1, winner = NULL, updated_at = ? WHERE id = ?`)
    .bind(now(), code)
    .run()
  await db.prepare(`UPDATE duel_seats SET state = '{}' WHERE room = ?`).bind(code).run()
  const seats = await seatsOf(db, code)
  return c.json(view(found, seats, pid), 200, noStore)
})

duel.post('/leave', async (c) => {
  if (crossSite(c)) return c.json({ error: 'Cross-site request refused.' }, 403)
  const db = database(c)
  await ensureSchema(db)
  const body = (await c.req.json().catch(() => ({}))) as { code?: string; pid?: string }
  const code = cleanCode(body.code)
  const pid = String(body.pid ?? '')
  await db.prepare(`DELETE FROM duel_seats WHERE room = ? AND pid = ?`).bind(code, pid).run()
  const room = await roomOf(db, code)
  if (room && room.host === pid) {
    await db.prepare(`DELETE FROM duel_rooms WHERE id = ?`).bind(code).run()
    await db.prepare(`DELETE FROM duel_seats WHERE room = ?`).bind(code).run()
  }
  return c.json({ ok: true }, 200, noStore)
})

/** How many matches are open, for the lobby line on the page. */
duel.get('/open', async (c) => {
  const db = database(c)
  await ensureSchema(db)
  const cut = now() - ROOM_TTL_MS
  const row = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM duel_rooms r
       WHERE r.updated_at > ? AND (SELECT COUNT(*) FROM duel_seats s WHERE s.room = r.id) < 2`,
    )
    .bind(cut)
    .first<{ n: number }>()
  return c.json({ open: Number(row?.n ?? 0) }, 200, noStore)
})
