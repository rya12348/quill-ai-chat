/**
 * Simsbury High School, free roam.
 *
 * Walk the real campus: the parking lot, the six tennis courts, the track and
 * turf at Holden Field, the practice diamond, the pond, and every floor of
 * the school. Footprints, paths and fields come from OpenStreetMap; the rooms
 * inside are laid out on a grid inside the real outline because no public
 * map shows them.
 */
import * as THREE from 'three'
import { buildWorld, preloadPhotos, DATA, inPoly } from './build.js'
import { RGBELoader } from './vendor/RGBELoader.js'
import { dressWorld } from './detail.js'
import { furnishRooms } from './rooms.js'

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const $ = (id) => document.getElementById(id)

/* ------------------------------------------------------------------ */
/* how heavy the picture is                                            */
/* ------------------------------------------------------------------ */

// A light path for weak or tired graphics: no shadows, no reflection probe,
// a smaller drawing buffer. The page turns it on by itself after the
// graphics card drops the page, and it stays on for that browser.
const params = new URLSearchParams(location.search)
const LITE_KEY = 'shs-lite'
// 'lite', 'full', or 'auto' when the page has to decide for itself
function storedChoice() {
  try {
    const v = localStorage.getItem(LITE_KEY)
    return v === '1' ? 'lite' : v === '0' ? 'full' : 'auto'
  } catch (e) {
    return 'auto'
  }
}
function remember(choice) {
  try {
    if (choice === 'lite') localStorage.setItem(LITE_KEY, '1')
    else if (choice === 'full') localStorage.setItem(LITE_KEY, '0')
    else localStorage.removeItem(LITE_KEY)
  } catch (e) {}
}

// A quick look at the graphics card, before the page asks it for anything.
// Software rendering, a small maximum texture size, or little memory means the
// full picture can stop this computer, so the page picks the light path first.
function probeGpu() {
  const out = { renderer: '', maxTex: 0, memory: 0, weak: false, why: '' }
  out.memory = Number(navigator.deviceMemory || 0)
  let gl = null
  try {
    const c = document.createElement('canvas')
    gl = c.getContext('webgl2') || c.getContext('webgl')
  } catch (e) {}
  if (!gl) {
    out.weak = true
    out.why = 'this browser has no 3D drawing'
    return out
  }
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    out.renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '')
    out.maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0
  } catch (e) {}
  // the probe context must close again, or a phone runs out of contexts
  try {
    const lose = gl.getExtension('WEBGL_lose_context')
    if (lose) lose.loseContext()
  } catch (e) {}
  const name = out.renderer.trim()
  if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(name)) {
    out.weak = true
    out.why = 'this computer draws in software'
  } else if (!name || /^(webgl|webkit webgl)$/i.test(name)) {
    out.weak = true
    out.why = 'this browser hides the graphics card'
  } else if (!out.maxTex || out.maxTex < 8192) {
    out.weak = true
    out.why = 'the graphics card holds small pictures'
  } else if (out.memory && out.memory <= 2) {
    out.weak = true
    out.why = 'this computer has little memory'
  }
  return out
}

const gpu = probeGpu()
// a link in the address bar wins, then the choice this browser kept, then the
// look at the machine: a weak computer starts on the light path by itself
let pick = 'auto'
if (params.has('lite')) pick = 'lite'
else if (params.has('full')) pick = 'full'
else pick = storedChoice()
if (pick !== 'auto') remember(pick)
const lite = pick === 'lite' ? true : pick === 'full' ? false : gpu.weak
const liteWhy = !lite ? '' : pick === 'lite' ? 'the light path was asked for' : gpu.why
const liteSource = pick === 'auto' ? (gpu.weak ? 'machine' : '') : pick
let dead = false
let drawAcc = 0
// the picture shrinks by itself when the machine cannot hold it: 1 is the
// full size for this machine, and it only ever goes down
let quality = 1
let drawN = 0
let drawT = 0

function showGpuNotice() {
  const box = document.createElement('div')
  box.className = 'overlay on'
  box.style.zIndex = '40'
  box.innerHTML =
    '<div class="card"><div class="eyebrow">Graphics stopped</div>' +
    '<h1 style="font-size:24px">The graphics card stopped drawing the campus.</h1>' +
    '<p class="sub">This is a driver reset, not damage to your computer. Reload to continue in a lighter mode: no shadows, a smaller picture.</p>' +
    '<button class="cta" id="gpu-reload">Reload the campus</button>' +
    '<p class="alt"><a href="#" id="gpu-full">or try the full picture again</a></p></div>'
  document.body.appendChild(box)
  box.querySelector('#gpu-reload').addEventListener('click', () => location.reload())
  box.querySelector('#gpu-full').addEventListener('click', (ev) => {
    ev.preventDefault()
    remember('full')
    location.reload()
  })
}

