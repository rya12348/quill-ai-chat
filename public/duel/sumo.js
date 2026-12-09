/**
 * Sumo push — two wrestlers, one ring, and the ring keeps shrinking.
 *
 * Top-down. Push the other wrestler out of the circle. A dash is a shove you
 * can only use every couple of seconds, and the ring gets smaller the longer
 * the match runs, so a draw never lasts. First to three ring-outs wins.
 *
 * The host owns the physics. Men are stored in the host's order: index 0 is the
 * host, index 1 is the guest. The guest predicts its own wrestler from its own
 * input and eases after the host's copy, so a slow answer never feels like mud.
 */

import { clamp, lerp, ease, dist, tau, keys, moveAxis, beginFrame, roundRect } from './kit.js'

/* ------------------------------------------------------------------ */
/* the ring                                                            */
/* ------------------------------------------------------------------ */

const W = 1000
const H = 620
const CX = W / 2
const CY = H / 2 + 18
/** The clay at the first bell, and the smallest it ever gets. */
const START_R = 252
const MIN_R = 106
/** How fast the ring closes: about 1.7 units a second. */
const SHRINK = 1.7
/** A wrestler's radius, and the two marks they start on. */
const R = 28
const MARK = 120

const ACCEL = 1150
const MAX_V = 255
const FRICTION = 3.6
const DASH_V = 400
const DASH_CD = 2
/** How hard two bodies push each other apart when they touch. */
const SHOVE = 46
const HITS = 3
const FALL_MS = 1.2
/** How long a dash press stays on the wire, so a short tap is never lost. */
const LATCH_MS = 350

const GOLD = '#d8c07a'
const PAPER = '#f2efe3'
const CLAY = '#b56a45'
const CLAY_DEEP = '#9d5738'
const STRAW = '#d9c38a'
const INK = '#0a0f0d'

/* ------------------------------------------------------------------ */
/* the game                                                            */
/* ------------------------------------------------------------------ */

