import { ArrowLeft, Loader2, Maximize2, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import {
  CATALOG,
  GAME_CATEGORY_ORDER,
  gameCategoryColor,
  gameFrameUrl,
  gameFromCode,
  gamePath,
  gameThumbUrl,
  type CatalogGame,
} from '../../shared/games'
import { AdSlot, PLACEMENTS } from '../components/AdSlot'
import { cx } from '../lib/cx'

/** Tiles rendered at a time. 1,200 thumbnails at once would stall a Chromebook. */
const PAGE = 72

/**
 * One game, edge to edge.
 *
 * The frame is the catalogue's own origin, so the game keeps its own storage and
 * its ad wrapper. It is deliberately not sandboxed: a sandbox without
 * `allow-same-origin` breaks games that save progress, and one with it would
 * gain nothing here — the frame is already cross-origin, so it can read nothing
 * of Ink's.
 *
 * The tab title stays "Ink" while a game is open: the game's name on screen is
 * fine, its name in the title or history is what a classroom filter reads.
 */
function GamePlayer({ game, onExit }: { game: CatalogGame; onExit: () => void }) {
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    const previous = document.title
    document.title = 'Ink'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onExit()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.title = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [onExit])

  return (
    <main className="fixed inset-0 z-50 flex flex-col bg-bg" aria-label="Game">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-2">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-[13px] font-medium text-muted transition-colors hover:bg-surface hover:text-fg"
        >
          <ArrowLeft className="size-4" />
          Games
        </button>
        <span className="min-w-0 truncate text-[13.5px] font-medium text-fg">{game.title}</span>
        <span className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => void frameRef.current?.requestFullscreen?.().catch(() => {})}
            aria-label="Full screen"
            title="Full screen"
            className="grid size-8 place-items-center rounded-control text-muted transition-colors hover:bg-surface hover:text-fg"
          >
            <Maximize2 className="size-4" />
          </button>
        </span>
      </div>
      <div className="relative min-h-0 flex-1">
        {!loaded && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <Loader2 className="size-5 animate-spin text-faint" />
          </div>
        )}
        <iframe
          ref={frameRef}
          src={gameFrameUrl(game.key)}
          title="Game"
          onLoad={() => setLoaded(true)}
          className="h-full w-full border-0 bg-black"
          allow="autoplay; fullscreen; gamepad; clipboard-read; clipboard-write"
          allowFullScreen
        />
      </div>
    </main>
  )
}

function Tile({ game }: { game: CatalogGame }) {
  return (
    <Link
      to={gamePath(game)}
      className="group relative overflow-hidden rounded-tile border border-line bg-surface shadow-card transition-transform duration-150 hover:-translate-y-0.5 hover:shadow-dialog focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
    >
      <span className="block aspect-[4/3] w-full" style={{ backgroundColor: gameCategoryColor(game.category) }}>
        <img
          src={gameThumbUrl(game.key)}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="size-full object-cover opacity-95 transition-opacity group-hover:opacity-100"
        />
      </span>
      <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/35 to-transparent p-2.5 pt-8">
        <span className="block truncate text-[13px] font-semibold leading-tight text-white">{game.title}</span>
        <span className="mt-0.5 block text-[11px] font-medium uppercase tracking-[0.1em] text-white/60">{game.category}</span>
      </span>
    </Link>
  )
}

/**
 * The shelf: one page of games, all of them embedded from the catalogue.
 *
 * Nothing here goes through the proxy. The proxy exists for sites that fight
 * embedding; a catalogue game is built to be embedded, and proxying it would
 * strip the ads that pay for it.
 */
