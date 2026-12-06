import { ArrowLeft, Loader2, Maximize2, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { sponsoredOfferPath } from '../../shared/ads'
import { refreshAdTagsForGameStart } from '../lib/ad-tags'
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
import { useFrameOrigin } from '../lib/useFrameOrigin'
import { INK_SITES, isStaticAppPath, siteIconFallback, siteIconPath, sitePath, type InkSite } from '../../shared/sites'
import { cx } from '../lib/cx'
import { InkScene } from '../components/InkScene'
import { AdSlot } from '../components/AdSlot'
import { NativeAdCard, PlayAdStrip } from '../components/AdUnit'
import { GameGate } from '../components/GameGate'
import { AppGate } from '../components/AppGate'

/** A proxy capability path, moved onto the frame origin. */
function framedUrl(path: string, contentOrigin: string | undefined): string {
  if (!contentOrigin) return path
  try {
    return new URL(path, contentOrigin).href
  } catch {
    return path
  }
}

/** Tiles rendered at a time. The whole catalogue at once would stall a Chromebook. */
const PAGE = 96

/** Every twelfth tile runs double size, so the grid reads as a mosaic. */
const isHero = (index: number) => index % 12 === 0

/**
 * One game, edge to edge.
 *
 * The frame is Ink's own route, so the game keeps its own storage and its ad
 * wrapper. It is deliberately not sandboxed: a sandbox without
 * `allow-same-origin` breaks games that save progress, and one with it would
 * gain nothing — the frame is already cross-origin to Ink.
 *
 * The tab title stays "Ink" while a game is open: the game's name on screen is
 * fine, its name in the title or history is what a classroom filter reads.
 */
function GamePlayer({ game, onExit }: { game: CatalogGame; onExit: () => void }) {
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [frame, setFrame] = useState('')
  const [error, setError] = useState('')
  // The first frame host that answers, so a blocked host does not stop the game.
  const frameChoice = useFrameOrigin()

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

  // A Poki game plays from Ink's own route. A hand-listed classic is a real
  // website on a host a filter blocks by name, so it gets a proxy session and
  // plays from the frame origin: the iframe carries the proxy's capability
  // path, and the game's own address never reaches the network.
  useEffect(() => {
    setLoaded(false)
    setError('')
    const target = game.url
    if (!target) {
      setFrame(gameFrameUrl(game))
      return
    }
    if (!frameChoice.ready) return
    let cancelled = false
    setFrame('')
    void (async () => {
      try {
        const response = await fetch('/api/proxy/session', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ url: target }),
        })
        const body = (await response.json().catch(() => null)) as
          | { session?: { proxyPath?: string }; message?: string }
          | null
        if (cancelled) return
        const path = body?.session?.proxyPath
        if (!response.ok || !path) {
          setError(body?.message || 'That game could not be opened.')
          return
        }
        setFrame(framedUrl(path, frameChoice.origin))
      } catch {
        if (!cancelled) setError('That game could not be opened.')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [game, frameChoice.ready, frameChoice.origin])

  /**
   * A game document can only reach this frame through Ink's own routes. Ink's
   * own shell reaching it means the Worker never answered and Pages served the
   * app instead — which used to look like the game was "a home screen". Say so
   * plainly rather than framing the front page.
   */
  const onFrameLoad = () => {
    setLoaded(true)
    try {
      const document = frameRef.current?.contentDocument
      if (document && document.title === 'Ink' && document.getElementById('root')) {
        setError('This game did not load. Go back and try it again.')
      }
    } catch {
      // Cross-origin means a real page did load, which is what we want.
    }
  }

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
        {!loaded && !error && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center bg-bg">
            <Loader2 className="size-5 animate-spin text-faint" />
          </div>
        )}
        {error && (
          <div className="absolute inset-0 grid place-items-center bg-bg px-6 text-center">
            <p className="max-w-sm text-[13.5px] text-muted">{error}</p>
          </div>
        )}
        {frame && (
          <iframe
            ref={frameRef}
            src={frame}
            title="Game"
            onLoad={onFrameLoad}
            className="h-full w-full border-0 bg-black"
            // `gamepad *` rather than a bare `gamepad`: a game builds workers and
            // nested frames of its own, and a policy that stops at the first frame
            // makes getGamepads() throw inside them, which crashes the loader.
            allow="autoplay; fullscreen; gamepad *; clipboard-read; clipboard-write"
            allowFullScreen
          />
        )}
      </div>
      {/* The only placement on this page: the shelf's units are below the game
          grid and a player never sees them again once a game is open. */}
      <PlayAdStrip />
    </main>
  )
}

