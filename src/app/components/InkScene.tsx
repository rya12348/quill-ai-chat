/**
 * Ink's scenery.
 *
 * A night sky over a ridgeline, warmed at the horizon, with the hills layered
 * back to front. Drawn once as one SVG at the top of the home page.
 *
 * It used to be still. Now it answers the pointer, cheaply: the stars and the
 * ridges lean a few pixels against the cursor, the constellation lights when it
 * is pointed at, and a click anywhere in the sky sends a meteor across it. All
 * of it is CSS transforms and two small state lists — no canvas, no layout on
 * move, and nothing runs until the pointer actually enters the sky.
 *
 * Everything is deterministic — a seeded generator, not Math.random — so the
 * sky is identical on every load. Only a click rolls a number, and that number
 * only decides how long the meteor's tail is. Motion is skipped entirely when
 * the system asks for reduced motion.
 */
import { useCallback, useEffect, useRef, useState } from 'react'

type Star = { x: number; y: number; r: number; delay: number; duration: number; bright: boolean }

/** Deterministic stars: same sky every reload, no hydration mismatch. */
function buildStars(count: number): Star[] {
  let seed = 0x9e3779b9
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 0x100000000
  }
  const stars: Star[] = []
  for (let index = 0; index < count; index += 1) {
    // Keep the sky clear of the very top strip so the header line stays quiet.
    const x = Math.round(next() * 1440)
    const y = Math.round(12 + next() * 215)
    const bright = next() > 0.86
    stars.push({
      x,
      y,
      r: bright ? 1.7 : Math.round((0.5 + next() * 0.9) * 10) / 10,
      delay: Math.round(next() * 70) / 10,
      duration: Math.round((4 + next() * 5) * 10) / 10,
      bright,
    })
  }
  return stars
}

const STARS = buildStars(112)

/** A few joined dots, the way a night sky gets read into shapes. */
const CONSTELLATION = [
  [196, 92],
  [258, 132],
  [330, 108],
  [384, 158],
  [300, 182],
]

type Meteor = { id: number; x: number; y: number; angle: number; length: number; sparkX: number; sparkY: number }

