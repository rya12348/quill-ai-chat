import { AD_NETWORK_TAGS, adSrc, type AdNetworkTag } from '../../shared/ads'
import { installAdHostShim } from './ad-hosts'

/**
 * Loads the networks' anti-adblock tags, once per tab.
 *
 * Rules that keep this from doing damage:
 *
 * - Nothing runs inside a frame. Ink's proxied pages are separate documents
 *   served by the Worker, and the in-app browser renders a site in an iframe;
 *   an ad tag in either would fire inside somebody else's page.
 * - One load per tab, in `sessionStorage`. A school Chromebook with 2 GB of RAM
 *   reloading the shelf all period must not stack tags, and neither network
 *   should see the same tab twice.
 * - A tag that fails does not take the page with it: the element is plain
 *   `async`, its `onerror` only records that the blocker won, and the shelf's
 *   own card and the `/go/offer` click-through keep working.
 * - No tag is ever rewritten, renamed or proxied by a third party. That is
 *   cloaking, and both networks terminate publishers for it. The one address
 *   change is Ink serving the network's own file from its own host (`adSrc`).
 */

const LOADED_KEY = 'ink.ad-tags'
const BLOCKED_KEY = 'ink.ad-tags-blocked'
const LAST_KEY = 'ink.ad-tags-at'

/**
 * How long a per-page-view tag waits before it is asked for another card.
 *
 * A page view is a page view, but a finger bouncing between two routes is not
 * ten of them: the cooldown keeps the network from seeing a burst the account
 * has to explain, while still earning on a real visit to each page.
 */
const REFRESH_MS = 25_000

/**
 * The gap between two cards asked for by starting games.
 *
 * Shorter than a route change on purpose: a person opens three games in a
 * minute, and each one is a handover from the shelf to a game. Still long enough
 * that pressing Play twice on the same tile is one page view.
 */
const GAME_START_MS = 12_000

/**
 * The gap between two cards asked for by a section's own handover.
 *
 * `/math`, `/butter/party` and `/humanizer` carry no Adsterra unit at all, so a
 * card on one of them costs the other network nothing. What they were short of
 * was a page view: each stays mounted while the screen inside it changes — a
 * search opens a page in the pane, a round is dealt, a rewrite lands — and none
 * of that is a route change, so a visit there showed the one card it arrived
 * with. Longer than a route change on purpose: these screens change more often
 * than a page view happens, and the network must see a page view, not a burst.
 */
const SECTION_MS = 60_000

/**
 * True once this document has attached the tags, whatever storage allowed.
 *
 * `sessionStorage` is the cross-reload guard; this is the in-document one. A
 * browser that refuses storage would otherwise see every route change as the
 * first load and stack a second tag beside the one already running.
 */
let installed = false

function alreadyLoaded(): boolean {
  try {
    return sessionStorage.getItem(LOADED_KEY) === '1'
  } catch {
    // A browser that refuses storage gets one load per page view instead.
    return false
  }
}

function markLoaded(): void {
  try {
    sessionStorage.setItem(LOADED_KEY, '1')
  } catch {
    /* storage refused: the tab simply tries again on the next page view */
  }
}

function markLoadedAt(): void {
  try {
    sessionStorage.setItem(LAST_KEY, String(Date.now()))
  } catch {
    /* storage refused: the tab refreshes on every route change instead */
  }
}

function lastLoadAt(): number {
  try {
    return Number(sessionStorage.getItem(LAST_KEY) ?? 0)
  } catch {
    return 0
  }
}

function markBlocked(id: string): void {
  try {
    const previous = sessionStorage.getItem(BLOCKED_KEY)
    sessionStorage.setItem(BLOCKED_KEY, previous ? `${previous},${id}` : id)
  } catch {
    /* nothing to record into */
  }
  window.dispatchEvent(new CustomEvent('ink:ad-blocked', { detail: { id } }))
}