/**
 * True once the node is within `margin` of the viewport.
 *
 * The app tiles sit below the game grid, and their icons are fetched through
 * the Worker. `loading="lazy"` alone did not stop that: a browser loads lazy
 * images up to ~1250px ahead, so a phone landing on the shelf pulled every icon
 * for a row nobody had scrolled to yet — nine Worker requests on the first page
 * view of the site. The margin here is deliberately small, and the row is one
 * screen below the fold on the devices most of this traffic arrives on.
 */
function useNearViewport<T extends HTMLElement>(margin = '150px') {
  const ref = useRef<T | null>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (near) return
    const node = ref.current
    if (!node) return
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true)
          observer.disconnect()
        }
      },
      { rootMargin: margin },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [margin, near])
  return [ref, near] as const
}

/** One app tile: the icon, then the name under it, the way a home screen does it. */
function AppTile({ site, onOpen }: { site: InkSite; onOpen: (site: InkSite, path: string) => void }) {
  // Zero asks for the built file (a static asset: the CDN answers it, the Worker
  // is never run), one asks the Worker for a host the build did not cover, two
  // shows the monogram. A shelf used to spend one counted request per tile here.
  const [iconTry, setIconTry] = useState(0)
  const [tileRef, near] = useNearViewport<HTMLSpanElement>()
  const icon = site.icon ?? (iconTry === 0 ? siteIconPath(site.url) : siteIconFallback(site.url))
  const showIcon = Boolean(icon) && iconTry < 2
  const to = sitePath(site)

  const className = 'group flex flex-col items-center gap-1.5 focus-visible:outline-none'

  const label = (
    <>
      <span
        ref={tileRef}
        className="grid aspect-square w-full place-items-center overflow-hidden rounded-[16px] border border-line bg-surface shadow-card transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:shadow-dialog group-focus-visible:ring-2 group-focus-visible:ring-accent/40"
        style={showIcon ? undefined : { backgroundColor: site.color }}
      >
        {showIcon && near ? (
          <img
            src={icon}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setIconTry((n) => n + 1)}
            className="size-[62%] object-contain"
          />
        ) : (
          <span className="text-[22px] font-semibold text-white/95">{site.name.slice(0, 1).toUpperCase()}</span>
        )}
      </span>
      <span className="line-clamp-1 w-full text-center text-[12px] font-medium text-muted transition-colors group-hover:text-fg">
        {site.name}
      </span>
    </>
  )

  // The tile opens the gate rather than the app: two sponsored pages are the
  // price of the session, and the app's own page is not requested until the
  // second press. It stays a button so nothing navigates twice.
  return (
    <button type="button" onClick={() => onOpen(site, to)} className={className} title={site.name}>
      {label}
    </button>
  )
}

/**
 * The click that opens a game is the click that pays.
 *
 * The sponsored tab opens with the tile itself, so there is no sheet and no
 * second question between somebody and the game they picked. It has to happen
 * inside the click: a popup blocker refuses a tab opened any later.
 */
function openSponsored(): void {
  window.open(sponsoredOfferPath(), '_blank', 'noopener,noreferrer')
}

