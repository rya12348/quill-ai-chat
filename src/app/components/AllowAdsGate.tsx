import { useEffect, useState } from 'react'

import { blockedAdTags } from '../lib/ad-tags'

/**
 * The wall a blocked session meets.
 *
 * Every earning path on Ink is a request to a third-party host, and a blocker
 * refuses those before they are sent: the shelf renders exactly as it should and
 * the tab earns nothing. `src/app/lib/ad-tags.ts` records each refused tag and
 * fires `ink:ad-blocked`; this is the only thing that reads it.
 *
 * It shows on the refusal itself, not on a timer, so a blocked visitor sees it
 * on the first load instead of after a period that already cost the impressions
 * it was waiting for. The signal is a script that actually failed, not one that
 * is merely slow: a page with an empty ad slot and no error is never walled.
 *
 * It cannot switch anything off. No page can: the block belongs to an extension
 * or to the network, and browsers give a site no permission to reach into an
 * extension. So it stops the session and gives the four clicks that do work, in
 * the plainest words it can find, because the person reading it is a student and
 * every school's blocker looks slightly different.
 *
 * Whoever turns it off reloads; the tags then load, no refusal is recorded, and
 * the wall never appears again. Someone whose school blocks ad hosts at the
 * network level cannot satisfy it, and the wall says so rather than leaving them
 * pressing a button that cannot work.
 *
 * It never hunts for a second host, renames a script, or routes one through Ink:
 * that is cloaking, and it is what gets a publisher's account closed.
 */

/**
 * The four clicks, in words a student can follow without knowing what an
 * extension is.
 *
 * No blocker has a "power button": uBlock Origin's popup is one big blue switch
 * that turns grey, AdBlock and Ghostery say "Pause on this site", AdGuard has the
 * same switch as uBlock. Telling somebody to look for a switch that is not there
 * is how a free site loses a visitor, so the panel names what each one shows.
 */
const STEPS = [
  'Click the puzzle-piece icon at the top right of Chrome, next to the address bar.',
  'Click your ad blocker in that list. A small box opens.',
  'Click the big switch in that box until it looks turned off. That only turns it off on this site.',
]

/** What the switch looks like in each blocker a school is likely to install. */
const BLOCKERS = [
  'uBlock Origin — big blue switch, click it until it is grey',
  'AdBlock — click “Pause on this site”',
  'AdGuard — big switch, click it until it is grey',
  'Ghostery — click “Pause on this site”',
]

export function AllowAdsGate() {
  const [blocked, setBlocked] = useState(false)

  useEffect(() => {
    // The shelf is never framed, but a preview or an embed must not carry this.
    if (window.top !== window.self) return
    // The tags load from `main.tsx`, before this mounts, and a blocked one fails
    // in the first moments of the page, so the refusal is usually already here.
    if (blockedAdTags().length > 0) setBlocked(true)
    const onBlocked = () => setBlocked(true)
    window.addEventListener('ink:ad-blocked', onBlocked)
    return () => window.removeEventListener('ink:ad-blocked', onBlocked)
  }, [])

  if (!blocked) return null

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

        <div className="mt-3 rounded-control bg-surface-2/60 px-3 py-2.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-faint">What the switch is called</p>
          <ul className="mt-1.5 space-y-1">
            {BLOCKERS.map((line) => (
              <li key={line} className="text-[11.5px] leading-snug text-muted">
                {line}
              </li>
            ))}
          </ul>
        </div>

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
