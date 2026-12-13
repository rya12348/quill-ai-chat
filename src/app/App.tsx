import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Component, lazy, Suspense, useEffect, useState, type ErrorInfo, type ReactNode } from 'react'

import { Butter } from './pages/Butter'
import { ButterArchive } from './pages/ButterArchive'
import { Conections } from './pages/Conections'
import { ButterDive } from './pages/ButterDive'
import { ButterPack } from './pages/ButterPack'
import { ButterPacks } from './pages/ButterPacks'
import { KrillionSource } from './pages/KrillionSource'
import { default as Nordle } from './pages/Nordle'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router'

import { BacktickNewTab } from './components/BacktickNewTab'
import { ConnectionRecovery } from './components/ConnectionRecovery'
import { PanicKey } from './components/PanicKey'
import { RoomNotifications } from './components/RoomNotifications'
import { OfflineBanner } from './components/OfflineBanner'
import { Shell } from './components/Shell'
import { Spinner, ToastProvider } from './components/ui'
import { ApiError, useMe } from './lib/api'
import { refreshAdTags } from './lib/ad-tags'
import { usePlayerPresence } from './lib/player'
import { usePageTraffic } from './lib/traffic'
import { Analytics } from './pages/Analytics'
import { Arcade } from './pages/Arcade'
import { BackGame } from './pages/BackGame'
import { Bee } from './pages/Bee'
import { Boxed } from './pages/Boxed'
import { Browser } from './pages/Browser'
import { BrowserAgent } from './pages/BrowserAgent'
import { BrowserView } from './pages/BrowserView'
import { Buffy } from './pages/Buffy'
import { BuffyCode } from './pages/BuffyCode'
import { Chat } from './pages/Chat'
import { Daily } from './pages/Daily'
import { DailyBoard } from './pages/DailyBoard'
import { RealOrFake } from './pages/Fake'
import { Join } from './pages/Join'
import { Leaderboard } from './pages/Leaderboard'
import { Sudoku } from './pages/Sudoku'
import { Times } from './pages/Times'
import { Wheel } from './pages/Wheel'
import { Humanizer } from './pages/Humanizer'
import { Privacy, Terms } from './pages/Legal'
import { Library } from './pages/Library'
import { Links } from './pages/Links'
import { Review } from './pages/Review'
import { Room } from './pages/Room'
import { Settings } from './pages/Settings'
import { SharedChat } from './pages/SharedChat'
import { SetupNeeded } from './pages/SignIn'
import { WebBrowser } from './pages/WebBrowser'

// PDF libraries are large and only needed on the PDF tools page. Keep them out
// of the initial chat bundle so opening Ink does not download them first.
const PdfWorkbench = lazy(() => import('./pages/PdfWorkbench').then((module) => ({ default: module.PdfWorkbench })))

// Case File carries a year of generated puzzles (hundreds of kB); load it when
// the case page is opened, not on the front door.
const CaseFile = lazy(() => import('./pages/CaseFile').then((module) => ({ default: module.CaseFile })))

// GeoWeb carries the world map's country outlines (about a hundred kB), so it
// loads when the game is opened, not with the front door.
const GeoWeb = lazy(() => import('./pages/GeoWeb').then((module) => ({ default: module.GeoWeb })))

// networkMode 'always' keeps cached queries running when the browser is
// offline: the service worker answers from its cache instead of pausing them.
const client = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000, networkMode: 'always' } } })

/**
 * A malformed model payload must never leave the whole app on a blank screen.
 * Chat, Browser and Humanizer all have their own error states; this is the last
 * line of defence for a render-time failure.
 */
class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Ink render error', error, info.componentStack)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="grid min-h-dvh place-items-center bg-bg px-6 text-center text-fg">
        <div className="max-w-sm">
          <p className="font-display text-[24px] font-medium">Something interrupted this page.</p>
          <p className="mt-2 text-[14px] leading-relaxed text-muted">
            Your chats and drafts are saved. Reload to pick up where you left off.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3 text-[13.5px]">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-control bg-fg px-3.5 py-2 font-medium text-bg"
            >
              Reload Ink
            </button>
            <a href="/" className="rounded-control px-3.5 py-2 font-medium text-muted underline underline-offset-2 hover:text-fg">
              Go home
            </a>
          </div>
        </div>
      </main>
    )
  }
}

/** `/games` was the shelf; it is the home page now, and its `?s=` handle must survive. */
function GamesRedirect() {
  const { search } = useLocation()
  return <Navigate to={{ pathname: '/', search }} replace />
}

