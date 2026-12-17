import { ArrowLeft, ChevronRight, Flame, Loader2, Maximize2, Search, Send, Shuffle, Sparkles, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'

import { adsOffHere, sponsoredOfferPath } from '../../shared/ads'
import { deviceId, playerName } from '../../shared/daily-board'
import { homeStreak, markPlayed, type HomePlayer } from '../../shared/home-board'
import { refreshAdTagsForGameStart } from '../lib/ad-tags'
import { getPlayerStats, onPlayerStats, trackPlayerPlay, type PlayerStats } from '../lib/player'
import {
  CATALOG,
  GAME_CATEGORY_ORDER,
  gameCategoryColor,
  gameCode,
  gameFrameUrl,
  gameFromCode,
  gamePath,
  gameThumbUrl,
  TOP_GAMES,
  TOP_SLUGS,
  type CatalogGame,
} from '../../shared/games'
import { SITE_UPDATES } from '../../shared/updates'
import { useMe } from '../lib/api'
import { rememberedProxyPath, rememberProxyPath } from '../lib/proxy-session'
import { visibleInterval } from '../lib/visible-poll'
import { useFrameOrigin } from '../lib/useFrameOrigin'
import {
  appCode,
  INK_SITES,
  isStaticAppPath,
  siteIconFallback,
  siteIconPath,
  sitePath,
  type InkSite,
} from '../../shared/sites'
import { cx } from '../lib/cx'
import { InkScene } from '../components/InkScene'
import { AdSlot } from '../components/AdSlot'
import { NativeAdCard } from '../components/AdUnit'
import { GameGate } from '../components/GameGate'
import { AppGate } from '../components/AppGate'
import { Dialog } from '../components/ui'

/**
 * Where the shelf keeps its own published-page list for this tab.
 *
 * One read per ten minutes instead of one per open. Publishing a page clears
 * this key, so a fresh page is on the shelf at once and nobody waits for it.
 */
const PAGES_KEY = 'ink:arcade-pages:v1'

/** A proxy capability path, moved onto the frame origin. */
function framedUrl(path: string, contentOrigin: string | undefined): string {
  if (!contentOrigin) return path
  try {
    return new URL(path, contentOrigin).href
  } catch {
    return path
  }
}

/**
 * One count for the shelf's "playing today" numbers, for a game or an app.
 *
 * The same request carries the device and its name, so the leaderboard needs no
 * second call. It also stamps today on the device's streak, which is why the
 * home page can show the run without asking the Worker.
 *
 * Fire and forget: a refused count is not a reason to stop a game or an app.
 * The name is the same one the sidebar shows, so a row here is recognisable.
 */
function countStart(code: string, player: string): void {
  const device = deviceId()
  markPlayed()
  void fetch('/api/plays', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, device, name: player }),
    keepalive: true,
  }).catch(() => undefined)
  // The same start, counted to the person: plays on the boards, and today as
  // a played day on the streak.
  trackPlayerPlay()
}

/**
 * A page that picks its game from the URL's `#` part needs its fragment kept.
 *
 * The session's document is served at `/api/web-proxy/<token>`, and that
 * document's own script replaces its address before a launcher reads it, so a
 * fragment put on it is gone by the time the page runs (`#fifa4` arrived empty
 * and the player answered "Invalid game request!"). A `/p/` sub-path is a plain
 * file request served as-is: the fragment survives there.
 */
function keepFragment(path: string, target: string): string {
  let url: URL
  try {
    url = new URL(target)
  } catch {
    return path
  }
  if (!url.hash) return path
  const search = url.search ? `?q=${encodeURIComponent(url.search.slice(1))}` : ''
  return `${path}/p/${url.protocol.replace(':', '')}/${url.host}${url.pathname}${search}${url.hash}`
}

/** Tiles rendered at a time. The whole catalogue at once would stall a Chromebook. */
const PAGE = 96

/** Every twelfth tile runs double size, so the grid reads as a mosaic. */
const isHero = (index: number) => index % 12 === 0