$('c').addEventListener('webglcontextlost', (ev) => {
  ev.preventDefault()
  dead = true
  // the next load uses the light path, so the reset does not happen again
  try {
    localStorage.setItem(LITE_KEY, '1')
  } catch (e) {}
  showGpuNotice()
})

/* ------------------------------------------------------------------ */
/* renderer                                                            */
/* ------------------------------------------------------------------ */

let renderer
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !lite, powerPreference: 'default' })
} catch (e) {
  $('fallback').classList.add('on')
  $('loading').classList.remove('on')
  throw e
}
fitRenderer()
renderer.outputEncoding = THREE.sRGBEncoding
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.0
renderer.shadowMap.enabled = !lite
renderer.shadowMap.type = THREE.PCFSoftShadowMap

const scene = new THREE.Scene()
scene.background = new THREE.Color('#c9d6e2')
scene.fog = new THREE.Fog('#c9d6e2', 120, 700)

// 58° up and down is about a 88° view across a wide screen: wide enough to
// walk with, tight enough that the building and the fields keep their size
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.05, 1400)
camera.rotation.order = 'YXZ'

// a clean painted sky for the view, and a real HDR photograph for the light
// and the reflections, so glass and metal pick up a photographed sky
{
  const cv = document.createElement('canvas')
  cv.width = 512
  cv.height = 512
  const ctx = cv.getContext('2d')
  const grd = ctx.createLinearGradient(0, 0, 0, 512)
  grd.addColorStop(0, '#3f6f9e')
  grd.addColorStop(0.42, '#8fb4d4')
  grd.addColorStop(0.62, '#c9d6e2')
  grd.addColorStop(1, '#d8d3c2')
  ctx.fillStyle = grd
  ctx.fillRect(0, 0, 512, 512)
  const haze = ctx.createLinearGradient(0, 255, 0, 430)
  haze.addColorStop(0, 'rgba(255,246,228,0)')
  haze.addColorStop(0.55, 'rgba(255,244,224,.28)')
  haze.addColorStop(1, 'rgba(255,242,220,.62)')
  ctx.fillStyle = haze
  ctx.fillRect(0, 255, 512, 175)
  const g = new THREE.CanvasTexture(cv)
  g.encoding = THREE.sRGBEncoding
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1000, 32, 18),
    new THREE.MeshBasicMaterial({ map: g, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }),
  )
  sky.renderOrder = -10
  scene.add(sky)
  const pm = new THREE.PMREMGenerator(renderer)
  pm.compileEquirectangularShader()
  new RGBELoader().load(
    './tex/sky.hdr',
    (hdr) => {
      hdr.mapping = THREE.EquirectangularReflectionMapping
      if (!lite) scene.environment = pm.fromEquirectangular(hdr).texture
      pm.dispose()
    },
    undefined,
    () => pm.dispose(),
  )
}

scene.add(new THREE.HemisphereLight('#cfe0f4', '#5f5c4c', 0.3))
// one strong, warm key: a lower sun throws longer shadows, and the fill is low
// enough that the shade reads as shade and not as fog
const sun = new THREE.DirectionalLight('#ffe6bd', 1.6)
sun.position.set(-120, 96, 72)
sun.castShadow = !lite
sun.shadow.mapSize.set(lite ? 1024 : 2048, lite ? 1024 : 2048)
sun.shadow.camera.left = -32
sun.shadow.camera.right = 32
sun.shadow.camera.top = 32
sun.shadow.camera.bottom = -32
sun.shadow.camera.near = 1
sun.shadow.camera.far = 250
sun.shadow.bias = -0.0006
sun.shadow.normalBias = 0.04
// the shadow map is drawn only when the player has walked on a few metres:
// standing still costs nothing, and a walk costs a couple of redraws a second
sun.shadow.autoUpdate = false
sun.shadow.needsUpdate = true
scene.add(sun)
scene.add(sun.target)
const ambient = new THREE.AmbientLight('#ffffff', 0.09)
scene.add(ambient)
// indoors the sun cannot reach: a warm lamp travels with the player, and a
// cool fill behind it keeps the far wall of a room from going black
const hallLight = new THREE.PointLight('#fff2de', 0, 30, 1.15)
hallLight.position.set(0, 3, 0)
scene.add(hallLight)
const roomFill = new THREE.PointLight('#dfe9f5', 0, 46, 1.4)
scene.add(roomFill)

