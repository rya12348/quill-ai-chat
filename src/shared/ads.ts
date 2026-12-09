/**
 * Ad-network tags.
 *
 * A blocker is a domain list, so a tag only earns when the network serves it
 * from a host that is not on that list. Both networks here ship a separate
 * "anti-adblock" tag for exactly that: it is a different zone, sometimes a
 * different host, and it is the only part of the setup that survives a school
 * Chromebook's blocker.
 *
 * Every tag below is copied from the network's own dashboard, unchanged. The
 * loader in `src/app/lib/ad-tags.ts` adds the script element and the attribute
 * the network expects; it never rewrites a tag, never proxies one through Ink
 * and never hides a request, because that is cloaking and it costs the account.
 *
 * An empty list means nothing loads — the sites keep working with the cart
 * Ink renders itself and the sponsored click-through in `/go/offer`.
 *
 * What to paste, in order:
 *
 * 1. Monetag — Website → the Ink site → Add zone → the Anti-AdBlock format.
 *    Its tag is `<script ... src="https://<host>/tag.min.js" data-zone="N">`.
 *    Copy `src` into `src` and the number into `zone`.
 * 2. Adsterra — Websites → the Ink site → All codes, once your manager has
 *    switched Anti-AdBlock on. Its tag is
 *    `//pl<zone>.<their-domain>/<a>/<b>/<c>.js`, so `src` is that path with
 *    `https:` in front and `zone` is the `pl…` number.
 */
export type AdNetworkTag = {
  /** Stable id, used to load a tag once per tab. */
  id: string
  /** The network's script address, exactly as its dashboard gives it. */
  src: string
  /** The zone the tag serves, when it takes one as `data-zone`. */
  zone?: string
  /** The format the zone serves, when the tag takes one as `data-format`. */
  format?: string
  /**
   * True when one script load is one ad, so the tag is attached again on the
   * next page view instead of once per tab. A push card is spent on the page it
   * arrived with; a session that stays in the app all period saw exactly one.
   */
  perPageView?: boolean
}

export const AD_NETWORK_TAGS: AdNetworkTag[] = [
  // Monetag In-Page Push, zone 12406908 on site 3603329 (verified
  // 01.12.2026). The one Monetag format that pays without taking a click: it
  // drops a small card in the corner of the page instead of opening a popunder,
  // so it cannot hijack a Play button the way the old OnClick zone 12398538
  // did. Its tag is Monetag's own, `nap5k.com/tag.min.js` with `data-zone`.
  { id: 'monetag-inpage-push', src: 'https://nap5k.com/tag.min.js', zone: '12406908', perPageView: true },

  // Monetag Vignette Banner, zone 12416625 on site 3603329, created in the
  // dashboard on 04.12.2026. Its tag is `n6wxm.com/vignette.min.js` with
  // `data-zone`, and it is a full-page native interstitial that the network
  // caps itself rather than a frame in the layout, so it takes no space from
  // the shelf. Once per tab on purpose: a vignette is not asked for on every
  // route, and a publisher who does that earns a warning, not impressions.
  // (The earlier vignette zone 12406815 answered 404 and is gone; this is a
  // freshly created zone, not that one.)
  { id: 'monetag-vignette', src: 'https://n6wxm.com/vignette.min.js', zone: '12416625' },

  // Adsterra Social Bar, unit 32604195 on the approved inkbrowser.dpdns.org site.
  // A strip along the edge of the page rather than a frame in the layout, so a
  // blocked or empty response leaves the shelf exactly as it was.
  { id: 'adsterra-social-bar', src: 'https://bauval.org/14/9e8bc7ccdeeb3b4a2e5e70717594cf6c' },
]

/**
 * The rewarded video.
 *
 * Adsterra's Video pre-roll is the only video unit either network sells to a
 * website publisher, so it is what the reward plays. `tag` stays empty until the
 * unit is created in the Adsterra dashboard: with no tag nothing renders, so no
 * button appears and no student meets a video that never starts.
 *
 * The reward is Ink's own. A pre-roll reports nothing back to the page, so the
 * seconds below are the contract: when they run out, the answer is granted.
 * Keep them at or under the shortest pre-roll the network serves.
 */
export const ADSTERRA_VIDEO = {
  tag: '',
  containerId: 'ink-video-preroll',
  minSeconds: 20,
}

/** True when a video unit exists, so a reward may be offered at all. */
export function rewardedVideoOn(): boolean {
  return ADSTERRA_VIDEO.tag.trim().length > 0
}

/**
 * Adsterra's in-page units for inkbrowser.dpdns.org (site 6241164).
 *
 * Neither one takes a `data-zone`, so neither fits `AD_NETWORK_TAGS`: the native
 * banner renders into a `<div>` whose id the network chose, and the display unit
 * reads a global `atOptions` before its own script runs. That is Adsterra's
 * contract, copied here as it is given rather than reshaped around.
 */
export const ADSTERRA_NATIVE_BANNER = {
  src: 'https://bauval.org/21/e46077cf0141465eaf127057ef5e3302',
  containerId: 'container-e46077cf0141465eaf127057ef5e3302',
}

/**
 * The sponsored click-through, as `/go/offer`.
 *
 * It lives in two places on purpose: the Worker answers it (so the redirect is
 * same-origin and the network's domain never appears in the page or in history)
 * and `public/_redirects` answers it too (so the click still pays when a deploy
 * publishes without attaching the Worker). Keep the two in step.
 */
export const SPONSORED_OFFER_PATH = '/go/offer'
export const SPONSORED_OFFER_URL = 'https://uplcm.com/4/12398553'

/** Adsterra's direct-link unit 6245108, on the same approved site. */
export const SPONSORED_OFFER_2_URL = 'https://asiafilm.org/4/25a532a52d05aaef20a1023c3b332bbe'

/**
 * Two networks, one click each.
 *
 * A smartlink goes dry for a geo, an hour or a whole day while the other keeps
 * paying, and splitting the clicks is also how you learn which one pays this
 * audience better without buying traffic.
 *
 * The split happens here — two paths, one per network — rather than inside the
 * Worker picking between two addresses, because `public/_redirects` answers
 * `/go/*` before the Worker ever sees it. A path the static rule owns cannot
 * rotate; two paths can, whether or not the Worker is attached.
 */
export const SPONSORED_OFFER_PATHS = ['/go/offer', '/go/offer2'] as const

/** Whichever network this click goes to. Random, no state, no request. */
export function sponsoredOfferPath(): string {
  return SPONSORED_OFFER_PATHS[Math.floor(Math.random() * SPONSORED_OFFER_PATHS.length)]
}

/**
 * Both click-throughs in the order a two-step gate spends them.
 *
 * The pair is chosen once per sheet so the two networks split the clicks and the
 * links do not change under a finger already moving towards them.
 */
export function sponsoredOfferPair(): [string, string] {
  const [first, second] = SPONSORED_OFFER_PATHS
  return Math.random() < 0.5 ? [first, second] : [second, first]
}