/** Counts SPA page views; the static asset server cannot see them. */
function PageTraffic() {
  usePageTraffic()
  return null
}

/** Marks the day and counts visible time for streaks and the boards. */
function PlayerPresence() {
  usePlayerPresence()
  return null
}

/**
 * A route change is this app's page view, so a per-page-view ad tag is attached
 * again for it. Monetag's in-page push spends one card per script load; without
 * this the whole session showed the one card the first load brought.
 */
function PageViewAds() {
  const { pathname } = useLocation()
  useEffect(() => {
    // BACK is one story read in the dark. An in-page card over chapter one is
    // the one thing that would break it, so the game asks for none.
    if (pathname === '/back') return
    refreshAdTags()
  }, [pathname])
  return null
}

/**
 * A first-time visitor gets a guest identity instead of a sign-in wall.
 *
 * The shelf sat behind "Sign in to Ink": a shared link, a TikTok bio or a
 * Discord post all died on that screen, before anyone saw a game. A guest
 * identity costs one request and no typing, so the first thing a visitor sees
 * is the shelf. There is no account form anywhere: a guest can chat, play and
 * keep its chats in this browser, and that is the whole of Ink.
 *
 * One attempt per tab per minute. A browser that refuses to store the cookie
 * would otherwise reload forever; after that the gate falls back to the form.
 */
function GuestEntry() {
  const location = useLocation()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const target = `${location.pathname}${location.search}` || '/'
    const key = 'ink.guest-entry'
    const now = Date.now()
    let last = 0
    try {
      last = Number(sessionStorage.getItem(key) ?? 0)
    } catch {
      last = 0
    }
    if (now - last < 300_000) {
      // Asked once already in this tab and still signed out: let the person
      // choose, rather than reloading in a loop. A failed hand-out on a school
      // network used to retry every minute, and every retry was a counted
      // request; five minutes is still faster than a person can be helped by a
      // reload and costs a fifth of the requests.
      setFailed(true)
      return
    }
    try {
      sessionStorage.setItem(key, String(now))
    } catch {
      // Storage can be blocked; the cookie path still works without it.
    }
    let cancelled = false
    void (async () => {
      try {
        const response = await fetch('/api/auth/guest', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ returnTo: target }).toString(),
        })
        if (cancelled) return
        if (!response.ok) {
          setFailed(true)
          return
        }
        window.location.replace(target)
      } catch {
        if (!cancelled) setFailed(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [location.pathname, location.search])

  // The hand-out failed, so the API is unreachable. A form would not help
  // either, and Ink no longer has one: offer the retry and stay out of the way.
  if (failed) {
    return (
      <SetupNeeded
        message=""
        onRetry={() => {
          try {
            sessionStorage.removeItem('ink.guest-entry')
          } catch {
            // Storage can be blocked; the reload still retries the hand-out.
          }
          window.location.reload()
        }}
      />
    )
  }
  return (
    <div className="grid min-h-dvh place-items-center">
      <Spinner />
    </div>
  )
}

