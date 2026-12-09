/**
 * Simsbury High School, free roam.
 *
 * Walk the real campus: the parking lot, the six tennis courts, the track and
 * turf at Holden Field, the ball fields, the pond, and every floor of the
 * school. Footprints, paths and fields come from OpenStreetMap; the rooms
 * inside are laid out on a grid inside the real outline because no public
 * map shows them.
 */
import * as THREE from 'three'
import { buildWorld, DATA, inPoly } from './build.js'

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const $ = (id) => document.getElementById(id)

/* ------------------------------------------------------------------ */
/* renderer                                                            */
/* ------------------------------------------------------------------ */

let renderer
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' })
} catch (e) {
  $('fallback').classList.add('on')
  $('loading').classList.remove('on')
  throw e
}
renderer.setPixelRatio(1)
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.outputEncoding = THREE.sRGBEncoding
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.02

const scene = new THREE.Scene()
scene.background = new THREE.Color('#c9d6e2')
scene.fog = new THREE.Fog('#c9d6e2', 90, 620)

const camera = new THREE.PerspectiveCamera(69, window.innerWidth / window.innerHeight, 0.08, 1200)
camera.rotation.order = 'YXZ'

scene.add(new THREE.HemisphereLight('#dce9f7', '#6b6a58', 0.55))
const sun = new THREE.DirectionalLight('#fff3de', 0.55)
sun.position.set(-120, 180, -80)
scene.add(sun)
const ambient = new THREE.AmbientLight('#ffffff', 0.2)
scene.add(ambient)

const worldData = buildWorld(scene)
const { colliders, stairs, campus, campusBox, school } = worldData
const EYE = 1.64
const FLOOR_H = worldData.box.floor

/* ------------------------------------------------------------------ */
/* collision grid                                                      */
/* ------------------------------------------------------------------ */

