import { ArrowLeft, ArrowRight, Check, Loader2, MapPin, RotateCw, SkipForward, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'

import {
  COUNTRY_NAMES,
  distanceKm,
  drawSites,
  flagOf,
  formatPoint,
  hostOf,
  pointsFor,
  type GeoPoint,
  type GeoSite,
} from '../../shared/geo-web'
import { useFrameOrigin } from '../lib/useFrameOrigin'
import { WorldMap } from '../components/WorldMap'
import { Button } from '../components/ui'
import { cx } from '../lib/cx'

/** A proxy capability path, moved onto the frame origin. */
function frameUrl(path: string, contentOrigin: string | undefined): string {
  if (!contentOrigin) return path
  try {
    return new URL(path, contentOrigin).href
  } catch {
    return path
  }
}

type RoundResult = { site: GeoSite; guess: GeoPoint; km: number; points: number }

const BEST_KEY = 'ink-geoweb:best'

function readBest(): number {
  try {
    const value = Number(localStorage.getItem(BEST_KEY))
    return Number.isFinite(value) && value > 0 ? Math.min(value, 25_000) : 0
  } catch {
    return 0
  }
}

/**
 * GeoWeb: a real website with no address bar, and a pin on the map.
 *
 * Each round opens a real site through the same capability proxy the Browser
 * uses — the page's own scripts run, links work and the visitor can click
 * around it — and asks one question: where in the world is it made? The answer
 * is a point on the map, and the points fall with the distance to the city.
 */
export function GeoWeb() {
  const navigate = useNavigate()
  const [rounds] = useState<GeoSite[]>(() => drawSites())
  const [index, setIndex] = useState(0)
  // One entry per site, keyed by round: a skipped site is a mark, not a hole,
  // so the round numbers never slide against the answers.
  const [answers, setAnswers] = useState<Record<number, RoundResult | 'skipped'>>({})
  const [pin, setPin] = useState<GeoPoint | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [frame, setFrame] = useState('')
  const [opening, setOpening] = useState(true)
  const [error, setError] = useState('')
  const [best, setBest] = useState(readBest)
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const frameChoice = useFrameOrigin()
  const frameOrigin = frameChoice.origin ?? window.location.origin

  const site = rounds[index]
  const answer = answers[index]
  const result = answer === 'skipped' ? undefined : answer
  const score = Object.values(answers).reduce((total, entry) => total + (entry === 'skipped' ? 0 : entry.points), 0)
  const complete = index >= rounds.length

  // The tab title stays Ink while a site is open: the site's name is on screen
  // only after the answer, never in the browser's title or history.
  useEffect(() => {
    const previous = document.title
    document.title = 'Ink'
    return () => {
      document.title = previous
    }
  }, [])

  // A proxied page cannot move its own frame, so link clicks inside the site
  // ask this page to move it. Only a capability route on the frame's own origin
  // may take over, which keeps the session token — and its cookie jar — the
  // same across the whole visit.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const data: unknown = event.data
      if (!data || typeof data !== 'object') return
      const message = data as { type?: unknown; url?: unknown }
      if (event.source !== frameRef.current?.contentWindow) return
      if (message.type !== 'stet:preview-navigate' || typeof message.url !== 'string') return
      let next: URL
      try {
        next = new URL(message.url, frameOrigin)
      } catch {
        return
      }
      if (next.origin !== frameOrigin) return
      if (!next.pathname.startsWith('/api/web-proxy/') && !next.pathname.startsWith('/api/poki-game/')) return
      setFrame(next.href)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [frameOrigin])

  // One session per site, so a site that sets its own cookie or keeps a login
  // keeps it for the whole round.
  useEffect(() => {
    if (!site || !frameChoice.ready) return
    let cancelled = false
    setOpening(true)
    setError('')
    setFrame('')
    void (async () => {
      try {
        const response = await fetch('/api/proxy/session', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ url: site.url }),
        })
        const body = (await response.json().catch(() => null)) as
          | { session?: { proxyPath?: string }; message?: string }
          | null
        if (cancelled) return
        const path = body?.session?.proxyPath
        if (!response.ok || !path) {
          setError(body?.message || 'This site did not open.')
          setOpening(false)
          return
        }
        setFrame(frameUrl(path, frameChoice.origin))
      } catch {
        if (!cancelled) {
          setError('This site did not open.')
          setOpening(false)
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [site, frameChoice.ready, frameChoice.origin, attempt])

  const guess = useCallback(() => {
    if (!site || !pin || result) return
    const target = { lat: site.lat, lng: site.lng }
    setAnswers((current) => ({
      ...current,
      [index]: { site, guess: pin, km: distanceKm(pin, target), points: pointsFor(pin, target) },
    }))
  }, [index, pin, result, site])

  const next = useCallback(() => {
    setIndex((current) => Math.min(current + 1, rounds.length))
    setPin(null)
  }, [rounds.length])

  const skip = useCallback(() => {
    if (!site || result) return
    setAnswers((current) => ({ ...current, [index]: 'skipped' }))
    next()
  }, [index, next, result, site])

  // Enter is the one key a player reaches for: it guesses, then it moves on.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.altKey || event.ctrlKey || event.metaKey) return
      if (result) next()
      else if (pin) guess()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [guess, next, pin, result])

  // The final score is worth keeping, but only once the last site is answered.
  useEffect(() => {
    if (!complete || score <= best) return
    setBest(score)
    try {
      localStorage.setItem(BEST_KEY, String(score))
    } catch {
      // Private mode: the score still shows, it just does not survive a reload.
    }
  }, [best, complete, score])

  const sitePoint = site ? { lat: site.lat, lng: site.lng } : null

  return (
    <main className="fixed inset-0 z-50 flex flex-col bg-bg" aria-label="GeoWeb">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-line px-2.5">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-[13px] font-medium text-muted transition-colors hover:bg-surface hover:text-fg"
        >
          <ArrowLeft className="size-4" />
          Games
        </button>
        <span className="font-display text-[15px] font-semibold tracking-[-0.01em] text-fg">GeoWeb</span>
        <span className="hidden text-[11.5px] text-faint sm:inline">Pin the city on the map</span>
        <div className="ml-auto flex items-center gap-3">
          <div className="flex items-center gap-1" aria-hidden>
            {rounds.map((round, dot) => (
              <span
                key={round.id}
                className={cx(
                  'h-1.5 rounded-full transition-all',
                  dot === index ? 'w-4 bg-fg' : answers[dot] ? 'w-1.5 bg-accent' : 'w-1.5 bg-line-strong',
                )}
              />
            ))}
          </div>
          <span className="font-display text-[14px] font-semibold tabular-nums text-fg">{score.toLocaleString()}</span>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className="relative min-h-[38dvh] flex-1 bg-surface-2">
          {frame ? (
            <iframe
              ref={frameRef}
              src={frame}
              title="Website"
              onLoad={() => setOpening(false)}
              className="h-full w-full border-0 bg-white"
              allow="fullscreen; autoplay; clipboard-read; clipboard-write"
            />
          ) : (
            <div className="grid h-full place-items-center p-6">
              {error ? (
                <div className="flex max-w-[340px] flex-col items-center gap-3 text-center">
                  <p className="text-[13.5px] leading-relaxed text-muted">{error}</p>
                  <Button variant="secondary" size="sm" onClick={() => setAttempt((current) => current + 1)}>
                    <RotateCw className="size-3.5" />
                    Try again
                  </Button>
                  <button type="button" onClick={skip} className="text-[12px] text-faint underline underline-offset-2 hover:text-fg">
                    Skip this site
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <Loader2 className="size-5 animate-spin text-faint" />
                  <p className="text-[12.5px] text-faint">Opening the site…</p>
                </div>
              )}
            </div>
          )}

          {index < rounds.length ? (
            <span className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
              <MapPin className="size-3" />
              Site {index + 1} of {rounds.length}
            </span>
          ) : null}
          {opening && frame ? (
            <span className="pointer-events-none absolute right-3 top-3 grid size-7 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm">
              <Loader2 className="size-3.5 animate-spin" />
            </span>
          ) : null}
        </div>

        <aside className="flex max-h-[62dvh] w-full shrink-0 flex-col overflow-y-auto border-t border-line bg-bg md:max-h-none md:w-[400px] md:border-l md:border-t-0">
          {complete ? (
            <div className="flex flex-col p-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">Five sites</p>
              <h2 className="mt-1 font-display text-[28px] font-semibold tracking-[-0.02em] text-fg">
                {score.toLocaleString()} of {(rounds.length * 5000).toLocaleString()}
              </h2>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                {score >= 20_000
                  ? 'You read the clues like a local.'
                  : score >= 12_000
                    ? 'A good eye for a domain and a currency.'
                    : 'The language and the money are the tells.'}
              </p>

              <ol className="mt-3 space-y-1">
                {rounds.map((round, roundIndex) => {
                  const entry = answers[roundIndex]
                  return (
                    <li key={round.id} className="rounded-control border border-line bg-surface p-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[12.5px] font-semibold text-fg">
                          {flagOf(round.country)} {round.city}, {COUNTRY_NAMES[round.country]}
                        </span>
                        <span className="shrink-0 text-[12px] font-semibold tabular-nums text-muted">
                          {entry && entry !== 'skipped' ? entry.points.toLocaleString() : 'Skipped'}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11.5px] text-faint">
                        {round.name} · {hostOf(round.url)}
                        {entry && entry !== 'skipped' ? ` · ${entry.km.toLocaleString()} km off` : ''}
                      </p>
                    </li>
                  )
                })}
              </ol>

              <div className="mt-3 flex items-center gap-2">
                <Button variant="primary" size="md" onClick={() => window.location.reload()}>
                  <RotateCw className="size-3.5" />
                  Play again
                </Button>
                <Link
                  to="/"
                  className="inline-flex h-10 items-center rounded-control border border-line px-4 text-[13.5px] font-medium text-fg transition-colors hover:bg-surface"
                >
                  Games
                </Link>
              </div>
              {best > 0 ? <p className="mt-3 text-[11.5px] text-faint">Your best: {best.toLocaleString()}</p> : null}
            </div>
          ) : result && sitePoint ? (
            <div className="flex flex-col p-4">
              <WorldMap
                key={site.id}
                guess={result.guess}
                answer={sitePoint}
                className="h-[190px] shrink-0 md:h-[220px]"
              />

              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">
                {result.km <= 25 ? 'Spot on' : result.km <= 400 ? 'Nearly' : result.km <= 2000 ? 'Right country?' : 'Not quite'}
              </p>
              <h2 className="mt-0.5 font-display text-[24px] font-semibold tracking-[-0.02em] text-fg">
                {flagOf(site.country)} {site.city}, {COUNTRY_NAMES[site.country]}
              </h2>
              <p className="mt-0.5 text-[12.5px] text-muted">
                {site.name} · {hostOf(site.url)}
              </p>

              <div className="mt-2 flex items-baseline justify-between gap-3">
                <span className="font-display text-[26px] font-semibold tabular-nums text-fg">
                  +{result.points.toLocaleString()}
                </span>
                <span className="text-[12px] text-faint">
                  {result.km < 1 ? 'under 1 km away' : `${result.km.toLocaleString()} km away`}
                </span>
              </div>
              <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{site.note}</p>

              <div className="mt-3 flex items-center gap-2">
                <Button variant="primary" size="md" onClick={next}>
                  {index + 1 < rounds.length ? 'Next site' : 'See the score'}
                  {index + 1 < rounds.length ? <ArrowRight className="size-3.5" /> : <Check className="size-3.5" />}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex min-h-0 flex-1 flex-col p-4">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="font-display text-[18px] font-semibold tracking-[-0.01em] text-fg">
                  Where in the world is it made?
                </h2>
                <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.12em] text-faint">
                  {index + 1}/{rounds.length}
                </span>
              </div>
              <p className="mt-0.5 text-[12px] leading-relaxed text-muted">
                Click around the site. Drag the map, zoom in, then pin the city.
              </p>

              <WorldMap
                key={site.id}
                guess={pin}
                onPick={setPin}
                className="mt-2 h-[200px] shrink-0 md:h-[240px]"
              />

              <div className="mt-2 flex h-6 items-center gap-2">
                {pin ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
                      <MapPin className="size-3.5 text-accent" />
                      {formatPoint(pin)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setPin(null)}
                      className="inline-flex items-center gap-1 text-[11.5px] text-faint transition-colors hover:text-fg"
                    >
                      <X className="size-3" />
                      Clear
                    </button>
                  </>
                ) : (
                  <span className="text-[12px] text-faint">Tap the map to place your pin.</span>
                )}
              </div>

              <div className="mt-2 flex items-center gap-2">
                <Button variant="primary" size="md" className="flex-1" disabled={!pin} onClick={guess}>
                  Guess
                </Button>
                <button
                  type="button"
                  onClick={skip}
                  title="Skip this site for no points"
                  className="inline-flex h-10 items-center gap-1 rounded-control px-2.5 text-[12px] font-medium text-faint transition-colors hover:bg-surface-2 hover:text-fg"
                >
                  <SkipForward className="size-3.5" />
                  Skip
                </button>
              </div>
            </div>
          )}
        </aside>
      </div>
    </main>
  )
}