/** Which tags this tab saw refused, so a page can say so instead of guessing. */
export function blockedAdTags(): string[] {
  try {
    const value = sessionStorage.getItem(BLOCKED_KEY)
    return value ? value.split(',') : []
  } catch {
    return []
  }
}

/**
 * A new document has seen nothing yet.
 *
 * The refusal list is what lets the page say "your blocker refused this"; it was
 * written for the tab and never cleared, so a reload after someone switched the
 * blocker off was still being told it was blocked — by a record of the document
 * before it. Every load starts empty, and only this load's failures can fill it.
 */
function clearBlocked(): void {
  try {
    sessionStorage.removeItem(BLOCKED_KEY)
  } catch {
    /* storage refused: nothing was stored to clear */
  }
}

function appendTag(tag: AdNetworkTag): void {
  const script = document.createElement('script')
  script.async = true
  script.src = adSrc(tag.src)
  script.dataset.inkAdTag = tag.id
  if (tag.zone) script.dataset.zone = tag.zone
  if (tag.format) script.dataset.format = tag.format
  script.addEventListener('error', () => markBlocked(tag.id))
  document.head.appendChild(script)
}

export function installAdTags(): void {
  if (typeof window === 'undefined') return
  // The shelf and the games are never framed, but a preview or an embed must
  // not carry the network into somebody else's document.
  if (window.top !== window.self) return
  if (AD_NETWORK_TAGS.length === 0) return
  if (installed) return

  installed = true
  // Before the first tag: what it asks for next is built at run time, so the
  // elements it fills are where the address is caught (./ad-hosts.ts).
  installAdHostShim()
  // A page load is a page view: the tags are asked for again, and whatever the
  // last document recorded is dropped before this one can be judged by it. A
  // blocker switched off between loads therefore takes effect on the reload the
  // wall's own button performs.
  clearBlocked()
  markLoaded()
  markLoadedAt()
  for (const tag of AD_NETWORK_TAGS) appendTag(tag)
}

/** Takes this tag's element out, so re-attaching it cannot stack two runs. */
function removeTag(id: string): void {
  document.querySelector(`script[data-ink-ad-tag="${id}"]`)?.remove()
}

/**
 * Asks a per-page-view tag for another card when the route changes.
 *
 * Monetag's in-page push drops one card per script load, so a tab that stayed
 * on Ink all period showed one card and one impression: 102 impressions in a
 * month of traffic. Ink is a one-page app, so a route change is the page view a
 * normal site would have reloaded for, and this is where the tag is attached
 * again — under the same rules as the first load: never inside a frame, never
 * rewritten, never proxied, and never while the tab is hidden.
 */
function askForAnotherCard(minGapMs: number): void {
  if (typeof window === 'undefined') return
  if (window.top !== window.self) return
  if (document.visibilityState !== 'visible') return

  const repeatable = AD_NETWORK_TAGS.filter((tag) => tag.perPageView)
  if (repeatable.length === 0) return

  // A route change during the first load is not a second page view.
  if (!alreadyLoaded()) {
    installAdTags()
    return
  }
  if (Date.now() - lastLoadAt() < minGapMs) return

  for (const tag of repeatable) {
    removeTag(tag.id)
    appendTag(tag)
  }
  markLoadedAt()
}

export function refreshAdTags(): void {
  askForAnotherCard(REFRESH_MS)
}

/**
 * The page view a game start is.
 *
 * Ink serves each game document from this origin and the tags never run inside a
 * frame, so a session that was twenty minutes of Retro Bowl produced one
 * impression — on the shelf, before the game — and nothing after it. A start is
 * the one moment in the arcade where one screen has handed over to another, and
 * it is a page view by any network's definition: the shelf closed, the game
 * opened.
 *
 * Nothing here reaches into the game's document: the tag is attached to Ink's
 * own page, once, exactly as on a route change.
 */
export function refreshAdTagsForGameStart(): void {
  askForAnotherCard(GAME_START_MS)
}

/** The page view a section's handover is; see `SECTION_MS`. */
export function refreshAdTagsForSection(): void {
  askForAnotherCard(SECTION_MS)
}
