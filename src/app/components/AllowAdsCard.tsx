import { useEffect, useState } from 'react'

import { blockedAdTags } from '../lib/ad-tags'

/**
 * The ask, for a session whose ad tags were refused.
 *
 * Every other earning path on Ink is a request to a third-party host, and a
 * blocker refuses those before they are sent: the shelf renders exactly as it
 * should and the tab earns nothing. Nothing in the page can tell that from a
 * quiet network, so `src/app/lib/ad-tags.ts` records each tag the browser
 * refused and fires `ink:ad-blocked`; this strip is the only thing that reads it.
 *
 * It asks, out loud, for the blocker to be switched off. It does not hunt for a
 * second host, rename a script, or route one through Ink — that is cloaking, and
 * it is what gets a publisher's account closed. A person who says no is left
 * alone for three days, because a nagging prompt costs more in the tab closing
 * than it ever earns.
 *
 * It sits in the page rather than floating over it: the ad networks' own units
 * are fixed to the bottom corners of the screen, and a button under one of them
 * is a button nobody can press.
 *
 * A school Chromebook whose filter blocks ad hosts at the network level cannot
 * say yes at all; that session stays at zero and this strip changes nothing
 * about it.
 */

const SNOOZE_KEY = 'ink.allow-ads-snooze'
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000

/** True while a person has already answered this question recently. */
function snoozed(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(SNOOZE_KEY) ?? 0) < SNOOZE_MS
  } catch {
    // Storage refused: the strip is allowed to ask once per page view.
    return false
  }
}

function snooze(): void {
  try {
    localStorage.setItem(SNOOZE_KEY, String(Date.now()))
  } catch {
    /* nothing to record into; it simply asks again next time */
  }
}

export function AllowAdsCard() {
  const [blocked, setBlocked] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [closed, setClosed] = useState(false)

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

  if (closed || !blocked || snoozed()) return null

  const dismiss = () => {
    snooze()
    setClosed(true)
  }

  return (
    <div
      role="region"
      aria-label="About the ads"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line bg-surface px-3 py-2"
    >
      <p className="min-w-0 flex-1 text-[12px] leading-snug text-muted">
        <span className="font-semibold text-fg">Ink is free because of the ads.</span>{' '}
        {expanded
          ? 'Click your ad-blocker’s icon next to the address bar, press its power button for this site, then reload.'
          : 'Yours are blocked in this browser. Allowing them keeps the games and apps open — nothing else changes.'}
      </p>

      <div className="flex items-center gap-1.5">
        {expanded ? (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex h-7 items-center rounded-control bg-fg px-3 text-[11.5px] font-medium text-bg transition-opacity hover:opacity-90"
          >
            Reload Ink
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="inline-flex h-7 items-center rounded-control bg-fg px-3 text-[11.5px] font-medium text-bg transition-opacity hover:opacity-90"
          >
            Allow ads
          </button>
        )}
        <button
          type="button"
          onClick={dismiss}
          className="inline-flex h-7 items-center px-1.5 text-[11.5px] font-medium text-faint transition-colors hover:text-muted"
        >
          No thanks
        </button>
      </div>
    </div>
  )
}
