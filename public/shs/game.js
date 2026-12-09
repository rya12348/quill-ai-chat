/**
 * Hall Monitor at Simsbury High School.
 *
 * You are the hall monitor. The whole campus is yours to walk: the parking
 * lot, the entrance, the main hall, the classrooms, the gym, the auditorium,
 * the cafeteria, the library, the tennis courts, Holden Field, the baseball
 * diamond and the pond. The fence has no gate: this is the edge of the game.
 *
 * The loop is small on purpose. Your presence gets students to class, E is
 * the look, SPACE is the whistle, and problems settle when you stand in them.
 * Six periods, four minutes and a bit. One campus.
 */
import * as THREE from 'three'
import { buildCampus } from './campus.js'

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const lerp = (a, b, t) => a + (b - a) * t
const rand = (a, b) => a + Math.random() * (b - a)
const d2 = (x1, z1, x2, z2) => Math.hypot(x2 - x1, z2 - z1)

/* ------------------------------------------------------------------ */
/* saves                                                               */
/* ------------------------------------------------------------------ */

const saveKey = 'shs.monitor.v1'
const store = {
  data: { best: 0, sound: true, motion: true, seen: {} },
  load() {
    try {
      const raw = localStorage.getItem(saveKey)
      if (raw) Object.assign(this.data, JSON.parse(raw))
    } catch (e) {}
  },
  save() {
    try {
      localStorage.setItem(saveKey, JSON.stringify(this.data))
    } catch (e) {}
  },
}
store.load()

/* ------------------------------------------------------------------ */
/* page                                                                */
/* ------------------------------------------------------------------ */

const $ = (id) => document.getElementById(id)
const el = {
  canvas: $('c'),
  hud: $('hud'),
  att: $('attVal'),
  timer: $('timer'),
  period: $('periodLbl'),
  bar: $('barFill'),
  cross: $('cross'),
  prompt: $('prompt'),
  toast: $('toast'),
  zone: $('zone'),
  title: $('title'),
  bell: $('bell'),
  end: $('end'),
  loading: $('loading'),
  fallback: $('fallback'),
  mm: $('mm'),
  btnSound: $('btnSound'),
  btnMotion: $('btnMotion'),
  btnPause: $('btnPause'),
  btnStart: $('btnStart'),
  btnAgain: $('btnAgain'),
}

function show(node, on) {
  if (!node) return
  node.classList.toggle('on', !!on)
}

/* ------------------------------------------------------------------ */
/* renderer                                                            */
/* ------------------------------------------------------------------ */

let renderer
try {
  renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: true, powerPreference: 'high-performance' })
} catch (err) {
  show(el.fallback, true)
  show(el.loading, false)
  throw err
}
renderer.setPixelRatio(1)
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.outputEncoding = THREE.sRGBEncoding
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.0

const scene = new THREE.Scene()
scene.background = new THREE.Color('#cfd9e2')
scene.fog = new THREE.Fog('#cfd9e2', 40, 210)

const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.08, 700)
camera.rotation.order = 'YXZ'

const hemi = new THREE.HemisphereLight('#dce9f7', '#6c6b58', 0.48)
hemi.position.set(0, 60, 0)
scene.add(hemi)
const sun = new THREE.DirectionalLight('#fff2da', 0.46)
sun.position.set(-40, 70, -30)
scene.add(sun)
const ambient = new THREE.AmbientLight('#ffffff', 0.16)
scene.add(ambient)

/* ------------------------------------------------------------------ */
/* campus                                                              */
/* ------------------------------------------------------------------ */

const campusData = buildCampus(scene)
const { outdoor, indoor, colliders, paths, campus } = campusData

// a few extra solid things the player can lean on
const extraColliders = [
  // the glass panels either side of the front doors, not the doorway itself
  { x1: -5.1, z1: -4.4, x2: -3.9, z2: 0, h: 4 },
  { x1: 3.9, z1: -4.4, x2: 5.1, z2: 0, h: 4 },
]
const solids = colliders.concat(extraColliders)

/* ------------------------------------------------------------------ */
/* sound                                                               */
/* ------------------------------------------------------------------ */

const sound = {
  ctx: null,
  master: null,
  hum: null,
  ready() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume()
      return
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext
      this.ctx = new AC()
      this.master = this.ctx.createGain()
      this.master.gain.value = store.data.sound ? 0.26 : 0
      this.master.connect(this.ctx.destination)
      // fluorescent hum, indoors
      const osc = this.ctx.createOscillator()
      const gain = this.ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = 118
      gain.gain.value = store.data.sound ? 0.008 : 0
      osc.connect(gain)
      gain.connect(this.master)
      osc.start()
      this.hum = { osc, gain }
    } catch (e) {}
  },
  tone(freq, dur = 0.12, type = 'sine', vol = 0.3) {
    if (!this.ctx || !store.data.sound) return
    const t = this.ctx.currentTime
    const o = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    o.type = type
    o.frequency.value = freq
    g.gain.setValueAtTime(vol, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g)
    g.connect(this.master)
    o.start(t)
    o.stop(t + dur + 0.02)
  },
  step(hard) {
    if (!this.ctx || !store.data.sound) return
    const t = this.ctx.currentTime
    const o = this.ctx.createOscillator()
    const g = this.ctx.createGain()
    o.type = 'triangle'
    o.frequency.setValueAtTime(hard ? 165 : 210, t)
    o.frequency.exponentialRampToValueAtTime(hard ? 70 : 110, t + 0.06)
    g.gain.setValueAtTime(hard ? 0.09 : 0.06, t)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1)
    o.connect(g)
    g.connect(this.master)
    o.start(t)
    o.stop(t + 0.14)
  },
  bell() {
    if (!this.ctx || !store.data.sound) return
    const t = this.ctx.currentTime
    for (let i = 0; i < 2; i++) {
      for (const f of [880, 1320, 1760]) {
        const o = this.ctx.createOscillator()
        const g = this.ctx.createGain()
        o.type = 'sine'
        o.frequency.value = f
        g.gain.setValueAtTime(0, t + i * 0.42)
        g.gain.linearRampToValueAtTime(0.14, t + i * 0.42 + 0.02)
        g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.42 + 1.1)
        o.connect(g)
        g.connect(this.master)
        o.start(t + i * 0.42)
        o.stop(t + i * 0.42 + 1.2)
      }
    }
  },
}

