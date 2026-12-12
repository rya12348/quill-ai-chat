import { json, readJson, isStr } from './http.js'
import { state, save } from './store.js'
import { ownerFromAuth, packToken } from './auth.js'

/** Shared by /api/unlock and /api/packs/<id>/unlock. */
export async function unlock(req, pack) {
  const parsed = await readJson(req)
  if (!parsed.ok) return json({ error: 'Invalid JSON' }, 400)
  const b = parsed.value || {}
  if (!isStr(b.sessionId, 200)) return json({ error: 'Bad request' }, 400)

  const session = state.sessions[b.sessionId]
  if (!session || session.pack !== pack) return json({ error: 'Unknown session' }, 402)

  const owner = ownerFromAuth(req) || session.owner || 'guest'
  const token = packToken(pack, owner)
  state.purchases[owner] = { ...(state.purchases[owner] || {}), [pack]: token }
  save()
  return json({ token, pack })
}
