/**
 * Ad settings.
 *
 * Each tag below is copied from the network's own dashboard, unchanged, and it
 * loads from the network's own host. Nothing is proxied, renamed or served from
 * Ink's host, and no address inside a tag is rewritten: a blocker may stop a
 * tag, and a stopped tag is simply a tag that did not show. That is the honest
 * setup — the same one any publisher runs.
 *
 * What is left beside the tags is Ink's own click-through and the (empty) video
 * slot.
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

export const AD_NETWORK_TAGS: AdNetworkTag[] = [
  // Monetag In-Page Push, zone 12406908 on site 3603329 (verified
  // 01.12.2026). The one Monetag format that pays without taking a click: it
  // drops a small card in the corner of the page instead of opening a popunder,
  // so it cannot hijack a Play button.
  { id: 'monetag-inpage-push', src: 'https://nap5k.com/tag.min.js', zone: '12406908', perPageView: true },

  // Monetag Vignette Banner, zone 12416625 on site 3603329, created in the
  // dashboard on 04.12.2026. Once per tab on purpose: a publisher who asks for
  // a vignette on every route earns a warning, not impressions.
  { id: 'monetag-vignette', src: 'https://n6wxm.com/vignette.min.js', zone: '12416625' },

  // Adsterra Social Bar, unit 32604195 on the approved inkbrowser.dpdns.org
  // site. A strip along the edge of the page rather than a frame in the layout,
  // so a blocked or empty response leaves the shelf exactly as it was.
  { id: 'adsterra-social-bar', src: 'https://bauval.org/14/9e8bc7ccdeeb3b4a2e5e70717594cf6c' },
]

/**
 * The rewarded video.
 *
 * `tag` stays empty, so no reward button appears and nobody meets a video that
 * never starts.
 */
/**
 * The rewarded video, from Adcash.
 *
 * Zone 12546478 on website 1677820 (www.inkbrowser.dpdns.org), a Video Slider
 * zone created in the Adcash dashboard on 11.12.2026. Adcash prints two
 * snippets for it:
 *
 *   <script id="aclib" src="//acscdn.com/script/aclib.js"></script>
 *   <script>aclib.runVideoSlider({ zoneId: '12546478' });</script>
 *
 * Adsterra has no video format for this account (its units are Popunder, Native
 * Banner, Banner, Smartlink and Social Bar), so the video comes from Adcash.
 * The library loads on the first watch, not with every page: the reward is rare
 * and a script on every load would cost a request.
 */
export const ADCASH_VIDEO = {
  /** The Adcash library, once per tab. */
  library: 'https://acscdn.com/script/aclib.js',
  /** The Video Slider zone. */
  zoneId: '12546478',
  containerId: 'ink-video-preroll',
  minSeconds: 20,
}

/**
 * Whether a gate offers "watch a video instead".
 *
 * Off. The button, the player and the payout stay in the code; no gate shows
 * the offer while this is false. Set it to true to put the button back.
 */
export const REWARDED_VIDEO_OFFER = false

/** True when a video unit exists, so a reward may be offered at all. */
export function rewardedVideoOn(): boolean {
  return ADCASH_VIDEO.library.trim().length > 0 && ADCASH_VIDEO.zoneId.trim().length > 0
}

/**
 * The network tags this build loads.
 *
 * Two: Monetag's in-page push card, and Adsterra's social bar.
 *
 * The push card is the one format that pays on the page view itself: it drops a
 * corner card instead of taking a click, so it cannot hijack a Play press. With
 * every tag off, the account went from 795 impressions a day to 30 and its
 * revenue to zero.
 *
 * The social bar is the one unit that still takes a click for the account, which
 * is what a day of 127 impressions and no clicks was missing. It is a strip at
 * the edge of the page, not a frame in the layout, so an empty response leaves
 * the shelf as it was.
 *
 * The vignette stays off: it covers the shelf, and a pop-up is what the shelf
 * was asked to lose.
 *
 * Every entry keeps its place in `AD_NETWORK_TAGS` and its loader in
 * `ad-tags.ts`. Add an id here to load that unit too; nothing else changes.
 */
