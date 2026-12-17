import { Hono, type Context } from 'hono'

import { requireDb } from '../db'
import type { AppContext } from '../env'

/**
 * Interest matching for the Video chat page.
 *
 * The chat's default WebSocket server (kiwi.college) only pairs people at
 * random, and the Pages deployer cannot host a Durable Object to run a matching
 * socket of its own. These two small D1 endpoints cover that gap: a visitor
 * posts the interests they want to match on, gets paired with someone who
 * shares at least one, and the two browsers exchange their WebRTC signals and
 * chat lines by polling the room. Visitors who leave interests blank, or no
 * match is found in a few seconds, still use the random WebSocket.
 */

export const talk = new Hono<AppContext>()

talk.use('*', requireDb)

const now = () => Date.now()
/** A visitor id is the 24-character base-36 id the page stores locally. */
const CID = /^[a-z0-9]{24}$/
const ROOM = /^[a-f0-9]{24}$/
const TAGS = 8
const TAG_CHARS = 24
/** A waiting visitor is dropped if they stop polling the find endpoint. */
const WAITER_STALE_MS = 20_000
/** A person whose browser stops polling a room is treated as gone. */
const PRESENCE_STALE_MS = 15_000
const MAX_EVENT_CHARS = 8_000
const MAX_EVENTS_PER_POLL = 100

function database(c: Context<AppContext>): D1Database {
  return c.get('db') as D1Database
}

let schema: Promise<void> | undefined
function ensureSchema(db: D1Database): Promise<void> {
  schema ??= db
    .batch([
      db.prepare(`CREATE TABLE IF NOT EXISTS talk_waiters (
        cid TEXT PRIMARY KEY,
        tags TEXT NOT NULL DEFAULT '[]',
        joined_at INTEGER NOT NULL,
        room TEXT
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS talk_rooms (
        id TEXT PRIMARY KEY,
        a TEXT NOT NULL,
        b TEXT NOT NULL,
        shared TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        seen_a INTEGER NOT NULL,
        seen_b INTEGER NOT NULL,
        ended INTEGER NOT NULL DEFAULT 0,
        ended_by TEXT
      )`),
      db.prepare(`CREATE TABLE IF NOT EXISTS talk_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        room TEXT NOT NULL,
        sender TEXT NOT NULL,
        payload TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )`),
      db.prepare(`CREATE INDEX IF NOT EXISTS talk_events_room ON talk_events(room, id)`),
    ])
    .then(() => undefined)
  return schema
}

function cleanTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const raw of value) {
    if (typeof raw !== 'string') continue
    const tag = raw.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, TAG_CHARS)
    if (tag && !out.includes(tag)) out.push(tag)
    if (out.length >= TAGS) break
  }
  return out
}

function parseTags(text: string): string[] {
  try {
    const parsed = JSON.parse(text) as unknown
    return cleanTags(parsed)
  } catch {
    return []
  }
}

function sharedTags(mine: string[], theirs: string[]): string[] {
  return mine.filter((tag) => theirs.includes(tag))
}

function randomId(bytes: number): string {
  const data = new Uint8Array(bytes)
  crypto.getRandomValues(data)
  return Array.from(data, (b) => b.toString(16).padStart(2, '0')).join('')
}

type WaiterRow = { cid: string; tags: string; joined_at: number; room: string | null }
type RoomRow = {
  id: string
  a: string
  b: string
  shared: string
  seen_a: number
  seen_b: number
  ended: number
  ended_by: string | null
}

function roomReply(row: RoomRow, cid: string, role: 'caller' | 'joiner') {
  return {
    status: 'matched',
    room: row.id,
    role,
    shared: parseTags(row.shared),
    partner: cid === row.a ? row.b : row.a,
  }
}

/**
 * Find a partner for these interests. One call both keeps the caller's place
 * in the queue and answers with a match when there is one, so the page only
 * needs a short poll loop. A matched waiting row is claimed with a conditional
 * update, so two people polling at the same moment cannot pair with the same
 * third person.
 */
