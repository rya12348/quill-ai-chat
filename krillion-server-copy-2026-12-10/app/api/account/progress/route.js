import { json, readJson } from '@/lib/http'
import { state, save } from '@/lib/store'
import { ownerFromAuth } from '@/lib/auth'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const SIGN_IN = 'Sign in with Google to sync your progress.'

export async function GET(req) {
  const owner = ownerFromAuth(req)
  if (!owner) return json({ error: SIGN_IN }, 401)

  const after = new URL(req.url).searchParams.get('after') || ''
  const all = state.progress[owner] || []
  const pageSize = 50
  const start = after ? all.findIndex((r) => (r.key || '') > after) : 0
  const from = start < 0 ? all.length : start
  const records = all.slice(from, from + pageSize)
  const next = from + pageSize < all.length ? records[records.length - 1]?.key ?? null : null
  return json({ records, next })
}

export async function POST(req) {
  const owner = ownerFromAuth(req)
  if (!owner) return json({ error: SIGN_IN }, 401)

  const parsed = await readJson(req)
  if (!parsed.ok) return json({ error: 'Invalid JSON' }, 400)
  const b = parsed.value || {}
  if (!Array.isArray(b.records)) return json({ error: 'Bad request' }, 400)

  const list = (state.progress[owner] ||= [])
  let saved = 0
  for (const record of b.records) {
    if (!record || typeof record !== 'object') continue
    const key = [record.kind, record.scope, String(record.game).padStart(10, '0')].join(':')
    const item = { ...record, key }
    const at = list.findIndex((r) => r.key === key)
    if (at < 0) {
      list.push(item)
      saved++
    } else if (Number(item.score) > Number(list[at].score)) {
      list[at] = item
      saved++
    }
  }
  save()
  return json({ ok: true, saved })
}