export const NETWORK_BANNER_IDS: readonly string[] = ['monetag-inpage-push', 'adsterra-social-bar']

/** True when a tag in `AD_NETWORK_TAGS` may load in this build. */
export function networkTagOn(tag: AdNetworkTag): boolean {
  return NETWORK_BANNER_IDS.includes(tag.id)
}

/**
 * Whether the Adsterra native banner may sit in the page.
 *
 * Off. It needs an empty box in the layout to fill, and beside the push card
 * and the social bar it earned little for the space it took. The banner
 * component and its script stay in the code; set this to true to show it again.
 */
export const BANNER_ADS = true

/**
 * Adsterra's in-page native banner for inkbrowser.dpdns.org (site 6241164).
 *
 * It takes no `data-zone`, so it does not fit `AD_NETWORK_TAGS`: the script
 * fills the `<div>` whose id the network chose. That is Adsterra's contract,
 * copied here as it is given rather than reshaped around.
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
 * Two networks, not an even split.
 *
 * Adsterra was making about seven times what Monetag made from the same clicks,
 * so nearly every click goes to Adsterra. Monetag keeps one click in twenty,
 * which is still enough to see whether it started paying better, and its
 * in-page push card (in `AD_NETWORK_TAGS`) earns without a click at all — so
 * the small share costs the account almost nothing.
 *
 * It was 15% for a while. Monetag had $0.22 against a $5 payout minimum, so a
 * fifteen-percent share of the clicks paid it about a cent a week. A backup
 * that takes months to reach a payout is not a backup you can use.
 *
 * The split happens here — two paths, one per network — rather than inside the
 * Worker picking between two addresses, because `public/_redirects` answers
 * `/go/*` before the Worker ever sees it. A path the static rule owns cannot
 * rotate; two paths can, whether or not the Worker is attached.
 */
export const SPONSORED_OFFER_ADSTERRA_SHARE = 0.95

const MONETAG_OFFER_PATH = '/go/offer'
/**
 * Adsterra's direct link.
 *
 * Exported for the places that cannot rotate: a generated `/play/` page is a
 * static file, so its sponsor link takes the network that pays more rather than
 * a coin toss it can never make.
 */
export const ADSTERRA_OFFER_PATH = '/go/offer2'

export const SPONSORED_OFFER_PATHS = [MONETAG_OFFER_PATH, ADSTERRA_OFFER_PATH] as const

/**
 * The one Ink address that serves no ads at all.
 *
 * `clean.inkharbor.dpdns.org` loads no network tag, no native card, no social
 * bar, no sponsored link, and no sponsor step before a game or app opens. Every
 * other Ink host is unchanged.
 */
export const AD_FREE_HOST = 'clean.inkharbor.dpdns.org'

/** True when `hostname` is the one ad-free Ink address. */
export function isAdFreeHost(hostname: string): boolean {
  return hostname.toLowerCase() === AD_FREE_HOST
}

/** True on the ad-free host in a browser, false everywhere else. */
export function adsOffHere(): boolean {
  return typeof window !== 'undefined' && isAdFreeHost(window.location.hostname)
}

/** Whichever network this click goes to. Random, no state, no request. */
export function sponsoredOfferPath(): string {
  return Math.random() < SPONSORED_OFFER_ADSTERRA_SHARE ? ADSTERRA_OFFER_PATH : MONETAG_OFFER_PATH
}

/**
 * Both click-throughs in the order a two-step gate spends them.
 *
 * The first press is the one everybody makes, so it goes to the network that
 * pays more. The second still goes to the other one, so it keeps getting traffic
 * and its numbers stay readable. The pair is chosen once per sheet so the links
 * do not change under a finger already moving towards them.
 */
export function sponsoredOfferPair(): [string, string] {
  return Math.random() < SPONSORED_OFFER_ADSTERRA_SHARE
    ? [ADSTERRA_OFFER_PATH, MONETAG_OFFER_PATH]
    : [MONETAG_OFFER_PATH, ADSTERRA_OFFER_PATH]
}