talk.post('/find', async (c) => {
  const db = database(c)
  await ensureSchema(db)
  const body = (await c.req.json().catch(() => null)) as
    | { cid?: unknown; tags?: unknown; cancel?: unknown }
    | null
  const cid = typeof body?.cid === 'string' && CID.test(body.cid) ? body.cid : ''
  if (!cid) return c.json({ ok: false, error: 'Bad visitor id.' }, 400)
  if (body?.cancel === true) {
    await db.prepare('DELETE FROM talk_waiters WHERE cid = ?').bind(cid).run()
    return c.json({ ok: true, status: 'cancelled' })
  }
  const tags = cleanTags(body?.tags)
  if (!tags.length) return c.json({ ok: false, error: 'Add at least one interest.' }, 400)
  const at = now()
  await db.prepare('DELETE FROM talk_waiters WHERE joined_at < ?').bind(at - WAITER_STALE_MS).run()
  // Already claimed by someone else's find call since our last poll?
  const mine = await db.prepare('SELECT * FROM talk_waiters WHERE cid = ?').bind(cid).first<WaiterRow>()
  if (mine?.room) {
    const room = await db.prepare('SELECT * FROM talk_rooms WHERE id = ?').bind(mine.room).first<RoomRow>()
    if (room && !room.ended) return c.json({ ok: true, ...roomReply(room, cid, 'caller') })
    await db.prepare('DELETE FROM talk_waiters WHERE cid = ?').bind(cid).run()
  }
  // Take or refresh our place in the queue.
  if (mine) {
    await db
      .prepare('UPDATE talk_waiters SET tags = ?, joined_at = ? WHERE cid = ? AND room IS NULL')
      .bind(JSON.stringify(tags), at, cid)
      .run()
  } else {
    await db
      .prepare('INSERT OR REPLACE INTO talk_waiters (cid, tags, joined_at, room) VALUES (?, ?, ?, NULL)')
      .bind(cid, JSON.stringify(tags), at)
      .run()
  }
  // Look for the longest-waiting person who shares at least one interest.
  const rows = (
    await db
      .prepare('SELECT * FROM talk_waiters WHERE cid != ? AND room IS NULL AND joined_at >= ? ORDER BY joined_at ASC LIMIT 60')
      .bind(cid, at - WAITER_STALE_MS)
      .all<WaiterRow>()
  ).results ?? []
  for (const other of rows) {
    const shared = sharedTags(tags, parseTags(other.tags))
    if (!shared.length) continue
    const room = randomId(12)
    const claim = await db
      .prepare('UPDATE talk_waiters SET room = ? WHERE cid = ? AND room IS NULL AND joined_at >= ?')
      .bind(room, other.cid, at - WAITER_STALE_MS)
      .run()
    if (!claim.meta.changes) continue
    await db.prepare('DELETE FROM talk_waiters WHERE cid = ?').bind(cid).run()
    await db
      .prepare(
        'INSERT INTO talk_rooms (id, a, b, shared, created_at, seen_a, seen_b, ended, ended_by) VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL)',
      )
      .bind(room, other.cid, cid, JSON.stringify(shared), at, at, at)
      .run()
    // Drop any half-cleaned old rooms so the table stays small.
    await db.prepare('DELETE FROM talk_events WHERE created_at < ?').bind(at - 2 * 60 * 60 * 1000).run()
    await db.prepare('DELETE FROM talk_rooms WHERE created_at < ?').bind(at - 2 * 60 * 60 * 1000).run()
    return c.json({
      ok: true,
      status: 'matched',
      room,
      role: 'joiner',
      shared,
      partner: other.cid,
    })
  }
  return c.json({ ok: true, status: 'waiting' })
})

/**
 * One room call for both sides of a match: `poll` returns new events from the
 * partner and whether they left, `send` adds one signal or chat line, and
 * `leave` ends the room. Events are kept only until the other side reads them
 * or the room is left.
 */
