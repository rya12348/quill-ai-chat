import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'

import { ADSTERRA_NATIVE_BANNER, adsOffHere, BANNER_ADS, sponsoredOfferPath } from '../../shared/ads'
import { openSponsoredTab } from '../lib/sponsored-tab'

/**
 * Adsterra's in-page units, placed by the shelf.
 *
 * The same rules as `ad-tags.ts` apply, for the same reasons: nothing runs in a
 * frame, nothing is rewritten, and a refused request leaves the shelf exactly as
 * it was. What is different is that the native banner needs something in the
 * page to render into — a container with the network's own id — so it is a
 * component rather than an entry in a tag list.
 */

/** Marks the one native tag this card owns, so a remount replaces its own. */
const NATIVE_ATTR = 'data-ink-adsterra-native'

/**
 * The native banner: a script that fills the element carrying the id Adsterra
 * assigned. It reads like another card in the shelf rather than a frame in the
 * layout.
 *
 * It loads on every mount, not once per tab. The container is a fresh element
 * each time this card comes back — opening a chat and returning home unmounts
 * it — and the network fills only a container that exists when its script runs,
 * so a once-per-tab load left every later visit showing an empty "Sponsored"
 * box for the rest of the session. The previous tag is removed first, so two
 * runs of the same script never sit in the page at once.
 */
export function NativeAdCard({ className = 'mt-5 px-1' }: { className?: string }) {
  const off = adsOffHere()

  useEffect(() => {
    // The switch is read here as well as in the render, so the banner's script
    // never runs while banners are off or on the ad-free host.
    if (off || !BANNER_ADS) return
    if (typeof window === 'undefined' || window.top !== window.self) return

    document.querySelector(`script[${NATIVE_ATTR}]`)?.remove()

    const script = document.createElement('script')
    script.async = true
    // Adsterra's own attribute: it keeps their tag out of other libraries'
    // deferred passes. Copied, not added to.
    script.dataset.cfasync = 'false'
    script.setAttribute(NATIVE_ATTR, '1')
    script.src = ADSTERRA_NATIVE_BANNER.src
    document.body.appendChild(script)

    return () => {
      script.remove()
    }
  }, [off])

  // Off means no label, no reserved box and no script: the page keeps the
  // space a banner used to take.
  if (off || !BANNER_ADS) return null

  return (
    <div className={className}>
      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">Sponsored</span>
      <div
        id={ADSTERRA_NATIVE_BANNER.containerId}
        // The height is reserved before the script answers: an empty container
        // collapsed to nothing and left the "Sponsored" label floating alone,
        // and a filled one then pushed the page down as a person read it.
        className="mt-1.5 min-h-[96px]"
        // Adsterra writes its cards with `href="//"` and fills in the real
        // destination in its own click listener. The listener lives on the
        // anchor, so a capture-phase block stopped it from ever running and the
        // native unit earned 707 impressions and 0 clicks. This bubble handler
        // runs after that listener: if the anchor still points at `//`, the
        // listener did not set a destination and the click is stopped, so the
        // tab cannot land on Ink's own home. A real destination is left alone.
        onClick={(event) => {
          const anchor = (event.target as HTMLElement | null)?.closest('a')
          if (!anchor) return
          const href = anchor.getAttribute('href') ?? ''
          if (href === '//' || href === '/' || href === '') {
            event.preventDefault()
            event.stopPropagation()
          }
        }}
      />
    </div>
  )
}

/**
 * The play page's strip.
 *
 * Every other unit sits below the game grid on the shelf, so a session that is
 * all gameplay produced no impressions at all. This is the one placement that
 * stays with the player, and it is a bar on purpose — it takes its height from
 * the game frame instead of covering it.
 *
 * It carries a link rather than a frame: `/go/offer` is Ink's own origin, and
 * the click opens the landing page in a new tab. If the browser refuses the tab,
 * the game carries on exactly where it was.
 */
export function PlayAdStrip() {
  // One choice per mount, so a re-render cannot swap the link under a finger.
  const [href] = useState(() => sponsoredOfferPath())
  if (adsOffHere()) return null

  return (
    <aside
      className="flex h-11 shrink-0 items-center gap-2 border-t border-line bg-surface px-3"
      aria-label="Sponsored"
    >
      <span className="shrink-0 text-[9px] font-semibold uppercase tracking-[0.16em] text-faint">Sponsor</span>
      <a
        data-ink-offer
        href={href}
        target="_blank"
        onClick={(event) => openSponsoredTab(event, href)}
        rel="noopener noreferrer sponsored"
        className="inline-flex min-w-0 flex-1 items-center gap-1 truncate text-[12.5px] font-medium text-muted transition-colors hover:text-fg"
      >
        Sponsored offer
        <ChevronRight className="size-3 shrink-0" />
      </a>
    </aside>
  )
}
