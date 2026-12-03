/**
 * The address that opens Ink straight on its games and apps shelf.
 *
 * It is the same deployment on another hostname with one difference: the
 * Browser / Unblocker and the AI Agent entry points are not offered there, so
 * the page is only the shelf. A host added here must also go into
 * `PUBLIC_ORIGINS` (src/worker/auth.ts) and `CONTENT_ORIGINS`
 * (src/shared/proxy-origin.ts), or it cannot sign in or frame its games.
 */
export const GAMES_HOST = 'games.inkbrowser.dpdns.org'

/** True when the page is being served on the games-only address. */
export function isGamesHost(hostname: string): boolean {
  return hostname === GAMES_HOST
}