/** One keyboard key, drawn like the key itself. */
function Key({ children, strong }: { children: React.ReactNode; strong?: boolean }) {
  return (
    <kbd
      className={cx(
        'rounded-[4px] border px-1 py-0.5 font-sans text-[10.5px] font-medium',
        strong ? 'border-fg bg-fg text-bg' : 'border-line bg-surface text-fg',
      )}
    >
      {children}
    </kbd>
  )
}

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
    // Every game runs on the games frame host, so the whole shelf shares one
    // origin: a filter that blocks the host loses every game, and the next host
    // in the list takes over. Wait for the probe before framing anything.
    if (!frameChoice.ready) return
    const target = game.url
    if (!target) {
      setFrame(framedUrl(gameFrameUrl(game), frameChoice.origin))
      return
    }
    let cancelled = false
    // An isolated game needs cross-origin isolation, which a sandboxed frame
    // cannot have. Open it as a top-level page on the content host instead, so
    // the proxy can send COOP/COEP for the game's own document and assets.
    const open = (path: string) => {
      if (game.isolated) {
        if (!frameChoice.origin) {
          setError('This game needs the games host. Go back and try it again.')
          return
        }
        window.location.assign(framedUrl(path, frameChoice.origin))
        return
      }
      setFrame(framedUrl(path, frameChoice.origin))
    }
    // A classic game keeps its capability address between visits, so a second
    // play costs no session request and its files come from the device cache.
    const remembered = rememberedProxyPath(target)
    if (remembered) {
      open(keepFragment(remembered, target))
      return
    }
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
        rememberProxyPath(target, path)
        open(keepFragment(path, target))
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
    // A game reads the keyboard from its own window, and a cross-origin frame
    // only has that window while it holds focus. Without this the first key goes
    // to Ink and a console game sits on "A: Select" — the player presses X and
    // nothing answers.
    try {
      frameRef.current?.focus()
    } catch {
      // A browser may refuse the focus; the click handler below still offers it.
    }
  }

  /**
   * The keys an emulated console game expects, said in PC words. A Game Boy
   * Advance game prints "A: Select" on its title screen; a keyboard has no A, so
   * the frame's own mapping has to be on screen or the game looks broken.
   *
   * Only the games that run a console's ROM say so in their entry. GTA, Minecraft
   * and the rest are PC games with their own controls, and the console map over
   * them would name keys that do nothing.
   */
  const consoleKeys = game.consoleKeys === true
  // The GBA launcher keeps X as A and Z as B; an EmulatorJS page (the DS game)
  // has them the other way round and says so in its own entry.
  const keys = game.keys ?? { a: 'X', b: 'Z', start: 'Enter', select: 'Shift' }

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
      {consoleKeys && (
        <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-line px-3 py-1.5 text-[11.5px] leading-none text-muted">
          <span>Click the picture, then use the keys:</span>
          {/* A leads: a console game prints "A: Select" and only that key
              answers it. Enter is Start, and Start does nothing on a menu. */}
          <span className="flex items-center gap-1 font-medium text-fg">
            <Key strong>{keys.a}</Key>= A, the key the game calls “A: Select”
          </span>
          <span className="flex items-center gap-1">
            <Key>↑</Key>
            <Key>↓</Key>
            <Key>←</Key>
            <Key>→</Key>
            move
          </span>
          <span className="flex items-center gap-1">
            <Key>{keys.b}</Key>= B (back)
          </span>
          <span className="flex items-center gap-1">
            <Key>{keys.start}</Key>= Start (pause only, it does not choose)
          </span>
          <span className="flex items-center gap-1">
            <Key>{keys.select}</Key>= Select
          </span>
        </div>
      )}
      <div
        className="relative min-h-0 flex-1"
        // A click that lands beside the picture (or on Ink's own chrome) would
        // otherwise leave the frame without focus and the keys dead.
        onClick={() => {
          try {
            frameRef.current?.focus()
          } catch {
            // Nothing to do: the next click inside the picture still works.
          }
        }}
      >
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
      {/* Nothing sits under the game: the sponsored card and the offer bar both
          crowded the last strip of the screen while a game was running, so the
          play view is the frame and nothing else. The shelf keeps its own
          units. */}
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
function AppTile({
  site,
  onOpen,
  plays,
}: {
  site: InkSite
  onOpen: (site: InkSite, path: string) => void
  plays?: number
}) {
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
        className="grid aspect-square w-full place-items-center overflow-hidden rounded-[18px] border border-line bg-surface shadow-card transition-transform duration-150 group-hover:-translate-y-0.5 group-hover:shadow-dialog group-focus-visible:ring-2 group-focus-visible:ring-accent/40"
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
            className="size-[58%] object-contain"
          />
        ) : (
          <span className="text-[25px] font-semibold text-white/95">{site.name.slice(0, 1).toUpperCase()}</span>
        )}
      </span>
      <span className="line-clamp-2 w-full text-center text-[12.5px] font-medium leading-tight text-muted transition-colors group-hover:text-fg">
        {site.name}
      </span>
      {/* An app nobody opened today says nothing, so it shows no count at all. */}
      {plays ? (
        <span className="inline-flex items-center gap-1 text-[10.5px] font-medium leading-none text-faint">
          <Flame className="size-2.5" />
          {plays} today
        </span>
      ) : null}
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
  // The one ad-free host opens no sponsor tab from a tile or a shuffle.
  if (adsOffHere()) return
  window.open(sponsoredOfferPath(), '_blank', 'noopener,noreferrer')
}

/**
 * One tile of the shelf.
 *
 * `top` is the big row under the sky: a fixed height, and the first one takes
 * the full width on a phone so the two GTAs still fit beside it. `hero` is the
 * mosaic's double tile. Both keep their category and their count; a small tile
 * has room for neither.
 */