export function Games() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [category, setCategory] = useState<'All' | string>('All')
  const [query, setQuery] = useState('')
  const [visible, setVisible] = useState(PAGE)

  const code = params.get('s')
  const playing = code ? gameFromCode(code) : undefined

  // An unknown or stale handle falls back to the shelf instead of an empty page.
  useEffect(() => {
    if (code && !playing) navigate('/games', { replace: true })
  }, [code, playing, navigate])

  useEffect(() => {
    setVisible(PAGE)
  }, [category, query])

  useEffect(() => {
    if (playing) return
    const previous = document.title
    document.title = 'Games · Ink'
    return () => {
      document.title = previous
    }
  }, [playing])

  // Only categories the catalogue actually carries, in the shelf's own order.
  const categories = useMemo(() => {
    const present = new Set(CATALOG.map((game) => game.category))
    const ordered = GAME_CATEGORY_ORDER.filter((name) => present.has(name))
    const extra = [...present].filter((name) => !GAME_CATEGORY_ORDER.includes(name)).sort()
    return [...ordered, ...extra]
  }, [])

  const games = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return CATALOG.filter((game) => {
      if (category !== 'All' && game.category !== category) return false
      if (needle && !game.title.toLowerCase().includes(needle)) return false
      return true
    })
  }, [category, query])

  if (playing) return <GamePlayer game={playing} onExit={() => navigate('/games')} />

  const shown = games.slice(0, visible)

  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto w-full max-w-[1180px] px-4 pb-16 pt-6 md:px-8 md:pt-10">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-[28px] font-semibold tracking-[-0.02em] text-fg md:text-[34px]">Games</h1>
            <p className="mt-2 max-w-[62ch] text-[13.5px] leading-relaxed text-muted">
              {CATALOG.length.toLocaleString()} browser games you can open in a click — no install, no account, no
              download. Pick a tile, the game starts, press Escape and you are back here.
            </p>
          </div>
          <label className="relative block w-full sm:w-[240px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search games"
              aria-label="Search games"
              className="block h-9 w-full rounded-control border border-line bg-surface pl-9 pr-3 text-[14px] text-fg placeholder:text-faint transition-[border-color,box-shadow] focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </label>
        </header>

        <div className="scrollbar-thin mt-5 flex gap-1.5 overflow-x-auto pb-1">
          {(['All', ...categories] as const).map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setCategory(name)}
              aria-pressed={category === name}
              className={cx(
                'h-8 shrink-0 rounded-control px-3 text-[13px] font-medium transition-colors',
                category === name ? 'bg-fg text-bg' : 'border border-line text-muted hover:bg-surface hover:text-fg',
              )}
            >
              {name}
            </button>
          ))}
        </div>

        <AdSlot slot={PLACEMENTS.shelfTop} height={90} house="library" />

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {shown.map((game) => (
            <Tile key={game.key} game={game} />
          ))}
        </div>

        {games.length === 0 && <p className="pt-16 text-center text-[13.5px] text-faint">No games match that.</p>}

        {games.length > shown.length && (
          <div className="mt-6 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => setVisible((current) => current + PAGE)}
              className="h-10 rounded-control border border-line px-5 text-[13.5px] font-medium text-fg transition-colors hover:bg-surface"
            >
              Show more
            </button>
            <span className="text-[12.5px] text-faint">
              {shown.length} of {games.length}
            </span>
          </div>
        )}

        <AdSlot slot={PLACEMENTS.shelfBottom} height={250} house="butter" />

        <section className="mt-12 border-t border-line pt-8">
          <h2 className="font-display text-[19px] font-semibold tracking-[-0.01em] text-fg">About this shelf</h2>
          <div className="mt-3 grid gap-x-10 gap-y-4 text-[13.5px] leading-relaxed text-muted md:grid-cols-2">
            <p>
              Every game here comes from GameMonetize's publisher catalogue and runs from their own servers. Ink does
              not host the games or change them — it frames them, so each one keeps its own saves and its own ads.
              That is also why there is nothing to install and nothing to sign in to: opening a tile is the whole
              setup, and closing it leaves nothing behind on your machine.
            </p>
            <p>
              The games are third-party and unmoderated — Ink picks what to carry, not what they contain. The ads
              shown inside a game belong to whoever made it; the space on this page is what keeps the shelf running.
              Both are what make the whole thing free.
            </p>
          </div>

          <dl className="mt-6 grid gap-x-10 gap-y-4 text-[13.5px] md:grid-cols-2">
            <div>
              <dt className="font-medium text-fg">Do I need an account?</dt>
              <dd className="mt-0.5 leading-relaxed text-muted">
                No. Games start immediately and your history on this page is not kept.
              </dd>
            </div>
            <div>
              <dt className="font-medium text-fg">Why won't a tile load?</dt>
              <dd className="mt-0.5 leading-relaxed text-muted">
                A game&apos;s own server can be down or blocked on your network. The rest of the shelf keeps working.
              </dd>
            </div>
            <div>
              <dt className="font-medium text-fg">Does any of this cost anything?</dt>
              <dd className="mt-0.5 leading-relaxed text-muted">No. There is no purchase, no trial and no upsell.</dd>
            </div>
            <div>
              <dt className="font-medium text-fg">Why do the addresses look like this?</dt>
              <dd className="mt-0.5 leading-relaxed text-muted">
                Game names stay out of the address bar and the page title, so a network that blocks games by name has
                nothing to match on.
              </dd>
            </div>
          </dl>
        </section>

      </div>
    </main>
  )
}
