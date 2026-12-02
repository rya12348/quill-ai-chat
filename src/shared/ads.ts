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
}

export const AD_NETWORK_TAGS: AdNetworkTag[] = [
  // Monetag Anti-AdBlock — paste here and it loads on the next deploy.
  // { id: 'monetag-anti-adblock', src: 'https://<host>/tag.min.js', zone: '<zone>' },
  // Adsterra Anti-AdBlock — paste here and it loads on the next deploy.
  // { id: 'adsterra-anti-adblock', src: 'https://pl<zone>.<domain>/<a>/<b>/<c>.js', zone: '<zone>' },
]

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
