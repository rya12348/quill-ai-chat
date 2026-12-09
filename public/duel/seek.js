/**
 * Hide and seek on the Simsbury High campus.
 *
 * One player hides on the real campus, drawn from the OpenStreetMap footprints
 * the 3D game already uses; the other hunts with a torch. The light has to rest
 * on the hider for a moment before it counts, so a lucky sweep is not a catch.
 * The hider survives the round by staying out of the light for 45 seconds.
 *
 * The host is the truth: it runs the timer, the torch and the catch, and sends
 * a small snapshot. The guest moves its own piece at once, so its controls feel
 * right, and eases back to the host's copy when that drifts.
 *
 * Every piece in here is held from the point of view of the player at this
 * screen: `me` is you, `them` is the other player. The snapshot is the host's
 * view of the pair, so a guest reads the host's `them` as its own `me`.
 */
import { REAL } from '../shs/real.js'
import { clamp, ease, keys, moveAxis, text, bar, tau } from './kit.js'

const ROUND_SECONDS = 45
const CATCH_SECONDS = 1.2
const HIDER_SPEED = 9.4
const SEEKER_SPEED = 8.4
const DASH_SPEED = 2.4
const DASH_TIME = 0.38
const DASH_COOLDOWN = 2.2
const TORCH_RANGE = 55
const TORCH_HALF = (35 * Math.PI) / 180
const PLAYER_R = 1.15
const ZOOM = 5.2 // pixels per metre: about 150 m across a laptop screen
const EDGE = 16 // how far outside the campus a player may walk, in metres

const CAMPUS = REAL.campus
const OUTER = REAL.building.outer
const HOLES = REAL.building.holes

let box = null
function campusBox() {
  if (box) return box
  let x1 = Infinity
  let z1 = Infinity
  let x2 = -Infinity
  let z2 = -Infinity
  for (const [x, z] of CAMPUS) {
    x1 = Math.min(x1, x)
    x2 = Math.max(x2, x)
    z1 = Math.min(z1, z)
    z2 = Math.max(z2, z)
  }
  box = { x1: x1 - EDGE, z1: z1 - EDGE, x2: x2 + EDGE, z2: z2 + EDGE }
  box.w = box.x2 - box.x1
  box.d = box.z2 - box.z1
  return box
}

/** Even-odd point test, the same rule the 3D campus builds its floors with. */
function inPoly(pts, x, z) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0]
    const zi = pts[i][1]
    const xj = pts[j][0]
    const zj = pts[j][1]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

function inBuilding(x, z) {
  if (!inPoly(OUTER, x, z)) return false
  for (const hole of HOLES) if (inPoly(hole, x, z)) return false
  return true
}

/** The school walls stop the torch as well as the walk. */
function clearLine(ax, az, bx, bz) {
  const steps = 18
  for (let i = 1; i < steps; i++) {
    const t = i / steps
    if (inBuilding(ax + (bx - ax) * t, az + (bz - az) * t)) return false
  }
  return true
}

function walkable(x, z) {
  const b = campusBox()
  if (x < b.x1 || x > b.x2 || z < b.z1 || z > b.z2) return false
  return !inBuilding(x, z)
}

/* ------------------------------------------------------------------ */
/* the map, drawn once                                                 */
/* ------------------------------------------------------------------ */

const MAP_PX = 2.5 // one pixel of the map is 40 cm
let mapCanvas = null
let mapBox = null