/* ------------------------------------------------------------------ */
/* player                                                              */
/* ------------------------------------------------------------------ */

const EYE = 1.64
const P = {
  x: 0,
  z: -14,
  px: 0,
  pz: -14,
  yaw: 0,
  pitch: 0.02,
  bob: 0,
  moving: false,
  stepTimer: 0,
}

const KEYS = new Set()
let pointerLocked = false
let dragging = false
let lastX = 0
let lastY = 0
let touchOnly = false
let touchRole = null
const touchMove = { active: false, x: 0, y: 0, ox: 0, oy: 0 }

function grabPointer() {
  if (touchOnly || pointerLocked || !el.canvas.requestPointerLock) return
  try {
    const p = el.canvas.requestPointerLock()
    if (p && p.catch) p.catch(() => {})
  } catch (e) {}
}

/* ------------------------------------------------------------------ */
/* the run                                                             */
/* ------------------------------------------------------------------ */

const PERIODS = 6
const PERIOD_LENGTH = 55

const game = {
  state: 'title', // title | playing | bell | paused | end
  period: 1,
  t: 0,
  periodTime: 0,
  score: 0,
  sent: 0,
  best: store.data.best,
  students: [],
  messes: [],
  carts: [],
  toastT: 0,
  zoneT: 0,
  zone: '',
  shake: 0,
  tabOut: false,
  rules: [],
  lastRule: '',
  lookCd: 0,
  whistleCd: 0,
  spawnT: 0,
  cartAt: 0,
  runnerT: 0,
  runner: null,
  mapOn: true,
  dirty: true,
}

const RULES = [
  { id: 'phones', name: 'PHONES AWAY', line: 'Phones stay in bags until the bell.' },
  { id: 'passes', name: 'PASS CHECK', line: 'Anyone in the hall needs a pass.' },
  { id: 'hats', name: 'HATS OFF', line: 'No hats inside the building.' },
  { id: 'quiet', name: 'QUIET HALLS', line: 'Voices down between classes.' },
  { id: 'litter', name: 'CLEAN FLOORS', line: 'Paper goes in the bin, not the hall.' },
  { id: 'running', name: 'NO RUNNING', line: 'Walking only, all corridors.' },
  { id: 'doors', name: 'DOORS CLOSED', line: 'Classroom doors stay shut.' },
  { id: 'outside', name: 'STAY INSIDE', line: 'Nobody is on the fields this period.' },
]

function toast(text, ms = 1800) {
  el.toast.textContent = text
  el.toast.classList.add('on')
  game.toastT = ms / 1000
}

function sayZone(name) {
  if (!name || name === game.zone) return
  game.zone = name
  el.zone.textContent = name
  el.zone.classList.add('on')
  game.zoneT = 2.2
}

/* ------------------------------------------------------------------ */
/* people                                                              */
/* ------------------------------------------------------------------ */

const SKIN = ['#f0c9a6', '#e0ac83', '#c98f66', '#9c6b46', '#6f4a30', '#f5d7b8']
const HAIR = ['#2b2118', '#4a3522', '#8a6236', '#c9a25b', '#1b1b1b', '#7a4a2a']
const SHIRT = ['#3f5f8a', '#8a3a3a', '#3f6d55', '#6b5a8a', '#9a7a3a', '#4a4a52', '#b06a6a', '#2f5a6b']
const PANTS = ['#33404f', '#2b2b30', '#4a4038', '#3f4a56']

const parts = {
  head: new THREE.SphereGeometry(0.13, 8, 6),
  hair: new THREE.BoxGeometry(0.27, 0.1, 0.27),
  body: new THREE.BoxGeometry(0.42, 0.58, 0.24),
  leg: new THREE.BoxGeometry(0.15, 0.74, 0.16),
  pack: new THREE.BoxGeometry(0.3, 0.36, 0.12),
  shadow: new THREE.CircleGeometry(0.42, 12),
  shadowMat: new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.16, depthWrite: false }),
}

function makePerson(x, z, opts = {}) {
  const g = new THREE.Group()
  const skin = new THREE.MeshLambertMaterial({ color: SKIN[Math.floor(Math.random() * SKIN.length)] })
  const hair = new THREE.MeshLambertMaterial({ color: HAIR[Math.floor(Math.random() * HAIR.length)] })
  const shirt = new THREE.MeshLambertMaterial({ color: opts.shirt || SHIRT[Math.floor(Math.random() * SHIRT.length)] })
  const pants = new THREE.MeshLambertMaterial({ color: PANTS[Math.floor(Math.random() * PANTS.length)] })

  const body = new THREE.Mesh(parts.body, shirt)
  body.position.y = 1.06
  const head = new THREE.Mesh(parts.head, skin)
  head.position.y = 1.49
  const hairM = new THREE.Mesh(parts.hair, hair)
  hairM.position.y = 1.57
  hairM.scale.set(1.04, 1, 1.04)
  const legL = new THREE.Mesh(parts.leg, pants)
  legL.position.set(-0.11, 0.37, 0)
  const legR = new THREE.Mesh(parts.leg, pants)
  legR.position.set(0.11, 0.37, 0)
  const armGeo = new THREE.BoxGeometry(0.12, 0.52, 0.14)
  const armL = new THREE.Mesh(armGeo, shirt)
  armL.position.set(-0.27, 1.06, 0)
  const armR = new THREE.Mesh(armGeo, shirt)
  armR.position.set(0.27, 1.06, 0)
  g.add(body, head, hairM, legL, legR, armL, armR)
  if (!opts.noPack) {
    const pack = new THREE.Mesh(parts.pack, new THREE.MeshLambertMaterial({ color: '#424a52' }))
    pack.position.set(0, 1.1, -0.2)
    g.add(pack)
  }
  const shadow = new THREE.Mesh(parts.shadow, parts.shadowMat)
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = 0.02
  g.add(shadow)

  g.position.set(x, 0, z)
  g.rotation.y = rand(0, Math.PI * 2)
  return { g, legL, legR }
}

