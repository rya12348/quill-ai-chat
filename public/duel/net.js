/**
 * The room client for the two-player games.
 *
 * One call per tick does both jobs: it posts this seat's input (and, for the
 * host, the world snapshot) and returns the other seat's input and snapshot.
 * The worker stores the room in D1, so nothing here needs a socket.
 */

// Eight calls a second per seat was two D1 writes and two Worker requests per
// seat per tick. A quarter second is still smooth for a shared game and cuts
// the table's bill by two thirds.
const TICK_MS = 250

async function call(path, body) {
  const res = await fetch(`/api/duel${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
    cache: 'no-store',
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `Room error (${res.status}).`)
  return data
}

export class Room {
  constructor() {
    this.code = ''
    this.pid = ''
    this.name = ''
    /** The last answer from the worker, or null before the first one. */
    this.view = null
    this.error = ''
    this.busy = false
    /** Set once the other player has not been seen for a while. */
    this.stale = false
  }

  get joinable() {
    return Boolean(this.code && this.pid)
  }

  async create(name) {
    const out = await call('/create', { name })
    this.code = out.code
    this.pid = out.pid
    this.name = out.name
    return out
  }

  async join(code, name) {
    const out = await call('/join', { code, name })
    this.code = out.code
    this.pid = out.pid
    this.name = out.name
    return out
  }

  async pick(game) {
    return call('/pick', { code: this.code, pid: this.pid, game })
  }

  async again() {
    const out = await call('/again', { code: this.code, pid: this.pid })
    this.view = out
    return out
  }

  async leave() {
    const code = this.code
    const pid = this.pid
    this.code = ''
    this.pid = ''
    this.view = null
    if (!code || !pid) return
    try {
      await call('/leave', { code, pid })
    } catch (e) {
      // a closed room is the same as a left one
    }
  }

  /**
   * Post this seat and read the room. A slow answer is dropped rather than
   * queued: the next tick carries fresher input anyway.
   */
  async sync({ input, state, over, winner } = {}) {
    if (!this.joinable || this.busy) return null
    this.busy = true
    try {
      const out = await call('/sync', { code: this.code, pid: this.pid, input, state, over, winner })
      this.view = out
      this.error = ''
      this.stale = !out.other || out.other.ago > 6000
      return out
    } catch (e) {
      this.error = e.message || 'The room stopped answering.'
      return null
    } finally {
      this.busy = false
    }
  }

  /** Poll the room without posting anything, for the lobby. */
  async look() {
    return this.sync({})
  }
}

export { TICK_MS }