// the photo textures are about 0.5 MB in all: wait for them, so no wall or lawn
// ever draws black on a slow link, but never for longer than five seconds
await Promise.race([preloadPhotos(), new Promise((res) => setTimeout(res, 5000))])

const worldData = buildWorld(scene, { lite })
// cars, people, poles, benches, boards: everything the property needs to look
// lived in. It goes in before the collision grid is built, so the parked cars
// are solid on the first frame.
const detail = dressWorld(scene, worldData, { lite, keepClear: [-52, -128] })
// every classroom, set up around its own board: desks, chairs, benches,
// easels, risers, monitors, shelves, bins, vents
const furniture = furnishRooms(worldData, { lite })
// The sky texture is also the light probe, and at full strength it washes every
// colour out to paste: brick goes pink and brown wood goes cream. A third of it
// still gives glass and car paint something to reflect.
scene.traverse((o) => {
  if (!o.isMesh) return
  for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
    if (m && 'envMapIntensity' in m) m.envMapIntensity = 0.35
  }
})
let shadowX = 1e9
let shadowZ = 1e9
const { colliders, stairs, slopes, campus, campusBox, school, indoor, lobby } = worldData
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
  // the floor of a stairwell is open: never walk into a drop of more than a
  // easy step, so a player on an upper floor cannot fall down a shaft
  if (dx) {
    const nx = P.x + dx
    if (!blocked(nx, P.z, 0.36, floor) && groundY(nx, P.z) > P.y - 2.2) P.x = nx
  }
  if (dz) {
    const nz = P.z + dz
    if (!blocked(P.x, nz, 0.36, floor) && groundY(P.x, nz) > P.y - 2.2) P.z = nz
  }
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
  gait: 0,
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
  // inside the building, a big room gives its own name
  for (const zn of worldData.zones || []) {
    if (zn.floor === floor && x >= zn.x1 && x <= zn.x2 && z >= zn.z1 && z <= zn.z2) return zn.label
  }
  if (inPoly(school, x, z) && !DATA.building.holes.some((h) => inPoly(h, x, z))) {
    return floor === 1 ? 'MAIN HALL' : floor === 2 ? 'SECOND FLOOR' : 'THIRD FLOOR'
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
  // stairwells, so both floors are findable
  g.fillStyle = '#d8c07a'
  for (const s of stairs) g.fillRect(mx(s.x) - 2, mz(s.z) - 2, 4, 4)
  g.strokeStyle = 'rgba(0,0,0,.3)'
  g.lineWidth = 1
  g.strokeRect(0.5, 0.5, map.w - 1, map.h - 1)
  map.base = c
}

/* ------------------------------------------------------------------ */
/* the school day: five stops and a waypoint                           */
/* ------------------------------------------------------------------ */

const STOPS = [
  { id: 'admin', label: 'Main office' },
  { id: 'library', label: 'Townsley Library' },
  { id: 'cafeteria', label: 'Cafeteria' },
  { id: 'gym', label: 'Gold Gym' },
  { id: 'auditorium', label: 'Auditorium' },
]
const stopRects = STOPS.map((s) => {
  const zn = (worldData.zones || []).find((z) => z.id === s.id)
  return zn ? Object.assign({}, s, { x1: zn.x1, x2: zn.x2, z1: zn.z1, z2: zn.z2, done: false }) : null
}).filter(Boolean)
let stopsDone = 0
let tourStart = 0
let tourOver = false
let toastTimer = 0

function toast(msg) {
  const t = $('toast')
  t.textContent = msg
  t.classList.add('on')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => t.classList.remove('on'), 2400)
}

function buildStopList() {
  const ul = $('stopList')
  ul.innerHTML = ''
  for (const s of stopRects) {
    const li = document.createElement('li')
    li.dataset.id = s.id
    li.textContent = s.label
    ul.appendChild(li)
  }
  $('stopCount').textContent = '0 / ' + stopRects.length
}
buildStopList()

function finishTour() {
  tourOver = true
  const secs = Math.max(0, Math.round((performance.now() - tourStart) / 1000))
  const mm = Math.floor(secs / 60)
  const ss = String(secs % 60).padStart(2, '0')
  $('doneTime').textContent = mm + ':' + ss
  $('done').classList.add('on')
  // the card is modal: stop the walk, or the keys move the player behind it
  running = false
  keys.clear()
  if (document.pointerLockElement) document.exitPointerLock()
}