/** One tile of the mosaic. Hero tiles are twice the size and keep their category. */
function Tile({ game, hero }: { game: CatalogGame; hero: boolean }) {
  return (
    <Link
      to={gamePath(game)}
      onClick={openSponsored}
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
 * Ink's home: everything it opens, in one place.
 *
 * Apps go through Ink's proxy (`/proxy?s=<handle>`); games go through Ink's own
 * route, which serves each game document from this origin. Neither puts a site's
 * address in the page's URL, and neither touches the cloud browser.
 *
 * The chat lives behind its own route now — this page is the front door.
 */
export function Arcade() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  // The app a tile asked for, held here so the gate outlives the tile component.
  const [gate, setGate] = useState<{ site: InkSite; path: string } | null>(null)
  const [category, setCategory] = useState<'All' | string>('All')
  const [query, setQuery] = useState('')
  const [visible, setVisible] = useState(PAGE)
  const [started, setStarted] = useState(false)

  const code = params.get('s')
  const playing = code ? gameFromCode(code) : undefined

  // Every game opens on the gate again, so the offer is in front of each start
  // rather than only the first one of the visit.
  useEffect(() => {
    setStarted(false)
  }, [code])

  // An unknown or stale handle falls back to the shelf instead of an empty page.
  useEffect(() => {
    if (code && !playing) navigate('/', { replace: true })
  }, [code, playing, navigate])

  useEffect(() => {
    setVisible(PAGE)
  }, [category, query])

  useEffect(() => {
    if (playing) return
    const previous = document.title
    document.title = 'Ink'
    return () => {
      document.title = previous
    }
  }, [playing])

  const apps = useMemo(() => INK_SITES.filter((site) => site.url || site.app), [])

  // Only categories the catalogue actually carries, in the shelf's own order.
  const categories = useMemo(() => {
    const present = new Set(CATALOG.map((game) => game.category))
    const ordered = GAME_CATEGORY_ORDER.filter((name) => present.has(name))
    const extra = [...present].filter((name) => !GAME_CATEGORY_ORDER.includes(name)).sort()
    return [...ordered, ...extra]
  }, [])

  const needle = query.trim().toLowerCase()

  const shownApps = useMemo(
    () => (needle ? apps.filter((site) => site.name.toLowerCase().includes(needle)) : apps),
    [apps, needle],
  )

  const games = useMemo(() => {
    return CATALOG.filter((game) => {
      if (category !== 'All' && game.category !== category) return false
      if (needle && !game.title.toLowerCase().includes(needle)) return false
      return true
    })
  }, [category, needle])

  if (gate) {
    return (
      <AppGate
        site={gate.site}
        onOpen={() => {
          const path = gate.path
          setGate(null)
          // A page the host serves itself is a document, not a route, so the
          // browser has to ask for it rather than the router.
          if (isStaticAppPath(path)) window.location.assign(path)
          else navigate(path)
        }}
        onExit={() => setGate(null)}
      />
    )
  }

  if (playing && !started) {
    return (
      <GameGate
        game={playing}
        onStart={() => {
          setStarted(true)
          // The game has taken over the screen, which is one page view the
          // shelf would otherwise never get: without this a long session paid a
          // single impression, on the way in.
          refreshAdTagsForGameStart()
        }}
        onExit={() => navigate('/')}
      />
    )
  }

  if (playing) return <GamePlayer game={playing} onExit={() => navigate('/')} />

  const shown = games.slice(0, visible)

  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      {/* The sky: the one place with room for it, and the page's own cover. */}
      <section className="relative isolate min-h-[196px] overflow-hidden border-b border-line md:min-h-[212px]">
        <InkScene />
        {/* The sky takes the pointer everywhere but the search field: without
            this the heading's own box would swallow every move over the top
            half of the scene. */}
        <div className="pointer-events-none relative mx-auto w-full max-w-[1680px] px-4 pb-6 pt-6 md:px-6 md:pb-7 md:pt-7">
          <h1 className="font-display text-[34px] font-semibold tracking-[-0.03em] text-fg md:text-[46px]">Arcade</h1>
          <p className="mt-1 text-[13px] text-muted">
            {apps.length} apps · {CATALOG.length.toLocaleString()} games
          </p>
          <label className="pointer-events-auto relative mt-5 block w-full max-w-[440px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search apps and games"
              aria-label="Search apps and games"
              className="block h-10 w-full rounded-control border border-line-strong bg-surface/80 pl-9 pr-3 text-[14px] text-fg backdrop-blur placeholder:text-faint transition-[border-color,box-shadow] focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
          </label>
        </div>
      </section>

      <div className="mx-auto w-full max-w-[1680px] px-2 pb-16 pt-5 md:px-4">
        {/* Above the fold, and now the native banner rather than the 300×250.
            Adsterra's statistics for this site: the native unit earned $18.58
            CPM on 24 impressions while the 300×250 earned $0.00 on 381 and the
            728×90 $0.00 on 83. The unit that pays is the one that gets the
            impressions nobody scrolls for. There is one native container per
            page on purpose — the script fills the element carrying its own id,
            so a second copy would only fill the first. */}
        <NativeAdCard />

        {shownApps.length > 0 && (
          <section className="mt-4 px-1" aria-labelledby="arcade-apps">
            <h2 id="arcade-apps" className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
              Apps
            </h2>
            <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(62px,1fr))] gap-x-2.5 gap-y-3">
              {shownApps.map((site) => (
                <AppTile key={site.id} site={site} onOpen={(next, path) => setGate({ site: next, path })} />
              ))}
            </div>
          </section>
        )}

        <section className="mt-6" aria-labelledby="arcade-games">
          <h2 id="arcade-games" className="px-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
            Games
          </h2>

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

          <div
            className="mt-2 grid grid-flow-row-dense grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-4 md:gap-1.5 lg:grid-cols-5 xl:grid-cols-6"
            style={{ gridAutoRows: 'clamp(84px, 11vw, 132px)' }}
          >
            {shown.map((game, index) => (
              <Tile key={game.slug} game={game} hero={isHero(index)} />
            ))}
          </div>

          {games.length === 0 && <p className="pt-16 text-center text-[13.5px] text-faint">Nothing matches that.</p>}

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
          {/* The 300×250 that used to sit here earned $0.00 on 381 impressions
              while the native card above the fold paid $18.58 CPM on 24. It is
              the one unit that can go without costing anything. */}
          <AdSlot placement="shelfTop" />
          <AdSlot placement="shelfBottom" />
        </section>
      </div>
    </main>
  )
}