function Tile({
  game,
  hero,
  top,
  wide,
  plays,
}: {
  game: CatalogGame
  hero?: boolean
  top?: boolean
  wide?: boolean
  plays?: number
}) {
  const big = Boolean(hero || top)
  return (
    <Link
      to={gamePath(game)}
      onClick={openSponsored}
      aria-label={game.title}
      className={cx(
        'group relative block overflow-hidden rounded-lg bg-surface transition-transform duration-150 hover:z-10 hover:shadow-dialog focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40',
        top
          ? 'h-[190px] shadow-card hover:-translate-y-0.5 sm:h-[clamp(150px,17vw,230px)]'
          : hero
            ? 'col-span-2 row-span-2'
            : 'col-span-1 row-span-1',
        top && wide && 'col-span-2 sm:col-span-1',
      )}
    >
      <span className="absolute inset-0 block" style={{ backgroundColor: gameCategoryColor(game.category) }}>
        <img
          src={gameThumbUrl(game)}
          alt=""
          loading={top ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          className="size-full object-cover opacity-95 transition-opacity group-hover:opacity-100"
        />
      </span>
      <span
        className={cx(
          'pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent',
          big ? 'p-3 pt-14 sm:p-4 sm:pt-20' : 'p-2 pt-6',
        )}
      >
        <span
          className={cx(
            'block truncate font-semibold leading-tight text-white',
            top ? 'text-[17px] sm:text-[19px]' : hero ? 'text-[15px] sm:text-[19px]' : 'text-[11.5px]',
          )}
        >
          {game.title}
        </span>
        {big && (
          <span
            aria-hidden="true"
            className="mt-1 block text-[11px] font-medium uppercase tracking-[0.12em] text-white/65"
          >
            {game.category}
          </span>
        )}
      </span>
      {/* Only the big tiles have room for a count without turning the grid
          into a spreadsheet. A game nobody opened today says nothing, so it
          shows no badge rather than a zero. */}
      {big && plays ? (
        <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/50 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
          <Flame className="size-2.5" />
          {plays} today
        </span>
      ) : null}
    </Link>
  )
}

/**
 * An app in the big top row, the same size as a top game.
 *
 * Omegle is the app people open first, and the row at the top of the page is
 * where they look for it. The tile opens the gate, like the small app tiles do.
 */
function AppBanner({ site, onOpen, plays }: { site: InkSite; onOpen: () => void; plays?: number }) {
  const icon = site.icon ?? siteIconPath(site.url ?? '')
  return (
    <button
      type="button"
      onClick={onOpen}
      title={site.name}
      aria-label={site.name}
      className="group relative block h-[190px] overflow-hidden rounded-lg shadow-card transition-transform duration-150 hover:z-10 hover:-translate-y-0.5 hover:shadow-dialog focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 sm:h-[clamp(150px,17vw,230px)]"
      style={{ backgroundColor: site.color }}
    >
      <span className="absolute inset-0 grid place-items-center pb-8">
        {icon ? (
          <img
            src={icon}
            alt=""
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            className="size-[40%] rounded-[22%] object-contain"
          />
        ) : (
          <span className="text-[46px] font-semibold text-white/95">{site.name.slice(0, 1).toUpperCase()}</span>
        )}
      </span>
      <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-3 pt-14 sm:p-4 sm:pt-20">
        <span className="block truncate text-[17px] font-semibold leading-tight text-white sm:text-[19px]">
          {site.name}
        </span>
        <span
          aria-hidden="true"
          className="mt-1 block text-[11px] font-medium uppercase tracking-[0.12em] text-white/65"
        >
          App
        </span>
      </span>
      {/* The same badge a top game carries, so "how many people are here" reads
          the same on an app as on a game. */}
      {plays ? (
        <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/50 px-1.5 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
          <Flame className="size-2.5" />
          {plays} today
        </span>
      ) : null}
    </button>
  )
}

/**
 * The request box at the top of the shelf: type what you want added or changed,
 * press Send, and the note lands in the owner's inbox. No mail app opens.
 */
function RequestBox() {
  const [text, setText] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [error, setError] = useState('')

  const send = async (event: React.FormEvent) => {
    event.preventDefault()
    const message = text.trim()
    if (!message || state === 'sending') return
    setState('sending')
    setError('')
    try {
      const response = await fetch('/api/request', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message }),
      })
      const body = (await response.json().catch(() => null)) as { error?: string } | null
      if (!response.ok) {
        setState('error')
        setError(body?.error || 'That note could not be sent. Try again in a minute.')
        return
      }
      setState('sent')
      setText('')
    } catch {
      setState('error')
      setError('That note could not be sent. Try again in a minute.')
    }
  }

  return (
    <form onSubmit={send} className="pointer-events-auto mt-3 w-full max-w-[440px]">
      <label htmlFor="ink-request" className="mb-1 block text-[12px] font-medium text-muted">
        Want a game added or something changed? Tell us.
      </label>
      <div className="flex gap-1.5">
        <input
          id="ink-request"
          value={text}
          onChange={(event) => {
            setText(event.target.value)
            if (state === 'sent' || state === 'error') setState('idle')
          }}
          maxLength={1000}
          placeholder="Type what you want"
          aria-label="Send a request for a game or a change"
          className="block h-10 min-w-0 flex-1 rounded-control border border-line-strong bg-surface/80 px-3 text-[14px] text-fg backdrop-blur placeholder:text-faint transition-[border-color,box-shadow] focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/20"
        />
        <button
          type="submit"
          disabled={state === 'sending' || !text.trim()}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-control bg-fg px-3.5 text-[13px] font-semibold text-bg transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {state === 'sending' ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-3.5" />}
          Send
        </button>
      </div>
      {state === 'sent' && <p className="mt-1 text-[12px] font-medium text-accent">Sent. Thank you!</p>}
      {state === 'error' && <p className="mt-1 text-[12px] font-medium text-red-500">{error}</p>}
    </form>
  )
}