const people = { indoor: [], outdoor: [] }

function randomHallPoint() {
  return { x: rand(-52, 52), z: rand(13.2, 15) }
}

function spawnStudent(where) {
  const inside = where === 'indoor'
  let x
  let z
  if (inside) {
    const p = randomHallPoint()
    x = p.x
    z = p.z
  } else {
    const spots = [
      [-20, -18], [18, -18], [-40, -22], [40, -24], [-60, 46], [64, 40],
      [90, 44], [110, 34], [128, 10], [100, 60], [130, 82], [60, 44], [-20, 40],
    ]
    const s = spots[Math.floor(Math.random() * spots.length)]
    x = s[0] + rand(-3, 3)
    z = s[1] + rand(-3, 3)
  }
  const { g, legL, legR } = makePerson(x, z, { shirt: inside ? undefined : '#8a3a3a' })
  ;(inside ? indoor : outdoor).add(g)
  const s = {
    x, z, px: x, pz: z, home: x, homeZ: z, inside,
    g, legL, legR,
    state: inside ? 'idle' : 'wander',
    timer: rand(0, 6),
    persuade: 0,
    tx: x, tz: z,
    speed: rand(1.1, 1.5),
    phase: rand(0, 10),
    tall: rand(0.92, 1.06),
  }
  g.scale.y = s.tall
  game.students.push(s)
  ;(inside ? people.indoor : people.outdoor).push(s)
  return s
}

/** Where a student goes when convinced: the nearest classroom door. */
function classTarget(s) {
  if (s.inside) {
    const doors = [-52, -44, -36, -20, -12, -4, 12, 20, 28, 44, 52]
    let best = doors[0]
    for (const d of doors) if (Math.abs(d - s.x) < Math.abs(best - s.x)) best = d
    return { x: best, z: s.z < 14 ? 12 : 16 }
  }
  // outside: walk to the nearest way in
  return { x: s.x > 0 ? 2 : -2, z: 33.2 }
}

function toClass(s) {
  const t = classTarget(s)
  s.state = 'toClass'
  s.tx = t.x
  s.tz = t.z
  s.speed = rand(2.1, 2.6)
  s.persuade = 0
  sound.tone(660, 0.1, 'sine', 0.18)
}

function deliver(s) {
  s.state = 'gone'
  s.g.visible = false
  game.score += s.inside ? 12 : 10
  game.sent += 1
  game.shake = 0.12
  sound.tone(520, 0.14, 'triangle', 0.22)
  if (s.g.parent) s.g.parent.remove(s.g)
  toast(s.inside ? 'To class.' : 'Off the field.', 1200)
  if (game.score > game.best) {
    game.best = game.score
    store.data.best = game.best
    store.save()
  }
}

/* ------------------------------------------------------------------ */
/* messes and carts                                                    */
/* ------------------------------------------------------------------ */

const trashMat = new THREE.MeshLambertMaterial({ color: '#ece7d8' })
const trashGeo = new THREE.IcosahedronGeometry(0.16, 0)
const binMat = new THREE.MeshLambertMaterial({ color: '#3b4a3f' })
const binGeo = new THREE.CylinderGeometry(0.34, 0.3, 0.9, 8)

function addMess(x, z, inside) {
  const m = new THREE.Mesh(trashGeo, trashMat)
  m.position.set(x, 0.18, z)
  m.rotation.set(rand(0, 3), rand(0, 3), 0)
  ;(inside ? indoor : outdoor).add(m)
  game.messes.push({ x, z, m, inside, calm: 0 })
}
for (const [x, z, i] of [[-24, 14.2, 1], [18, 15.4, 1], [-44, 13.4, 1], [40, 14.6, 1], [6, 13.6, 1], [-12, -18, 0], [22, 26, 0], [-70, 8, 0], [100, 22, 0], [128, 68, 0]]) addMess(x, z, !!i)
for (const [x, z, i] of [[30, 13.2, 1], [-36, 15.2, 1], [5, -20, 0], [112, 30, 0]]) {
  const b = new THREE.Mesh(binGeo, binMat)
  b.position.set(x + 0.7, 0.45, z)
  ;(i ? indoor : outdoor).add(b)
}

const cartGroup = new THREE.Group()
cartGroup.visible = false
indoor.add(cartGroup)
{
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 1.5), new THREE.MeshLambertMaterial({ color: '#8d949a' }))
  body.position.y = 0.75
  cartGroup.add(body)
  for (const dz of [-0.45, 0.45]) {
    for (const dx of [-0.38, 0.38]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.1, 8), new THREE.MeshLambertMaterial({ color: '#24262a' }))
      w.rotation.z = Math.PI / 2
      w.position.set(dx, 0.16, dz)
      cartGroup.add(w)
    }
  }
}

function spawnCart() {
  cartGroup.visible = true
  cartGroup.position.set(-56, 0, 14.05)
  game.carts.push({ x: -56, z: 14.05, vx: 1.5, blocked: 0 })
}

/* ------------------------------------------------------------------ */
/* navigation                                                          */
/* ------------------------------------------------------------------ */

function isBlocked(x, z, r = 0.34) {
  for (const c of solids) {
    if (x + r > c.x1 && x - r < c.x2 && z + r > c.z1 && z - r < c.z2) return true
  }
  const b = campus.bounds
  if (x < b.x1 + 1 || x > b.x2 - 1 || z < b.z1 + 1 || z > b.z2 - 1) return true
  return false
}

