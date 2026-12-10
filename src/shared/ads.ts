/**
 * Ad settings.
 *
 * There is no ad-network script here any more. The anti-adblock zones that used
 * to load, and the `/m/` address that served them from Ink's own host so a
 * school blocker could not see them, are gone. A unit that comes back must earn
 * on its own host, with the network's own policy, not by hiding from a filter.
 *
 * What is left is Ink's own click-through and the (empty) video slot.
 */

export type AdNetworkTag = {
  /** Stable id, used to load a tag once per tab. */
  id: string
  /** The network's script address, exactly as its dashboard gives it. */
  src: string
  /** The zone the tag serves, when it takes one as `data-zone`. */
  zone?: string
  /** The format the zone serves, when it takes one as `data-format`. */
  format?: string
  /** True when one script load is one ad. */
  perPageView?: boolean
}

/**
 * No network tags load.
 *
 * This used to hold Monetag's In-Page Push and Vignette and Adsterra's Social
 * Bar, all served from Ink's own host. They were taken out on purpose: they ran
 * past an ad blocker, and a view a blocker refused is not a view that pays.
 * An empty list means the shelf works with the click-through below and nothing
 * else.
 */
export const AD_NETWORK_TAGS: AdNetworkTag[] = []

/**
 * The rewarded video.
 *
 * `tag` stays empty, so no reward button appears and nobody meets a video that
 * never starts.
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
 * paying. The split happens here — two paths, one per network — because
 * `public/_redirects` answers `/go/*` before the Worker ever sees it.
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
