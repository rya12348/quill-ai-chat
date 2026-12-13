import { Hono } from 'hono'

import { requireDb } from '../db'
import type { AppContext } from '../env'

/**
 * The Movies app's catalog.
 *
 * Ink does not send the browser to a movie site: this route asks a public
 * metadata catalog (Cinemeta — film titles, years, poster art, free and without
 * an account) from the Worker, so a network filter never sees the browser ask
 * for films at all. The page then plays a title through Ink's proxy with the
 * vidlink player, which runs end to end in the frame.
 *
 * Posters go through here too, cached at the edge: every student asking for the
 * same grid of art should cost the catalog one request, not one per visitor.
 */

const CINEMETA = 'https://v3-cinemeta.strem.io'
const POSTERS = 'https://images.metahub.space'
const LIST_TTL = 60 * 30

type RawMeta = {
  imdb_id?: string
  id?: string
  name?: string
  releaseInfo?: string
  poster?: string
}

type SlimMeta = { id: string; name: string; year: string; poster: string }

const slim = (m: RawMeta): SlimMeta | null => {
  const id = m.imdb_id ?? m.id
  if (!id || !/^tt\d+$/.test(id) || !m.name) return null
  return { id, name: m.name, year: (m.releaseInfo ?? '').slice(0, 4), poster: `/api/movies/poster/${id}` }
}

export const movies = new Hono<AppContext>()

movies.use('*', requireDb)

movies.get('/list', async (c) => {
  const type = c.req.query('type') === 'series' ? 'series' : 'movie'
  const q = (c.req.query('q') ?? '').trim().slice(0, 80)
  const kind = !q && c.req.query('kind') === 'year' ? 'year' : 'top'
  // A search rides the top catalog as its `search` extra, the one shape the
  // catalog answers; `year` is its own catalog id.
  const tail = q ? `search=${encodeURIComponent(q)}` : ''
  const upstream = await fetch(`${CINEMETA}/catalog/${type}/${kind}${tail ? `/${tail}` : ''}.json`, {
    headers: { accept: 'application/json' },
  })
  if (!upstream.ok) return c.json({ metas: [], message: 'The catalog did not answer.' }, 502)
  const body = (await upstream.json().catch(() => null)) as { metas?: RawMeta[] } | null
  const metas = (body?.metas ?? []).map(slim).filter((m): m is SlimMeta => m !== null).slice(0, 60)
  return c.json(
    { metas },
    { headers: { 'cache-control': `private, max-age=${LIST_TTL}` } },
  )
})

movies.get('/tmdb/:id', async (c) => {
  const id = c.req.param('id')
  if (!/^tt\d+$/.test(id)) return c.body('bad id', 400)
  // The player's canonical address is its catalog's own id, not the IMDb id
  // the grid carries — the two catalogs are joined once here and cached at
  // the edge, so a title costs the join one request however many visitors
  // open it.
  const cache = (caches as unknown as { default: Cache }).default
  const key = new Request(new URL(c.req.url).href)
  const hit = await cache.match(key)
  if (hit) return hit
  const upstream = await fetch(`https://themoviedb.vidsrc.su/api/tmdb/find/${id}?external_source=imdb_id`, {
    headers: { accept: 'application/json' },
  })
  if (!upstream.ok) return c.body('lookup failed', 502)
  const body = (await upstream.json().catch(() => null)) as
    | { movie_results?: { id?: number }[]; tv_results?: { id?: number }[] }
    | null
  const tmdb = String(body?.movie_results?.[0]?.id ?? body?.tv_results?.[0]?.id ?? '')
  if (!tmdb) return c.body('not found', 404)
  const response = c.json({ tmdb })
  response.headers.set('cache-control', 'public, max-age=86400')
  c.executionCtx.waitUntil(cache.put(key, response.clone()))
  return response
})

movies.get('/poster/:id', async (c) => {
  const id = c.req.param('id')
  if (!/^tt\d+$/.test(id)) return c.body('bad id', 400)
  // The edge cache: `caches.default` in the Workers runtime, typed narrowly in
  // this build.
  const cache = (caches as unknown as { default: Cache }).default
  const key = new Request(new URL(c.req.url).href)
  const hit = await cache.match(key)
  if (hit) return hit
  const upstream = await fetch(`${POSTERS}/poster/medium/${id}/img`)
  if (!upstream.ok) return c.body('no poster', 404)
  const response = new Response(upstream.body, {
    headers: {
      'content-type': upstream.headers.get('content-type') ?? 'image/jpeg',
      'cache-control': 'public, max-age=86400',
    },
  })
  c.executionCtx.waitUntil(cache.put(key, response.clone()))
  return response
})
