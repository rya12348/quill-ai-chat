import { ChevronRight } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'

import { cx } from '../lib/cx'

/**
 * A display slot on the shelf.
 *
 * Two things can fill it, in this order:
 *
 * 1. **A paid network**, once `VITE_AD_CLIENT` and a placement id exist. Set them
 *    and every slot serves a real ad.
 * 2. **A house creative** below, which is what renders until then. Not revenue —
 *    it is Ink advertising its own pages, which fills the space honestly instead
 *    of leaving a hole, and proves the slot works end to end.
 *
 * GameMonetize cannot fill this: they pay for games embedded inside their own
 * iframe, and they have no display-banner product for a host page. A display
 * network is a separate account (AdSense, Adsterra, A-ADS), so this component is
 * built to take any of them through one publisher id.
 */
const CLIENT = String((import.meta.env as Record<string, string | undefined>).VITE_AD_CLIENT ?? '').trim()

/** One id per placement, from the network's dashboard. */
export const PLACEMENTS = {
  shelfTop: '',
  shelfBottom: '',
} as const

/**
 * Adsterra display banners. The account is approved and both units are attached
 * to the domain, so these take priority over AdSense whenever a slot has a key.
 */
type AdsterraUnit = { key: string; width: number; height: number }

export const ADSTERRA: Partial<Record<'shelfTop' | 'shelfBottom', AdsterraUnit>> = {
  shelfTop: { key: 'c02ce8f0726cc57d1ec71584b96d1318', width: 728, height: 90 },
  shelfBottom: { key: '3c0c10012464ba94559e8fc67b58ca84', width: 300, height: 250 },
}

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

type HouseCreative = {
  eyebrow: string
  title: string
  body: string
  cta: string
  to: string
  tint: string
}

/**
 * Ink's own pages, advertised on Ink's own shelf. These are the two places a
 * visitor to the game shelf is most likely to want next.
 */
const HOUSE: Record<'library' | 'butter', HouseCreative> = {
  library: {
    eyebrow: 'Ink',
    title: 'Every chat, kept',
    body: 'Pick any conversation back up exactly where you left it.',
    cta: 'Open Library',
    to: '/library',
    tint: '#6366F1',
  },
  butter: {
    eyebrow: 'Butter',
    title: 'Watch it together',
    body: 'Start a party, open a video, and everyone stays on the same second.',
    cta: 'Start a party',
    to: '/butter',
    tint: '#F59E0B',
  },
}

/**
 * Adsterra's snippet calls `document.write`, which cannot run in a page that has
 * already parsed — so it renders in its own frame. That also holds the reserved
 * height, keeping the grid still when the ad lands.
 */
function adsterraDocument({ key, width, height }: AdsterraUnit): string {
  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    '<style>html,body{margin:0;padding:0;overflow:hidden;background:transparent}</style>',
    '</head><body>',
    `<script type="text/javascript">atOptions={'key':'${key}','format':'iframe','height':${height},'width':${width},'params':{}};</script>`,
    `<script type="text/javascript" src="https://bauval.org/22/${key}"></script>`,
    '</body></html>',
  ].join('')
}

function AdsterraAd({ unit }: { unit: AdsterraUnit }) {
  return (
    <div
      className="mt-5 flex justify-center overflow-hidden rounded-tile border border-line bg-surface"
      style={{ minHeight: unit.height }}
    >
      <iframe
        title="Advertisement"
        width={unit.width}
        height={unit.height}
        style={{ border: 0, display: 'block', maxWidth: '100%' }}
        srcDoc={adsterraDocument(unit)}
      />
    </div>
  )
}

/** A house creative, laid out for the height it is given. */
function HouseAd({ creative, height }: { creative: HouseCreative; height: number }) {
  const wide = height <= 120

  return (
    <aside
      className={cx(
        'relative mt-5 overflow-hidden rounded-tile border border-line bg-surface',
        wide ? 'flex items-center gap-4 px-4' : 'flex flex-col justify-center px-6 py-6',
      )}
      style={{ height }}
      aria-label={`Advertisement: ${creative.title}`}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.16]"
        style={{ background: `radial-gradient(120% 140% at 100% 0%, ${creative.tint} 0%, transparent 62%)` }}
      />

      <div className={cx('relative min-w-0', wide ? 'flex flex-1 items-center gap-3' : '')}>
        <span
          className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.16em]"
          style={{ color: creative.tint }}
        >
          {creative.eyebrow}
        </span>
        <div className="min-w-0">
          <p className="truncate text-[14.5px] font-semibold leading-tight text-fg">{creative.title}</p>
          <p className={cx('mt-0.5 truncate text-[12.5px] leading-snug text-muted', wide && 'hidden sm:block')}>
            {creative.body}
          </p>
        </div>
      </div>

      <Link
        to={creative.to}
        className={cx(
          'relative inline-flex shrink-0 items-center gap-1 rounded-control px-3.5 text-[12.5px] font-medium text-white transition-opacity hover:opacity-90',
          wide ? 'h-8' : 'mt-4 h-9 self-start',
        )}
        style={{ backgroundColor: creative.tint }}
      >
        {creative.cta}
        <ChevronRight className="size-3.5" />
      </Link>

      <span className="absolute right-2 top-1.5 text-[9px] font-medium uppercase tracking-[0.12em] text-faint">Ad</span>
    </aside>
  )
}

type AdSlotProps = {
  slot: string
  /** Which Adsterra placement this slot is, when it has one. */
  unit?: keyof typeof ADSTERRA
  /** Reserved height in pixels, so the grid never jumps when an ad lands. */
  height?: number
  /** Which house creative fills the slot before a network id exists. */
  house?: keyof typeof HOUSE
}

export function AdSlot({ slot, unit, height = 90, house = 'library' }: AdSlotProps) {
  const filled = useRef(false)
  const network = unit ? ADSTERRA[unit] : undefined

  useEffect(() => {
    if (network || !CLIENT || !slot || filled.current) return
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
  }, [network, slot])

  if (network) return <AdsterraAd unit={network} />

  if (!CLIENT || !slot) return <HouseAd creative={HOUSE[house]} height={height} />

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