talk.post('/room', async (c) => {
  const db = database(c)
  await ensureSchema(db)
  const body = (await c.req.json().catch(() => null)) as
    | { cid?: unknown; room?: unknown; action?: unknown; since?: unknown; data?: unknown }
    | null
  const cid = typeof body?.cid === 'string' && CID.test(body.cid) ? body.cid : ''
  const roomId = typeof body?.room === 'string' && ROOM.test(body.room) ? body.room : ''
  if (!cid || !roomId) return c.json({ ok: false, error: 'Bad room request.' }, 400)
  const room = await db.prepare('SELECT * FROM talk_rooms WHERE id = ?').bind(roomId).first<RoomRow>()
  if (!room || (room.a !== cid && room.b !== cid)) return c.json({ ok: false, error: 'Room not found.' }, 404)
  const mineIsA = room.a === cid
  const partner = mineIsA ? room.b : room.a
  const at = now()
  const action = body?.action

  if (action === 'leave') {
    if (!room.ended) {
      await db.prepare('UPDATE talk_rooms SET ended = 1, ended_by = ? WHERE id = ?').bind(cid, roomId).run()
    }
    await db.prepare('DELETE FROM talk_events WHERE room = ?').bind(roomId).run()
    return c.json({ ok: true, left: true })
  }

  if (action === 'send') {
    if (room.ended) return c.json({ ok: false, left: true }, 409)
    let payload = ''
    try {
      payload = JSON.stringify(body?.data ?? null)
    } catch {
      payload = 'null'
    }
    if (!payload || payload === 'null' || payload.length > MAX_EVENT_CHARS) {
      return c.json({ ok: false, error: 'Bad event.' }, 400)
    }
    const statement = mineIsA
      ? 'INSERT INTO talk_events (room, sender, payload, created_at) VALUES (?, ?, ?, ?)'
      : 'INSERT INTO talk_events (room, sender, payload, created_at) VALUES (?, ?, ?, ?)'
    await db.prepare(statement).bind(roomId, cid, payload, at).run()
    if (mineIsA) await db.prepare('UPDATE talk_rooms SET seen_a = ? WHERE id = ?').bind(at, roomId).run()
    else await db.prepare('UPDATE talk_rooms SET seen_b = ? WHERE id = ?').bind(at, roomId).run()
    return c.json({ ok: true })
  }

  // Default action is poll.
  const since = typeof body?.since === 'number' && Number.isFinite(body.since) && body.since > 0 ? Math.floor(body.since) : 0
  if (room.ended) {
    // The partner left. Report it even if this poll arrives after they did.
    if (room.ended_by && room.ended_by !== cid) return c.json({ ok: true, events: [], left: true })
    return c.json({ ok: true, events: [], left: false })
  }
  if (mineIsA) await db.prepare('UPDATE talk_rooms SET seen_a = ? WHERE id = ?').bind(at, roomId).run()
  else await db.prepare('UPDATE talk_rooms SET seen_b = ? WHERE id = ?').bind(at, roomId).run()
  const rows =
    (
      await db
        .prepare('SELECT id, payload FROM talk_events WHERE room = ? AND id > ? AND sender != ? ORDER BY id ASC LIMIT ?')
        .bind(roomId, since, cid, MAX_EVENTS_PER_POLL)
        .all<{ id: number; payload: string }>()
    ).results ?? []
  const events = rows.map((row) => {
    let data: unknown = null
    try {
      data = JSON.parse(row.payload)
    } catch {
      data = null
    }
    return { id: row.id, data }
  })
  const partnerSeen = mineIsA ? room.seen_b : room.seen_a
  const left = at - partnerSeen > PRESENCE_STALE_MS
  if (left) {
    await db.prepare('UPDATE talk_rooms SET ended = 1, ended_by = ? WHERE id = ?').bind(partner, roomId).run()
  }
  return c.json({ ok: true, events, left })
})
