import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'

import { cardFor, type Sponsor } from '../../shared/sponsors'
import { siteCode } from '../../shared/sites'
import { cx } from '../lib/cx'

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
 * A display slot on the shelf.
 *
 * Only a sold sponsor fills it, and Ink draws that card itself: no network tag,
 * no sponsored link and no tab. With nothing sold the slot is nothing at all.
 */
export function AdSlot({ placement }: { placement: Placement }) {
  const card = cardFor(placement)
  if (!card) return null

  return <SponsorCard card={card} tall={placement === 'shelfBottom'} />
}