export function create({ ctx, view, you, seed }) {
  const me = you === 'host' ? 0 : 1
  const foe = 1 - me

  /** x, y and velocity in world units; ang is the direction the body faces. */
  const men = [
    { x: CX - MARK, y: CY, vx: 0, vy: 0, ang: 0, cd: 0, glow: 0, out: 0 },
    { x: CX + MARK, y: CY, vx: 0, vy: 0, ang: Math.PI, cd: 0, glow: 0, out: 0 },
  ]
  /** Where the host last said each wrestler was. The guest eases to this. */
  const aim = [
    { x: CX - MARK, y: CY },
    { x: CX + MARK, y: CY },
  ]

  let ring = START_R
  let ringT = 0
  let score = [0, 0]
  let state = 'play' // play | fall | over
  let stateT = 0
  let loser = -1
  let over = false
  let winnerHost = 'draw'
  let endLine = ''
  let latchUntil = 0
  /** Where the straw marks sit, so both screens draw the same ring. */
  let spin = ((seed || 1) % 628) / 100
  let floor = null
  let lastT = 0

  /* ---------------------------------------------------------------- */
  /* the world                                                         */
  /* ---------------------------------------------------------------- */

  function mark() {
    men[0].x = CX - MARK
    men[0].y = CY
    men[1].x = CX + MARK
    men[1].y = CY
    for (const m of men) {
      m.vx = 0
      m.vy = 0
      m.glow = 0
      m.out = 0
    }
    men[0].ang = 0
    men[1].ang = Math.PI
    aim[0].x = men[0].x
    aim[0].y = men[0].y
    aim[1].x = men[1].x
    aim[1].y = men[1].y
  }

  function reset(round) {
    ring = START_R
    ringT = 0
    score = [0, 0]
    state = 'play'
    stateT = 0
    loser = -1
    over = false
    winnerHost = 'draw'
    endLine = ''
    latchUntil = 0
    lastT = 0
    spin = (((seed || 1) + round * 37) % 628) / 100
    for (const m of men) m.cd = 0
    mark()
    floor = null
  }

  /** One wrestler: push from its input, then glide. */
  function drive(m, dx, dy, dt) {
    m.vx += dx * ACCEL * dt
    m.vy += dy * ACCEL * dt
    const sp = Math.hypot(m.vx, m.vy)
    if (sp > MAX_V) {
      m.vx = (m.vx / sp) * MAX_V
      m.vy = (m.vy / sp) * MAX_V
    }
    const damp = Math.exp(-FRICTION * dt)
    m.vx *= damp
    m.vy *= damp
    m.x += m.vx * dt
    m.y += m.vy * dt
    if (dx || dy) m.ang = Math.atan2(dy, dx)
    else if (sp > 20) m.ang = Math.atan2(m.vy, m.vx)
  }

  /** Read one seat's input: steer, and a dash if it is ready. */
  function read(m, input, dt) {
    m.cd = Math.max(0, m.cd - dt)
    m.glow = Math.max(0, m.glow - dt)
    const dx = clamp(Number(input?.x) || 0, -1, 1)
    const dy = clamp(Number(input?.y) || 0, -1, 1)
    drive(m, dx, dy, dt)
    if (input?.dash && m.cd <= 0) {
      let ux = dx
      let uy = dy
      if (!ux && !uy) {
        ux = Math.cos(m.ang)
        uy = Math.sin(m.ang)
      }
      const len = Math.hypot(ux, uy) || 1
      m.vx += (ux / len) * DASH_V
      m.vy += (uy / len) * DASH_V
      m.cd = DASH_CD
      m.glow = 0.45
    }
  }

  /** Two bodies meet: split them apart and hand the momentum across. */
  function bump(a, b) {
    const d = dist(a.x, a.y, b.x, b.y)
    const min = R * 2
    if (d >= min || d < 0.001) return
    const nx = (b.x - a.x) / d
    const ny = (b.y - a.y) / d
    const half = (min - d) / 2
    a.x -= nx * half
    a.y -= ny * half
    b.x += nx * half
    b.y += ny * half
    const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
    if (closing < 0) {
      const j = -closing * 0.92
      a.vx -= nx * j
      a.vy -= ny * j
      b.vx += nx * j
      b.vy += ny * j
    }
    // a standing wrestler still gets leaned on, so nobody can park in the middle
    a.vx -= nx * SHOVE
    a.vy -= ny * SHOVE
    b.vx += nx * SHOVE
    b.vy += ny * SHOVE
  }

  function beginFall(index) {
    state = 'fall'
    stateT = FALL_MS
    loser = index
  }

  /** A ring-out is scored once the body has slid clear. */
  function settle() {
    const won = 1 - loser
    score[won] += 1
    if (score[won] >= HITS) {
      state = 'over'
      over = true
      winnerHost = won === 0 ? 'you' : 'them'
      endLine = `${score[me]} – ${score[foe]}`
      return
    }
    state = 'play'
    loser = -1
    ringT += 1.1
    mark()
  }

  function closeRing(dt) {
    ringT += dt
    ring = Math.max(MIN_R, START_R - ringT * SHRINK)
  }

  function slideOut(m, dt) {
    m.x += m.vx * dt
    m.y += m.vy * dt
    const damp = Math.exp(-1.7 * dt)
    m.vx *= damp
    m.vy *= damp
    m.out = Math.min(1, m.out + dt * 1.6)
  }

  /** The host: the truth for both screens. */
  function simulate(dt, mine, theirs) {
    if (state === 'over') return
    if (state === 'fall') {
      slideOut(men[loser], dt)
      stateT -= dt
      if (stateT <= 0) settle()
      return
    }
    closeRing(dt)
    read(men[0], mine, dt)
    read(men[1], theirs, dt)
    bump(men[0], men[1])
    // if both are over the edge in the same step, the one further out has gone
    let worst = -1
    let beyond = 0
    for (let i = 0; i < 2; i += 1) {
      const m = men[i]
      const over = dist(m.x, m.y, CX, CY) + R * 0.6 - ring
      if (over > 0 && over > beyond) {
        beyond = over
        worst = i
      }
    }
    if (worst >= 0) beginFall(worst)
  }

  /** The guest: guess its own body from its own input, and follow the host. */
  function predict(dt, mine) {
    if (state === 'over') return
    if (state === 'fall') {
      stateT -= dt
      if (stateT <= 0) state = 'play'
      slideOut(men[loser], dt)
      return
    }
    closeRing(dt)
    read(men[me], mine, dt)
    // the other body is a wall at its last known place
    const other = men[foe]
    const d = dist(men[me].x, men[me].y, other.x, other.y)
    if (d < R * 2 && d > 0.001) {
      const nx = (other.x - men[me].x) / d
      const ny = (other.y - men[me].y) / d
      men[me].x -= nx * (R * 2 - d)
      men[me].y -= ny * (R * 2 - d)
      const closing = (-men[me].vx) * nx + (-men[me].vy) * ny
      if (closing > 0) {
        men[me].vx += nx * closing * 0.9
        men[me].vy += ny * closing * 0.9
      }
    }
    // pull my own body a little toward the host's copy, so a bad guess heals
    men[me].x = ease(men[me].x, aim[me].x, 2.2, dt)
    men[me].y = ease(men[me].y, aim[me].y, 2.2, dt)
  }

  function step(dt, mine, theirs) {
    if (!(dt > 0)) return
    const parts = Math.min(3, Math.max(1, Math.round(dt / (1 / 60))))
    const unit = dt / parts
    for (let i = 0; i < parts; i += 1) {
      if (me === 0) simulate(unit, mine, theirs)
      else predict(unit, mine)
    }
  }

  /* ---------------------------------------------------------------- */
  /* the wire                                                          */
  /* ---------------------------------------------------------------- */

  function input() {
    const axis = moveAxis()
    if (keys.take('Space')) latchUntil = Date.now() + LATCH_MS
    return { x: axis.x, y: axis.y, dash: Date.now() < latchUntil }
  }

  function snapshot() {
    return {
      men: [
        { x: Math.round(men[0].x), y: Math.round(men[0].y), vx: Math.round(men[0].vx), vy: Math.round(men[0].vy) },
        { x: Math.round(men[1].x), y: Math.round(men[1].y), vx: Math.round(men[1].vx), vy: Math.round(men[1].vy) },
      ],
      ring: Math.round(ring),
      score: [score[0], score[1]],
      state,
      over,
      winner: winnerHost,
      line: endLine,
    }
  }

  function apply(s) {
    if (!s || !Array.isArray(s.men)) return
    for (let i = 0; i < 2; i += 1) {
      const t = s.men[i]
      if (!t || typeof t.x !== 'number') continue
      aim[i].x = t.x
      aim[i].y = t.y
    }
    if (typeof s.ring === 'number' && s.ring > 0) ring = s.ring
    if (Array.isArray(s.score)) score = [Number(s.score[0]) || 0, Number(s.score[1]) || 0]
    if (s.state && s.state !== state) {
      state = s.state
      stateT = s.state === 'fall' ? FALL_MS : 0
      if (s.state === 'fall') {
        // the host knows which body is going out; take the one that is outside
        loser = dist(men[0].x, men[0].y, CX, CY) > dist(men[1].x, men[1].y, CX, CY) ? 0 : 1
        men[loser].out = 0
      }
    }
    over = Boolean(s.over)
    winnerHost = s.winner === 'you' || s.winner === 'them' ? s.winner : 'draw'
    if (typeof s.line === 'string') endLine = s.line
    // the far body follows what the host said, smoothly, unless it is a jump
    const far = men[foe]
    const gap = dist(far.x, far.y, aim[foe].x, aim[foe].y)
    if (gap > 240) {
      far.x = aim[foe].x
      far.y = aim[foe].y
    }
    if (state === 'play') men[me].out = 0
  }

  /* ---------------------------------------------------------------- */
  /* drawing                                                           */
  /* ---------------------------------------------------------------- */

  function label(str, x, y, size, color, align, weight) {
    ctx.font = `${weight || 800} ${size}px ui-sans-serif, system-ui, "Segoe UI", Roboto, Arial, sans-serif`
    ctx.fillStyle = color
    ctx.textAlign = align || 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(str, x, y)
  }

  function makeFloor() {
    const g = ctx.createLinearGradient(0, 0, 0, H)
    g.addColorStop(0, '#131d19')
    g.addColorStop(0.55, '#0d1512')
    g.addColorStop(1, '#080c0a')
    return g
  }

  function strawRing(radius) {
    // a straw bale is a ring of short marks, so the edge reads at any size.
    // One path, one stroke: forty lines a frame is a lot on a school laptop.
    const marks = 40
    const step = tau / marks
    ctx.beginPath()
    for (let i = 0; i < marks; i += 1) {
      const a = i * step + spin
      ctx.moveTo(CX + Math.cos(a) * (radius - 9), CY + Math.sin(a) * (radius - 9))
      ctx.lineTo(CX + Math.cos(a) * radius, CY + Math.sin(a) * radius)
    }
    ctx.strokeStyle = STRAW
    ctx.lineWidth = 7
    ctx.lineCap = 'round'
    ctx.stroke()
  }

  function body(m, mine, gone) {
    const sp = Math.hypot(m.vx, m.vy)
    const squash = 1 + Math.min(0.18, sp / 1800)
    ctx.save()
    ctx.translate(m.x, m.y)
    // the shadow stays on the clay and does not turn with the body
    ctx.globalAlpha = 0.34 * (1 - gone)
    ctx.fillStyle = '#000'
    ctx.beginPath()
    ctx.ellipse(3, 8, R * 1.02, R * 0.82, 0, 0, tau)
    ctx.fill()
    ctx.globalAlpha = 1 - gone
    ctx.rotate(m.ang)
    // a dash trail behind the body
    if (m.glow > 0) {
      ctx.globalAlpha = (1 - gone) * Math.min(1, m.glow * 2)
      ctx.strokeStyle = mine ? GOLD : PAPER
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(-R * 1.2, 0)
      ctx.lineTo(-R * (1.9 + m.glow), 0)
      ctx.stroke()
      ctx.globalAlpha = 1 - gone
    }
    // skin
    ctx.beginPath()
    ctx.ellipse(0, 0, R * squash, R / squash, 0, 0, tau)
    ctx.fillStyle = mine ? '#e5b98f' : '#d9b295'
    ctx.fill()
    ctx.lineWidth = 3
    ctx.strokeStyle = mine ? GOLD : PAPER
    ctx.stroke()
    // the mawashi: a dark belt across the middle
    ctx.fillStyle = mine ? '#2c2b3a' : '#33272b'
    roundRect(ctx, -R * 0.86, -R * 0.34, R * 1.72, R * 0.68, R * 0.2)
    ctx.fill()
    // the face line points the way the body pushes
    ctx.strokeStyle = 'rgba(20,22,20,.65)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(R * 0.34, 0)
    ctx.lineTo(R * 0.78, 0)
    ctx.stroke()
    ctx.restore()
  }

  function cooldownBar() {
    const m = men[me]
    const x = CX - 90
    const y = H - 26
    const w = 180
    const h = 8
    ctx.globalAlpha = 0.9
    ctx.fillStyle = 'rgba(0,0,0,.5)'
    roundRect(ctx, x, y, w, h, h / 2)
    ctx.fill()
    const part = 1 - m.cd / DASH_CD
    ctx.fillStyle = part >= 1 ? GOLD : 'rgba(216,192,122,.55)'
    roundRect(ctx, x, y, Math.max(2, w * clamp(part, 0, 1)), h, h / 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }

  function pips(x, y, count, color, align) {
    for (let i = 0; i < HITS; i += 1) {
      const px = align === 'right' ? x - i * 22 : x + i * 22
      ctx.beginPath()
      ctx.arc(px, y, 7, 0, tau)
      ctx.fillStyle = i < count ? color : 'rgba(255,255,255,.14)'
      ctx.fill()
    }
  }

  function draw(dt) {
    beginFrame(ctx, view, W, H)
    if (!floor) floor = makeFloor()
    ctx.fillStyle = floor
    ctx.fillRect(0, 0, W, H)

    // the hall's back wall line and its lamps
    ctx.fillStyle = 'rgba(255,255,255,.03)'
    ctx.fillRect(0, 0, W, 96)
    ctx.fillStyle = 'rgba(216,192,122,.16)'
    ctx.fillRect(0, 96, W, 2)

    // the clay, drawn at the live radius so the close is always visible
    ctx.beginPath()
    ctx.arc(CX, CY, ring, 0, tau)
    ctx.fillStyle = CLAY
    ctx.fill()
    ctx.beginPath()
    ctx.arc(CX, CY, ring - 34, 0, tau)
    ctx.fillStyle = CLAY_DEEP
    ctx.fill()
    strawRing(ring - 4)
    ctx.beginPath()
    ctx.arc(CX, CY, ring * 0.34, 0, tau)
    ctx.strokeStyle = 'rgba(255,255,255,.10)'
    ctx.lineWidth = 2
    ctx.stroke()

    // the closing edge: gold while there is room, red when it is tight
    const tight = 1 - clamp((ring - MIN_R) / (START_R - MIN_R), 0, 1)
    ctx.beginPath()
    ctx.arc(CX, CY, ring, 0, tau)
    ctx.strokeStyle = tight > 0.75 ? 'rgba(220,110,90,.85)' : 'rgba(216,192,122,.7)'
    ctx.lineWidth = 3
    ctx.stroke()

    // the guest eases the far body every frame, even between answers
    if (me === 1) {
      const far = men[foe]
      const k = Math.min(1, dt * 12)
      far.x = lerp(far.x, aim[foe].x, k)
      far.y = lerp(far.y, aim[foe].y, k)
    }

    // the bodies, the one going out last so it reads on top
    const order = loser === 0 ? [1, 0] : [0, 1]
    for (const i of order) body(men[i], i === me, men[i].out)

    // score and the room for it
    pips(44, 46, score[0], '#d8c07a', 'left')
    pips(W - 44, 46, score[1], PAPER, 'right')
    label(me === 0 ? 'YOU' : 'THEM', 44, 74, 12, 'rgba(242,239,227,.5)', 'left')
    label(me === 0 ? 'THEM' : 'YOU', W - 44, 74, 12, 'rgba(242,239,227,.5)', 'right')
    label('FIRST TO 3', CX, 46, 13, 'rgba(242,239,227,.45)')
    label(`${Math.max(0, Math.round(ring))}`, CX, 72, 12, 'rgba(216,192,122,.5)')

    cooldownBar()
    if (state === 'fall') {
      label('OUT', CX, CY - ring - 26, 26, 'rgba(220,110,90,.95)')
    }
    if (state === 'play' && ringT < 3) {
      ctx.globalAlpha = Math.max(0, 1 - ringT / 3)
      label('PUSH THEM OUT', CX, CY + ring + 34, 15, 'rgba(242,239,227,.7)')
      ctx.globalAlpha = 1
    }
    ctx.restore()
  }

  /* ---------------------------------------------------------------- */
  /* what the page reads                                               */
  /* ---------------------------------------------------------------- */

  function status() {
    const mine = score[me]
    const theirs = score[foe]
    const line = over ? `${mine} – ${theirs}` : state === 'fall' ? `Out! · ${mine} – ${theirs}` : `${mine} – ${theirs}`
    const winner = winnerHost === 'draw' ? 'draw' : me === 0 ? winnerHost : winnerHost === 'you' ? 'them' : 'you'
    return { over, winner, line: endLine && over ? `${line} · first to 3` : line }
  }

  mark()

  return {
    key: 'sumo',
    title: 'Sumo push',
    how: 'WASD or arrows to push · Space to dash · first to 3 ring-outs',
    reset,
    input,
    step,
    snapshot,
    apply,
    draw,
    status,
  }
}
