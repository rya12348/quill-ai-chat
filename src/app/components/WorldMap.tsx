import { Locate, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'

import type { GeoPoint } from '../../shared/geo-web'
import { WORLD_PATHS } from '../../shared/world-map'
import { cx } from '../lib/cx'

const MAP_W = 360
const MAP_H = 180
const MAX_ZOOM = 14

type View = {
  /** Zoom over the size that fits the world in the panel. */
  k: number
  /** Where the map's centre sits, in panel pixels. */
  cx: number
  cy: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** A point on the panel, turned into a place on Earth. */
function pointAt(x: number, y: number, base: number, view: View): GeoPoint {
  const s = base * view.k
  const left = view.cx - (MAP_W * s) / 2
  const top = view.cy - (MAP_H * s) / 2
  const lng = ((x - left) / s) - 180
  const lat = 90 - (y - top) / s
  return {
    lat: clamp(lat, -85, 85),
    lng: ((((lng + 180) % 360) + 360) % 360) - 180,
  }
}

/**
 * A world map you can move, the way GeoGuessr's is.
 *
 * The outlines are Natural Earth 110m, drawn from `world-map.ts`, so a round
 * costs no tile request. Drag to pan, wheel or pinch to zoom, click to drop a
 * pin. After an answer the map draws both pins and a line, and moves the view
 * so the pair fits.
 */
export function WorldMap({
  guess,
  answer,
  onPick,
  className,
}: {
  guess: GeoPoint | null
  answer?: GeoPoint | null
  onPick?: (point: GeoPoint) => void
  className?: string
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [view, setView] = useState<View>({ k: 1, cx: 0, cy: 0 })
  const [dragging, setDragging] = useState(false)
  const geom = useRef({ base: 1, s: 1, left: 0, top: 0, w: 0, h: 0 })
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ x: number; y: number; cx: number; cy: number; moved: number } | null>(null)
  const pinch = useRef<{ distance: number; k: number; x: number; y: number } | null>(null)

  const base = size.w > 0 && size.h > 0 ? Math.min(size.w / MAP_W, size.h / MAP_H) : 1
  const s = base * view.k
  const mw = MAP_W * s
  const mh = MAP_H * s
  const cx0 = view.cx || size.w / 2
  const cy0 = view.cy || size.h / 2
  const cx1 = mw <= size.w ? size.w / 2 : clamp(cx0, size.w - mw / 2, mw / 2)
  const cy1 = mh <= size.h ? size.h / 2 : clamp(cy0, size.h - mh / 2, mh / 2)
  const left = cx1 - mw / 2
  const top = cy1 - mh / 2

  useEffect(() => {
    geom.current = { base, s, left, top, w: size.w, h: size.h }
  }, [base, s, left, top, size])

  useEffect(() => {
    const node = wrapRef.current
    if (!node) return
    const update = () => setSize({ w: node.clientWidth, h: node.clientHeight })
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const zoomAt = useCallback((factor: number, px: number, py: number) => {
    setView((current) => {
      const g = geom.current
      const k = clamp(current.k * factor, 1, MAX_ZOOM)
      const s0 = g.base * current.k
      const s1 = g.base * k
      const left0 = current.cx - (MAP_W * s0) / 2
      const top0 = current.cy - (MAP_H * s0) / 2
      // The map point under the pointer must not move.
      const wx = (px - left0) / s0
      const wy = (py - top0) / s0
      return {
        k,
        cx: px - (wx - MAP_W / 2) * s1,
        cy: py - (wy - MAP_H / 2) * s1,
      }
    })
  }, [])

  // A wheel has to be listened for by hand: React's wheel handler is passive,
  // and a passive listener cannot stop the page from scrolling instead.
  useEffect(() => {
    const node = wrapRef.current
    if (!node) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      const rect = node.getBoundingClientRect()
      zoomAt(event.deltaY < 0 ? 1.25 : 0.8, event.clientX - rect.left, event.clientY - rect.top)
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  // The pair fits in view as soon as the answer exists, so nobody has to hunt
  // for a dot on the other side of the world.
  useEffect(() => {
    if (!answer || !size.w || !size.h) return
    const other = guess ?? answer
    const xs = [answer.lng + 180, other.lng + 180]
    const ys = [90 - answer.lat, 90 - other.lat]
    const spanX = Math.max(24, Math.abs(xs[0] - xs[1]))
    const spanY = Math.max(14, Math.abs(ys[0] - ys[1]))
    const k = clamp(Math.min(size.w / (spanX * base * 1.7), size.h / (spanY * base * 1.9)), 1, 6)
    const s1 = base * k
    const mx = (xs[0] + xs[1]) / 2
    const my = (ys[0] + ys[1]) / 2
    setView({
      k,
      cx: size.w / 2 + (MAP_W / 2 - mx) * s1,
      cy: size.h / 2 + (MAP_H / 2 - my) * s1,
    })
    // Deliberately only on a new answer: panning after that is the visitor's.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answer])

  const local = (event: { clientX: number; clientY: number }) => {
    const rect = wrapRef.current?.getBoundingClientRect()
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) }
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    wrapRef.current?.setPointerCapture(event.pointerId)
    const at = local(event)
    pointers.current.set(event.pointerId, at)
    if (pointers.current.size === 1) {
      gesture.current = { ...at, cx: cx1, cy: cy1, moved: 0 }
      setDragging(true)
    } else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      pinch.current = {
        distance: Math.hypot(a.x - b.x, a.y - b.y),
        k: view.k,
        x: (a.x + b.x) / 2,
        y: (a.y + b.y) / 2,
      }
      gesture.current = null
    }
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return
    const at = local(event)
    pointers.current.set(event.pointerId, at)

    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()]
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      const ratio = pinch.current.distance > 0 ? distance / pinch.current.distance : 1
      zoomAt((pinch.current.k * ratio) / view.k, (a.x + b.x) / 2, (a.y + b.y) / 2)
      return
    }

    const from = gesture.current
    if (!from) return
    const dx = at.x - from.x
    const dy = at.y - from.y
    from.moved = Math.max(from.moved, Math.hypot(dx, dy))
    setView((current) => ({ ...current, cx: from.cx + dx, cy: from.cy + dy }))
  }

  const settle = (event: ReactPointerEvent<HTMLDivElement>) => {
    const at = local(event)
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) pinch.current = null
    if (pointers.current.size > 0) return
    const from = gesture.current
    gesture.current = null
    setDragging(false)
    if (!from || from.moved > 6 || !onPick) return
    onPick(pointAt(at.x, at.y, geom.current.base, view))
  }

  const guessPx = guess ? { x: left + (guess.lng + 180) * s, y: top + (90 - guess.lat) * s } : null
  const answerPx = answer ? { x: left + (answer.lng + 180) * s, y: top + (90 - answer.lat) * s } : null

  return (
    <div
      ref={wrapRef}
      role="application"
      aria-label="World map. Drag to move, scroll to zoom, click to place a pin."
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={settle}
      onPointerCancel={settle}
      className={cx(
        'relative touch-none select-none overflow-hidden rounded-tile border border-line bg-[#171310]',
        dragging ? 'cursor-grabbing' : 'cursor-crosshair',
        className,
      )}
    >
      {size.w > 0 ? (
        <svg width={size.w} height={size.h} className="block">
          <g transform={`translate(${left} ${top}) scale(${s})`}>
            {WORLD_PATHS.map((d, index) => (
              <path
                key={index}
                d={d}
                fill="#2c2620"
                stroke="#4a4136"
                strokeWidth="0.7"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>

          {guessPx && answerPx ? (
            <line
              x1={guessPx.x}
              y1={guessPx.y}
              x2={answerPx.x}
              y2={answerPx.y}
              stroke="#f3c69d"
              strokeOpacity="0.8"
              strokeWidth="1.6"
              strokeDasharray="4 4"
            />
          ) : null}

          {guessPx ? (
            <g>
              <circle cx={guessPx.x} cy={guessPx.y} r="7" fill="#f2e9da" fillOpacity="0.28" />
              <circle cx={guessPx.x} cy={guessPx.y} r="3.6" fill="#f2e9da" stroke="#171310" strokeWidth="1.2" />
            </g>
          ) : null}

          {answerPx ? (
            <g>
              <circle cx={answerPx.x} cy={answerPx.y} r="9" fill="none" stroke="#e28b50" strokeWidth="1.6" />
              <circle cx={answerPx.x} cy={answerPx.y} r="3.8" fill="#e28b50" stroke="#171310" strokeWidth="1.2" />
            </g>
          ) : null}
        </svg>
      ) : null}

      <div className="absolute right-2 top-2 flex flex-col gap-1">
        <MapButton label="Zoom in" onClick={() => zoomAt(1.6, size.w / 2, size.h / 2)}>
          <Plus className="size-3.5" />
        </MapButton>
        <MapButton label="Zoom out" onClick={() => zoomAt(0.625, size.w / 2, size.h / 2)}>
          <Minus className="size-3.5" />
        </MapButton>
        <MapButton
          label="Show the whole world"
          onClick={() => setView({ k: 1, cx: size.w / 2, cy: size.h / 2 })}
        >
          <Locate className="size-3.5" />
        </MapButton>
      </div>
    </div>
  )
}

function MapButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      onPointerDown={(event) => event.stopPropagation()}
      className="grid size-7 place-items-center rounded-[7px] border border-white/10 bg-black/40 text-white/85 backdrop-blur-sm transition-colors hover:bg-black/60 hover:text-white"
    >
      {children}
    </button>
  )
}
