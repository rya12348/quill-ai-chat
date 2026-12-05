import { useEffect, useState } from 'react'

import { contentOriginCandidates } from '../../shared/proxy-origin'

/** How long a frame host has to answer before it counts as blocked. */
const PROBE_TIMEOUT = 2500

/** Where the frame loaded last time, remembered for this tab. */
const CACHE_KEY = 'ink:frame-origin'

export type FrameOriginChoice = {
  /** The origin frames load from, or undefined to keep them on Ink's own origin. */
  origin: string | undefined
  /** False until a host has been chosen; do not open a frame before it. */
  ready: boolean
}

/**
 * Whether a frame host answers at all.
 *
 * A block by a network filter fails the request, and a block page fails the CORS
 * check, so only the host itself answering `ok` counts. The route is the one a
 * frame host exposes to another origin on purpose.
 */
async function reachable(origin: string): Promise<boolean> {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT)
  try {
    const response = await fetch(`${origin}/api/frame-host`, {
      mode: 'cors',
      cache: 'no-store',
      credentials: 'omit',
      signal: controller.signal,
    })
    return response.ok
  } catch {
    return false
  } finally {
    window.clearTimeout(timer)
  }
}

function cached(): FrameOriginChoice | null {
  try {
    const value = window.sessionStorage.getItem(CACHE_KEY)
    if (value === 'app') return { origin: undefined, ready: true }
    if (value) return { origin: value, ready: true }
  } catch {
    // A browser that refuses storage probes again.
  }
  return null
}

function remember(origin: string | undefined): void {
  try {
    window.sessionStorage.setItem(CACHE_KEY, origin ?? 'app')
  } catch {
    // Remembering is only an optimisation.
  }
}

let pending: Promise<string | undefined> | null = null

/** Probe the frame hosts once per page load, not once per component. */
function choose(): Promise<string | undefined> {
  if (!pending) {
    pending = (async () => {
      for (const candidate of contentOriginCandidates(window.location.origin)) {
        if (await reachable(candidate)) return candidate
      }
      return undefined
    })().then((origin) => {
      remember(origin)
      return origin
    })
  }
  return pending
}

/**
 * The origin the next frame should load from.
 *
 * A network filter blocks a host by name, so the host Ink frames games from can
 * be blocked while the app around it still loads. Everything is framed through
 * one host, so the first one a filter blocks would otherwise stop every game and
 * every site. Try each in turn and fall back to Ink's own origin, whose frames
 * are sandboxed to an opaque origin — the games work there, only a camera or
 * microphone site loses its permission prompt.
 */
export function useFrameOrigin(): FrameOriginChoice {
  const [choice, setChoice] = useState<FrameOriginChoice>(
    () => cached() ?? { origin: contentOriginCandidates(window.location.origin)[0], ready: false },
  )

  useEffect(() => {
    if (choice.ready) return
    let cancelled = false
    void choose().then((origin) => {
      if (!cancelled) setChoice({ origin, ready: true })
    })
    return () => {
      cancelled = true
    }
  }, [choice.ready])

  return choice
}