/** Move with wall sliding. */
function moveEntity(e, dx, dz, r = 0.34) {
  if (dx) {
    if (!isBlocked(e.x + dx, e.z, r)) e.x += dx
  }
  if (dz) {
    if (!isBlocked(e.x, e.z + dz, r)) e.z += dz
  }
}

function insideBuilding(x, z) {
  return x > -61.8 && x < 61.8 && z > 0.2 && z < 33.8
}

function zoneOf(x, z) {
  if (insideBuilding(x, z)) {
    if (x > -10.2 && x < 10.2 && z < 12.2) return 'MAIN LOBBY'
    if (z >= 11.4 && z <= 16.6) return 'MAIN HALL'
    if (z > 16 && Math.abs(x) < 2.4) return 'BACK HALL'
    if (x > 16 && z > 16) return 'GOLD GYM'
    if (x > 31 && z > 16) return 'GOLD GYM'
    if (z > 16 && x > -2) return x < 28 ? 'LIBRARY' : 'GOLD GYM'
    if (z > 16 && x < -32) return 'AUDITORIUM'
    if (z > 16 && x < -2) return 'CAFETERIA'
    if (z <= 12) return 'CLASSROOM WING'
    return 'MAIN HALL'
  }
  if (x < -66 && z > 0 && z < 44) return 'TENNIS COURTS'
  if (x > 78 && x < 180 && z > -20 && z < 74) return 'HOLDEN FIELD'
  if (x > 78 && z > 76) return 'BASEBALL FIELD'
  if (x < -66 && z < 2) return 'POND'
  if (z < -8) return 'FRONT PARKING'
  if (z > 36) return 'BACK LAWN'
  return 'MAIN ENTRANCE'
}

/* ------------------------------------------------------------------ */
/* HUD                                                                 */
/* ------------------------------------------------------------------ */

