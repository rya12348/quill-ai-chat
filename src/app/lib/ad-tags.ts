import { AD_NETWORK_TAGS, type AdNetworkTag } from '../../shared/ads'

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
 * - No tag is ever rewritten, renamed or proxied. That is cloaking, and both
 *   networks terminate publishers for it.
 */

const LOADED_KEY = 'ink.ad-tags'
const BLOCKED_KEY = 'ink.ad-tags-blocked'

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

function appendTag(tag: AdNetworkTag): void {
  const script = document.createElement('script')
  script.async = true
  script.src = tag.src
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
  if (alreadyLoaded()) return

  markLoaded()
  for (const tag of AD_NETWORK_TAGS) appendTag(tag)
}
