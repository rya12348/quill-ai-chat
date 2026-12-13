import { ArrowLeft, Loader2, Play, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { useFrameOrigin } from '../lib/useFrameOrigin'

/**
 * The Movies app.
 *
 * Ink's own catalog page: a grid of films and shows from the Worker's metadata
 * relay (no movie site is ever named to the network), and a player that opens
 * the title through Ink's proxy.
 */

type SlimMeta = { id: string; name: string; year: string; poster: string }
type ListState = { metas: SlimMeta[]; error: string | null; loading: boolean }
type Server = { url: string }
type Playing = { id: string; title: string; src: string; servers: Server[]; index: number }

/**
 * The player sources a title can open on, in the order Ink tries them. The
 * first opens on the title's canonical player page, which needs the player
 * catalog's own id — the page resolves it once through the Worker and opens
 * the source with it. No one source carries every film — some answer only
 * with old releases — so the player carries a switcher and the next source
 * takes the title. A source is listed only when Ink's proxy can actually
 * fetch its player page; several other embed services refuse a datacenter
 * IP before their player even loads.
 */
const openTmdb = async (imdbId: string): Promise<string | null> => {
  try {
    const response = await fetch(`/api/movies/tmdb/${imdbId}`, { credentials: 'same-origin' })
    if (!response.ok) return null
    const body = (await response.json().catch(() => null)) as { tmdb?: string } | null
    if (!body?.tmdb) return null
    return body.tmdb
  } catch {
    return null
  }
}

async function serversFor(type: 'movie' | 'series', id: string): Promise<Server[]> {
  const tmdb = await openTmdb(id)
  if (type === 'series') {
    return [
      ...(tmdb ? [{ url: `https://vidsrc.su/embed/tv/${tmdb}/1-1` }] : []),
      { url: `https://vidsrc.su/embed/tv/${id}/1-1` },
      ...(tmdb ? [{ url: `https://vidlink.pro/tv/${tmdb}` }] : []),
      { url: `https://videostr.net/embed/tv/${id}/1-1` },
    ]
  }
  return [
    ...(tmdb ? [{ url: `https://vidsrc.su/embed/movie/${tmdb}` }] : []),
    { url: `https://vidsrc.su/embed/movie?imdb=${id}` },
    // vidlink indexes by TMDB id; an IMDb id lands on "couldn't find
    // this content".
    ...(tmdb ? [{ url: `https://vidlink.pro/movie/${tmdb}` }] : []),
    ...(tmdb ? [{ url: `https://videostr.net/embed/movie/${tmdb}` }] : []),
    { url: `https://www.2embed.cc/embed/${id}` },
  ]
}

const listCache = new Map<string, SlimMeta[]>()

function PosterCard({ meta, onPlay }: { meta: SlimMeta; onPlay: () => void }) {
  return (
    <button
      type="button"
      onClick={onPlay}
      className="group text-left"
      aria-label={`Play ${meta.name}`}
    >
      <span className="relative block aspect-[2/3] overflow-hidden rounded-lg bg-surface-2">
        <img
          src={meta.poster}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
        />
        <span className="absolute inset-0 grid place-items-center bg-black/60 opacity-0 transition-opacity group-hover:opacity-100">
          <Play className="size-10 text-white" />
        </span>
      </span>
      <span className="mt-1.5 block truncate text-[12.5px] font-medium text-fg">{meta.name}</span>
      <span className="block text-[11px] text-muted">{meta.year}</span>
    </button>
  )
}

export function MoviesApp() {
  const frameChoice = useFrameOrigin()
  const [type, setType] = useState<'movie' | 'series'>('movie')
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [list, setList] = useState<ListState>({ metas: [], error: null, loading: true })
  const [playing, setPlaying] = useState<Playing | null>(null)
  const [opening, setOpening] = useState(false)

  // Search waits for a pause in typing: a key per letter would ask the catalog
  // for every prefix of a title before anyone finishes the word.
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(query.trim()), 400)
    return () => window.clearTimeout(timer)
  }, [query])

  // The players' ad scripts (tagivi's invoke_layer) plant a shell iframe —
  // no src, an id like container-<uuid> — straight onto the app's own <html>,
  // where it covers the player and eats the next click into a popup. Ad
  // shells live at the document root and own nothing; sweep them off.
  useEffect(() => {
    const sweep = () => {
      document
        .querySelectorAll('html > iframe[id^="container-"], html > iframe:not([src]), html > iframe[src=""]')
        .forEach((el) => el.remove())
      document.querySelectorAll('html > div, html > a').forEach((el) => {
        if (el.textContent?.trim() || el.childElementCount > 0) return
        const box = el.getBoundingClientRect()
        if (box.width >= 300 && box.height >= 100) el.remove()
      })
    }
    sweep()
    const observer = new MutationObserver(sweep)
    observer.observe(document.documentElement, { childList: true, subtree: false })
    return () => observer.disconnect()
  }, [])

  const key = useMemo(() => {
    return `t=${type}&q=${encodeURIComponent(search)}`
  }, [type, search])

  useEffect(() => {
    let cancelled = false
    const cached = listCache.get(key)
    if (cached) {
      setList({ metas: cached, error: null, loading: false })
      return
    }
    setList((prev) => ({ ...prev, loading: true, error: null }))
    void (async () => {
      try {
        const params = new URLSearchParams({ type })
        if (search) params.set('q', search)
        const response = await fetch(`/api/movies/list?${params}`, { credentials: 'same-origin' })
        const body = (await response.json().catch(() => null)) as
          | { metas?: SlimMeta[]; message?: string }
          | null
        if (cancelled) return
        const metas = body?.metas ?? []
        listCache.set(key, metas)
        setList({ metas, error: response.ok ? null : (body?.message ?? 'The catalog did not answer.'), loading: false })
      } catch {
        if (!cancelled) setList({ metas: [], error: 'The catalog did not answer.', loading: false })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [key, type, search])

  const open = (id: string, title: string, index: number) => {
    if (opening) return
    setOpening(true)
    void (async () => {
      try {
        const servers = await serversFor(type, id)
        const response = await fetch('/api/proxy/session', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ url: servers[index]?.url ?? servers[0].url }),
        })
        const body = (await response.json().catch(() => null)) as
          | { session?: { proxyPath?: string }; message?: string }
          | null
        const proxyPath = body?.session?.proxyPath
        if (!response.ok || !proxyPath) {
          setList((prev) => ({ ...prev, error: body?.message ?? 'That title could not be opened.' }))
          return
        }
        const src = frameChoice.origin ? new URL(proxyPath, frameChoice.origin).href : proxyPath
        setPlaying({ id, title, src, servers, index })
        setList((prev) => ({ ...prev, error: null }))
      } catch {
        setList((prev) => ({ ...prev, error: 'That title could not be opened.' }))
      } finally {
        setOpening(false)
      }
    })()
  }

  if (playing) {
    const switchTo = (index: number) => {
      if (index !== playing.index) open(playing.id, playing.title, index)
    }

    return (
      <main className="fixed inset-0 z-50 flex flex-col bg-black" aria-label="Movies">
        <div className="flex h-11 shrink-0 items-center gap-2 px-2">
          <button
            type="button"
            onClick={() => setPlaying(null)}
            className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-[13px] font-medium text-white/70 transition-colors hover:text-white"
          >
            <ArrowLeft className="size-4" />
            Movies
          </button>
          <span className="min-w-0 truncate text-[13.5px] font-medium text-white">{playing.title}</span>
          <span className="ml-auto flex items-center gap-1">
            {playing.servers.map((server, index) => (
              <button
                key={server.url}
                type="button"
                onClick={() => switchTo(index)}
                className={`h-7 rounded-control px-2 text-[12px] font-medium transition-colors ${
                  index === playing.index
                    ? 'bg-white/20 text-white'
                    : 'text-white/60 hover:bg-white/10 hover:text-white'
                }`}
              >
                {index + 1}
              </button>
            ))}
          </span>
        </div>
        <iframe
          src={playing.src}
          title={playing.title}
          allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
          allowFullScreen
          className="min-h-0 w-full flex-1 border-0"
        />
      </main>
    )
  }

  return (
    <main className="mx-auto w-full max-w-[1004px] px-4 pb-16 pt-8" aria-label="Movies">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em] text-fg">Movies</h1>
        <div className="flex overflow-hidden rounded-control border border-line">
          {(['movie', 'series'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              className={`px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                type === t ? 'bg-surface text-fg' : 'text-muted hover:text-fg'
              }`}
            >
              {t === 'movie' ? 'Movies' : 'Shows'}
            </button>
          ))}
        </div>
        <label className="ml-auto flex h-9 w-full max-w-[280px] items-center gap-2 rounded-control border border-line px-2.5">
          <Search className="size-3.5 shrink-0 text-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${type === 'movie' ? 'movies' : 'shows'}`}
            className="w-full bg-transparent text-[13px] text-fg outline-none placeholder:text-muted"
          />
        </label>
      </div>

      {list.error ? (
        <p className="mt-8 text-[13px] text-muted">{list.error}</p>
      ) : list.loading && !list.metas.length ? (
        <div className="mt-16 grid place-items-center">
          <Loader2 className="size-6 animate-spin text-muted" />
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-6">
          {list.metas.map((meta) => (
            <PosterCard key={meta.id} meta={meta} onPlay={() => open(meta.id, meta.name, 0)} />
          ))}
        </div>
      )}
      {!list.loading && !list.error && !list.metas.length ? (
        <p className="mt-8 text-[13px] text-muted">Nothing found. Try another spelling.</p>
      ) : null}
      {opening ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-bg/80">
          <Loader2 className="size-6 animate-spin text-muted" />
        </div>
      ) : null}
    </main>
  )
}
