import type { MouseEvent } from 'react'

/**
 * Opens a sponsored destination in a new tab without ever letting the click
 * replace Ink.
 *
 * `target="_blank"` on its own is not a guarantee. When the browser refuses the
 * tab — popup settings, a managed school profile, a Chromebook with a strict
 * policy — it falls back to navigating the current tab, which throws the player
 * out of the game and onto the offer. Opening the tab from the click handler
 * keeps the user gesture; if it is still refused, the callback simply returns
 * null and the page stays exactly where it was.
 *
 * Modified and non-primary clicks are left alone so "open in new tab" and
 * friends keep doing what the browser normally does with them.
 */
/**
 * The same tab, opened from a click that has no anchor to cancel.
 *
 * A gate button uses this: there is no `target="_blank"` and no link for the
 * page's own ad script to intercept, so nothing can send the current tab to the
 * offer instead of the game. A refused tab simply never opens.
 */
export function openSponsoredWindow(href: string): void {
  window.open(href, '_blank', 'noopener,noreferrer')
}

export function openSponsoredTab(event: MouseEvent<HTMLAnchorElement>, href: string): void {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return
  event.preventDefault()
  window.open(href, '_blank', 'noopener,noreferrer')
}