function Gate() {
  const me = useMe()
  if (me.isLoading) {
    return (
      <div className="grid min-h-dvh place-items-center">
        <Spinner />
      </div>
    )
  }
  if (me.error instanceof ApiError && me.error.status === 401) return <GuestEntry />
  if (me.error) {
    const status = me.error instanceof ApiError ? me.error.status : 0
    // A 5xx is the server having a bad moment, not a setup problem: offer the
    // retry instead of a dead end the person has to reload the tab to escape.
    const retryable = !(me.error instanceof ApiError) || me.error.code === 'offline' || status === 0 || status === 503 || status >= 500
    return (
      <SetupNeeded
        message={me.error.message}
        onRetry={retryable ? () => void me.refetch() : undefined}
        database={/database binding/i.test(me.error.message)}
      />
    )
  }
  return (
    <>
      <RoomNotifications />
      <Routes>
        <Route path="browser" element={<Browser />} />
        <Route path="browser/agent" element={<BrowserAgent />} />
        {/* The cloud browser alone. Only the AI Agent opens this viewer; the
            Apps tiles and the Browser/Unblocker proxy never touch it. */}
        <Route path="browser/live" element={<BrowserView />} />
        <Route path="live" element={<Navigate to="/browser" replace />} />
        <Route element={<Shell />}>
          {/* The front door: every app and every game in one place. */}
          <Route index element={<Arcade />} />
          <Route path="chat" element={<Chat />} />
          {/* One tab, one button, eight chapters. Its own surface: the room
              needs the whole window, and the game is about the browser, so no
              sidebar sits beside it. */}
          <Route path="back" element={<BackGame />} />
          <Route path="daily" element={<Daily />} />
          {/* A real website with no address bar, and one question: where? */}
          <Route
            path="geo"
            element={
              <Suspense fallback={<div className="grid min-h-0 flex-1 place-items-center p-10"><Spinner /></div>}>
                <GeoWeb />
              </Suspense>
            }
          />
          <Route path="daily/fake" element={<RealOrFake />} />
          {/* The board: everyone's name, today's count and streak in one list. */}
          <Route path="daily/board" element={<DailyBoard />} />
          <Route path="daily/conections" element={<Conections />} />
          <Route path="daily/join" element={<Join />} />
          <Route path="daily/wheel" element={<Wheel />} />
          <Route
            path="daily/case"
            element={
              <Suspense fallback={<div className="grid min-h-0 flex-1 place-items-center p-10"><Spinner /></div>}>
                <CaseFile />
              </Suspense>
            }
          />
          <Route path="c/:id" element={<Chat />} />
          <Route path="buffy" element={<Buffy />} />
          <Route path="buffy/code" element={<BuffyCode />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="library" element={<Library />} />
          <Route path="leaderboard" element={<Leaderboard />} />
          <Route path="times" element={<Times />} />
          <Route path="times/bee" element={<Bee />} />
          <Route path="times/boxed" element={<Boxed />} />
          <Route path="times/sudoku" element={<Sudoku />} />
          {/* One address to hand out that lists every address Ink answers on. */}
          <Route path="links" element={<Links />} />
          {/* The shelf lives on the home page now; old /games links keep their handle. */}
          <Route path="games" element={<GamesRedirect />} />
          <Route path="arcade" element={<Navigate to="/" replace />} />
          {/* Ink's own page: every app and game in one place. */}
          <Route path="arcade" element={<Arcade />} />
          <Route path="humanizer" element={<Humanizer />} />
          <Route
            path="tools/pdf"
            element={
              <Suspense fallback={<div className="grid min-h-0 flex-1 place-items-center p-10"><Spinner /></div>}>
                <PdfWorkbench />
              </Suspense>
            }
          />
          {/* The Browser tool lives at /math; /proxy stays for older links. */}
          <Route path="math" element={<WebBrowser />} />
          <Route path="proxy" element={<WebBrowser />} />
          {/* A shortcut carries its site in the path, so it survives a dropped
              query string and can never fall back to Google. */}
          <Route path="proxy/*" element={<WebBrowser />} />
          <Route path="review" element={<Review />} />
          {/* The dive is the front door, the way krillion.io is: the party
              sits one step in, at /butter/party. */}
          <Route path="butter" element={<ButterDive />} />
          <Route path="butter/party" element={<Butter />} />
          {/* The rest of the game's own shelf: the endless dive, the four
              themed packs and the logbook. */}
          <Route path="butter/packs" element={<ButterPacks />} />
          <Route path="butter/endless" element={<ButterPack packId="classic" />} />
          <Route path="butter/movies" element={<ButterPack packId="movies" />} />
          <Route path="butter/sports" element={<ButterPack packId="sports" />} />
          <Route path="butter/geography" element={<ButterPack packId="geography" />} />
          <Route path="butter/lexicon" element={<ButterPack packId="lexicon" />} />
          <Route path="butter/archive" element={<ButterArchive />} />
          {/* Deliberately outside /butter/*: that prefix is a game surface and
              hides the sidebar this page is reached from. */}
          <Route path="krillion-source" element={<KrillionSource />} />
          {/* Ink's own Wordle: /nordle is the whole game, like /butter is. */}
          <Route path="nordle" element={<Nordle />} />
          <Route path="room" element={<Room />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  )
}

export function App() {
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <AppErrorBoundary>
          <BrowserRouter>
            <PageTraffic />
            <PlayerPresence />
            <PageViewAds />
            <ConnectionRecovery />
            <OfflineBanner />
            <BacktickNewTab />
            <PanicKey />
            <Routes>
              <Route path="/s/:token" element={<SharedChat />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="*" element={<Gate />} />
            </Routes>
          </BrowserRouter>
        </AppErrorBoundary>
      </ToastProvider>
    </QueryClientProvider>
  )
}
