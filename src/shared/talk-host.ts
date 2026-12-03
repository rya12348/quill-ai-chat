/**
 * The address that opens only the stranger chat.
 *
 * The page is Ink's own copy under `/talk/`, served by the Worker's static
 * assets; nothing is proxied. The hostname deliberately does not name the site,
 * because a filter reads the address bar and the history entry (see AGENTS.md).
 */
export const TALK_HOST = 'talk.inkbrowser.dpdns.org'

/** True when the request is for the talk-only address. */
export function isTalkHost(hostname: string): boolean {
  return hostname === TALK_HOST
}
