/**
 * Shared bits for the two-player games.
 *
 * A game file exports one function, `create({ view, you, seed })`, and returns
 * an object with the fields below. The page never looks inside a game:
 *
 *   reset(round)        start a clean round. `you` is 'host' or 'guest'.
 *   input()             what this player is doing right now, as a tiny object.
 *   step(dt, their)     host only: advance the world by dt with the guest's
 *                       last input. The guest's own input arrives as `their`.
 *   snapshot()          host only: the whole world as a tiny JSON object.
 *   apply(state)        guest only: adopt the host's snapshot. Store the
 *                       targets, then ease toward them while drawing.
 *   draw(dt)            draw the world. The context is already scaled so that
 *                       one unit is one CSS pixel.
 *   status()            { over, winner, line } where winner is 'you', 'them'
 *                       or 'draw'. The page posts a finish once.
 *
 * Coordinates are the game's own, in CSS pixels of a fixed world box that the
 * game letterboxes into the canvas, so both players see the same layout.
 */

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
export const lerp = (a, b, t) => a + (b - a) * t
export const rand = (a, b) => a + Math.random() * (b - a)
export const tau = Math.PI * 2
/** Frame-rate independent easing: cur chases target, `rate` per second. */
export const ease = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt))
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by)
export const angleTo = (ax, ay, bx, by) => Math.atan2(by - ay, bx - ax)
/** The shortest way round from one angle to another, in radians. */
export function turnTo(from, to) {
  let d = (to - from) % tau
  if (d > Math.PI) d -= tau
  if (d < -Math.PI) d += tau
  return d
}

/* ------------------------------------------------------------------ */
/* keyboard and pointer                                                */
/* ------------------------------------------------------------------ */

export const keys = {
  held: new Set(),
  fresh: new Set(),
  /** True once per press of `code`, so a tap does not repeat every frame. */
  take(code) {
    if (!this.fresh.has(code)) return false
    this.fresh.delete(code)
    return true
  },
  endFrame() {
    this.fresh.clear()
  },
}

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (ev) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(ev.code)) ev.preventDefault()
    if (!keys.held.has(ev.code)) keys.fresh.add(ev.code)
    keys.held.add(ev.code)
  })
  window.addEventListener('keyup', (ev) => keys.held.delete(ev.code))
  window.addEventListener('blur', () => keys.held.clear())
}

export const pointer = { x: 0, y: 0, down: false, inside: false }

if (typeof window !== 'undefined') {
  // Pointer position in the canvas's own CSS pixels, which is the space the
  // games draw in after kit.beginFrame.
  const place = (ev) => {
    const canvas = document.getElementById('c')
    if (!canvas) return
    const box = canvas.getBoundingClientRect()
    pointer.x = ev.clientX - box.left
    pointer.y = ev.clientY - box.top
    pointer.inside = pointer.x >= 0 && pointer.y >= 0 && pointer.x <= box.width && pointer.y <= box.height
  }
  window.addEventListener('pointermove', place, { passive: true })
  window.addEventListener('pointerdown', (ev) => {
    place(ev)
    pointer.down = true
  })
  window.addEventListener('pointerup', () => (pointer.down = false))
  window.addEventListener('pointercancel', () => (pointer.down = false))
}

/** Movement as a unit vector: WASD or the arrow keys, whichever is pressed. */
export function moveAxis() {
  let x = 0
  let y = 0
  if (keys.held.has('KeyA') || keys.held.has('ArrowLeft')) x -= 1
  if (keys.held.has('KeyD') || keys.held.has('ArrowRight')) x += 1
  if (keys.held.has('KeyW') || keys.held.has('ArrowUp')) y -= 1
  if (keys.held.has('KeyS') || keys.held.has('ArrowDown')) y += 1
  const m = Math.hypot(x, y)
  return m > 1 ? { x: x / m, y: y / m } : { x, y }
}

/* ------------------------------------------------------------------ */
/* the canvas                                                          */
/* ------------------------------------------------------------------ */

/**
 * Size the canvas for this screen: one unit is one CSS pixel, at the screen's
 * own pixel density, capped so a 4K screen does not ask for 8 million pixels.
 */
export function fitCanvas(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = Math.max(1, canvas.clientWidth)
  const h = Math.max(1, canvas.clientHeight)
  const budget = 2.2e6
  const scale = Math.min(1, Math.sqrt(budget / (w * h * dpr * dpr)))
  const back = dpr * scale
  if (canvas.width !== Math.round(w * back) || canvas.height !== Math.round(h * back)) {
    canvas.width = Math.round(w * back)
    canvas.height = Math.round(h * back)
  }
  return { w, h, dpr: back }
}

/** Point the context at CSS pixels, and hand back a letterbox for a world box. */
export function beginFrame(ctx, view, worldW, worldH) {
  ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0)
  ctx.clearRect(0, 0, view.w, view.h)
  const s = Math.min(view.w / worldW, view.h / worldH)
  const ox = (view.w - worldW * s) / 2
  const oy = (view.h - worldH * s) / 2
  ctx.save()
  ctx.translate(ox, oy)
  ctx.scale(s, s)
  return { s, ox, oy, worldW, worldH }
}

/** Turn a screen point into the world point under it. */
export function screenToWorld(view, frame, x, y) {
  return { x: (x - frame.ox) / frame.s, y: (y - frame.oy) / frame.s }
}

/* ------------------------------------------------------------------ */
/* small drawing helpers                                               */
/* ------------------------------------------------------------------ */

export function roundRect(ctx, x, y, w, h, r) {
  const k = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + k, y)
  ctx.arcTo(x + w, y, x + w, y + h, k)
  ctx.arcTo(x + w, y + h, x, y + h, k)
  ctx.arcTo(x, y + h, x, y, k)
  ctx.arcTo(x, y, x + w, y, k)
  ctx.closePath()
}

export function text(ctx, str, x, y, opts = {}) {
  ctx.save()
  ctx.font = `${opts.weight || 700} ${opts.size || 14}px ui-sans-serif, system-ui, "Segoe UI", Roboto, Arial, sans-serif`
  ctx.fillStyle = opts.color || '#f2efe3'
  ctx.textAlign = opts.align || 'left'
  ctx.textBaseline = opts.baseline || 'alphabetic'
  if (opts.shadow !== false) {
    ctx.shadowColor = 'rgba(0,0,0,.55)'
    ctx.shadowBlur = 6
  }
  ctx.fillText(str, x, y)
  ctx.restore()
}

export function ring(ctx, x, y, r, color, width = 2) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, tau)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

/** A bar for a cooldown or a catch timer, drawn inside the world box. */
export function bar(ctx, x, y, w, h, part, color) {
  ctx.fillStyle = 'rgba(0,0,0,.45)'
  roundRect(ctx, x, y, w, h, h / 2)
  ctx.fill()
  ctx.fillStyle = color
  roundRect(ctx, x, y, Math.max(0, w * clamp(part, 0, 1)), h, h / 2)
  ctx.fill()
}