/**
 * The site's own changelog, in the corner of the cover.
 *
 * A small button opens the list of recent changes. The list is a plain shared
 * array, so a new entry ships with the next build and costs no request.
 */
function SiteUpdates() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="pointer-events-auto absolute right-4 top-6 z-10 inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-surface/80 px-3 text-[12px] font-semibold text-fg backdrop-blur transition-colors hover:bg-surface-2 md:right-6 md:top-7"
      >
        <Sparkles className="size-3.5 text-accent" />
        What's new
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="What's new on Ink"
        description="Recent changes to the site."
        width={460}
      >
        <ol className="overflow-hidden rounded-tile border border-line">
          {SITE_UPDATES.map((update) => (
            <li
              key={`${update.date}:${update.title}`}
              className="border-b border-line px-3 py-2.5 last:border-b-0"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-[13px] font-semibold text-fg">{update.title}</span>
                <span className="shrink-0 text-[11px] tabular-nums text-faint">
                  {new Date(`${update.date}T12:00:00`).toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                  })}
                </span>
              </div>
              <p className="mt-0.5 text-[12px] leading-snug text-muted">{update.body}</p>
            </li>
          ))}
        </ol>
      </Dialog>
    </>
  )
}

/**
 * The streak, on the shelf's cover: the one number that turns a visit into a
 * habit. It reads whatever the presence heartbeat last heard, so it is right
 * by the time the page paints and never asks for a second request.
 */
