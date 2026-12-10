import { ChevronRight } from 'lucide-react'

import { sponsoredOfferPath } from '../../shared/ads'
import { openSponsoredTab } from '../lib/sponsored-tab'

/**
 * Ink's own sponsor link.
 *
 * The Adsterra native card that used to sit here — a script served from Ink's
 * own host so a school blocker could not see it — is removed. What is left is a
 * plain, labelled link to `/go/offer`: a person chooses to press it, and nothing
 * loads until they do.
 *
 * It carries a link rather than a frame: `/go/offer` is Ink's own origin, so
 * there is no network domain for a school filter to pre-block, and the click
 * opens the landing page in a new tab. If the browser refuses the tab, the page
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
