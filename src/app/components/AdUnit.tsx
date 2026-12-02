import { useEffect, useRef } from 'react'

import { ADSTERRA_DISPLAY_BANNER, ADSTERRA_NATIVE_BANNER } from '../../shared/ads'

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
      <div id={ADSTERRA_NATIVE_BANNER.containerId} className="mt-1.5" />
    </div>
  )
}

/**
 * The 300×250 display unit.
 *
 * Adsterra's iframe format reads a global `atOptions` before its script runs, and
 * the script renders wherever it sits — so it is appended inside this slot,
 * after the global is set, and the slot is emptied on unmount so a second mount
 * cannot leave two frames stacked.
 */
export function DisplayAdSlot() {
  const slot = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const element = slot.current
    if (!element || window.top !== window.self) return

    const target = window as unknown as { atOptions?: Record<string, unknown> }
    target.atOptions = {
      key: ADSTERRA_DISPLAY_BANNER.key,
      format: 'iframe',
      height: ADSTERRA_DISPLAY_BANNER.height,
      width: ADSTERRA_DISPLAY_BANNER.width,
      params: {},
    }

    const script = document.createElement('script')
    script.async = true
    script.dataset.cfasync = 'false'
    script.src = ADSTERRA_DISPLAY_BANNER.src
    element.appendChild(script)

    return () => {
      element.replaceChildren()
    }
  }, [])

  return (
    <div className="mt-5 flex flex-col items-center">
      <span className="mb-1.5 self-start px-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-faint">
        Sponsored
      </span>
      <div ref={slot} style={{ minHeight: ADSTERRA_DISPLAY_BANNER.height }} />
    </div>
  )
}