export function InkScene() {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const starsRef = useRef<SVGGElement | null>(null)
  const depthRef = useRef<SVGGElement | null>(null)
  const sequence = useRef(0)
  const [meteors, setMeteors] = useState<Meteor[]>([])

  // Parallax, damped: the ridges lean against the cursor and the stars lean with
  // it, easing towards the pointer instead of snapping to it.
  //
  // Two details keep this smooth rather than merely animated. The transforms are
  // written straight onto the two groups — not through a custom property on the
  // container, which would have re-resolved the style of all 112 stars on every
  // frame. And the loop eases and then stops on its own, so a still sky costs
  // nothing after the pointer settles.
  useEffect(() => {
    const root = rootRef.current
    const stars = starsRef.current
    const depth = depthRef.current
    if (!root || !stars || !depth) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    let box: DOMRect | null = null
    let targetX = 0
    let targetY = 0
    let x = 0
    let y = 0
    let frame = 0
    const measure = () => {
      box = root.getBoundingClientRect()
    }
    const tick = () => {
      frame = 0
      // Exponential ease: fast first, then a soft landing, never overshooting.
      x += (targetX - x) * 0.14
      y += (targetY - y) * 0.14
      const settled = Math.abs(targetX - x) < 0.0004 && Math.abs(targetY - y) < 0.0004
      if (settled) {
        x = targetX
        y = targetY
      }
      stars.style.transform = `translate3d(${(x * 16).toFixed(2)}px, ${(y * 10).toFixed(2)}px, 0)`
      depth.style.transform = `translate3d(${(x * -22).toFixed(2)}px, ${(y * -8).toFixed(2)}px, 0)`
      if (!settled) frame = requestAnimationFrame(tick)
    }
    const start = () => {
      if (!frame) frame = requestAnimationFrame(tick)
    }
    const move = (event: PointerEvent) => {
      if (!box) measure()
      targetX = (event.clientX - box!.left) / box!.width - 0.5
      targetY = (event.clientY - box!.top) / box!.height - 0.5
      start()
    }
    const rest = () => {
      targetX = 0
      targetY = 0
      start()
    }
    // The hero scrolls, so its rect is only good until the page moves. Drop the
    // cached box and read it again on the next pointer move, not every frame.
    const forget = () => {
      box = null
    }
    root.addEventListener('pointerenter', measure)
    root.addEventListener('pointermove', move)
    root.addEventListener('pointerleave', rest)
    window.addEventListener('scroll', forget, { passive: true })
    window.addEventListener('resize', forget)
    return () => {
      if (frame) cancelAnimationFrame(frame)
      root.removeEventListener('pointerenter', measure)
      root.removeEventListener('pointermove', move)
      root.removeEventListener('pointerleave', rest)
      window.removeEventListener('scroll', forget)
      window.removeEventListener('resize', forget)
    }
  }, [])

  // A click anywhere in the sky draws a meteor from that spot, and the spot
  // itself flashes and fades — the sky acknowledging the touch.
  const shoot = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const root = rootRef.current
    if (!root) return
    const box = root.getBoundingClientRect()
    if (!box.width || !box.height) return
    const x = ((event.clientX - box.left) / box.width) * 100
    const y = ((event.clientY - box.top) / box.height) * 100
    const id = (sequence.current += 1)
    const meteor: Meteor = {
      id,
      x,
      y,
      angle: -16 - Math.random() * 16,
      length: 130 + Math.random() * 140,
      sparkX: x,
      sparkY: y,
    }
    setMeteors((list) => [...list.slice(-3), meteor])
    window.setTimeout(() => setMeteors((list) => list.filter((entry) => entry.id !== id)), 1600)
  }, [])

  return (
    <div className="ink-scene" ref={rootRef} aria-hidden="true" onPointerDown={shoot}>
      <svg viewBox="0 0 1440 420" preserveAspectRatio="xMidYMax slice" focusable="false">
        <defs>
          <linearGradient id="ink-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#08090c" />
            <stop offset="42%" stopColor="#12100f" />
            <stop offset="70%" stopColor="#2b1d13" />
            <stop offset="100%" stopColor="#4a2d18" />
          </linearGradient>

          {/* The last of the light, sitting on the ridgeline. */}
          <radialGradient id="ink-ember" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#f2a36c" stopOpacity="0.6" />
            <stop offset="55%" stopColor="#c9703c" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#c9703c" stopOpacity="0" />
          </radialGradient>

          {/* Cool air above the warm horizon: the sky reads deeper with it. */}
          <radialGradient id="ink-night" cx="72%" cy="12%" r="72%">
            <stop offset="0%" stopColor="#16213a" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#16213a" stopOpacity="0" />
          </radialGradient>

          <radialGradient id="ink-moon-glow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#fff3d6" stopOpacity="0.28" />
            <stop offset="60%" stopColor="#f2c99a" stopOpacity="0.09" />
            <stop offset="100%" stopColor="#f2c99a" stopOpacity="0" />
          </radialGradient>

          <linearGradient id="ink-hill-back" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3a2818" />
            <stop offset="100%" stopColor="#241a12" />
          </linearGradient>
          <linearGradient id="ink-hill-mid" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1f1811" />
            <stop offset="100%" stopColor="#151109" />
          </linearGradient>
          <linearGradient id="ink-hill-front" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0e0c09" />
            <stop offset="100%" stopColor="#080706" />
          </linearGradient>

          {/* The air over the valley: it is what makes the far ridge read as far. */}
          <linearGradient id="ink-mist" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f2a36c" stopOpacity="0" />
            <stop offset="55%" stopColor="#f2a36c" stopOpacity="0.09" />
            <stop offset="100%" stopColor="#f2a36c" stopOpacity="0" />
          </linearGradient>

          <linearGradient id="ink-vignette" x1="0" y1="0" x2="0" y2="1">
            <stop offset="55%" stopColor="#000" stopOpacity="0" />
            <stop offset="100%" stopColor="#000" stopOpacity="0.42" />
          </linearGradient>
        </defs>

        <rect width="1440" height="420" fill="url(#ink-sky)" />
        <rect width="1440" height="420" fill="url(#ink-night)" />

        <ellipse cx="720" cy="352" rx="780" ry="150" fill="url(#ink-ember)" />
        <ellipse cx="1180" cy="352" rx="360" ry="90" fill="url(#ink-ember)" opacity="0.5" />

        {/* The moon: a crescent, so the sky has something to look at up top. */}
        <g className="ink-scene__moon">
          <circle cx="1216" cy="104" r="76" fill="url(#ink-moon-glow)" />
          <circle cx="1216" cy="104" r="26" fill="#f7edd9" fillOpacity="0.92" />
          <circle cx="1228" cy="96" r="24" fill="#0d0d12" fillOpacity="0.92" />
        </g>

        <g className="ink-scene__stars" ref={starsRef}>
          {STARS.map((star, index) => (
            <circle
              key={index}
              className="ink-scene__star"
              cx={star.x}
              cy={star.y}
              r={star.r}
              fill="#f5efe4"
              opacity={star.bright ? 0.85 : 0.55}
              style={{
                animationDelay: `${star.delay}s`,
                animationDuration: `${star.duration}s`,
              }}
            />
          ))}

          {/* Point at it and the shape answers. */}
          <g className="ink-scene__constellation">
            <polyline
              points={CONSTELLATION.map(([x, y]) => `${x},${y}`).join(' ')}
              fill="none"
              stroke="#f5efe4"
              strokeOpacity="0.12"
              strokeWidth="1"
            />
            {CONSTELLATION.map(([x, y], index) => (
              <circle key={index} cx={x} cy={y} r={2.4} fill="#fff6e6" fillOpacity="0.5" />
            ))}
          </g>
        </g>

        <rect y="236" width="1440" height="120" fill="url(#ink-mist)" />

        {/* Three ridges, each drifting a little slower than the one in front. */}
        <g className="ink-scene__depth" ref={depthRef}>
          <g className="ink-scene__hills">
            <path className="ink-scene__hill ink-scene__hill--back" d="M-40,300 C 60,262 140,236 212,254 C 292,274 330,192 402,192 C 472,192 520,252 598,246 C 668,240 722,204 792,210 C 862,216 906,264 982,252 C 1054,240 1106,202 1178,208 C 1248,214 1300,258 1372,244 C 1412,236 1452,220 1480,224 L1480,420 L-40,420 Z" fill="url(#ink-hill-back)" />
            <path className="ink-scene__hill ink-scene__hill--mid" d="M-40,346 C 70,318 150,298 232,314 C 318,332 362,272 434,276 C 506,280 558,324 636,314 C 708,304 760,268 830,276 C 900,284 948,328 1024,316 C 1094,304 1148,272 1218,280 C 1288,288 1332,328 1402,318 C 1446,312 1464,304 1480,300 L1480,420 L-40,420 Z" fill="url(#ink-hill-mid)" />
            <path className="ink-scene__hill ink-scene__hill--front" d="M-40,384 C 80,360 160,346 246,360 C 332,374 374,326 450,330 C 524,334 576,374 656,364 C 730,354 782,332 854,340 C 926,348 974,386 1050,374 C 1122,362 1176,336 1246,344 C 1316,352 1364,386 1434,376 L1480,374 L1480,420 L-40,420 Z" fill="url(#ink-hill-front)" />
            {/* Each ridge catches a little of the light that is going out. */}
            <path className="ink-scene__hill ink-scene__hill--back" d="M-40,300 C 60,262 140,236 212,254 C 292,274 330,192 402,192 C 472,192 520,252 598,246 C 668,240 722,204 792,210 C 862,216 906,264 982,252 C 1054,240 1106,202 1178,208 C 1248,214 1300,258 1372,244 C 1412,236 1452,220 1480,224" fill="none" stroke="#f2a36c" strokeOpacity="0.1" strokeWidth="1" />
            <path className="ink-scene__hill ink-scene__hill--mid" d="M-40,346 C 70,318 150,298 232,314 C 318,332 362,272 434,276 C 506,280 558,324 636,314 C 708,304 760,268 830,276 C 900,284 948,328 1024,316 C 1094,304 1148,272 1218,280 C 1288,288 1332,328 1402,318 C 1446,312 1464,304 1480,300" fill="none" stroke="#f2a36c" strokeOpacity="0.18" strokeWidth="1.1" />
            <path className="ink-scene__hill ink-scene__hill--front" d="M-40,384 C 80,360 160,346 246,360 C 332,374 374,326 450,330 C 524,334 576,374 656,364 C 730,354 782,332 854,340 C 926,348 974,386 1050,374 C 1122,362 1176,336 1246,344 C 1316,352 1364,386 1434,376 L1480,374" fill="none" stroke="#f2a36c" strokeOpacity="0.4" strokeWidth="1.4" />
          </g>
        </g>

        <rect width="1440" height="420" fill="url(#ink-vignette)" />
      </svg>

      {meteors.map((meteor) => (
        <span key={meteor.id} className="ink-scene__sky" style={{ left: `${meteor.x}%`, top: `${meteor.y}%` }}>
          <span className="ink-scene__spark" />
          <span
            className="ink-scene__meteor"
            style={
              {
                '--ink-angle': `${meteor.angle}deg`,
                '--ink-length': `${meteor.length}px`,
              } as React.CSSProperties
            }
          />
        </span>
      ))}
    </div>
  )
}