function visitStops() {
  if (tourOver) return
  if (!tourStart) tourStart = performance.now()
  for (const s of stopRects) {
    if (s.done || P.floor !== 1) continue
    if (P.x > s.x1 && P.x < s.x2 && P.z > s.z1 && P.z < s.z2) {
      s.done = true
      stopsDone++
      const li = $('stopList').querySelector('li[data-id=' + s.id + ']')
      if (li) li.classList.add('done')
      $('stopCount').textContent = stopsDone + ' / ' + stopRects.length
      toast(s.label.toUpperCase() + ' — CHECKED')
      if (stopsDone === stopRects.length) finishTour()
    }
  }
  const next = stopRects.find((s) => !s.done)
  const label = $('next')
  if (next) {
    const dx = (next.x1 + next.x2) / 2 - P.x
    const dz = (next.z1 + next.z2) / 2 - P.z
    const text = 'NEXT: ' + next.label.toUpperCase() + ' · ' + Math.round(Math.hypot(dx, dz)) + ' m'
    if (label.textContent !== text) label.textContent = text
  } else if (label.textContent !== 'ALL STOPS DONE') label.textContent = 'ALL STOPS DONE'
}

$('again').onclick = () => location.reload()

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
  // the stops of the day: a gold square while a stop is open, a dim one done
  for (const s of stopRects) {
    g.fillStyle = s.done ? 'rgba(216,192,122,.35)' : '#d8c07a'
    g.fillRect(mx((s.x1 + s.x2) / 2) - 2.5, mz((s.z1 + s.z2) / 2) - 2.5, 5, 5)
    g.strokeStyle = 'rgba(10,14,24,.85)'
    g.lineWidth = 1
    g.strokeRect(mx((s.x1 + s.x2) / 2) - 2.5, mz((s.z1 + s.z2) / 2) - 2.5, 5, 5)
  }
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
    // each flight starts on its own floor: the one from the ground climbs to
    // 4.45 m, the one from the second floor climbs to 8.9 m
    return (s.base || 0) + t * FLOOR_H
  }
  // a raked room, like the auditorium: the floor climbs toward the back wall
  for (const sl of slopes || []) {
    if (sl.floor !== P.floor - 1) continue
    if (x > sl.x1 && x < sl.x2 && z > sl.z1 && z < sl.z2) return sl.y0 + Math.max(0, sl.zRef - z) * sl.rate
  }
  const inside = inPoly(school, x, z) && !DATA.building.holes.some((h) => inPoly(h, x, z))
  if (inside) return (P.floor - 1) * FLOOR_H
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
  // a game pace: a 4.4 m/s walk and an 8.8 m/s run. The real school is 200 m
  // across, and at a real 1.6 m/s walk the campus takes too long to cross.
  // the speed ramps in over about a tenth of a second, so a step has weight
  const speed = run ? 8.8 : 4.4
  P.gait += ((mag > 0.01 ? 1 : 0) - P.gait) * Math.min(1, dt * 9)
  const pace = speed * P.gait
  const sy = Math.sin(P.yaw)
  const cy = Math.cos(P.yaw)
  const dx = (sy * fwd - cy * str) * pace * dt
  const dz = (cy * fwd + sy * str) * pace * dt
  P.moving = Math.hypot(dx, dz) > 0.001
  if (P.moving) {
    move(dx, 0, P.floor)
    move(0, dz, P.floor)
    P.bob += dt * (run ? 13 : 10)
    P.step -= dt
    if (P.step <= 0) P.step = run ? 0.28 : 0.38
  }
  const inStair = stairAt(P.x, P.z)
  P.y = groundY(P.x, P.z)
  if (inStair) {
    P.floor = clamp(1 + Math.round(P.y / FLOOR_H), 1, 3)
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
  if (dead) return
  drawAcc += Math.min(100, now - last)
  last = now
  // a 144 Hz screen must not redraw the campus 144 times a second, so a frame
  // that comes too soon is skipped and its time is added to the next one
  if (drawAcc < 15.5) return
  // dt is the real time since the last drawn frame. It used to add a made-up
  // 15.5 ms on top, so every second of play lasted two, and a long frame drove
  // the clock to its cap and ran the whole game at five times walking speed.
  const dt = Math.min(0.1, drawAcc / 1000)
  drawAcc = 0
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
  // out in the lot there is a wall between the player and every desk, chair
  // and ceiling light in the school: they are not drawn until he walks in.
  // The panel behind the front doors keeps the doorway from showing sky.
  indoor.visible = inside
  if (lobby) lobby.visible = !inside
  const bob = P.moving ? Math.sin(P.bob) * 0.028 : 0
  camera.position.set(P.x, P.y + EYE + bob, P.z)
  camera.rotation.set(P.pitch, P.yaw + Math.PI, 0)
  ambient.intensity = inside ? 0.16 : 0.14
  sun.intensity = inside ? 0.2 : 1.25
  scene.fog.near = inside ? 42 : 150
  scene.fog.far = inside ? 260 : 780
  hallLight.intensity = inside ? 0.95 : 0
  hallLight.position.set(P.x, P.y + 3.0, P.z)
  roomFill.intensity = inside ? 0.5 : 0
  roomFill.position.set(P.x, P.y + 2.6, P.z)
  // the shadow box travels with the player, so it stays sharp
  sun.position.set(P.x - 90, 96, P.z + 60)
  if (Math.hypot(P.x - shadowX, P.z - shadowZ) > 3) {
    shadowX = P.x
    shadowZ = P.z
    sun.shadow.needsUpdate = true
  }
  sun.target.position.set(P.x, 0, P.z)
  sun.target.updateMatrixWorld()
  // the people keep walking, and their legs are rewritten every frame
  detail.animate(dt)
  // the sky is a photo now, so only the fog takes the indoor tint
  scene.fog.color.set(inside ? '#d9d7cd' : '#c6d2de')
  if (running) {
    hudT -= dt
    if (hudT <= 0) {
      hudT = 0.25
      const name = locationName(P.x, P.z, P.floor)
      if ($('where').textContent !== name) $('where').textContent = name
      $('floor').textContent = inside ? `FLOOR ${P.floor}` : ''
      visitStops()
      drawMap()
    }
  }
  renderer.render(scene, camera)
  // Watch the real frame rate. A laptop on battery, a hot GPU or a driver
  // that switched to software drawing can turn a smooth page into a frozen
  // one; when that happens the buffer gets smaller before the tab gives up.
  if (running) {
    drawN += 1
    const span = now - drawT
    if (span > 2500) {
      const fps = (drawN * 1000) / span
      drawN = 0
      drawT = now
      if (fps < 18 && quality > 0.32) {
        quality = Math.max(0.32, quality * 0.55)
        fitRenderer()
        // only a machine that is still slow at the smallest picture keeps the
        // light path for the next visit; a single slow patch changes nothing
        if (quality <= 0.32) remember('lite')
      } else if (fps > 50 && quality < 1) {
        // a slow patch is not a slow machine: one step back up when it clears
        quality = Math.min(1, quality / 0.55)
        fitRenderer()
      }
    }
  }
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
  // the frame watch starts at the first played frame, not at the load: the
  // build blocks the page for seconds and that is not a slow graphics card
  drawN = 0
  drawT = performance.now()
  $('title').classList.remove('on')
  $('hud').classList.add('on')
  grab()
})

