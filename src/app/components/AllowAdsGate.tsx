import { useEffect, useState } from 'react'

import { blockedAdTags } from '../lib/ad-tags'

/**
 * The wall a blocked session meets after its ten minutes are up.
 *
 * Every earning path on Ink is a request to a third-party host, and a blocker
 * refuses those before they are sent: the shelf renders exactly as it should and
 * the tab earns nothing. `src/app/lib/ad-tags.ts` records each refused tag and
 * fires `ink:ad-blocked`; this is the only thing that reads it.
 *
 * It cannot switch anything off. No page can: the block belongs to an extension
 * or to the network, and browsers give a site no permission to reach into an
 * extension. So it stops the session and gives the four clicks that do work, in
 * the plainest words it can find, because the person reading it is a student and
 * every school's blocker looks slightly different.
 *
 * Whoever turns it off reloads; the tags then load, `blocked` stays false, and
 * the wall never appears again. Someone whose school blocks ad hosts at the
 * network level cannot satisfy it, and the wall says so rather than leaving them
 * pressing a button that cannot work.
 *
 * It never hunts for a second host, renames a script, or routes one through Ink:
 * that is cloaking, and it is what gets a publisher's account closed.
 */

const GRACE_MS = 10 * 60 * 1000
const SPENT_KEY = 'ink.ads-time-spent'
const TICK_MS = 15_000

/** Roughly how long this tab has had Ink on screen, across reloads. */
function spent(): number {
  try {
    return Number(sessionStorage.getItem(SPENT_KEY) ?? 0) || 0
  } catch {
    return 0
  }
}

function addSpent(ms: number): number {
  const next = spent() + ms
  try {
    sessionStorage.setItem(SPENT_KEY, String(next))
  } catch {
    /* storage refused: the count restarts on reload, which is a fair trade */
  }
  return next
}

const STEPS = [
  'Click the puzzle-piece icon at the top right of Chrome (next to the address bar).',
  'Click your ad blocker in that list: uBlock, AdBlock, AdGuard or Ghostery.',
  'Press the big power button until it turns grey. That turns it off for this site only.',
  'Come back here and press the button below.',
]

export function AllowAdsGate() {
  const [blocked, setBlocked] = useState(false)
  const [elapsed, setElapsed] = useState(() => spent())

  useEffect(() => {
    // The shelf is never framed, but a preview or an embed must not carry this.
    if (window.top !== window.self) return
    // The tags load from `main.tsx`, before this mounts, so the first render
    // would otherwise miss a refusal that already happened.
    if (blockedAdTags().length > 0) setBlocked(true)
    const onBlocked = () => setBlocked(true)
    window.addEventListener('ink:ad-blocked', onBlocked)
    return () => window.removeEventListener('ink:ad-blocked', onBlocked)
  }, [])

  useEffect(() => {
    if (!blocked) return
    // Only time with the page on screen counts; a tab left open at lunch is not
    // ten minutes of being asked to pay for something.
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      setElapsed(addSpent(TICK_MS))
    }, TICK_MS)
    return () => window.clearInterval(id)
  }, [blocked])

  if (!blocked || elapsed < GRACE_MS) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="allow-ads-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-bg/95 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-[430px] rounded-card border border-line bg-surface p-5 shadow-xl">
        <h2 id="allow-ads-title" className="font-display text-[19px] font-semibold leading-tight text-fg">
          Turn off your ad blocker for this site
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-muted">
          Ink is free because of the ads, and your ad blocker is switching them off. This takes about ten seconds.
        </p>

        <ol className="mt-4 space-y-2.5">
          {STEPS.map((step, index) => (
            <li key={step} className="flex gap-2.5 text-[13px] leading-snug text-muted">
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-surface-2 text-[11px] font-semibold text-fg">
                {index + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 inline-flex h-9 w-full items-center justify-center rounded-control bg-fg px-4 text-[13px] font-medium text-bg transition-opacity hover:opacity-90"
        >
          I turned it off — reload Ink
        </button>

        <p className="mt-3 text-[11.5px] leading-snug text-faint">
          No puzzle-piece icon? Then the block is your school’s network rather than an extension, and no button on this
          page can change that.
        </p>
      </div>
    </div>
  )
}
