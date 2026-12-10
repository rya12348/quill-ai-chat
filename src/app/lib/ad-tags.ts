/**
 * Ad tags: none.
 *
 * This module used to load Monetag's and Adsterra's anti-adblock zones, and to
 * re-attach them on every route change so a tab that stayed open all period kept
 * earning. They are gone: a tag that arrives from Ink's own host to get past a
 * blocker is a view the network would not have counted, and the account risk is
 * not worth it.
 *
 * The exports stay so pages that ask for a new card keep compiling. They do
 * nothing.
 */

/** No tag loads, so nothing is ever refused. */
export function blockedAdTags(): string[] {
  return []
}

/** No-op: no tag to install. */
export function installAdTags(): void {}

/** No-op: no per-page-view tag to refresh. */
export function refreshAdTags(): void {}

/** No-op: no tag is attached on a game start. */
export function refreshAdTagsForGameStart(): void {}

/** No-op: no tag is attached on a section handover. */
export function refreshAdTagsForSection(): void {}