// A 4K screen would ask for eight million pixels a frame, with shadows on top.
// The buffer is capped near two megapixels, so a laptop GPU is never asked for
// more than it holds; a driver reset is what that looks like from the outside.
function fitRenderer() {
  const w = Math.max(1, window.innerWidth)
  const h = Math.max(1, window.innerHeight)
  const dpr = Math.min(window.devicePixelRatio || 1, lite ? 1 : 1.5)
  const budget = (lite ? 9e5 : 2.2e6) * quality
  const scale = Math.min(1, Math.sqrt(budget / (w * h * dpr * dpr)))
  renderer.setPixelRatio(dpr * scale)
  renderer.setSize(w, h, true)
}

function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  fitRenderer()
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
drawT = performance.now()
$('where').textContent = locationName(P.x, P.z, P.floor)

// the title card says which picture is on, and offers the other one
if (lite) {
  const card = document.querySelector('#title .card')
  const ask = document.getElementById('mode-ask')
  if (ask) ask.style.display = 'none'
  if (card) {
    const note = document.createElement('div')
    note.className = 'alt'
    const why = liteSource === 'machine' ? ` because ${liteWhy}` : ''
    note.innerHTML = `Lighter mode is on${why}. <a href="?full=1">Use the full picture</a>.`
    card.appendChild(note)
  }
}

