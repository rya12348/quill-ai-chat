import { X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router'

import { blockedAdTags } from '../lib/ad-tags'

/**
 * The ask, for a session whose ad tags were refused.
 *
 * Every other earning path on Ink is a request to a third-party host, and a
 * blocker refuses those before they are sent: the shelf renders exactly as it
 * should and the tab earns nothing. Nothing in the page can tell that from a
 * quiet network, so `src/app/lib/ad-tags.ts` records each tag the browser
 * refused and fires `ink:ad-blocked`; this card is the only thing that reads it.
 *
 * It asks, out loud, for the paper to be unblocked. It does not hunt for a
 * second host, rename a script, or route one through Ink — that is cloaking, and
 * it is what gets a publisher's account closed. A person who says no is left
 * alone for three days, because a nagging prompt costs more in the tab closing
 * than it ever earns.
 *
 * A school Chromebook whose filter blocks ad hosts at the network level cannot
 * say yes at all; that session stays at zero and this card changes nothing
 * about it.
 */

const SNOOZE_KEY = 'ink.allow-ads-snooze'
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000

/** True while a person has already answered this question recently. */
function snoozed(): boolean {
  try {
    return Date.now() - Number(localStorage.getItem(SNOOZE_KEY) ?? 0) < SNOOZE_MS
  } catch {
    // Storage refused: the card is allowed to ask once per page view.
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
  const { pathname } = useLocation()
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

  // The cloud browser is the agent's own surface and runs no ads by design.
  if (closed || !blocked || pathname.startsWith('/browser') || snoozed()) return null

  const dismiss = () => {
    snooze()
    setClosed(true)
  }

  return (
    <aside
      aria-live="polite"
      className="fixed bottom-3 right-3 z-40 w-[min(92vw,320px)] overflow-hidden rounded-card border border-line bg-surface p-3.5 shadow-lg"
    >
      <button
        type="button"
        onClick={dismiss}
        aria-label="Not now"
        className="absolute right-2 top-2 rounded p-1 text-faint transition-colors hover:text-fg"
      >
        <X className="size-3.5" />
      </button>

      <p className="pr-5 text-[13px] font-semibold leading-snug text-fg">Ink is free because of the ads.</p>
      <p className="mt-1 text-[12px] leading-snug text-muted">
        Yours are blocked in this browser. Allowing them on Ink keeps the games and apps open — nothing else changes.
      </p>

      {expanded ? (
        <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11.5px] leading-snug text-muted">
          <li>Click your ad-blocker's icon next to the address bar.</li>
          <li>Press the big power button to switch it off on this site.</li>
        </ol>
      ) : null}

      <div className="mt-2.5 flex items-center gap-2">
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
          className="inline-flex h-7 items-center px-1 text-[11.5px] font-medium text-faint transition-colors hover:text-muted"
        >
          No thanks
        </button>
      </div>
    </aside>
  )
}