function StreakChip() {
  const [stats, setStats] = useState<PlayerStats>(getPlayerStats())
  useEffect(() => onPlayerStats(setStats), [])
  const streak = stats.currentStreak
  return (
    <Link
      to="/leaderboard"
      className="pointer-events-auto mt-3 inline-flex h-8 items-center gap-1.5 rounded-control border border-line bg-surface/80 px-3 text-[12.5px] font-semibold text-fg backdrop-blur transition-colors hover:bg-surface-2"
    >
      <Flame className={cx('size-3.5', streak > 0 ? 'text-accent' : 'text-faint')} />
      {streak > 0 ? `${streak}-day streak` : 'Start a streak'}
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
  // One name on the shelf and in the sidebar: the account's, or a guest's made
  // name. It is what a game start sends to the leaderboard.
  const { data: me } = useMe()
  const [device] = useState(() => deviceId())
  const player = playerName(device, me && me.capabilities.auth !== 'guest' ? me.user.name : '')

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

  // The top row leads with Omegle: it is the app people ask for by name.
  const topApp = useMemo(() => apps.find((site) => site.id === 'omegle'), [apps])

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

  // The big row is the unfiltered front door; a search or a category takes over
  // the grid alone, so its results and its count stay complete.
  const showingTop = category === 'All' && !needle

  const games = useMemo(() => {
    return CATALOG.filter((game) => {
      if (showingTop && TOP_SLUGS.includes(game.slug)) return false
      if (category !== 'All' && game.category !== category) return false
      if (needle && !game.title.toLowerCase().includes(needle)) return false
      return true
    })
  }, [category, needle, showingTop])

  /**
   * What is being played today, from the shelf's own counter.
   *
   * The traffic rollups cannot answer this — they drop the query string, and a
   * game's handle lives there — so `/api/plays` keeps one row per (day, handle).
   * A number that is a minute old is still a live number, and the route is one
   * bounded read, so it refreshes once a minute instead of on every scroll.
   */
  const [live, setLive] = useState<{
    plays: number
    games: { code: string; plays: number }[]
    players: HomePlayer[]
  } | null>(null)
  // The streak is read from this device, so it is right before any request
  // returns. A game start stamps today through `countStart`.
  const [streak, setStreak] = useState(() => homeStreak())
  // The full board opens from the strip; three names fit on the shelf, and the
  // rest is one tap away.
  const [boardOpen, setBoardOpen] = useState(false)
  const [boardSort, setBoardSort] = useState<'plays' | 'streak'>('plays')
  useEffect(() => {
    // A game is open: the shelf is not on screen, and its numbers can wait.
    if (playing) return
    let cancelled = false
    const load = async () => {
      try {
        const response = await fetch('/api/plays', { credentials: 'same-origin' })
        if (!response.ok) return
        const body = (await response.json()) as { plays?: unknown; games?: unknown; players?: unknown }
        if (cancelled) return
        const counted = Array.isArray(body.games)
          ? body.games
              .map((entry) => {
                const row = entry as { code?: unknown; plays?: unknown }
                return { code: String(row.code ?? ''), plays: Number(row.plays ?? 0) }
              })
              .filter((entry) => entry.code && Number.isFinite(entry.plays) && entry.plays > 0)
          : []
        const players = Array.isArray(body.players)
          ? body.players
              .map((entry) => {
                const row = entry as { name?: unknown; plays?: unknown; streak?: unknown }
                return {
                  name: String(row.name ?? ''),
                  plays: Number(row.plays ?? 0),
                  streak: Number(row.streak ?? 0),
                }
              })
              .filter((entry) => entry.name && Number.isFinite(entry.plays) && entry.plays > 0)
          : []
        setLive({ plays: Number(body.plays ?? 0), games: counted, players })
      } catch {
        // A shelf without numbers is still a shelf: leave the counts out.
      }
    }
    void load()
    // Ten minutes: the number is a count of today's plays, not a live score.
    // It also runs only while the shelf is on screen. A tab left open overnight
    // used to spend a counted Worker request every five minutes until morning;
    // ten pays half of that and nobody waits for the number.
    const stop = visibleInterval(() => void load(), 600_000)
    return () => {
      cancelled = true
      stop()
    }
  }, [playing])

  // The panel's list, sorted by the board that is open. A play is the only
  // score, so the second order (and the tie-break) is the streak.
  const boardRows = useMemo(() => {
    const rows = [...(live?.players ?? [])]
    rows.sort((a, b) =>
      boardSort === 'plays'
        ? b.plays - a.plays || b.streak - a.streak
        : b.streak - a.streak || b.plays - a.plays,
    )
    return rows
  }, [live, boardSort])

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const entry of live?.games ?? []) map.set(entry.code, entry.plays)
    return map
  }, [live])

  // The strip names a game only while the catalogue still carries its handle,
  // so a tile removed from the shelf cannot leave a dead link behind.
  const busiest = useMemo(
    () =>
      (live?.games ?? [])
        .map((entry) => ({ plays: entry.plays, game: gameFromCode(entry.code) }))
        .filter((entry): entry is { plays: number; game: CatalogGame } => Boolean(entry.game))
        .slice(0, 6),
    [live],
  )

  /** Build output the reader published, back on the shelf it was made for. */
  const [mine, setMine] = useState<{ id: string; title: string; url: string }[]>([])
  useEffect(() => {
    let cancelled = false
    // One read per tab, kept for ten minutes. The shelf opens often in a
    // session, and every open was a counted Worker request for a list that only
    // changes when this tab publishes — which clears the stored copy.
    const rows = (value: unknown) =>
      Array.isArray(value)
        ? value
            .map((entry) => {
              const row = entry as { id?: unknown; title?: unknown; url?: unknown }
              return {
                id: String(row.id ?? ''),
                title: String(row.title ?? 'Untitled page'),
                url: String(row.url ?? ''),
              }
            })
            .filter((page) => page.id && page.url.startsWith('/p/'))
        : []
    try {
      const kept = window.sessionStorage.getItem(PAGES_KEY)
      if (kept) {
        const stored = JSON.parse(kept) as { at?: unknown; pages?: unknown }
        const at = Number(stored.at ?? 0)
        if (Number.isFinite(at) && Date.now() - at < 600_000) {
          setMine(rows(stored.pages))
          return () => {
            cancelled = true
          }
        }
      }
    } catch {
      // No usable stored list: the request below fills it.
    }
    void (async () => {
      try {
        const response = await fetch('/api/pages', { credentials: 'same-origin' })
        if (!response.ok) return
        const body = (await response.json()) as { pages?: unknown }
        if (cancelled || !Array.isArray(body.pages)) return
        setMine(rows(body.pages))
        try {
          window.sessionStorage.setItem(PAGES_KEY, JSON.stringify({ at: Date.now(), pages: body.pages }))
        } catch {
          // Storage is optional; the list is already on screen.
        }
      } catch {
        // Offline, or no pages of your own: the section stays out of the way.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const forgetPage = (pageId: string) => {
    setMine((pages) => pages.filter((page) => page.id !== pageId))
    void fetch(`/api/pages/${pageId}`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => undefined)
  }

  /** One press instead of scanning a wall: the shelf's answer to itself. */
  const shuffle = () => {
    // The top row is out of `games` while it shows, but a shuffle should still
    // be able to land on one of the three.
    const pool = showingTop ? CATALOG : games
    if (!pool.length) return
    const pick = pool[Math.floor(Math.random() * pool.length)]
    openSponsored()
    navigate(gamePath(pick))
  }

  if (gate) {
    return (
      <AppGate
        site={gate.site}
        onOpen={() => {
          const path = gate.path
          // Opening the app is what counts, the same as a game's start.
          countStart(appCode(gate.site), player)
          setStreak(homeStreak())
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
          countStart(gameCode(playing), player)
          setStreak(homeStreak())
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
        <SiteUpdates />
        {/* The sky takes the pointer everywhere but the search field: without
            this the heading's own box would swallow every move over the top
            half of the scene. */}
        <div className="pointer-events-none relative mx-auto w-full max-w-[1680px] px-4 pb-6 pt-6 md:px-6 md:pb-7 md:pt-7">
          <h1 className="font-display text-[34px] font-semibold tracking-[-0.03em] text-fg md:text-[46px]">Arcade</h1>
          <p className="mt-1 text-[13px] text-muted">
            {apps.length} apps · {CATALOG.length.toLocaleString()} games
          </p>
          <StreakChip />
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
          <RequestBox />
        </div>
      </section>

      <div className="mx-auto w-full max-w-[1680px] px-2 pb-16 pt-5 md:px-4">
        {/* The habit strip: the reader's run of days, and who played the most
            today. One request already carries both, so this costs nothing. */}
        <section className="flex flex-col gap-2 px-1 sm:flex-row" aria-label="Streaks and top players">
          <div className="flex shrink-0 items-center gap-2.5 rounded-tile border border-line bg-surface px-3 py-2">
            <Flame className={cx('size-4 shrink-0', streak.playedToday ? 'text-accent' : 'text-faint')} />
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">Your streak</p>
              <p className="text-[13px] font-semibold text-fg">
                {streak.streak > 0
                  ? `${streak.streak} ${streak.streak === 1 ? 'day' : 'days'} in a row`
                  : 'No streak yet'}
              </p>
              <p className="truncate text-[11px] text-muted">
                {streak.playedToday
                  ? 'Played today. Come back tomorrow to grow it.'
                  : streak.streak > 0
                    ? 'Play any game today to keep it.'
                    : 'Play any game today to start one.'}
              </p>
              <p className="truncate text-[11px] text-faint">Playing as {player}</p>
            </div>
          </div>
          {/* Three names on the shelf. The whole strip opens the full board. */}
          <button
            type="button"
            onClick={() => setBoardOpen(true)}
            aria-haspopup="dialog"
            className="flex min-w-0 flex-1 items-center gap-3 overflow-x-auto rounded-tile border border-line bg-surface px-3 py-2 text-left transition-colors hover:border-line-strong hover:bg-surface-2"
          >
            <span className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
              Top today
            </span>
            {(live?.players.length ?? 0) > 0 ? (
              <span className="flex shrink-0 items-center gap-3">
                {(live?.players ?? []).slice(0, 3).map((row, index) => (
                  <span key={`${index}:${row.name}`} className="flex shrink-0 items-center gap-1.5 text-[12px]">
                    <span className="text-[11px] font-semibold tabular-nums text-faint">{index + 1}</span>
                    <span className="font-semibold text-fg">{row.name}</span>
                    <span className="tabular-nums text-muted">
                      {row.plays} {row.plays === 1 ? 'play' : 'plays'}
                    </span>
                  </span>
                ))}
              </span>
            ) : (
              <span className="shrink-0 text-[11.5px] text-muted">No plays yet today. Be the first.</span>
            )}
            <span className="ml-auto flex shrink-0 items-center gap-0.5 pl-2 text-[11.5px] font-semibold text-muted">
              All
              <ChevronRight className="size-3.5" />
            </span>
          </button>
        </section>

        {/* The native banner, where the first screen can see it. Adsterra's
            statistics for this site: the native unit earned $18.58 CPM on 24
            impressions while the 300×250 earned $0.00 on 381. It used to sit
            below the Apps row and the fold, so most visits never viewed it;
            between the streak strip and Top games it is in view on arrival.
            There is one native container per page on purpose — the script
            fills the element carrying its own id, so a second copy would only
            fill the first. */}
        <NativeAdCard className="mt-3 px-1" />

        <Dialog
          open={boardOpen}
          onClose={() => setBoardOpen(false)}
          title="Leaderboard"
          description={`Everyone who played today · ${(live?.players ?? []).reduce((sum, row) => sum + row.plays, 0)} plays`}
          width={520}
        >
          <div className="flex gap-1 rounded-control border border-line bg-surface-2 p-1" role="tablist" aria-label="Leaderboard order">
            {(
              [
                ['plays', 'Most plays'],
                ['streak', 'Longest streak'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={boardSort === key}
                onClick={() => setBoardSort(key)}
                className={cx(
                  'h-7 flex-1 rounded-[7px] text-[12px] font-semibold transition-colors',
                  boardSort === key ? 'bg-fg text-bg' : 'text-muted hover:bg-surface hover:text-fg',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {boardRows.length > 0 ? (
            <ol className="mt-3 overflow-hidden rounded-tile border border-line">
              {boardRows.map((row, index) => (
                <li
                  key={`${index}:${row.name}`}
                  className={cx(
                    'flex items-center gap-3 border-b border-line px-3 py-2 last:border-b-0',
                    row.name === player && 'bg-surface-2',
                  )}
                >
                  <span className="w-5 shrink-0 text-[12px] font-semibold tabular-nums text-faint">{index + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-semibold text-fg">
                      {row.name}
                      {row.name === player ? (
                        <span className="ml-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-faint">you</span>
                      ) : null}
                    </span>
                    <span className="block text-[11px] text-muted">
                      {row.streak > 0 ? `${row.streak}-day run` : 'no run yet'}
                    </span>
                  </span>
                  <span className="shrink-0 text-[13px] font-semibold tabular-nums text-fg">
                    {boardSort === 'plays'
                      ? `${row.plays} ${row.plays === 1 ? 'play' : 'plays'}`
                      : `${row.streak}d`}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-[13px] text-muted">
              Nobody has played today. Start a game and the first row is yours.
            </p>
          )}

          <p className="mt-2 text-[11.5px] text-faint">
            A play is a game or app started today. Nothing counts time. The list is open to everyone, and
            the top three names also sit on the shelf.
          </p>
        </Dialog>

        {/* The games people ask for by name, at full size and above the fold.
            The rest of the catalogue follows below. */}
        {showingTop && TOP_GAMES.length > 0 && (
          <section className="px-1" aria-labelledby="arcade-top">
            <h2 id="arcade-top" className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
              Top games
            </h2>

            {/* One row on a wide screen: the app banner and the four games. */}

            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {topApp && (
                <AppBanner
                  site={topApp}
                  plays={counts.get(appCode(topApp))}
                  onOpen={() => setGate({ site: topApp, path: sitePath(topApp) })}
                />
              )}
              {TOP_GAMES.map((game) => (
                <Tile key={game.slug} game={game} top plays={counts.get(gameCode(game))} />
              ))}
            </div>
          </section>
        )}

        {/* Apps sit right under the top row: they were one small line below the
            promos, and most people never scrolled that far. */}
        {shownApps.length > 0 && (
          <section className="mt-4 px-1" aria-labelledby="arcade-apps">
            <h2 id="arcade-apps" className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
              Apps
            </h2>
            <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(78px,1fr))] gap-x-2.5 gap-y-3 sm:grid-cols-[repeat(auto-fit,minmax(84px,1fr))] sm:gap-x-2.5 sm:gap-y-3">
              {shownApps.map((site) => (
                <AppTile
                  key={site.id}
                  site={site}
                  plays={counts.get(appCode(site))}
                  onOpen={(next, path) => setGate({ site: next, path })}
                />
              ))}
            </div>
          </section>
        )}

        {/* Ink's own two games. They used to be two full-width cards stacked,
            which pushed the Apps row off the screen, so they are now one compact
            bar each, side by side. */}
        <div className="mt-3 grid gap-2 px-1 md:grid-cols-2">
          <section aria-labelledby="arcade-butter">
            <div className="relative flex h-full items-center gap-3 overflow-hidden rounded-tile border border-line bg-surface px-3.5 py-3 shadow-card">
              <div
                aria-hidden
                className="pointer-events-none absolute -right-12 -top-16 size-40 rounded-full opacity-70 blur-2xl"
                style={{ background: 'radial-gradient(circle, rgba(30,93,76,0.30), transparent 70%)' }}
              />
              <div className="relative min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-accent">Today on Ink</p>
                <div className="flex items-baseline gap-2">
                  <h2
                    id="arcade-butter"
                    className="font-display text-[19px] font-semibold tracking-[-0.02em] text-fg"
                  >
                    Butter
                  </h2>
                  <p className="truncate text-[12px] text-muted">krillion</p>
                </div>
              </div>
              <div className="relative flex shrink-0 items-center gap-1.5">
                <Link
                  to="/butter"
                  className="inline-flex h-8 items-center rounded-control bg-fg px-3 text-[12.5px] font-semibold text-bg transition-opacity hover:opacity-90"
                >
                  Play
                </Link>
                <Link
                  to="/butter/party"
                  className="inline-flex h-8 items-center rounded-control border border-line px-3 text-[12.5px] font-medium text-fg transition-colors hover:bg-surface-2"
                >
                  Party
                </Link>
              </div>
            </div>
          </section>

          {/* Ink's second own game: a real site through the proxy, one question. */}
          <section aria-labelledby="arcade-geoweb">
            <div className="relative flex h-full items-center gap-3 overflow-hidden rounded-tile border border-line bg-surface px-3.5 py-3 shadow-card">
              <div
                aria-hidden
                className="pointer-events-none absolute -right-12 -top-16 size-40 rounded-full opacity-70 blur-2xl"
                style={{ background: 'radial-gradient(circle, rgba(66,133,244,0.22), transparent 70%)' }}
              />
              <div className="relative min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-accent">New game on Ink</p>
                <div className="flex items-baseline gap-2">
                  <h2
                    id="arcade-geoweb"
                    className="font-display text-[19px] font-semibold tracking-[-0.02em] text-fg"
                  >
                    GeoWeb
                  </h2>
                  <p className="truncate text-[12px] text-muted">Pin the city behind a real site.</p>
                </div>
              </div>
              <div className="relative flex shrink-0 items-center gap-1.5">
                <Link
                  to="/geo"
                  className="inline-flex h-8 items-center rounded-control bg-fg px-3 text-[12.5px] font-semibold text-bg transition-opacity hover:opacity-90"
                >
                  Play
                </Link>
              </div>
            </div>
          </section>
        </div>

        {/* Ink's third own game, and the newest: Wordle, rebuilt here. Its word
            is the day's word, so it is the one daily puzzle on the shelf. */}
        <div className="mt-2 grid gap-2 px-1">
          <section aria-labelledby="arcade-nordle">
            <div className="relative flex h-full items-center gap-3 overflow-hidden rounded-tile border border-line bg-surface px-3.5 py-3 shadow-card">
              <div
                aria-hidden
                className="pointer-events-none absolute -right-12 -top-16 size-40 rounded-full opacity-70 blur-2xl"
                style={{ background: 'radial-gradient(circle, rgba(106,170,100,0.28), transparent 70%)' }}
              />
              <div className="relative min-w-0 flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-accent">Today on Ink</p>
                <div className="flex items-baseline gap-2">
                  <h2
                    id="arcade-nordle"
                    className="font-display text-[19px] font-semibold tracking-[-0.02em] text-fg"
                  >
                    Nordle
                  </h2>
                  <p className="truncate text-[12px] text-muted">One word a day, six guesses.</p>
                </div>
              </div>
              <div className="relative flex shrink-0 items-center gap-1.5">
                <Link
                  to="/nordle"
                  className="inline-flex h-8 items-center rounded-control bg-fg px-3 text-[12.5px] font-semibold text-bg transition-opacity hover:opacity-90"
                >
                  Play
                </Link>
              </div>
            </div>
          </section>
        </div>

        {/* Pages somebody built in Build and published. They are documents on
            this origin, so they open in their own tab rather than in the app. */}
        {mine.length > 0 && (
          <section className="mt-5 px-1" aria-labelledby="arcade-mine">
            <h2
              id="arcade-mine"
              className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint"
            >
              Your pages
            </h2>
            <div className="scrollbar-thin mt-2 flex gap-2 overflow-x-auto pb-1">
              {mine.map((page) => (
                <div
                  key={page.id}
                  className="flex w-[190px] shrink-0 items-center gap-1 rounded-control border border-line bg-surface p-1.5"
                >
                  <a
                    href={page.url}
                    target="_blank"
                    rel="noreferrer"
                    className="min-w-0 flex-1 rounded-[7px] px-1 py-1 transition-colors hover:text-fg"
                  >
                    <span className="block truncate text-[11.5px] font-semibold text-fg">{page.title}</span>
                    <span className="block text-[10.5px] text-muted">Open page</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => forgetPage(page.id)}
                    aria-label={`Remove ${page.title}`}
                    title="Remove from your shelf"
                    className="grid size-7 shrink-0 place-items-center rounded-[6px] text-faint transition-colors hover:bg-surface-2 hover:text-danger"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* What everybody else opened today. A shelf with no signs of life is
            the reason a shelf feels dead, and these are the real counts. */}
        {busiest.length > 0 && (
          <section className="mt-6 px-1" aria-labelledby="arcade-live">
            <div className="flex items-baseline justify-between gap-2">
              <h2 id="arcade-live" className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
                Playing today
              </h2>
              <span className="text-[11.5px] text-faint">
                {(live?.plays ?? 0).toLocaleString()} {(live?.plays ?? 0) === 1 ? 'play' : 'plays'}
              </span>
            </div>
            <div className="scrollbar-thin mt-2 flex gap-2 overflow-x-auto pb-1">
              {busiest.map(({ game, plays }) => (
                <Link
                  key={game.slug}
                  to={gamePath(game)}
                  onClick={openSponsored}
                  className="flex w-[178px] shrink-0 items-center gap-2 rounded-control border border-line bg-surface p-1.5 transition-colors hover:border-line-strong hover:bg-surface-2"
                >
                  <img
                    src={gameThumbUrl(game)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="size-9 shrink-0 rounded-[7px] object-cover"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[11.5px] font-semibold text-fg">{game.title}</span>
                    <span className="inline-flex items-center gap-1 text-[10.5px] text-muted">
                      <Flame className="size-2.5 text-accent" />
                      {plays} {plays === 1 ? 'play' : 'plays'} today
                    </span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="mt-6" aria-labelledby="arcade-games">
          <div className="flex items-center justify-between gap-2 px-1">
            <h2 id="arcade-games" className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
              Games
            </h2>
            <button
              type="button"
              onClick={shuffle}
              className="inline-flex h-7 items-center gap-1.5 rounded-control border border-line px-2.5 text-[12px] font-medium text-muted transition-colors hover:bg-surface hover:text-fg"
            >
              <Shuffle className="size-3.5" />
              Shuffle
            </button>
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

          <div
            className="mt-2 grid grid-flow-row-dense grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-4 md:gap-1.5 lg:grid-cols-5 xl:grid-cols-6"
            style={{ gridAutoRows: 'clamp(84px, 11vw, 132px)' }}
          >
            {shown.map((game, index) => (
              <Tile key={game.slug} game={game} hero={isHero(index)} plays={counts.get(gameCode(game))} />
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