window.__shs = {
  start: () => $('start').click(),
  setPos: (x, z, floor = 1) => {
    P.x = x
    P.z = z
    P.floor = floor
    P.y = (floor - 1) * FLOOR_H
  },
  fov: (v) => {
    camera.fov = v
    camera.updateProjectionMatrix()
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
  get shadows() {
    return { lite, enabled: renderer.shadowMap.enabled, map: !!sun.shadow.map, size: sun.shadow.mapSize.x }
  },
  get gpu() {
    return {
      renderer: gpu.renderer,
      maxTex: gpu.maxTex,
      memory: gpu.memory,
      weak: gpu.weak,
      lite,
      source: liteSource,
      why: liteWhy,
    }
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
  data: {
    campus: campusBox,
    school: worldData.bboxOf(school),
    floors: FLOOR_H,
    stairs,
    slopes,
    zones: worldData.zones || [],
    rooms: (worldData.rooms || []).map((r) => ({
      x: +r.x.toFixed(1),
      z: +r.z.toFixed(1),
      f: r.f,
      type: r.type,
      x1: r.x1,
      z1: r.z1,
      x2: r.x2,
      z2: r.z2,
      board: r.board ? { x: +r.board.x.toFixed(1), z: +r.board.z.toFixed(1), yaw: +r.board.yaw.toFixed(3) } : null,
    })),
    furniture: { rooms: furniture.rooms, parts: furniture.parts },
    world: worldData.world,
    entry: worldData.entry
      ? { x: worldData.entry.mx, z: worldData.entry.mz, dx: worldData.entry.dx, dz: worldData.entry.dz, nx: worldData.entry.nx, nz: worldData.entry.nz }
      : null,
  },
}

requestAnimationFrame(frame)

/* ------------------------------------------------------------------ */
/* hands, doors and the things you can do here                         */
/* ------------------------------------------------------------------ */

{
  const style = document.createElement('style')
  style.textContent = `#dot{position:fixed;left:50%;top:50%;width:5px;height:5px;margin:-2.5px 0 0 -2.5px;border-radius:50%;background:rgba(255,255,255,.85);box-shadow:0 0 0 1px rgba(0,0,0,.4);z-index:4;pointer-events:none}
#act{position:fixed;left:50%;bottom:76px;transform:translateX(-50%);z-index:4;padding:9px 16px;border-radius:999px;background:rgba(10,18,15,.74);border:1px solid rgba(255,255,255,.16);color:#f2efe3;font-size:13px;letter-spacing:.02em;opacity:0;transition:opacity .16s;pointer-events:none;white-space:nowrap}
#act b{color:#d8c07a}
#toast{position:fixed;left:50%;top:62px;transform:translateX(-50%);z-index:4;padding:8px 18px;border-radius:10px;background:rgba(216,192,122,.95);color:#171a10;font-weight:800;font-size:13px;letter-spacing:.06em;opacity:0;transition:opacity .2s;pointer-events:none}
body.clean #dot,body.clean #act,body.clean #toast,body.clean #stops{display:none}`
  document.head.appendChild(style)
  const dot = document.createElement('div')
  dot.id = 'dot'
  const act = document.createElement('div')
  act.id = 'act'
  const toastEl = document.createElement('div')
  toastEl.id = 'toast'
  document.body.append(dot, act, toastEl)
  let toastT = 0
  let actText = ''
  const say = (m) => {
    toastEl.textContent = m
    toastEl.style.opacity = '1'
    toastT = 1.8
  }

  const skin = new THREE.MeshStandardMaterial({ color: '#c08a63', roughness: 0.75 })
  const sleeve = new THREE.MeshStandardMaterial({ color: '#25445c', roughness: 0.92 })
  const hands = new THREE.Group()
  const arms = []
  for (const s of [-1, 1]) {
    const g = new THREE.Group()
    const fore = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.5), sleeve)
    fore.position.set(0, 0, -0.25)
    const cuff = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.08), new THREE.MeshStandardMaterial({ color: '#d9d2c2', roughness: 0.8 }))
    cuff.position.set(0, 0, -0.48)
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.075, 0.18), skin)
    hand.position.set(0, -0.005, -0.61)
    const thumb = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.05, 0.085), skin)
    thumb.position.set(s * 0.058, 0.012, -0.59)
    g.add(fore, cuff, hand, thumb)
    g.position.set(s * 0.255, -0.29, -0.12)
    g.rotation.set(-0.34, s * 0.1, s * -0.05)
    hands.add(g)
    arms.push(g)
  }
  camera.add(hands)
  // first person is not the show any more: two box forearms floated in the
  // bottom of the picture and read as white bricks. The arms stay built, so a
  // future camera can use them, but they are not drawn.
  hands.visible = false
  scene.add(camera)
  hands.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = false
    o.receiveShadow = false
    o.frustumCulled = false
  })

  // the front doors, swinging on their hinges
  const entry = worldData.entry || null
  const doorMat = new THREE.MeshStandardMaterial({ color: '#b9d2dd', roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.4, side: THREE.DoubleSide })
  const metalMat = new THREE.MeshStandardMaterial({ color: '#8b9096', roughness: 0.38, metalness: 0.7 })
  const hinges = []
  if (entry) {
    const ang = Math.atan2(-entry.dz, entry.dx)
    for (const s of [-1, 1]) {
      const hinge = new THREE.Group()
      hinge.position.set(entry.mx + entry.nx * 0.5 + entry.dx * s * 4.45, 0, entry.mz + entry.nz * 0.5 + entry.dz * s * 4.45)
      hinge.rotation.y = ang
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(2.9, 3.45, 0.09), metalMat)
      leaf.position.set(-s * 1.45, 1.73, 0)
      const glass = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3.05, 0.05), doorMat)
      glass.position.set(-s * 1.45, 1.75, 0.02)
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.0, 8), metalMat)
      bar.position.set(-s * 2.5, 1.12, 0.09)
      hinge.add(leaf, glass, bar)
      scene.add(hinge)
      hinges.push({ hinge, s, ang })
    }
  }
  let doorOpen = 0
  let doorGoal = 0

  // a football on the turf, a tennis ball and a racket on the courts
  const ballTex = (() => {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 256
    const c = cv.getContext('2d')
    c.fillStyle = '#f6f4ec'
    c.fillRect(0, 0, 256, 256)
    c.fillStyle = '#23272b'
    for (const [x, y] of [[64, 70], [190, 58], [128, 150], [44, 205], [210, 208]]) {
      c.beginPath()
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2 - Math.PI / 2
        c.lineTo(x + Math.cos(a) * 26, y + Math.sin(a) * 26)
      }
      c.fill()
    }
    const t = new THREE.CanvasTexture(cv)
    t.encoding = THREE.sRGBEncoding
    return t
  })()
  const ballMat = new THREE.MeshStandardMaterial({ map: ballTex, roughness: 0.5 })
  const ball = { p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0.35, rest: 0.42 }
  const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(0.35, 26, 18), ballMat)
  ballMesh.castShadow = true
  scene.add(ballMesh)

  const tennis = { p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0.11, rest: 0.12 }
  const tennisMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 18, 14), new THREE.MeshStandardMaterial({ color: '#d8e23a', roughness: 0.65 }))
  tennisMesh.castShadow = true
  scene.add(tennisMesh)

  const racket = new THREE.Group()
  {
    const frame = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 26), metalMat)
    frame.rotation.x = Math.PI / 2
    const strings = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 20),
      new THREE.MeshStandardMaterial({ color: '#e8e6dc', roughness: 0.8, transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
    )
    strings.rotation.x = -Math.PI / 2
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.045, 0.42), metalMat)
    shaft.position.set(0, 0, 0.34)
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.18), new THREE.MeshStandardMaterial({ color: '#8a2f33', roughness: 0.85 }))
    grip.position.set(0, 0, 0.6)
    racket.add(frame, strings, shaft, grip)
  }
  racket.position.set(0.36, -0.32, -0.74)
  racket.rotation.set(-0.45, 0.2, -0.25)
  racket.scale.setScalar(0.8)
  racket.visible = false
  // the racket hangs off the camera, not the hidden arms, or picking it up
  // would show nothing
  camera.add(racket)

  // put the kit on the real pitches
  const pick = (pred) => DATA.polys.find(pred)
  const turf = pick((p) => p.k === 'american_football') || pick((p) => p.k === 'lacrosse') || pick((p) => p.k === 'athletics')
  const courts = DATA.polys.filter((p) => p.k === 'tennis')
  const tc = courts.length ? bboxOfPts(courts[0].pts) : null
  const tf = turf ? bboxOfPts(turf.pts) : null
  if (tf) {
    ball.p.set(tf.cx, 0.42, tf.cz)
    tennis.p.set(tf.cx, 0.12, tf.cz + 4)
  }
  if (tc) {
    tennis.p.set(tc.cx, 0.12, tc.cz)
  }
  ballMesh.position.copy(ball.p)
  tennisMesh.position.copy(tennis.p)
  const racketSpot = tc ? new THREE.Vector3(tc.x1 + 2.5, 0.1, tc.cz) : new THREE.Vector3(0, 0.1, 0)
  let hasRacket = false
  let swing = 0
  let vT = 0

  function bboxOfPts(pts) {
    let x1 = Infinity, z1 = Infinity, x2 = -Infinity, z2 = -Infinity
    for (const [x, z] of pts) {
      x1 = Math.min(x1, x)
      x2 = Math.max(x2, x)
      z1 = Math.min(z1, z)
      z2 = Math.max(z2, z)
    }
    return { x1, z1, x2, z2, cx: (x1 + x2) / 2, cz: (z1 + z2) / 2, w: x2 - x1, d: z2 - z1 }
  }

  const distTo = (v, r = 0) => Math.hypot(P.x - v.x, P.z - v.z) - r
  const nearDoors = () => (entry ? distTo({ x: entry.mx, z: entry.mz }) < 3.6 : false)

  const prompt = () => {
    if (!running) return ''
    if (nearDoors()) return doorGoal ? '<b>E</b> close the doors' : '<b>E</b> open the doors'
    if (!hasRacket && distTo(racketSpot) < 2.6) return '<b>E</b> pick up the racket'
    if (hasRacket && distTo(tennis.p) < 2.6) return '<b>Click</b> hit the ball'
    if (distTo(ball.p) < 2.4) return '<b>Click</b> kick the ball'
    if (hasRacket && distTo(tennis.p) < 6) return '<b>Click</b> swing'
    return ''
  }

  const forward = new THREE.Vector3()
  const kick = (b, power, up) => {
    forward.set(Math.sin(P.yaw), 0, Math.cos(P.yaw))
    b.v.set(forward.x * power, up, forward.z * power)
  }

  window.addEventListener('keydown', (ev) => {
    if (ev.code !== 'KeyE' || !running) return
    if (nearDoors()) {
      doorGoal = doorGoal ? 0 : 1
      say(doorGoal ? 'DOORS OPEN' : 'DOORS SHUT')
    } else if (!hasRacket && distTo(racketSpot) < 2.6) {
      hasRacket = true
      racket.visible = true
      say('RACKET')
    }
  })

  window.addEventListener('mousedown', () => {
    if (!locked || !running) return
    swing = 1
    if (hasRacket && distTo(tennis.p) < 2.8) {
      kick(tennis, 11, 3.2)
      say('FOREHAND')
    } else if (!hasRacket && distTo(ball.p) < 2.6) {
      kick(ball, 9, 4.2)
      say('KICK')
    }
  })

  const step = (b, mesh, dt, drag) => {
    b.v.y -= 21 * dt
    b.p.addScaledVector(b.v, dt)
    if (b.p.y < b.rest) {
      b.p.y = b.rest
      if (Math.abs(b.v.y) > 1.2) b.v.y = -b.v.y * 0.42
      else b.v.y = 0
      b.v.x *= drag
      b.v.z *= drag
      if (Math.hypot(b.v.x, b.v.z) < 0.05) b.v.set(0, 0, 0)
    }
    mesh.position.copy(b.p)
    const spin = Math.hypot(b.v.x, b.v.z) * dt
    mesh.rotation.x += spin / b.r
  }

  let last = performance.now()
  function playFrame(now) {
    if (dead) return
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    doorOpen += (doorGoal - doorOpen) * Math.min(1, dt * 6)
    for (const h of hinges) h.hinge.rotation.y = h.ang + h.s * 1.82 * doorOpen
    vT += dt * (keys.size ? 9 : 2.4)
    const bob = Math.sin(vT) * (keys.size ? 0.012 : 0.004)
    const sw = swing * Math.sin((1 - swing) * 3.1) * 0.55
    arms.forEach((g, i) => {
      g.position.y = -0.29 + bob + sw * 0.12
      g.rotation.x = -0.34 - sw
      g.position.z = -0.12 - swing * 0.12 + (i ? 0.01 : 0)
    })
    if (swing > 0) swing = Math.max(0, swing - dt * 3.4)
    if (hasRacket) {
      racket.position.set(0.36 - swing * 0.14, -0.32 - swing * 0.12, -0.74 - swing * 0.22)
      racket.rotation.set(-0.45 - swing * 1.1, 0.2, -0.25)
    }
    if (running) {
      // a rolling ball needs a fresh shadow map, or its shadow stands still
      if (ball.v.lengthSq() > 0.04 || tennis.v.lengthSq() > 0.04) sun.shadow.needsUpdate = true
      step(ball, ballMesh, dt, 0.975)
      step(tennis, tennisMesh, dt, 0.985)
      // the prompt is the same string on most frames: only a change costs a
      // parse of the HTML
      const said = prompt()
      if (said !== actText) {
        actText = said
        act.innerHTML = said
        act.style.opacity = said ? '1' : '0'
      }
    }
    if (toastT > 0) {
      toastT -= dt
      if (toastT <= 0) toastEl.style.opacity = '0'
    }
    requestAnimationFrame(playFrame)
  }
  requestAnimationFrame(playFrame)

  window.__shs.play = {
    doors: () => (doorGoal = doorGoal ? 0 : 1),
    racket: () => ((hasRacket = true), (racket.visible = true)),
    kick: () => (kick(ball, 9, 4.2), ball.v.toArray()),
    hit: () => (kick(tennis, 9, 2), tennis.v.toArray()),
    ball: () => ball.p.toArray(),
    tennis: () => tennis.p.toArray(),
    entry: () => (entry ? [entry.mx, entry.mz] : null),
    doorOpen: () => doorOpen,
  }
}