function fmtTime(t) {
  const s = Math.max(0, Math.ceil(t))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

function syncHud() {
  el.att.textContent = String(game.score)
  el.timer.textContent = fmtTime(periodTimeLeft())
  el.period.textContent = `PERIOD ${game.period} / ${PERIODS}`
  el.bar.style.width = `${(1 - periodTimeLeft() / PERIOD_LENGTH) * 100}%`
}

function periodTimeLeft() {
  return clamp(PERIOD_LENGTH - game.periodTime, 0, PERIOD_LENGTH)
}

/* ------------------------------------------------------------------ */
/* minimap                                                             */
/* ------------------------------------------------------------------ */

const map = { base: null, w: 210, h: 140, scale: 0.6 }
const MAP_X = -132
const MAP_Z = -54

function mapPoint(x, z) {
  return [(x - MAP_X) * map.scale, (z - MAP_Z) * map.scale]
}

function buildMapBase() {
  const c = document.createElement('canvas')
  c.width = map.w
  c.height = map.h
  const x = c.getContext('2d')
  x.fillStyle = '#4a6640'
  x.fillRect(0, 0, map.w, map.h)
  const rect = (x1, z1, x2, z2, fill) => {
    const [ax, az] = mapPoint(x1, z1)
    const [bx, bz] = mapPoint(x2, z2)
    x.fillStyle = fill
    x.fillRect(ax, az, bx - ax, bz - az)
  }
  rect(-81, -42, 69, -8, '#41464a') // parking
  rect(-132, -28, -81, -18, '#41464a') // drive
  rect(-116, 2, -68, 40, '#3f7fa8') // tennis
  rect(82, 80, 158, 152, '#6b7a48') // ball field
  rect(-112, 20, -92, 40, '#4a6640')
  // stadium: oval
  {
    const [cx, cz] = mapPoint(128, 26)
    x.fillStyle = '#b4553c'
    x.beginPath()
    x.ellipse(cx, cz, 54 * map.scale, 46 * map.scale, 0, 0, Math.PI * 2)
    x.fill()
    x.fillStyle = '#3f7a44'
    x.beginPath()
    x.ellipse(cx, cz, 34 * map.scale, 23 * map.scale, 0, 0, Math.PI * 2)
    x.fill()
  }
  // building
  rect(-62, 0, 62, 34, '#8d4b3a')
  // pond
  {
    const [px, pz] = mapPoint(-92, -16)
    x.fillStyle = '#3c5d63'
    x.beginPath()
    x.ellipse(px, pz, 18 * map.scale, 11 * map.scale, 0, 0, Math.PI * 2)
    x.fill()
  }
  // paths
  x.strokeStyle = 'rgba(230,226,210,.5)'
  x.lineWidth = 1.4
  for (const key of ['hall', 'lobby']) {
    x.beginPath()
    paths[key].forEach(([px, pz], i) => {
      const [ax, az] = mapPoint(px, pz)
      if (i === 0) x.moveTo(ax, az)
      else x.lineTo(ax, az)
    })
    x.stroke()
  }
  x.strokeStyle = 'rgba(0,0,0,.25)'
  x.lineWidth = 1
  x.strokeRect(0, 0, map.w, map.h)
  map.base = c
}

function drawMap() {
  if (!el.mm || !map.base) return
  const ctx = el.mm.getContext('2d')
  ctx.clearRect(0, 0, el.mm.width, el.mm.height)
  ctx.drawImage(map.base, 0, 0)
  // students of the current zone
  for (const s of game.students) {
    if (s.state === 'gone') continue
    if (s.inside !== insideBuilding(P.x, P.z)) continue
    const [sx, sz] = mapPoint(s.x, s.z)
    ctx.fillStyle = '#d8c07a'
    ctx.beginPath()
    ctx.arc(sx, sz, 1.8, 0, Math.PI * 2)
    ctx.fill()
  }
  // player
  const [px, pz] = mapPoint(P.x, P.z)
  ctx.save()
  ctx.translate(px, pz)
  ctx.rotate(Math.PI - P.yaw)
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.moveTo(0, -5.5)
  ctx.lineTo(3.6, 4)
  ctx.lineTo(0, 2.2)
  ctx.lineTo(-3.6, 4)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
  // labels
  ctx.fillStyle = 'rgba(255,255,255,.85)'
  ctx.font = '6px Arial'
  ctx.textAlign = 'center'
  const [bx, bz] = mapPoint(0, 16)
  ctx.fillText('SHS', bx, bz + 2)
  const [fx, fz] = mapPoint(128, 26)
  ctx.fillText('HOLDEN', fx, fz + 2)
  const [tx, tz] = mapPoint(-92, 21)
  ctx.fillText('TENNIS', tx, tz + 2)
}

/* ------------------------------------------------------------------ */
/* title / start / bell / end                                          */
/* ------------------------------------------------------------------ */

let camAngle = -2.4
let camHeight = 3.2

function startRun() {
  sound.ready()
  game.state = 'playing'
  game.period = 1
  game.periodTime = 0
  game.score = 0
  game.sent = 0
  game.students.forEach((s) => s.g.parent && s.g.parent.remove(s.g))
  game.students = []
  people.indoor.length = 0
  people.outdoor.length = 0
  game.messes.forEach((m) => m.m.parent && m.m.parent.remove(m.m))
  game.messes = []
  for (const [x, z, i] of [[-24, 14.2, 1], [18, 15.4, 1], [-44, 13.4, 1], [40, 14.6, 1], [6, 13.6, 1], [-12, -18, 0], [22, 26, 0], [-70, 8, 0], [100, 22, 0], [128, 68, 0]]) addMess(x, z, !!i)
  game.carts.length = 0
  cartGroup.visible = false
  game.cartAt = 0
  game.runner = null
  game.shake = 0
  P.x = 0
  P.z = -14
  P.px = P.x
  P.pz = P.z
  P.yaw = 0
  P.pitch = 0.02
  for (let i = 0; i < 6; i++) spawnStudent('indoor')
  for (let i = 0; i < 6; i++) spawnStudent('outdoor')
  show(el.title, false)
  show(el.end, false)
  show(el.bell, false)
  show(el.hud, true)
  el.cross.style.display = 'block'
  grabPointer()
  toast('The bell rings. Walk the hall.', 2600)
  sayZone(zoneOf(P.x, P.z))
  syncHud()
}

function endRun() {
  game.state = 'end'
  if (document.exitPointerLock) document.exitPointerLock()
  el.cross.style.display = 'none'
  el.prompt.classList.remove('on')
  const best = Math.max(game.best, game.score)
  game.best = best
  store.data.best = best
  store.save()
  const grade = game.score >= 420 ? 'S' : game.score >= 320 ? 'A' : game.score >= 220 ? 'B' : game.score >= 120 ? 'C' : 'D'
  const title = grade === 'S' ? 'A quiet building.' : grade === 'A' ? 'A good day on the job.' : grade === 'B' ? 'The hall held.' : grade === 'C' ? 'Some doors stayed open.' : 'The hall got away from you.'
  $('endGrade').textContent = grade
  $('endTitle').textContent = title
  $('endScore').textContent = `${game.score} points · ${game.sent} to class`
  $('endBest').textContent = `Best ${best}`
  show(el.end, true)
}

function bellCards() {
  const pool = RULES.filter((r) => r.id !== game.lastRule)
  const pick = [pool[Math.floor(Math.random() * pool.length)], pool[Math.floor(Math.random() * pool.length)]]
  const unique = pick[0] === pick[1] ? [pick[0], pool.find((r) => r !== pick[0])] : pick
  game.rules = unique
  if (document.exitPointerLock) document.exitPointerLock()
  $('bellPeriod').textContent = String(game.period + 1)
  const wrap = $('bellCards')
  wrap.innerHTML = ''
  unique.forEach((r, i) => {
    const b = document.createElement('button')
    b.className = 'card'
    b.innerHTML = `<span class="k">${i + 1}</span><strong>${r.name}</strong><em>${r.line}</em>`
    b.addEventListener('click', () => pickRule(i))
    wrap.appendChild(b)
  })
  show(el.bell, true)
  sound.bell()
}

function pickRule(i) {
  const r = game.rules[i]
  if (!r) return
  game.lastRule = r.id
  show(el.bell, false)
  game.state = 'playing'
  game.period = Math.min(PERIODS, game.period + 1)
  game.periodTime = 0
  // each rule does something the player can feel in the next minute
  if (r.id === 'outside') {
    for (const s of game.students) {
      if (!s.inside && s.state !== 'gone') toClass(s)
    }
  }
  if (r.id === 'litter') {
    toast('Every scrap counts double.', 1600)
  }
  grabPointer()
  toast(`${r.name} — in effect`, 1800)
  sound.tone(520, 0.1, 'triangle', 0.26)
}

/* ------------------------------------------------------------------ */
/* interaction                                                         */
/* ------------------------------------------------------------------ */

function coneHit(maxDist, cosLimit) {
  let best = null
  let bd = Infinity
  const fx = Math.sin(P.yaw)
  const fz = Math.cos(P.yaw)
  for (const s of game.students) {
    if (s.state === 'gone') continue
    if (insideBuilding(s.x, s.z) !== insideBuilding(P.x, P.z)) continue
    const dx = s.x - P.x
    const dz = s.z - P.z
    const d = Math.hypot(dx, dz)
    if (d > maxDist || d < 0.01) continue
    if ((dx * fx + dz * fz) / d < cosLimit) continue
    if (d < bd) {
      bd = d
      best = s
    }
  }
  return best
}

function doLook() {
  if (game.lookCd > 0) return
  const s = coneHit(14, 0.35)
  if (!s) {
    toast('Nobody in front of you.', 1000)
    return
  }
  game.lookCd = 4
  s.persuade = 0
  toClass(s)
  toast('The look. They move.', 1200)
  sound.tone(880, 0.09, 'square', 0.14)
}

function doWhistle() {
  if (game.whistleCd > 0) return
  game.whistleCd = game.lastRule === 'quiet' ? 4 : 8
  sound.tone(2100, 0.16, 'square', 0.16)
  setTimeout(() => sound.tone(2300, 0.12, 'square', 0.12), 90)
  let n = 0
  const fx = Math.sin(P.yaw)
  const fz = Math.cos(P.yaw)
  for (const s of game.students) {
    if (s.state === 'gone' || s.state === 'toClass') continue
    const dx = s.x - P.x
    const dz = s.z - P.z
    const d = Math.hypot(dx, dz)
    if (d > 24) continue
    if ((dx * fx + dz * fz) / (d || 1) < 0.1) continue
    s.persuade = Math.max(s.persuade, 0.35)
    n++
  }
  toast(n ? 'The whistle carries.' : 'The whistle fades.', 1200)
}

/* ------------------------------------------------------------------ */
/* simulation                                                          */
/* ------------------------------------------------------------------ */

const STEP = 1 / 30

function updateSim(dt) {
  // player
  const kbF = (KEYS.has('w') || KEYS.has('ArrowUp') ? 1 : 0) - (KEYS.has('s') || KEYS.has('ArrowDown') ? 1 : 0)
  const kbS = (KEYS.has('d') || KEYS.has('ArrowRight') ? 1 : 0) - (KEYS.has('a') || KEYS.has('ArrowLeft') ? 1 : 0)
  let fwd = kbF + (touchMove.active ? touchMove.y : 0)
  let strafe = kbS + (touchMove.active ? touchMove.x : 0)
  const mag = Math.hypot(fwd, strafe)
  if (mag > 1) {
    fwd /= mag
    strafe /= mag
  }
  const run = KEYS.has('Shift') && mag > 0.1
  const speed = run ? 5.6 : 2.6
  const sy = Math.sin(P.yaw)
  const cy = Math.cos(P.yaw)
  // forward is (sin yaw, cos yaw); screen-right is (-cos yaw, sin yaw)
  const dx = (sy * fwd - cy * strafe) * speed * dt
  const dz = (cy * fwd + sy * strafe) * speed * dt
  P.moving = Math.hypot(dx, dz) > 0.001
  if (P.moving) {
    moveEntity(P, dx, dz, 0.34)
    P.bob += dt * (run ? 11 : 7.2)
    P.stepTimer -= dt
    if (P.stepTimer <= 0) {
      P.stepTimer = run ? 0.3 : 0.46
      sound.step(insideBuilding(P.x, P.z))
    }
  }
  game.lookCd = Math.max(0, game.lookCd - dt)
  game.whistleCd = Math.max(0, game.whistleCd - dt)
  game.shake = Math.max(0, game.shake - dt * 0.6)
  if (game.toastT > 0) {
    game.toastT -= dt
    if (game.toastT <= 0) el.toast.classList.remove('on')
  }
  if (game.zoneT > 0) {
    game.zoneT -= dt
    if (game.zoneT <= 0) el.zone.classList.remove('on')
  }

  // students
  const coneRange = 9.5
  const coneCos = 0.55
  let promptShown = false
  const fx = Math.sin(P.yaw)
  const fz = Math.cos(P.yaw)
  for (const s of game.students) {
    if (s.state === 'gone') continue
    s.px = s.x
    s.pz = s.z
    const dxs = s.x - P.x
    const dzs = s.z - P.z
    const dist = Math.hypot(dxs, dzs)
    const seen = dist < coneRange && (dxs * fx + dzs * fz) / (dist || 1) > coneCos
    if (seen) {
      const ruleHelp = ['phones', 'passes', 'hats', 'doors'].includes(game.lastRule) ? 1.25 : 1
      s.persuade += (dt / 1.25) * ruleHelp
      if (s.persuade >= 1) toClass(s)
    } else if (s.state !== 'toClass') {
      s.persuade = Math.max(0, s.persuade - dt * 0.5)
      s.timer += dt
    }

    if (s.state === 'idle') {
      s.g.rotation.y = Math.sin(s.phase + game.t * 0.6) * 0.4
      if (s.timer > 20) s.state = 'wander'
    } else if (s.state === 'wander') {
      if (!s.tx || Math.hypot(s.tx - s.x, s.tz - s.z) < 0.6) {
        s.tx = clamp(s.home + rand(-8, 8), -54, 54)
        s.tz = s.inside ? rand(13.4, 15) : clamp(s.homeZ + rand(-7, 7), -40, 140)
      }
      const a = Math.atan2(s.tx - s.x, s.tz - s.z)
      const step = 1.05 * dt
      moveEntity(s, Math.sin(a) * step, Math.cos(a) * step, 0.3)
      s.g.rotation.y = a
      s.walk = (s.walk || 0) + dt * 7
    } else if (s.state === 'toClass') {
      const tx = s.tx - s.x
      const tz = s.tz - s.z
      const td = Math.hypot(tx, tz)
      if (td < 0.7) {
        deliver(s)
        continue
      }
      const a = Math.atan2(tx, tz)
      const step = s.speed * dt
      moveEntity(s, Math.sin(a) * step, Math.cos(a) * step, 0.3)
      s.g.rotation.y = a
      s.walk = (s.walk || 0) + dt * 10
    }
    s.g.position.set(s.x, s.inside ? 0.1 : 0, s.z)
    if (s.walk) {
      s.legL.position.z = Math.sin(s.walk) * 0.16
      s.legR.position.z = -Math.sin(s.walk) * 0.16
    }
    if (seen && !promptShown && s.state !== 'toClass') {
      promptShown = true
      el.prompt.textContent = 'HOLD — THEY ARE WAITING · E FOR THE LOOK'
      el.prompt.classList.add('on')
    }
  }
  if (!promptShown) el.prompt.classList.remove('on')

  // spawn more while the period runs
  game.spawnT -= dt
  if (game.spawnT <= 0) {
    game.spawnT = 3.2
    const alive = game.students.filter((s) => s.state !== 'gone').length
    if (alive < 14) spawnStudent(Math.random() < 0.45 ? 'indoor' : 'outdoor')
  }

  // messes
  for (const m of game.messes) {
    const d = d2(m.x, m.z, P.x, P.z)
    if (d < 1.3 && insideBuilding(m.x, m.z) === insideBuilding(P.x, P.z)) {
      m.calm += dt
      if (m.calm > 1.1) {
        m.m.parent && m.m.parent.remove(m.m)
        m.done = true
        game.score += game.lastRule === 'litter' ? 8 : 4
        sound.tone(420, 0.08, 'triangle', 0.16)
        toast('Settled.', 900)
      }
    } else {
      m.calm = Math.max(0, m.calm - dt)
    }
  }
  game.messes = game.messes.filter((m) => !m.done)

  // carts
  for (const c of game.carts) {
    const near = Math.abs(c.z - P.z) < 1.2 && Math.abs(c.x - P.x) < 3
    if (near) {
      c.vx = 0
      c.blocked += dt
      if (c.blocked > 0.8) {
        cartGroup.visible = false
        c.done = true
        game.score += 5
        toast('Cart stopped.', 900)
      }
    } else {
      c.vx = Math.min(1.6, c.vx + dt * 0.4)
      c.x += c.vx * dt
      if (c.x > 56) {
        cartGroup.visible = false
        c.done = true
      }
    }
    cartGroup.position.set(c.x, 0, c.z)
  }
  game.carts = game.carts.filter((c) => !c.done)

  // clock
  // a cart rolls out once a period, from the third on
  if (game.period >= 3 && game.periodTime > 16 && !game.carts.length && game.cartAt !== game.period) {
    spawnCart()
    game.cartAt = game.period
  }
  sayZone(zoneOf(P.x, P.z))

  game.periodTime += dt
  if (game.state === 'playing' && game.periodTime >= PERIOD_LENGTH) {
    if (game.period >= PERIODS) {
      endRun()
    } else {
      game.state = 'bell'
      bellCards()
    }
  }
  syncHud()
}

/* ------------------------------------------------------------------ */
/* visuals                                                             */
/* ------------------------------------------------------------------ */

function visual() {
  const inside = insideBuilding(P.x, P.z)
  // draw the inside when you are in it, and also from the front steps, so the
  // glass doors do not show the lawn through the lobby
  indoor.visible = inside || d2(P.x, P.z, 0, 0) < 26
  // keep the outside drawn while you stand in the lobby, so the door reads
  outdoor.visible = !inside || P.z < 9

  const motion = store.data.motion
  const bob = motion && P.moving ? Math.sin(P.bob) * 0.032 : 0
  const roll = motion && P.moving ? Math.sin(P.bob * 0.5) * 0.005 : 0
  const shakeX = game.shake > 0 && motion ? rand(-1, 1) * game.shake * 0.06 : 0
  const eye = (inside ? 0.1 : 0) + EYE
  camera.position.set(P.x + shakeX, eye + bob, P.z)
  // the camera looks down its own -Z, so yaw has to be turned to face +Z at 0
  camera.rotation.set(P.pitch, P.yaw + Math.PI, roll)

  // indoor light: more ambient, closer fog
  ambient.intensity = inside ? 0.6 : 0.16
  sun.intensity = inside ? 0.24 : 0.46
  scene.fog.near = inside ? 8 : 30
  scene.fog.far = inside ? 70 : 240
  scene.background.set(inside ? '#cfd3cf' : '#cfd9e2')
  scene.fog.color.set(inside ? '#cfd3cf' : '#cfd9e2')
  if (sound.hum) sound.hum.gain.gain.value = store.data.sound ? (inside ? 0.012 : 0.004) : 0

  // the runner: a student who bolts when spotted
  drawMap()
}

/* ------------------------------------------------------------------ */
/* loop                                                                */
/* ------------------------------------------------------------------ */

let acc = 0
let last = performance.now()
let firstFrame = false

function frame(now) {
  requestAnimationFrame(frame)
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now

  if (game.state === 'playing') {
    acc += dt
    let guard = 0
    while (acc >= STEP && guard++ < 6) {
      acc -= STEP
      updateSim(STEP)
    }
  } else if (game.state === 'title') {
    // slow orbit in front of the school
    camAngle += dt * 0.05
    const cx = Math.sin(camAngle) * 22
    const cz = -28 + Math.cos(camAngle) * 18
    camera.position.set(cx, 3.4 + Math.sin(camAngle * 0.7) * 0.2, cz)
    camera.lookAt(0, 4.4, 0)
    indoor.visible = false
    outdoor.visible = true
    if (el.cross) el.cross.style.display = 'none'
    if (sound.hum) sound.hum.gain.gain.value = 0
  } else if (game.state === 'paused') {
    renderer.toneMappingExposure = 0.42
  }

  if (game.state !== 'paused') renderer.toneMappingExposure = 1.0
  if (game.state !== 'title') visual()
  renderer.render(scene, camera)

  if (!firstFrame) {
    firstFrame = true
    show(el.loading, false)
    show(el.title, true)
  }
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
  if (el.mm) {
    const dpr = 1
    el.mm.width = map.w * dpr
    el.mm.height = map.h * dpr
  }
}
window.addEventListener('resize', onResize)

/* ------------------------------------------------------------------ */
/* input                                                               */
/* ------------------------------------------------------------------ */

const CODE_KEYS = {
  KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyE: 'e', KeyP: 'p', KeyM: 'm',
  ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight',
  ShiftLeft: 'Shift', ShiftRight: 'Shift', Space: ' ',
}

window.addEventListener('keydown', (ev) => {
  const k = CODE_KEYS[ev.code] || ev.key.toLowerCase()
  if (ev.code === 'Space') ev.preventDefault()
  if (KEYS.has(k)) return
  KEYS.add(k)
  if (k === 'p' && (game.state === 'playing' || game.state === 'paused')) {
    game.state = game.state === 'paused' ? 'playing' : 'paused'
    if (game.state === 'playing') grabPointer()
  }
  if (k === 'm') {
    game.mapOn = !game.mapOn
    el.mm.classList.toggle('off', !game.mapOn)
  }
  if (game.state === 'playing') {
    if (k === 'e') doLook()
    if (k === ' ') doWhistle()
  }
  if (game.state === 'bell' && (k === '1' || k === '2')) pickRule(Number(k) - 1)
})
window.addEventListener('keyup', (ev) => {
  const k = CODE_KEYS[ev.code] || ev.key.toLowerCase()
  KEYS.delete(k)
})
window.addEventListener('blur', () => {
  KEYS.clear()
  touchMove.active = false
})

el.canvas.addEventListener('click', (ev) => {
  sound.ready()
  if (ev && ev.pointerType === 'touch') touchOnly = true
  grabPointer()
})

document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === el.canvas
})
document.addEventListener('mousemove', (ev) => {
  if (!pointerLocked) return
  P.yaw -= ev.movementX * 0.0022
  P.pitch = clamp(P.pitch - ev.movementY * 0.0019, -0.9, 0.9)
})