const CELL = 12
const grid = new Map()
const keyOf = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`
for (const c of colliders) {
  const x1 = c.seg ? Math.min(c.seg[0], c.seg[2]) : c.x1
  const x2 = c.seg ? Math.max(c.seg[0], c.seg[2]) : c.x2
  const z1 = c.seg ? Math.min(c.seg[1], c.seg[3]) : c.z1
  const z2 = c.seg ? Math.max(c.seg[1], c.seg[3]) : c.z2
  for (let x = Math.floor(x1 / CELL) - 1; x <= Math.floor(x2 / CELL) + 1; x++) {
    for (let z = Math.floor(z1 / CELL) - 1; z <= Math.floor(z2 / CELL) + 1; z++) {
      const k = `${x},${z}`
      if (!grid.has(k)) grid.set(k, [])
      grid.get(k).push(c)
    }
  }
}

function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax
  const dz = bz - az
  const l2 = dx * dx + dz * dz
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)) : 0
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz))
}

function blocked(x, z, r, floor) {
  const gx = Math.floor(x / CELL)
  const gz = Math.floor(z / CELL)
  for (let i = gx - 1; i <= gx + 1; i++) {
    for (let j = gz - 1; j <= gz + 1; j++) {
      const list = grid.get(`${i},${j}`)
      if (!list) continue
      for (const c of list) {
        if (c.floor !== 0 && c.floor !== floor) continue
        if (c.seg) {
          if (segDist(x, z, c.seg[0], c.seg[1], c.seg[2], c.seg[3]) < r + (c.r || 0.3)) return true
        } else if (x + r > c.x1 && x - r < c.x2 && z + r > c.z1 && z - r < c.z2) return true
      }
    }
  }
  if (!inPoly(campus, x, z)) return true
  return false
}

function move(dx, dz, floor) {
  if (dx && !blocked(P.x + dx, P.z, 0.36, floor)) P.x += dx
  if (dz && !blocked(P.x, P.z + dz, 0.36, floor)) P.z += dz
}

/* ------------------------------------------------------------------ */
/* player                                                              */
/* ------------------------------------------------------------------ */

const P = {
  x: -54,
  z: -132,
  yaw: Math.PI / 2,
  pitch: 0,
  floor: 1,
  y: 0,
  moving: false,
  bob: 0,
  step: 0,
}

const KEYMAP = {
  KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd',
  ShiftLeft: 'shift', ShiftRight: 'shift', KeyM: 'm', KeyH: 'h',
}
const keys = new Set()
const touch = { active: false, x: 0, y: 0 }
let touchRole = null
let touchOnly = false
let dragging = false
let lastX = 0
let lastY = 0
let locked = false

/* ------------------------------------------------------------------ */
/* location label                                                      */
/* ------------------------------------------------------------------ */

const ZONES = []
for (const p of DATA.polys) {
  const names = {
    parking: 'PARKING LOT',
    tennis: 'TENNIS COURTS',
    track: 'HOLDEN FIELD TRACK',
    bleachers: 'BLEACHERS',
    american_football: 'HOLDEN FIELD',
    lacrosse: 'LACROSSE FIELD',
    field_hockey: 'FIELD HOCKEY',
    baseball: 'BASEBALL FIELD',
    softball: 'SOFTBALL FIELD',
    athletics: 'TRACK EVENTS',
    water: 'POND',
  }
  const label = names[p.sport] || names[p.k] || ''
  if (!label) continue
  // a track polygon is the ring's outside, so it must be checked after the
  // fields that sit inside it
  if (p.k === 'track') continue
  ZONES.push({ label, pts: p.pts })
}

function locationName(x, z, floor) {
  if (inPoly(school, x, z) && !DATA.building.holes.some((h) => inPoly(h, x, z))) {
    return floor === 2 ? 'SECOND FLOOR' : 'MAIN HALL'
  }
  for (const zone of ZONES) if (inPoly(zone.pts, x, z)) return zone.label
  if (DATA.polys.some((p) => p.k === 'track' && inPoly(p.pts, x, z))) return 'HOLDEN FIELD TRACK'
  if (inPoly(DATA.campus, x, z)) return 'SCHOOL GROUNDS'
  return 'OFF CAMPUS'
}

/* ------------------------------------------------------------------ */
/* minimap                                                             */
/* ------------------------------------------------------------------ */

const mapEl = $('mm')
const map = { w: 250, h: 220, s: 0.42, base: null }
const MAP_X = campusBox.x1 - 10
const MAP_Z = campusBox.z1 - 10
const mx = (x) => (x - MAP_X) * map.s
const mz = (z) => (z - MAP_Z) * map.s

function buildMap() {
  const c = document.createElement('canvas')
  c.width = map.w
  c.height = map.h
  const g = c.getContext('2d')
  g.fillStyle = '#3f5a35'
  g.fillRect(0, 0, map.w, map.h)
  const path = (pts, fill) => {
    g.beginPath()
    pts.forEach(([x, z], i) => (i ? g.lineTo(mx(x), mz(z)) : g.moveTo(mx(x), mz(z))))
    g.closePath()
    g.fillStyle = fill
    g.fill()
  }
  path(DATA.campus, '#486b3b')
  path(DATA.building.outer, '#8d4b3a')
  for (const p of DATA.polys) {
    if (p.k === 'parking') path(p.pts, '#3f4245')
    else if (p.k === 'tennis') path(p.pts, '#3d7ea6')
    else if (p.k === 'track') path(p.pts, '#a8503a')
    else if (p.k === 'water') path(p.pts, '#3b5f66')
    else if (p.k === 'bleachers') path(p.pts, '#9aa0a4')
    else if (['baseball', 'softball'].includes(p.sport)) path(p.pts, '#6f7d4a')
    else if (p.sport) path(p.pts, '#3d7a44')
  }
  g.strokeStyle = 'rgba(240,236,220,.18)'
  g.lineWidth = 0.8
  for (const line of DATA.lines) {
    if (line.k !== 'footway' && line.k !== 'path') continue
    g.beginPath()
    line.pts.forEach(([x, z], i) => (i ? g.lineTo(mx(x), mz(z)) : g.moveTo(mx(x), mz(z))))
    g.stroke()
  }
  // stairwells, so the two floors are findable
  g.fillStyle = '#d8c07a'
  for (const s of stairs) g.fillRect(mx(s.x) - 2, mz(s.z) - 2, 4, 4)
  g.strokeStyle = 'rgba(0,0,0,.3)'
  g.lineWidth = 1
  g.strokeRect(0.5, 0.5, map.w - 1, map.h - 1)
  map.base = c
}

function drawMap() {
  if (!map.base) return
  const g = mapEl.getContext('2d')
  g.clearRect(0, 0, mapEl.width, mapEl.height)
  g.drawImage(map.base, 0, 0)
  g.save()
  g.translate(mx(P.x), mz(P.z))
  g.rotate(Math.PI - P.yaw)
  g.fillStyle = '#ffffff'
  g.beginPath()
  g.moveTo(0, -6)
  g.lineTo(4, 4.5)
  g.lineTo(0, 2.4)
  g.lineTo(-4, 4.5)
  g.closePath()
  g.fill()
  g.restore()
  g.fillStyle = 'rgba(255,255,255,.8)'
  g.font = '7px Arial'
  g.textAlign = 'center'
  const b = worldData.bboxOf(DATA.building.outer)
  g.fillText('SHS', mx(b.cx), mz(b.cz) + 3)
  const f = DATA.polys.find((p) => p.sport === 'american_football')
  if (f) {
    const fb = worldData.bboxOf(f.pts)
    g.fillText('HOLDEN', mx(fb.cx), mz(fb.cz) + 3)
  }
}

/* ------------------------------------------------------------------ */
/* input                                                               */
/* ------------------------------------------------------------------ */

function grab() {
  if (touchOnly || !$('c').requestPointerLock) return
  try {
    const p = $('c').requestPointerLock()
    if (p && p.catch) p.catch(() => {})
  } catch (e) {}
}

window.addEventListener('keydown', (ev) => {
  const k = KEYMAP[ev.code]
  if (ev.code === 'Space') ev.preventDefault()
  if (!k) return
  keys.add(k)
  if (k === 'm') $('mapWrap').classList.toggle('off')
  if (k === 'h') document.body.classList.toggle('clean')
})
window.addEventListener('keyup', (ev) => {
  const k = KEYMAP[ev.code]
  if (k) keys.delete(k)
})
window.addEventListener('blur', () => {
  keys.clear()
  touch.active = false
})

$('c').addEventListener('click', (ev) => {
  if (ev.pointerType === 'touch') touchOnly = true
  grab()
})
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === $('c')
})
document.addEventListener('mousemove', (ev) => {
  if (!locked) return
  P.yaw -= ev.movementX * 0.0022
  P.pitch = clamp(P.pitch - ev.movementY * 0.0019, -1.1, 1.1)
})
$('c').addEventListener('pointerdown', (ev) => {
  if (locked) return
  if (ev.pointerType === 'touch') {
    touchOnly = true
    touchRole = ev.clientX < window.innerWidth / 2 ? 'move' : 'look'
    if (touchRole === 'move') {
      touch.active = true
      touch.x = 0
      touch.y = 0
      touch.ox = ev.clientX
      touch.oy = ev.clientY
    }
    dragging = true
    lastX = ev.clientX
    lastY = ev.clientY
    return
  }
  dragging = true
  lastX = ev.clientX
  lastY = ev.clientY
})
const release = () => {
  dragging = false
  touchRole = null
  touch.active = false
  touch.x = 0
  touch.y = 0
}
window.addEventListener('pointerup', release)
window.addEventListener('pointercancel', release)
window.addEventListener('pointermove', (ev) => {
  if (locked) return
  if (touchRole === 'move') {
    touch.x = clamp((ev.clientX - touch.ox) / 70, -1, 1)
    touch.y = clamp(-(ev.clientY - touch.oy) / 70, -1, 1)
    return
  }
  if (!dragging) return
  P.yaw -= (ev.clientX - lastX) * 0.0038
  P.pitch = clamp(P.pitch - (ev.clientY - lastY) * 0.003, -1.1, 1.1)
  lastX = ev.clientX
  lastY = ev.clientY
})

/* ------------------------------------------------------------------ */
/* stairs and floors                                                   */
/* ------------------------------------------------------------------ */

function stairAt(x, z) {
  for (const s of stairs) {
    if (x > s.x - s.w / 2 && x < s.x + s.w / 2 && z > s.z - s.d / 2 && z < s.z + s.d / 2) return s
  }
  return null
}

function groundY(x, z) {
  const s = stairAt(x, z)
  if (s) {
    const run = s.d - 2.4
    const t = clamp((z - (s.z - run / 2)) / run, 0, 1)
    return t * FLOOR_H
  }
  const inside = inPoly(school, x, z) && !DATA.building.holes.some((h) => inPoly(h, x, z))
  if (inside && P.floor === 2) return FLOOR_H
  return 0
}

/* ------------------------------------------------------------------ */
/* loop                                                                */
/* ------------------------------------------------------------------ */

const STEP = 1 / 60
let acc = 0
let last = performance.now()
let first = false
let running = false
let hudT = 0

function tick(dt) {
  const fwdIn = (keys.has('w') ? 1 : 0) - (keys.has('s') ? 1 : 0) + (touch.active ? touch.y : 0)
  const strIn = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0) + (touch.active ? touch.x : 0)
  let fwd = fwdIn
  let str = strIn
  const mag = Math.hypot(fwd, str)
  if (mag > 1) {
    fwd /= mag
    str /= mag
  }
  const run = keys.has('shift')
  const speed = run ? 7.2 : 3.3
  const sy = Math.sin(P.yaw)
  const cy = Math.cos(P.yaw)
  const dx = (sy * fwd - cy * str) * speed * dt
  const dz = (cy * fwd + sy * str) * speed * dt
  P.moving = Math.hypot(dx, dz) > 0.001
  if (P.moving) {
    move(dx, 0, P.floor)
    move(0, dz, P.floor)
    P.bob += dt * (run ? 10 : 6.5)
    P.step -= dt
    if (P.step <= 0) P.step = run ? 0.3 : 0.5
  }
  const inStair = stairAt(P.x, P.z)
  P.y = groundY(P.x, P.z)
  if (inStair) {
    P.floor = P.y > FLOOR_H / 2 ? 2 : 1
  } else {
    const inside = inPoly(school, P.x, P.z) && !DATA.building.holes.some((h) => inPoly(h, P.x, P.z))
    if (!inside) P.floor = 1
    else if (P.y < 0.1) P.floor = 1
  }
  if (!inPoly(campus, P.x, P.z)) {
    // keep the walk inside the property
    P.x = clamp(P.x, campusBox.x1 + 2, campusBox.x2 - 2)
    P.z = clamp(P.z, campusBox.z1 + 2, campusBox.z2 - 2)
  }
}

function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (running) {
    acc += dt
    let guard = 0
    while (acc >= STEP && guard++ < 5) {
      acc -= STEP
      tick(STEP)
    }
  } else {
    // slow turn over the campus on the title screen
    P.yaw += dt * 0.03
  }
  const inside = inPoly(school, P.x, P.z) && !DATA.building.holes.some((h) => inPoly(h, P.x, P.z))
  const bob = P.moving ? Math.sin(P.bob) * 0.028 : 0
  camera.position.set(P.x, P.y + EYE + bob, P.z)
  camera.rotation.set(P.pitch, P.yaw + Math.PI, 0)
  ambient.intensity = inside ? 0.52 : 0.2
  sun.intensity = inside ? 0.22 : 0.55
  scene.fog.near = inside ? 10 : 90
  scene.fog.far = inside ? 90 : 620
  scene.background.set(inside ? '#d9d7cd' : '#c9d6e2')
  scene.fog.color.set(inside ? '#d9d7cd' : '#c9d6e2')
  if (running) {
    hudT -= dt
    if (hudT <= 0) {
      hudT = 0.25
      const name = locationName(P.x, P.z, P.floor)
      if ($('where').textContent !== name) $('where').textContent = name
      $('floor').textContent = inside ? (P.floor === 2 ? 'FLOOR 2' : 'FLOOR 1') : ''
      drawMap()
    }
  }
  renderer.render(scene, camera)
  if (!first) {
    first = true
    $('loading').classList.remove('on')
    $('title').classList.add('on')
  }
}

/* ------------------------------------------------------------------ */
/* ui                                                                  */
/* ------------------------------------------------------------------ */

$('start').addEventListener('click', () => {
  running = true
  $('title').classList.remove('on')
  $('hud').classList.add('on')
  grab()
})

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
  mapEl.width = map.w
  mapEl.height = map.h
}
window.addEventListener('resize', onResize)

// start on the pavement, looking at the school across the lot
P.x = -52
P.z = -128
P.yaw = Math.PI / 2
buildMap()
onResize()
$('where').textContent = locationName(P.x, P.z, P.floor)

window.__shs = {
  start: () => $('start').click(),
  setPos: (x, z, floor = 1) => {
    P.x = x
    P.z = z
    P.floor = floor
    P.y = floor === 2 ? FLOOR_H : 0
  },
  look: (yaw, pitch = 0) => {
    P.yaw = yaw
    P.pitch = pitch
  },
  get pos() {
    return { x: +P.x.toFixed(1), z: +P.z.toFixed(1), y: +P.y.toFixed(2), floor: P.floor, yaw: +P.yaw.toFixed(3) }
  },
  get calls() {
    return renderer.info.render.calls
  },
  get tris() {
    return renderer.info.render.triangles
  },
  get where() {
    return locationName(P.x, P.z, P.floor)
  },
  tick: (n = 1) => {
    for (let i = 0; i < n; i++) tick(STEP)
  },
  key: (k) => keys.add(k),
  unkey: (k) => keys.delete(k),
  collide: (x, z, floor = 1) => blocked(x, z, 0.36, floor),
  data: { campus: campusBox, school: worldData.bboxOf(school), floors: FLOOR_H, stairs, entry: worldData.entry ? { x: worldData.entry.mx, z: worldData.entry.mz } : null },
}

requestAnimationFrame(frame)
