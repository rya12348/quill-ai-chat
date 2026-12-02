/**
 * Sponsored placements.
 *
 * An ad network cannot be the revenue for this audience. Every school
 * Chromebook runs a blocker, and a blocker is a domain list — the frame is
 * refused before it is ever requested, so an impression unit earns nothing and
 * leaves an empty box. That is why the always-visible placement here is a card
 * Ink renders itself: our own markup, our own origin, no request to block.
 *
 * The paid click-through is separate: the Monetag tag in `index.html` opens the
 * sponsored tab, and `/go/offer` redirects to its landing page.
 *
 * Add one object here and it renders in every slot that asks for it. Keep
 * `active` false to hold a card back.
 */
export type Sponsor = {
  id: string
  /** Where the card sits. `shelfTop` is beside the apps, `shelfBottom` after the last row. */
  placement: 'shelfTop' | 'shelfBottom'
  /** Small label above the headline, usually the brand. */
  eyebrow: string
  headline: string
  body: string
  cta: string
  /** The sponsor's address. Opened through Ink's proxy, so no URL names it. */
  url?: string
  /** An Ink page, for a house card. */
  app?: string
  /** Card accent. */
  tint: string
  active: boolean
}

export const SPONSORS: Sponsor[] = [
  // Nothing sold yet. The house cards below fill the space until one is.
]

/** Ink's own cards, used while a placement is unsold. */
export const HOUSE_CARDS: Sponsor[] = [
  {
    id: 'house-library',
    placement: 'shelfTop',
    eyebrow: 'Ink',
    headline: 'Your chats are kept',
    body: 'Close the tab, come back a week later, carry on from the same sentence.',
    cta: 'Open Library',
    app: '/library',
    tint: '#6366F1',
    active: true,
  },
  {
    id: 'house-dive',
    placement: 'shelfBottom',
    eyebrow: 'Krillion',
    headline: 'Seven prompts. Twenty-five seconds.',
    body: 'The daily dive: one round a day, deeper answers score more.',
    cta: 'Take the dive',
    app: '/butter',
    tint: '#0EA5E9',
    active: true,
  },
]

/** Whichever card a placement should show: a sold one first, then Ink's own. */
export function cardFor(placement: Sponsor['placement']): Sponsor | undefined {
  return (
    SPONSORS.find((card) => card.active && card.placement === placement) ??
    HOUSE_CARDS.find((card) => card.active && card.placement === placement)
  )
}