el.canvas.addEventListener('pointerdown', (ev) => {
  sound.ready()
  if (pointerLocked) return
  if (ev.pointerType === 'touch') {
    touchOnly = true
    touchRole = ev.clientX < window.innerWidth / 2 ? 'move' : 'look'
    if (touchRole === 'move') {
      touchMove.active = true
      touchMove.ox = ev.clientX
      touchMove.oy = ev.clientY
      touchMove.x = 0
      touchMove.y = 0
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
const releasePointer = () => {
  dragging = false
  touchRole = null
  touchMove.active = false
  touchMove.x = 0
  touchMove.y = 0
}
window.addEventListener('pointerup', releasePointer)
window.addEventListener('pointercancel', releasePointer)
window.addEventListener('pointermove', (ev) => {
  if (pointerLocked) return
  if (touchRole === 'move') {
    const max = 70
    touchMove.x = clamp((ev.clientX - touchMove.ox) / max, -1, 1)
    touchMove.y = clamp(-(ev.clientY - touchMove.oy) / max, -1, 1)
    return
  }
  if (!dragging) return
  P.yaw -= (ev.clientX - lastX) * 0.004
  P.pitch = clamp(P.pitch - (ev.clientY - lastY) * 0.003, -0.9, 0.9)
  lastX = ev.clientX
  lastY = ev.clientY
})
// double-click to lock when the browser dropped it
el.canvas.addEventListener('dblclick', () => grabPointer())

/* ------------------------------------------------------------------ */
/* buttons                                                             */
/* ------------------------------------------------------------------ */

el.btnStart.addEventListener('click', startRun)
el.btnAgain.addEventListener('click', startRun)
el.btnPause.addEventListener('click', () => {
  if (game.state === 'playing') game.state = 'paused'
  else if (game.state === 'paused') {
    game.state = 'playing'
    grabPointer()
  }
})
el.btnSound.addEventListener('click', () => {
  store.data.sound = !store.data.sound
  store.save()
  el.btnSound.setAttribute('aria-pressed', String(store.data.sound))
  el.btnSound.textContent = store.data.sound ? '♪' : '×'
  sound.ready()
  if (sound.master) sound.master.gain.value = store.data.sound ? 0.26 : 0
  if (sound.hum) sound.hum.gain.gain.value = store.data.sound ? 0.012 : 0
})
el.btnMotion.addEventListener('click', () => {
  store.data.motion = !store.data.motion
  store.save()
  el.btnMotion.setAttribute('aria-pressed', String(store.data.motion))
})
el.btnSound.setAttribute('aria-pressed', String(store.data.sound))
el.btnSound.textContent = store.data.sound ? '♪' : '×'
el.btnMotion.setAttribute('aria-pressed', String(store.data.motion))
if (el.mm) {
  el.mm.width = map.w
  el.mm.height = map.h
}
buildMapBase()
onResize()
syncHud()

/* debug handle, used by the page checks */
window.__shs = {
  start: startRun,
  key: (k) => KEYS.add(k),
  unkey: (k) => KEYS.delete(k),
  setPos: (x, z) => {
    P.x = x
    P.z = z
    P.px = x
    P.pz = z
  },
  look: (yaw, pitch = 0) => {
    P.yaw = yaw
    P.pitch = pitch
  },
  get pos() {
    return { x: P.x, z: P.z, yaw: P.yaw }
  },
  get score() {
    return game.score
  },
  get state() {
    return game.state
  },
  get students() {
    return game.students.filter((s) => s.state !== 'gone').length
  },
  get zone() {
    return zoneOf(P.x, P.z)
  },
  get calls() {
    return renderer.info.render.calls
  },
  get tris() {
    return renderer.info.render.triangles
  },
  bell: () => {
    game.periodTime = PERIOD_LENGTH
  },
  // run the simulation by hand: the checks use this when a hidden tab
  // pauses requestAnimationFrame
  tick: (n = 1) => {
    for (let i = 0; i < n; i++) updateSim(STEP)
  },
  skip: (n = 1) => {
    game.period = Math.min(PERIODS, game.period + n)
    game.periodTime = 0
  },
  cards: () => game.rules.map((r) => r.id),
  pick: pickRule,
  teleportEntrance: () => {
    P.x = 0
    P.z = -8
  },
}

requestAnimationFrame(frame)
