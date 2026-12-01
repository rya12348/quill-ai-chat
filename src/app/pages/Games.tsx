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
const PAGE = 96

/** Every twelfth tile runs double size, so the grid reads as a mosaic. */
const isHero = (index: number) => index % 12 === 0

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
          src={gameFrameUrl(game)}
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

/**
 * One tile of the mosaic.
 *
 * A hero tile is twice as wide and twice as tall, keeps its title large, and
 * shows the category; the small tiles stay art-first with a single tight line.
 */
function Tile({ game, hero }: { game: CatalogGame; hero: boolean }) {
  return (
    <Link
      to={gamePath(game)}
      className={cx(
        'group relative block overflow-hidden rounded-lg bg-surface transition-transform duration-150 hover:z-10 hover:shadow-dialog focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
        hero ? 'col-span-2 row-span-2' : 'col-span-1 row-span-1',
      )}
    >
      <span className="absolute inset-0 block" style={{ backgroundColor: gameCategoryColor(game.category) }}>
        <img
          src={gameThumbUrl(game)}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className="size-full object-cover opacity-95 transition-opacity group-hover:opacity-100"
        />
      </span>
      <span
        className={cx(
          'pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent',
          hero ? 'p-3 pt-14 sm:p-4 sm:pt-20' : 'p-2 pt-6',
        )}
      >
        <span
          className={cx(
            'block truncate font-semibold leading-tight text-white',
            hero ? 'text-[15px] sm:text-[19px]' : 'text-[11.5px]',
          )}
        >
          {game.title}
        </span>
        {hero && (
          <span className="mt-1 block text-[11px] font-medium uppercase tracking-[0.12em] text-white/65">
            {game.category}
          </span>
        )}
      </span>
    </Link>
  )
}

/**
 * The shelf: a dense mosaic of games, all embedded from the catalogue.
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
      <div className="mx-auto w-full max-w-[1680px] px-2 pb-16 pt-4 md:px-4 md:pt-6">
        <div className="flex flex-wrap items-center gap-2 px-1">
          <h1 className="font-display text-[20px] font-semibold tracking-[-0.02em] text-fg md:text-[24px]">Games</h1>
          <span className="text-[12.5px] text-faint">{CATALOG.length.toLocaleString()}</span>
          <label className="relative ml-auto block w-full sm:w-[220px]">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search games"
              aria-label="Search games"
              className="block h-8 w-full rounded-control border border-line bg-surface pl-8 pr-3 text-[13px] text-fg placeholder:text-faint transition-[border-color,box-shadow] focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
            />
          </label>
        </div>

        <div className="scrollbar-thin mt-2 flex gap-1 overflow-x-auto px-1 pb-1">
          {(['All', ...categories] as const).map((name) => (
            <button
              key={name}
              type="button"
              onClick={() => setCategory(name)}
              aria-pressed={category === name}
              className={cx(
                'h-7 shrink-0 rounded-control px-2.5 text-[12px] font-medium transition-colors',
                category === name ? 'bg-fg text-bg' : 'border border-line text-muted hover:bg-surface hover:text-fg',
              )}
            >
              {name}
            </button>
          ))}
        </div>

        <AdSlot slot={PLACEMENTS.shelfTop} unit="shelfTop" height={90} house="library" />

        <div
          className="mt-2 grid grid-flow-row-dense grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-4 md:gap-1.5 lg:grid-cols-5 xl:grid-cols-6"
          style={{ gridAutoRows: 'clamp(84px, 11vw, 132px)' }}
        >
          {shown.map((game, index) => (
            <Tile key={game.slug} game={game} hero={isHero(index)} />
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

        <AdSlot slot={PLACEMENTS.shelfBottom} unit="shelfBottom" height={250} house="butter" />

        <section className="mt-10 border-t border-line px-1 pt-8">
          <h2 className="font-display text-[19px] font-semibold tracking-[-0.01em] text-fg">About this shelf</h2>
          <div className="mt-3 grid gap-x-10 gap-y-4 text-[13.5px] leading-relaxed text-muted md:grid-cols-2">
            <p>
              Every game here is published by the studio that made it, on one games site that licenses them — nothing
              here is a reupload or a copy of something sold elsewhere. Ink does not host the games either: it fetches
              the game's own files and serves them from its own address, so each one keeps its own saves. That is also
              why there is nothing to install and nothing to sign in to: opening a tile is the whole setup, and closing
              it leaves nothing behind on your machine.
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