function buildMap(owner) {
  const b = campusBox()
  mapBox = b
  const c = owner.createElement('canvas')
  c.width = Math.round(b.w * MAP_PX)
  c.height = Math.round(b.d * MAP_PX)
  const g = c.getContext('2d')
  g.scale(MAP_PX, MAP_PX)
  g.translate(-b.x1, -b.z1)
  g.fillStyle = '#16241c'
  g.fillRect(b.x1, b.z1, b.w, b.d)
  const shape = (pts, fill, stroke) => {
    g.beginPath()
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i]
      if (i) g.lineTo(x, z)
      else g.moveTo(x, z)
    }
    g.closePath()
    g.fillStyle = fill
    g.fill()
    if (stroke) {
      g.strokeStyle = stroke
      g.lineWidth = 0.35
      g.stroke()
    }
  }
  shape(CAMPUS, '#22392a', '#3e6349')
  const lawn = ['american_football', 'lacrosse', 'field_hockey', 'baseball', 'softball', 'athletics']
  for (const p of REAL.polys) {
    if (p.k === 'building') continue
    if (p.k === 'parking') shape(p.pts, '#2c3134', '#3d4548')
    else if (p.k === 'tennis') shape(p.pts, '#24657f', '#3d8fb0')
    else if (p.k === 'track') shape(p.pts, '#8f4030', '#b8543c')
    else if (p.k === 'water') shape(p.pts, '#1d3f4a', '#2f6273')
    else if (p.k === 'bleachers') shape(p.pts, '#4a5257', '#5f686d')
    else if (lawn.includes(p.sport)) shape(p.pts, '#2b4a31', '#3a6342')
  }
  // the paths across the property
  g.strokeStyle = 'rgba(200,205,196,.22)'
  g.lineWidth = 1.4
  for (const line of REAL.lines) {
    if (line.k !== 'footway' && line.k !== 'path' && line.k !== 'service') continue
    g.beginPath()
    for (let i = 0; i < line.pts.length; i++) {
      const [x, z] = line.pts[i]
      if (i) g.lineTo(x, z)
      else g.moveTo(x, z)
    }
    g.stroke()
  }
  // the school itself: brick, with its courtyard cut out
  g.beginPath()
  for (let i = 0; i < OUTER.length; i++) {
    const [x, z] = OUTER[i]
    if (i) g.lineTo(x, z)
    else g.moveTo(x, z)
  }
  g.closePath()
  for (const hole of HOLES) {
    g.moveTo(hole[0][0], hole[0][1])
    for (let i = 1; i < hole.length; i++) g.lineTo(hole[i][0], hole[i][1])
    g.closePath()
  }
  g.fillStyle = '#7d4234'
  g.fill('evenodd')
  g.strokeStyle = '#c98a6f'
  g.lineWidth = 0.7
  g.stroke()
  return c
}

/* ------------------------------------------------------------------ */
/* a small generator, so both sides stand in the same spot             */
/* ------------------------------------------------------------------ */

function seeded(seed) {
  let s = (seed | 0) || 12345
  return () => {
    s = (s * 1664525 + 1013904223) | 0
    return ((s >>> 0) % 100000) / 100000
  }
}

/* ------------------------------------------------------------------ */
/* the game                                                            */
/* ------------------------------------------------------------------ */

