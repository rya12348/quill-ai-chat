import { useEffect, useRef } from 'react'

/**
 * A display slot on the shelf.
 *
 * The in-game ads belong to the catalogue and only fire once someone opens a
 * game. This is the other half: space Ink sells itself, on the grid where most
 * visitors actually stop.
 *
 * Nothing renders until it is switched on. Set `VITE_AD_CLIENT` in `.env` to the
 * publisher id the network gives you (`ca-pub-…` for AdSense) and the placement
 * ids in `PLACEMENTS` below, and every slot on the shelf starts serving. Until
 * then the shelf shows no empty boxes — a half-filled ad frame is worse than
 * none.
 *
 * The worker's CSP already allows `https:` scripts, frames and images, so no
 * header change is needed for any of the big networks.
 */
const CLIENT = String((import.meta.env as Record<string, string | undefined>).VITE_AD_CLIENT ?? '').trim()

/**
 * One id per placement, from the network's dashboard. Empty means "not yet", and
 * that slot stays hidden without leaving a hole in the layout.
 */
export const PLACEMENTS = {
  shelfTop: '',
  shelfBottom: '',
} as const

declare global {
  interface Window {
    adsbygoogle?: unknown[]
  }
}

let clientPromise: Promise<void> | null = null

/** Loads the ad client once for the whole app, however many slots mount. */
function loadClient(): Promise<void> {
  if (!CLIENT) return Promise.resolve()
  if (clientPromise) return clientPromise

  clientPromise = new Promise<void>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-ink-ads]')
    if (existing) {
      if (existing.dataset.loaded === 'true') resolve()
      else existing.addEventListener('load', () => resolve(), { once: true })
      return
    }
    const script = document.createElement('script')
    script.async = true
    script.crossOrigin = 'anonymous'
    script.dataset.inkAds = 'true'
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(CLIENT)}`
    script.addEventListener('load', () => {
      script.dataset.loaded = 'true'
      resolve()
    }, { once: true })
    // A blocked script must not leave the slot reserved forever.
    script.addEventListener('error', () => resolve(), { once: true })
    document.head.appendChild(script)
  })

  return clientPromise
}

type AdSlotProps = {
  slot: string
  /** Reserved height in pixels, so the grid never jumps when an ad lands. */
  height?: number
}

export function AdSlot({ slot, height = 90 }: AdSlotProps) {
  const filled = useRef(false)

  useEffect(() => {
    if (!CLIENT || !slot || filled.current) return
    let cancelled = false
    void loadClient().then(() => {
      if (cancelled || filled.current) return
      filled.current = true
      try {
        window.adsbygoogle = window.adsbygoogle ?? []
        window.adsbygoogle.push({})
      } catch {
        // A blocked or throttled ad client is not an error worth surfacing.
      }
    })
    return () => {
      cancelled = true
    }
  }, [slot])

  if (!CLIENT || !slot) {
    // In development the box is visible so the placement can be judged; a built
    // site with no client configured shows nothing at all.
    if (!import.meta.env.DEV) return null
    return (
      <div
        className="mt-5 grid place-items-center rounded-tile border border-dashed border-line text-[11px] font-medium uppercase tracking-[0.14em] text-faint"
        style={{ height }}
        aria-hidden
      >
        Ad space · {height}px
      </div>
    )
  }

  return (
    <div className="mt-5 overflow-hidden" style={{ minHeight: height }}>
      <ins
        className="adsbygoogle"
        style={{ display: 'block', minHeight: height }}
        data-ad-client={CLIENT}
        data-ad-slot={slot}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  )
}
