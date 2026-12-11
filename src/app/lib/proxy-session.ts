/**
 * The proxy address this browser already holds for a site.
 *
 * A new capability token per visit changed every asset address, so the browser
 * had to fetch every file again: 27 Worker requests on a first visit, 22 on the
 * next one. Keeping the address per browser and site for twelve hours lets the
 * second visit read those files from the browser's own cache, and keeps a site's
 * login between visits. The Worker still checks the token on every request, so
 * nothing is trusted that the server does not already hold.
 */
const KEY = 'ink:proxy-sessions'
// Seven days: the server keeps a proxy capability that long, and every extra
// hour of reuse is another visit whose files come from the device instead of
// the Worker. A dead token costs one `/alive` check and is replaced at once.
const TTL = 7 * 24 * 60 * 60 * 1_000
const MAX_ENTRIES = 12

type Entry = { path: string; at: number }

function read(): Record<string, Entry> {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return {}
    const out: Record<string, Entry> = {}
    for (const [url, value] of Object.entries(parsed as Record<string, unknown>)) {
      const entry = value as Entry | null
      if (!entry || typeof entry.path !== 'string' || typeof entry.at !== 'number') continue
      if (Date.now() - entry.at > TTL) continue
      out[url] = entry
    }
    return out
  } catch {
    return {}
  }
}

function write(entries: Record<string, Entry>): void {
  try {
    const all = Object.entries(entries)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, MAX_ENTRIES)
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(all)))
  } catch {
    /* a browser with storage off simply gets a fresh session each visit */
  }
}

/** The capability path saved for this site, if it is still young enough. */
export function rememberedProxyPath(url: string): string | undefined {
  return read()[url]?.path
}

export function rememberProxyPath(url: string, path: string): void {
  const entries = read()
  entries[url] = { path, at: Date.now() }
  write(entries)
}

export function forgetProxyPath(url: string): void {
  const entries = read()
  delete entries[url]
  write(entries)
}
