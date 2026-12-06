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
 * It cannot switch anything off. No page can: the block belongs to an extension
 * or to the network, and reloading Ink changes neither. So it asks once, gives
 * the two clicks that actually do it, and — when the tags are still refused
 * after a reload — says so plainly instead of walking the same dead end twice.
 * That second state is the one a school Chromebook reaches, because there the
 * block is the network, not a button anybody in the browser can press.
 *
 * It never hunts for a second host, renames a script, or routes one through
 * Ink: that is cloaking, and it is what gets a publisher's account closed.
 *
 * It sits in the page rather than floating over it: the ad networks' own units
 * are fixed to the bottom corners of the screen, and a button under one of them
 * is a button nobody can press.
 */

const SNOOZE_KEY = 'ink.allow-ads-snooze'
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000
/** Set when this tab has already been told how, and reloaded, with no change. */
const TRIED_KEY = 'ink.allow-ads-tried'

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

function triedBefore(): boolean {
  try {
    return sessionStorage.getItem(TRIED_KEY) === '1'
  } catch {
    return false
  }
}

function markTried(): void {
  try {
    sessionStorage.setItem(TRIED_KEY, '1')
  } catch {
    /* storage refused: the strip simply explains again */
  }
}

export function AllowAdsCard() {
  const [blocked, setBlocked] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [tried, setTried] = useState(() => triedBefore())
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

  // Two dead ends already: asking again is just noise.
  const stuck = tried && expanded === false

  const reload = () => {
    markTried()
    setTried(true)
    window.location.reload()
  }

  return (
    <div
      role="region"
      aria-label="About the ads"
      className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line bg-surface px-3 py-2"
    >
      <p className="min-w-0 flex-1 text-[12px] leading-snug text-muted">
        <span className="font-semibold text-fg">Ink is free because of the ads.</span>{' '}
        {stuck
          ? 'They are still blocked after a reload, so the block is your ad-blocker or the network — nothing on this page can change it. On a personal device, allow ads for Ink and they load.'
          : expanded
            ? 'Click your ad-blocker’s icon next to the address bar and press its power button for this site, then reload. No blocker icon means the block is the network, which the browser cannot bypass.'
            : 'Yours are blocked in this browser. Allowing them keeps the games and apps open — nothing else changes.'}
      </p>

      <div className="flex items-center gap-1.5">
        {stuck ? null : expanded ? (
          <button
            type="button"
            onClick={reload}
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
          {stuck ? 'Hide' : 'No thanks'}
        </button>
      </div>
    </div>
  )
}