export function create({ canvas, ctx, view, you, seed }) {
  const host = you === 'host'

  // the seeker waits in the lot; the hider starts across the property
  const seekerSpot = { x: -95, z: -120 }
  const hiderSpot = { x: 90, z: 150 }

  const me = { x: seekerSpot.x, z: seekerSpot.z, ang: 0, cool: 0 }
  const them = { x: hiderSpot.x, z: hiderSpot.z, ang: 0, cool: 0 }
  // what is actually drawn: the guest eases this toward the host's copy
  const seenMe = { x: me.x, z: me.z }
  const seenThem = { x: them.x, z: them.z }

  let iAmHider = false
  let over = false
  let winner = '' // 'host', 'guest' or ''
  let left = ROUND_SECONDS
  let catchT = 0
  let lastMove = { x: 0, y: -1 }
  const cam = { x: me.x, z: me.z }
  let pointerAt = { x: -1, y: -1 }
  let ready = false

  if (canvas) {
    canvas.addEventListener('pointermove', (ev) => {
      const rect = canvas.getBoundingClientRect()
      pointerAt = { x: ev.clientX - rect.left, y: ev.clientY - rect.top }
    })
  }

  function spawn(round) {
    const r = seeded((seed || 7) * 31 + round * 977)
    const hostHides = round % 2 === 0
    iAmHider = host ? hostHides : !hostHides
    const hideX = hiderSpot.x + (r() - 0.5) * 14
    const hideZ = hiderSpot.z + (r() - 0.5) * 14
    const seekX = seekerSpot.x + (r() - 0.5) * 6
    const seekZ = seekerSpot.z + (r() - 0.5) * 6
    const myX = iAmHider ? hideX : seekX
    const myZ = iAmHider ? hideZ : seekZ
    const theirX = iAmHider ? seekX : hideX
    const theirZ = iAmHider ? seekZ : hideZ
    me.x = myX
    me.z = myZ
    them.x = theirX
    them.z = theirZ
    me.ang = Math.atan2(theirZ - myZ, theirX - myX)
    them.ang = me.ang + Math.PI
    me.cool = 0
    them.cool = 0
    seenMe.x = me.x
    seenMe.z = me.z
    seenThem.x = them.x
    seenThem.z = them.z
    cam.x = me.x
    cam.z = me.z
    left = ROUND_SECONDS
    catchT = 0
    over = false
    winner = ''
  }

  /** Move one piece, keeping it off the school walls. */
  function stepPiece(p, input, dt, isHider) {
    const ax = input?.x || 0
    const az = input?.y || 0
    if (isHider || ax || az) lastMove = { x: ax, y: az }
    p.cool = Math.max(0, p.cool - dt)
    let dash = 1
    if (input?.fire && p.cool <= 0) {
      p.cool = DASH_COOLDOWN
      dash = DASH_SPEED
    }
    const speed = (isHider ? HIDER_SPEED : SEEKER_SPEED) * dash
    if (!ax && !az) return
    const nx = p.x + ax * speed * dt
    const nz = p.z + az * speed * dt
    if (walkable(nx, p.z)) p.x = nx
    if (walkable(p.x, nz)) p.z = nz
    p.ang = Math.atan2(az, ax)
  }

  /** Is the hider inside the torch, with nothing in the way? */
  function lit() {
    const seeker = iAmHider ? them : me
    const hider = iAmHider ? me : them
    const d = Math.hypot(hider.x - seeker.x, hider.z - seeker.z)
    if (d > TORCH_RANGE || d < 0.001) return false
    let off = Math.atan2(hider.z - seeker.z, hider.x - seeker.x) - seeker.ang
    while (off > Math.PI) off -= tau
    while (off < -Math.PI) off += tau
    if (Math.abs(off) > TORCH_HALF) return false
    return clearLine(seeker.x, seeker.z, hider.x, hider.z)
  }

  const game = {
    key: 'seek',
    title: 'Hide and seek',
    how: 'WASD or arrows to run · Space to dash · the mouse aims the torch · the seeker wins by holding the light on the hider for a second',

    reset(round) {
      spawn(round || 1)
    },

    input() {
      const a = moveAxis()
      // the torch follows the mouse; with no mouse yet it points where you run
      let aimed = me.ang
      if (pointerAt.x >= 0) {
        const dx = pointerAt.x - view.w / 2
        const dy = pointerAt.y - view.h / 2
        if (Math.hypot(dx, dy) > 6) aimed = Math.atan2(dy, dx)
      } else if (a.x || a.y) {
        aimed = Math.atan2(a.y, a.x)
      } else {
        aimed = Math.atan2(lastMove.y, lastMove.x)
      }
      return { x: a.x, y: a.y, fire: keys.take('Space'), aim: +aimed.toFixed(3) }
    },

    step(dt, myInput, theirInput) {
      if (!ready || over) return
      if (!host) {
        // the guest runs only its own piece; the host owns the rules
        stepPiece(me, myInput, dt, iAmHider)
        if (!iAmHider) me.ang = myInput?.aim ?? me.ang
        return
      }
      stepPiece(me, myInput, dt, iAmHider)
      if (!iAmHider) me.ang = myInput?.aim ?? me.ang
      stepPiece(them, theirInput, dt, !iAmHider)
      if (iAmHider) them.ang = theirInput?.aim ?? them.ang
      left = Math.max(0, left - dt)
      if (lit()) {
        catchT = Math.min(CATCH_SECONDS, catchT + dt)
        if (catchT >= CATCH_SECONDS) {
          over = true
          winner = iAmHider ? 'guest' : 'host'
        }
      } else {
        catchT = Math.max(0, catchT - dt * 1.7)
      }
      if (left <= 0 && !over) {
        over = true
        winner = iAmHider ? 'host' : 'guest'
      }
    },

    /** The host's whole world, small enough to post eight times a second. */
    snapshot() {
      return {
        a: [+me.x.toFixed(2), +me.z.toFixed(2), +me.ang.toFixed(3)],
        b: [+them.x.toFixed(2), +them.z.toFixed(2), +them.ang.toFixed(3)],
        h: iAmHider ? 'host' : 'guest',
        t: +left.toFixed(2),
        c: +catchT.toFixed(2),
        o: over ? 1 : 0,
        w: winner,
        c1: +me.cool.toFixed(2),
        c2: +them.cool.toFixed(2),
      }
    },

    /** Guest only: adopt the host's copy, without fighting the prediction. */
    apply(state) {
      if (!state || !Array.isArray(state.a) || !Array.isArray(state.b)) return
      them.x = state.a[0]
      them.z = state.a[1]
      them.ang = state.a[2]
      them.cool = Number(state.c1) || 0
      me.cool = Number(state.c2) || 0
      // the host's copy of this player is a fifth of a second behind: only a
      // real disagreement (a wall, a dash) is worth correcting
      if (Math.hypot(state.b[0] - me.x, state.b[1] - me.z) > 6) {
        me.x = state.b[0]
        me.z = state.b[1]
      }
      iAmHider = state.h === 'guest'
      left = Number(state.t) || 0
      catchT = Number(state.c) || 0
      over = Boolean(state.o)
      winner = state.w || ''
    },

    draw(dt) {
      if (!ready) {
        mapCanvas = buildMap(canvas.ownerDocument)
        ready = true
      }
      cam.x = ease(cam.x, me.x, 9, dt)
      cam.z = ease(cam.z, me.z, 9, dt)
      seenMe.x = ease(seenMe.x, me.x, host ? 30 : 16, dt)
      seenMe.z = ease(seenMe.z, me.z, host ? 30 : 16, dt)
      seenThem.x = ease(seenThem.x, them.x, host ? 30 : 16, dt)
      seenThem.z = ease(seenThem.z, them.z, host ? 30 : 16, dt)

      const fw = view.w / ZOOM
      const fh = view.h / ZOOM
      const frame = beginFrame(fw, fh)
      ctx.save()
      ctx.translate(-cam.x + fw / 2, -cam.z + fh / 2)

      ctx.imageSmoothingEnabled = true
      ctx.drawImage(mapCanvas, mapBox.x1, mapBox.z1, mapBox.w, mapBox.d)

      const seeker = iAmHider ? seenThem : seenMe
      const hider = iAmHider ? seenMe : seenThem
      const torchAng = iAmHider ? them.ang : me.ang

      // the torch: a warm wedge in front of the seeker
      ctx.beginPath()
      ctx.moveTo(seeker.x, seeker.z)
      ctx.arc(seeker.x, seeker.z, TORCH_RANGE, torchAng - TORCH_HALF, torchAng + TORCH_HALF)
      ctx.closePath()
      const glow = ctx.createRadialGradient(seeker.x, seeker.z, 2, seeker.x, seeker.z, TORCH_RANGE)
      glow.addColorStop(0, 'rgba(255,240,196,.30)')
      glow.addColorStop(0.7, 'rgba(255,236,180,.14)')
      glow.addColorStop(1, 'rgba(255,236,180,0)')
      ctx.fillStyle = glow
      ctx.fill()

      // fog: clear close to you, dark past the torch
      const fog = ctx.createRadialGradient(cam.x, cam.z, 8, cam.x, cam.z, Math.max(fw, fh) * 0.62)
      fog.addColorStop(0, 'rgba(6,12,10,0)')
      fog.addColorStop(0.55, 'rgba(6,12,10,.34)')
      fog.addColorStop(1, 'rgba(4,9,7,.92)')
      ctx.fillStyle = fog
      ctx.fillRect(cam.x - fw, cam.z - fh, fw * 2, fh * 2)

      if (lit() || iAmHider) {
        ctx.beginPath()
        ctx.arc(hider.x, hider.z, PLAYER_R * 2.4, 0, tau)
        ctx.strokeStyle = 'rgba(216,192,122,.45)'
        ctx.lineWidth = 0.35
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(hider.x, hider.z, PLAYER_R * 1.5, 0, tau)
        ctx.fillStyle = '#d8c07a'
        ctx.fill()
        text(ctx, 'HIDER', hider.x, hider.z - 3.4, { size: 3.2, align: 'center', color: '#f0e2b4' })
        if (iAmHider) {
          const d = Math.round(Math.hypot(seeker.x - hider.x, seeker.z - hider.z))
          text(ctx, `${d} m away`, hider.x, hider.z + 4.6, { size: 2.8, align: 'center', color: '#cfd6d0' })
        }
      }

      ctx.beginPath()
      ctx.arc(seeker.x, seeker.z, PLAYER_R * 1.5, 0, tau)
      ctx.fillStyle = '#f2efe3'
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(seeker.x, seeker.z)
      ctx.lineTo(seeker.x + Math.cos(torchAng) * 4.4, seeker.z + Math.sin(torchAng) * 4.4)
      ctx.strokeStyle = '#f2efe3'
      ctx.lineWidth = 0.5
      ctx.stroke()
      if (iAmHider) text(ctx, 'SEEKER', seeker.x, seeker.z - 3.6, { size: 3.2, align: 'center', color: '#f2efe3' })

      ctx.restore()
      ctx.restore()
      drawHud()
    },

    status() {
      if (!over) {
        return { over: false, winner: '', line: iAmHider ? `Hide · ${Math.ceil(left)}s` : `Hunt · ${Math.ceil(left)}s` }
      }
      const iWon = winner === (host ? 'host' : 'guest')
      return {
        over: true,
        winner: iWon ? 'you' : 'them',
        line: iAmHider
          ? iWon
            ? 'You stayed in the dark.'
            : 'The torch found you.'
          : iWon
            ? 'You found them.'
            : 'They stayed in the dark.',
      }
    },
  }

  /** The world in metres at a fixed zoom, letterboxed into the canvas. */
  function beginFrame(fw, fh) {
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0)
    ctx.clearRect(0, 0, view.w, view.h)
    const s = Math.min(view.w / fw, view.h / fh)
    const ox = (view.w - fw * s) / 2
    const oy = (view.h - fh * s) / 2
    ctx.save()
    ctx.translate(ox, oy)
    ctx.scale(s, s)
    return { s, ox, oy }
  }

  /** The timer, the catch bar, the dash and the role. */
  function drawHud() {
    const w = view.w
    text(ctx, iAmHider ? 'YOU HIDE' : 'YOU HUNT', w / 2, 34, {
      size: 15,
      align: 'center',
      color: iAmHider ? '#d8c07a' : '#f2efe3',
    })
    const secs = Math.ceil(left)
    text(ctx, `0:${String(secs % 60).padStart(2, '0')}`, w / 2, 62, {
      size: 26,
      align: 'center',
      color: secs <= 10 ? '#ffb4a8' : '#f2efe3',
    })
    const part = clamp(catchT / CATCH_SECONDS, 0, 1)
    if (part > 0.001) bar(ctx, w / 2 - 70, 74, 140, 7, part, '#d8c07a')
    if (me.cool > 0.02) {
      const after = 1 - clamp(me.cool / DASH_COOLDOWN, 0, 1)
      bar(ctx, 16, view.h - 26, 96, 6, after, '#7f8d86')
      text(ctx, 'DASH', 16, view.h - 34, { size: 10, color: '#9faea6' })
    } else {
      text(ctx, 'SPACE · DASH READY', 16, view.h - 24, { size: 10, color: '#d8c07a' })
    }
    if (!iAmHider) text(ctx, 'HOLD THE LIGHT ON THEM', w - 16, view.h - 24, { size: 10, align: 'right', color: '#9faea6' })
  }

  return game
}
