import { ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'

import { ADSTERRA_DISPLAY_BANNER, ADSTERRA_NATIVE_BANNER, sponsoredOfferPath } from '../../shared/ads'
import { openSponsoredTab } from '../lib/sponsored-tab'

/**
 * Adsterra's in-page units, placed by the shelf.
 *
 * The same rules as `ad-tags.ts` apply, for the same reasons: nothing runs in a
 * frame, nothing is rewritten, and a refused request leaves the shelf exactly as
 * it was. What is different is that these two units need something in the page
 * to render into — a container with the network's own id, or a slot the script
 * sits inside — so they are components rather than entries in a tag list.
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
export function NativeAdCard() {
  useEffect(() => {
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
  }, [])

  return (
    <div className="mt-5 px-1">
      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">Sponsored</span>
      <div
        id={ADSTERRA_NATIVE_BANNER.containerId}
        className="mt-1.5"
        // Adsterra writes its cards with `href="//"` and only replaces that once
        // it has a real click URL. `//` resolves against the current page, so the
        // click lands on Ink's own home — the card looks broken and the click is
        // lost. A card with a real destination is left completely alone.
        onClickCapture={(event) => {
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
 * all gameplay produced no impressions at all: the 300×250 is lazy and never
 * entered the viewport, and the rest were already scrolled away. This is the one
 * placement that stays with the player, and it is a bar on purpose — it takes
 * its height from the game frame instead of covering it, and because full
 * screen is requested on the frame itself, the strip leaves the screen with the
 * chrome.
 *
 * It carries a link rather than a frame: `/go/offer` is Ink's own origin, so
 * there is no network domain for a school filter to pre-block, and the click
 * opens the landing page in a new tab. If the browser refuses the tab, the game
 * carries on exactly where it was.
 */
export function PlayAdStrip() {
  const href = sponsoredOfferPath()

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

/**
 * The 300×250 display unit.
 *
 * Adsterra's iframe format writes its own frame with `document.write`, so a
 * script appended after the shelf has parsed renders nothing at all — which is
 * exactly what it did. The tag therefore lives in `public/ad/banner.html`, where
 * it runs while that document is being parsed, and this is the sized box it runs
 * in.
 *
 * The sandbox keeps the unit in its own document and stops it navigating the
 * shelf, but it needs `allow-same-origin`: without it Adsterra's script refuses
 * to render and the slot stays empty, which is exactly how it failed the first
 * time. The other two units run in the page itself, so this is not a weaker
 * footing than the rest of the setup.
 */
export function DisplayAdSlot() {
  // The shelf's own background, handed to the frame so an unfilled unit sits as
  // empty space rather than a white block.
  const [bg, setBg] = useState('')
  useEffect(() => {
    const body = window.getComputedStyle(document.body).backgroundColor
    const root = window.getComputedStyle(document.documentElement).backgroundColor
    const painted = (colour: string) => colour && colour !== 'transparent' && !/rgba\(0, 0, 0, 0\)/.test(colour)
    if (painted(body)) setBg(body)
    else if (painted(root)) setBg(root)
  }, [])

  if (typeof window !== 'undefined' && window.top !== window.self) return null

  return (
    <div className="mt-5 flex flex-col items-center">
      <span className="mb-1.5 self-start px-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
        Sponsored
      </span>
      <iframe
        src={bg ? `/ad/banner?bg=${encodeURIComponent(bg)}` : '/ad/banner'}
        title="Sponsored"
        width={ADSTERRA_DISPLAY_BANNER.width}
        height={ADSTERRA_DISPLAY_BANNER.height}
        loading="lazy"
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        className="border-0 bg-transparent"
        style={{ width: ADSTERRA_DISPLAY_BANNER.width, height: ADSTERRA_DISPLAY_BANNER.height }}
      />
    </div>
  )
}
