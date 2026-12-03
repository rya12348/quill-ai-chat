/**
 * Sponsored placements.
 *
 * A card here is a sold placement: real copy, a real destination, and markup Ink
 * renders itself, so there is no third-party request for a blocker to refuse.
 *
 * Add one object and it renders in the slot its `placement` names. Keep
 * `active` false to hold a card back. While nothing is sold the slots carry only
 * the sponsored click-through — Ink does not advertise its own pages in an ad
 * slot.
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
  // Nothing sold yet.
]

/** The card a placement should show, if one is sold. */
export function cardFor(placement: Sponsor['placement']): Sponsor | undefined {
  return SPONSORS.find((card) => card.active && card.placement === placement)
}
