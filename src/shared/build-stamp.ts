/**
 * Which commit a deployed worker is running.
 *
 * `BUILD_STAMP` is a placeholder string. `scripts/deploy-pages.mjs` — and
 * `scripts/stamp-worker.mjs` for the second host — replace it with
 * `{"commit":"…","builtAt":"…"}` while copying the built worker to the upload
 * directory, and `/api/version` parses it.
 *
 * It is one opaque JSON string rather than two string constants because a
 * bundler is free to constant-fold `'__X__'.startsWith('__')` and bake the
 * fallback in — which it did, and `/api/version` answered `builtAt: null` on a
 * correctly stamped build. A string that is only ever handed to `JSON.parse`
 * cannot be folded, and an unstamped local build fails the parse and says `dev`.
 */
export const BUILD_STAMP = '__INK_STAMP__'

/**
 * Short commit id for cache-busting rewritten asset URLs. The content behind a
 * `/p/` asset address is the Worker's own rewrite of the site's file, so it
 * changes whenever Ink's proxy code ships — the address has to change with it,
 * or a browser that cached an older rewrite keeps running stale proxy code
 * until its cache expires. Unstamped builds all share `dev`.
 */
export const ASSET_VERSION: string = (() => {
  try {
    const stamp = JSON.parse(BUILD_STAMP) as { commit?: string }
    const commit = typeof stamp.commit === 'string' ? stamp.commit : 'dev'
    return commit.split('-')[0].slice(0, 12) || 'dev'
  } catch {
    return 'dev'
  }
})()
