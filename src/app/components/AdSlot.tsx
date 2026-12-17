import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { adsOffHere, sponsoredOfferPath } from '../../shared/ads'
import { cardFor, type Sponsor } from '../../shared/sponsors'
import { siteCode } from '../../shared/sites'
import { cx } from '../lib/cx'
import { openSponsoredTab } from '../lib/sponsored-tab'

export type Placement = 'shelfTop' | 'shelfBottom'

/**
 * A card Ink renders itself.
 *
 * No ad request, no third-party script, no blocked domain: an element, a bit of
 * text and a link that Ink's own server answers. It is the only kind of
 * placement a blocker cannot take away, so it is what every slot shows, and it
 * is where a sold sponsorship goes.
 */
function SponsorCard({ card, tall }: { card: Sponsor; tall: boolean }) {
  const to = card.app ?? (card.url ? `/proxy?s=${siteCode(card.url)}` : '/')

  return (
    <aside
      className={cx(
        'group relative mt-5 overflow-hidden rounded-card border border-line bg-surface',
        tall ? 'flex flex-col justify-center px-5 py-6' : 'flex items-center gap-4 px-4 py-3',
      )}
      style={tall ? { minHeight: 250 } : undefined}
      aria-label={card.eyebrow === 'Ink' ? card.headline : `Sponsored: ${card.headline}`}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{ background: `radial-gradient(120% 150% at 100% 0%, ${card.tint} 0%, transparent 64%)` }}
      />

      <div className={cx('relative min-w-0', !tall && 'flex flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5')}>
        <span
          className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.16em]"
          style={{ color: card.tint }}
        >
          {card.eyebrow}
        </span>
        <div className="min-w-0">
          <p className={cx('font-semibold leading-tight text-fg', tall ? 'mt-2 text-[17px]' : 'text-[14.5px]')}>
            {card.headline}
          </p>
          <p
            className={cx(
              'text-muted',
              tall ? 'mt-2 text-[13px] leading-relaxed' : 'mt-0.5 hidden truncate text-[12.5px] leading-snug sm:block',
            )}
          >
            {card.body}
          </p>
        </div>
      </div>

      <div className={cx('relative flex shrink-0 items-center gap-3', tall && 'mt-5')}>
        <Link
          to={to}
          className="inline-flex h-8 items-center gap-1 rounded-control px-3.5 text-[12.5px] font-medium text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: card.tint }}
        >
          {card.cta}
          <ChevronRight className="size-3.5" />
        </Link>
      </div>

      <span className="absolute right-2 top-1.5 text-[9px] font-medium uppercase tracking-[0.12em] text-faint">
        {card.eyebrow === 'Ink' ? 'Ink' : 'Sponsored'}
      </span>
    </aside>
  )
}

/**
 * The one paid route a school filter cannot pre-block.
 *
 * An ad frame is refused before it is requested, because the network's domain is
 * on the blocker's list. A click is not: this points at `/go/offer` on Ink, and
 * the worker answers with a redirect to the network's landing page.
 */
function OfferLink() {
  // One choice per mount, so a re-render cannot swap the link under a finger.
  const [href] = useState(() => sponsoredOfferPath())
  return (
    <a
      data-ink-offer
      href={href}
      target="_blank"
      onClick={(event) => openSponsoredTab(event, href)}
      rel="noopener noreferrer sponsored"
      className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-faint underline-offset-2 transition-colors hover:text-muted hover:underline"
    >
      Sponsored offer
      <ChevronRight className="size-3" />
    </a>
  )
}

/**
 * A display slot on the shelf.
 *
 * A sold sponsor fills it. With nothing sold the slot is only the sponsored
 * click-through: Ink's own pages are not advertised here, because a card about
 * one of Ink's pages is not an ad, it is clutter in the one place a person is
 * trying to get to the games.
 */
export function AdSlot({ placement }: { placement: Placement }) {
  if (adsOffHere()) return null
  const card = cardFor(placement)

  if (!card) {
    return (
      <div className="mt-4 flex justify-end">
        <OfferLink />
      </div>
    )
  }

  return (
    <div>
      <SponsorCard card={card} tall={placement === 'shelfBottom'} />
      <div className="flex justify-end">
        <OfferLink />
      </div>
    </div>
  )
}
