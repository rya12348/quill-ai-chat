import * as THREE from 'three'

/**
 * HALL MONITOR — first person.
 *
 * The fantasy: you are the one person a hallway quiets down for. So the game is
 * built around what you SEE and HEAR while walking, not around a top-down view
 * of it:
 *
 *   - You look down a real corridor. Lockers, doors that swing, posters, a
 *     trophy case, humming lights, your own footsteps.
 *   - Your attention is a cone in front of you. Students inside it straighten
 *     up and head to class. That is the whole verb, and it is why walking feels
 *     like having authority.
 *   - E is "the look": one student, instantly. Four second cooldown.
 *   - SPACE is the whistle: the whole cone turns around at once.
 *   - Problems are physical: stand in a food fight, stand in front of a cart,
 *     get close to the kid who is running.
 *
 * Performance: one shadow light, instanced lockers and lights, pixelRatio 1,
 * 30 Hz simulation, fog that hides the far end of the hall.
 */

// ------------------------------------------------------------------ constants
const HALL = { halfW: 5, z0: 0, z1: 76, h: 3.7 }
const STEP = 1 / 30
const BELL_SECONDS = 60
const PERIODS = 6
const KEY = 'ink.hallmonitor3d.v2'

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const lerp = (a, b, t) => a + (b - a) * t
const rand = (a, b) => a + Math.random() * (b - a)
const TAU = Math.PI * 2
const d2 = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz)

function mulberry(seed) {
  let a = seed >>> 0
  return function () {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const todaySeed = () => {
  const d = new Date()
  return (d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()) >>> 0
}

// ------------------------------------------------------------------- storage
const store = {
  data: { best: 0, runs: 0, seen: [], motion: true, sound: true },
  load() {
    try { const raw = localStorage.getItem(KEY); if (raw) Object.assign(this.data, JSON.parse(raw)) } catch (e) {}
  },
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)) } catch (e) {} },
}
store.load()

// --------------------------------------------------------------------- audio
const sound = {
  ac: null, master: null, hum: null,
  ready() {
    if (this.ac || !store.data.sound) return this.ac
    const Ctx = window.AudioContext || window.webkitAudioContext
    if (!Ctx) return null
    this.ac = new Ctx()
    this.master = this.ac.createGain()
    this.master.gain.value = 0.3
    this.master.connect(this.ac.destination)
    // fluorescent hum: two detuned oscillators, very quiet, runs forever
    const humGain = this.ac.createGain()
    humGain.gain.value = 0.012
    humGain.connect(this.master)
    const o1 = this.ac.createOscillator(); o1.type = 'sine'; o1.frequency.value = 118
    const o2 = this.ac.createOscillator(); o2.type = 'sine'; o2.frequency.value = 119.4
    o1.connect(humGain); o2.connect(humGain)
    o1.start(); o2.start()
    this.hum = humGain
    return this.ac
  },
  tone(freq, dur, type, gain, slide) {
    const ac = this.ready(); if (!ac || !store.data.sound) return
    const t = ac.currentTime
    const osc = ac.createOscillator(); const g = ac.createGain()
    osc.type = type || 'sine'
    osc.frequency.setValueAtTime(freq, t)
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t + dur)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(gain || 0.35, t + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(g); g.connect(this.master); osc.start(t); osc.stop(t + dur + 0.02)
  },
  noise(dur, gain, hz, q) {
    const ac = this.ready(); if (!ac || !store.data.sound) return
    const t = ac.currentTime
    const len = Math.floor(ac.sampleRate * dur)
    const buf = ac.createBuffer(1, len, ac.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len)
    const src = ac.createBufferSource(); src.buffer = buf
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = hz || 800; f.Q.value = q || 1
    const g = ac.createGain(); g.gain.value = gain || 0.25
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t)
  },
  footstep(run) { this.noise(run ? 0.09 : 0.12, run ? 0.22 : 0.12, rand(420, 720), 1.4) },
  deliver(n) { this.tone(392 * Math.pow(2, Math.min(14, n) / 12), 0.1, 'triangle', 0.26) },
  settle() { this.noise(0.18, 0.4, 700, 0.8); this.tone(140, 0.14, 'sine', 0.22) },
  bell() { this.tone(880, 0.18, 'sine', 0.3); setTimeout(() => this.tone(659, 0.3, 'sine', 0.26), 150) },
  whistle() { this.tone(1500, 0.22, 'sine', 0.16, 2400) },
  look() { this.tone(210, 0.16, 'sawtooth', 0.1, 140) },
  creak() { this.noise(0.32, 0.16, 330, 6) },
  lost() { this.tone(240, 0.24, 'square', 0.09, 80) },
  page() { this.tone(190, 0.6, 'sawtooth', 0.16, 92) },
  thud() { this.tone(70, 0.18, 'sine', 0.42, 44); this.noise(0.1, 0.3, 220, 0.8) },
}

// -------------------------------------------------------------------- render
const canvas = document.getElementById('game')
let renderer
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
} catch (err) {
  document.getElementById('fallback').classList.add('on')
  throw err
}
renderer.setPixelRatio(1)
renderer.outputEncoding = THREE.sRGBEncoding
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.0
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.setClearColor('#0d0f16', 1)

const scene = new THREE.Scene()
scene.fog = new THREE.Fog('#2a2f3c', 18, 62)
const camera = new THREE.PerspectiveCamera(68, 1.7, 0.05, 120)
camera.rotation.order = 'YXZ'

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
}
window.addEventListener('resize', resize)

// --------------------------------------------------------------------- light
scene.add(new THREE.HemisphereLight('#d7e6ff', '#8f8778', 0.7))
const sun = new THREE.DirectionalLight('#ffe7bd', 1.25)
sun.position.set(6, 12, -6)
sun.castShadow = true
sun.shadow.mapSize.set(1024, 1024)
sun.shadow.camera.left = -14
sun.shadow.camera.right = 14
sun.shadow.camera.top = 14
sun.shadow.camera.bottom = -14
sun.shadow.camera.near = 0.5
sun.shadow.camera.far = 40
sun.shadow.bias = -0.0006
sun.shadow.normalBias = 0.02
scene.add(sun)
scene.add(sun.target)
const fill = new THREE.DirectionalLight('#8fb6ff', 0.22)
fill.position.set(-8, 6, 8)
scene.add(fill)

// ----------------------------------------------------------------- materials
const MAT = {
  wall: new THREE.MeshStandardMaterial({ color: '#cdc6b6', roughness: 0.95 }),
  band: new THREE.MeshStandardMaterial({ color: '#2f4a49', roughness: 0.7 }),
  trim: new THREE.MeshStandardMaterial({ color: '#8b8578', roughness: 0.8 }),
  ceiling: new THREE.MeshStandardMaterial({ color: '#b3ad9e', emissive: '#3b382f', emissiveIntensity: 1, roughness: 1 }),
  locker: new THREE.MeshStandardMaterial({ color: '#4e7d7a', roughness: 0.55, metalness: 0.2 }),
  lockerAlt: new THREE.MeshStandardMaterial({ color: '#c7a04b', roughness: 0.5, metalness: 0.25 }),
  wood: new THREE.MeshStandardMaterial({ color: '#7a5136', roughness: 0.7 }),
  brass: new THREE.MeshStandardMaterial({ color: '#e0b357', roughness: 0.3, metalness: 0.75 }),
  dark: new THREE.MeshStandardMaterial({ color: '#24262f', roughness: 0.85 }),
  glass: new THREE.MeshStandardMaterial({ color: '#bfe3f2', roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.22 }),
  leaf: new THREE.MeshStandardMaterial({ color: '#4f8a5f', roughness: 0.9 }),
  skin: [new THREE.MeshStandardMaterial({ color: '#e8b48b', roughness: 0.9 }),
         new THREE.MeshStandardMaterial({ color: '#c98d5f', roughness: 0.9 }),
         new THREE.MeshStandardMaterial({ color: '#8a5b3b', roughness: 0.9 }),
         new THREE.MeshStandardMaterial({ color: '#f0c9a3', roughness: 0.9 })],
  shirt: ['#8fd3ff', '#ffb3c7', '#b6f2b0', '#ffd79a', '#c9b6ff', '#9ff0e0', '#ff9f8a'].map(
    (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }),
  ),
  jeans: new THREE.MeshStandardMaterial({ color: '#3b4a6b', roughness: 0.85 }),
  eye: new THREE.MeshBasicMaterial({ color: '#141821' }),
  glowWarm: new THREE.MeshStandardMaterial({ color: '#fff3cf', emissive: '#ffedbe', emissiveIntensity: 2.2, roughness: 0.5 }),
  glowRed: new THREE.MeshStandardMaterial({ color: '#ff6b8a', emissive: '#ff2f5e', emissiveIntensity: 1.8, roughness: 0.5 }),
  glowAmber: new THREE.MeshStandardMaterial({ color: '#ffb057', emissive: '#ff8a1e', emissiveIntensity: 1.4, roughness: 0.5 }),
  cart: new THREE.MeshStandardMaterial({ color: '#8fd3ff', roughness: 0.4, metalness: 0.35 }),
  poster: ['#d95f5f', '#4d8bd1', '#5fae72', '#d1a24d'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })),
}

// ------------------------------------------------------------------ textures
function floorTexture() {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 256
  const g = c.getContext('2d')
  g.fillStyle = '#a9a08b'
  g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      const v = Math.floor(Math.random() * 14)
      g.fillStyle = `rgb(${168 + v},${158 + v},${136 + v})`
      g.fillRect(i * 64 + 1, j * 64 + 1, 62, 62)
    }
  }
  g.strokeStyle = 'rgba(105,99,84,.34)'
  g.lineWidth = 2
  for (let i = 0; i <= 256; i += 64) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke()
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(4.5, 34)
  t.encoding = THREE.sRGBEncoding
  t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
  return t
}

function ceilingTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')
  g.fillStyle = '#a8a294'
  g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      const v = Math.floor(Math.random() * 8)
      g.fillStyle = `rgb(${166 + v},${160 + v},${146 + v})`
      g.fillRect(i * 128 + 2, j * 128 + 2, 124, 124)
    }
  }
  g.strokeStyle = 'rgba(120,114,100,.35)'
  g.lineWidth = 2
  for (let i = 0; i <= 256; i += 128) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke()
    g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(6, 44)
  t.encoding = THREE.sRGBEncoding
  return t
}

/** A soft blob under a pair of feet. Contact shadow is the cheapest realism. */
function blobTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30)
  grad.addColorStop(0, 'rgba(0,0,0,.55)')
  grad.addColorStop(0.55, 'rgba(0,0,0,.22)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grad
  g.fillRect(0, 0, 64, 64)
  const t = new THREE.CanvasTexture(c)
  t.encoding = THREE.sRGBEncoding
  return t
}

function signTexture(n) {
  const c = document.createElement('canvas')
  c.width = 128; c.height = 72
  const g = c.getContext('2d')
  g.fillStyle = '#1d2330'
  g.fillRect(0, 0, 128, 72)
  g.fillStyle = '#ffcf4d'
  g.fillRect(6, 6, 116, 3)
  g.fillStyle = '#f4efe2'
  g.font = '700 34px ui-monospace, monospace'
  g.textAlign = 'center'
  g.fillText(String(n).padStart(2, '0'), 64, 48)
  const t = new THREE.CanvasTexture(c)
  t.encoding = THREE.sRGBEncoding
  return t
}

function posterTexture(kind) {
  const c = document.createElement('canvas')
  c.width = 128; c.height = 180
  const g = c.getContext('2d')
  const base = MAT.poster[kind % MAT.poster.length].color
  g.fillStyle = '#' + base.getHexString()
  g.fillRect(0, 0, 128, 180)
  g.fillStyle = 'rgba(255,255,255,.85)'
  g.fillRect(14, 24, 100, 8)
  g.fillRect(14, 44, 62, 6)
  g.fillStyle = 'rgba(0,0,0,.2)'
  g.beginPath(); g.arc(64, 110, 30, 0, Math.PI * 2); g.fill()
  g.fillStyle = 'rgba(255,255,255,.7)'
  g.fillRect(14, 154, 78, 5)
  const t = new THREE.CanvasTexture(c)
  t.encoding = THREE.sRGBEncoding
  return t
}

// ---------------------------------------------------------------------- hall
const DOOR_Z = [8, 15, 22, 29, 36, 43, 50, 57, 64, 70]
const DOORS = []
const PANE = { halfW: HALL.halfW }

function buildHall() {
  const len = HALL.z1 - HALL.z0
  const midZ = (HALL.z0 + HALL.z1) / 2

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(HALL.halfW * 2, len),
    new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.45, metalness: 0.05 }),
  )
  floor.rotation.x = -Math.PI / 2
  floor.position.set(0, 0, midZ)
  floor.receiveShadow = true
  scene.add(floor)

  MAT.ceiling.map = ceilingTexture()
  MAT.ceiling.needsUpdate = true
  const ceil = new THREE.Mesh(
    new THREE.PlaneGeometry(HALL.halfW * 2, len),
    MAT.ceiling,
  )
  ceil.rotation.x = Math.PI / 2
  ceil.position.set(0, HALL.h, midZ)
  scene.add(ceil)

  // walls
  for (const side of [-1, 1]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.3, HALL.h, len), MAT.wall)
    wall.position.set(side * (HALL.halfW + 0.15), HALL.h / 2, midZ)
    wall.receiveShadow = true
    scene.add(wall)
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, len), MAT.band)
    band.position.set(side * (HALL.halfW - 0.02), 0.5, midZ)
    scene.add(band)
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, len), MAT.trim)
    rail.position.set(side * (HALL.halfW - 0.05), 1.02, midZ)
    scene.add(rail)

    // lockers, two per door gap, instanced per material
    const groups = []
    for (let z = 4; z < HALL.z1 - 2; z += 0.6) {
      const nearDoor = DOOR_Z.some((dz) => Math.abs(dz - z) < 1.6)
      if (nearDoor) continue
      groups.push(z)
    }
    const geo = new THREE.BoxGeometry(0.34, 1.85, 0.56)
    const meshA = new THREE.InstancedMesh(geo, MAT.locker, groups.length)
    const meshB = new THREE.InstancedMesh(geo, MAT.lockerAlt, 2)
    const m = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const s = new THREE.Vector3(1, 1, 1)
    const p = new THREE.Vector3()
    const altIndices = [Math.floor(groups.length * 0.34), Math.floor(groups.length * 0.72)]
    let ai = 0
    groups.forEach((z, i) => {
      p.set(side * (HALL.halfW - 0.18), 0.93, z)
      m.compose(p, q, s)
      if (altIndices.includes(i)) {
        meshB.setMatrixAt(ai++, m)
      } else {
        meshA.setMatrixAt(i, m)
      }
    })
    meshA.instanceMatrix.needsUpdate = true
    meshB.instanceMatrix.needsUpdate = true
    meshA.receiveShadow = true
    scene.add(meshA)
    scene.add(meshB)

    // handles and the dark seam between doors: one extra draw call each,
    // and the thing that makes a flat panel read as a locker bank
    const handleGeo = new THREE.BoxGeometry(0.03, 0.16, 0.03)
    const handles = new THREE.InstancedMesh(handleGeo, MAT.brass, groups.length)
    const seams = new THREE.InstancedMesh(new THREE.BoxGeometry(0.36, 1.86, 0.03), MAT.dark, groups.length)
    groups.forEach((z, i) => {
      m.compose(p.set(side * (HALL.halfW - 0.36), 1.05, z + 0.2), q, s)
      handles.setMatrixAt(i, m)
      m.compose(p.set(side * (HALL.halfW - 0.19), 0.93, z + 0.29), q, s)
      seams.setMatrixAt(i, m)
    })
    handles.instanceMatrix.needsUpdate = true
    seams.instanceMatrix.needsUpdate = true
    scene.add(handles)
    scene.add(seams)
  }

  // doors with a hinge pivot, so a student walking in swings it
  DOOR_Z.forEach((z, idx) => {
    const side = idx % 2 === 0 ? -1 : 1
    const x = side * (HALL.halfW - 0.12)
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.5, 1.35), MAT.dark)
    frame.position.set(x, 1.25, z)
    scene.add(frame)

    const pivot = new THREE.Group()
    pivot.position.set(x - side * 0.02, 0, z - 0.62)
    scene.add(pivot)
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.3, 1.2), MAT.wood)
    leaf.position.set(0, 1.15, 0.6)
    leaf.castShadow = true
    pivot.add(leaf)
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), MAT.brass)
    knob.position.set(side * -0.09, 1.05, 1.02)
    pivot.add(knob)

    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.52, 0.3),
      new THREE.MeshStandardMaterial({ map: signTexture(idx + 1), emissive: '#7c6a3a', emissiveIntensity: 0.55, roughness: 0.7 }),
    )
    sign.position.set(x - side * 0.09, 2.22, z)
    sign.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2
    scene.add(sign)

    DOORS.push({ side, x: side * (HALL.halfW - 1.0), z, pivot, open: 0 })
  })

  // ceiling strips with a soft glow plane under each
  const stripGeo = new THREE.BoxGeometry(0.5, 0.06, 1.7)
  const strips = []
  for (let z = 3; z < HALL.z1; z += 4.2) strips.push(z)
  const stripMesh = new THREE.InstancedMesh(stripGeo, MAT.glowWarm, strips.length * 2)
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const s = new THREE.Vector3(1, 1, 1)
  const p = new THREE.Vector3()
  let si = 0
  for (const z of strips) {
    for (const x of [-2, 2]) {
      m.compose(p.set(x, HALL.h - 0.04, z), q, s)
      stripMesh.setMatrixAt(si++, m)
    }
  }
  stripMesh.instanceMatrix.needsUpdate = true
  scene.add(stripMesh)

  // benches along the walls
  for (const b of [{ z: 12, side: -1 }, { z: 34, side: 1 }, { z: 55, side: -1 }]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.1, 2.0), MAT.wood)
    seat.position.set(b.side * (HALL.halfW - 0.55), 0.46, b.z)
    seat.castShadow = true; seat.receiveShadow = true
    scene.add(seat)
    for (const oz of [-0.8, 0.8]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.42, 0.08), MAT.dark)
      leg.position.set(b.side * (HALL.halfW - 0.55), 0.21, b.z + oz)
      scene.add(leg)
    }
  }

  // trophy case near the start
  const caseBase = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.0, 2.6), MAT.wood)
  caseBase.position.set(-HALL.halfW + 0.55, 0.5, 5.2)
  caseBase.castShadow = true
  scene.add(caseBase)
  const caseGlass = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.4, 2.4), MAT.glass)
  caseGlass.position.set(-HALL.halfW + 0.55, 1.7, 5.2)
  scene.add(caseGlass)
  for (let i = 0; i < 4; i++) {
    const cup = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 8), MAT.brass)
    cup.position.set(-HALL.halfW + 0.55, 1.18, 4.3 + i * 0.6)
    scene.add(cup)
  }

  // posters, alternating sides, so the corridor reads as a school
  for (let i = 0; i < 10; i++) {
    const z = 6 + i * 6.5
    const side = i % 2 === 0 ? 1 : -1
    if (DOOR_Z.some((dz) => Math.abs(dz - z) < 2)) continue
    const poster = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 0.86),
      new THREE.MeshStandardMaterial({ map: posterTexture(i), roughness: 0.95 }),
    )
    poster.position.set(side * (HALL.halfW - 0.06), 1.85, z)
    poster.rotation.y = side === 1 ? -Math.PI / 2 : Math.PI / 2
    scene.add(poster)
  }

  // planters
  for (const z of [18, 40, 62]) {
    for (const side of [-1, 1]) {
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.5, 10), MAT.dark)
      pot.position.set(side * (HALL.halfW - 0.42), 0.25, z)
      scene.add(pot)
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), MAT.leaf)
      bush.position.set(side * (HALL.halfW - 0.42), 0.62, z)
      bush.castShadow = true
      scene.add(bush)
    }
  }

  // far end wall with a clock, so the corridor has a destination
  const endWall = new THREE.Mesh(new THREE.BoxGeometry(HALL.halfW * 2, HALL.h, 0.3), MAT.wall)
  endWall.position.set(0, HALL.h / 2, HALL.z1 + 0.15)
  endWall.receiveShadow = true
  scene.add(endWall)
  const clock = new THREE.Mesh(new THREE.CircleGeometry(0.42, 28), new THREE.MeshBasicMaterial({ color: '#f4efe2' }))
  clock.position.set(0, 2.35, HALL.z1 - 0.02)
  clock.rotation.y = Math.PI
  scene.add(clock)

  // a lit window at the far end: without it the corridor dies into black, and
  // a black end reads as a rendering bug, not as depth
  const windowGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(6.2, 2.0),
    new THREE.MeshStandardMaterial({ color: '#cfe6ff', emissive: '#bcd8ff', emissiveIntensity: 0.85, roughness: 0.4 }),
  )
  windowGlass.position.set(0, 2.05, HALL.z1 - 0.04)
  windowGlass.rotation.y = Math.PI
  scene.add(windowGlass)
  for (let i = -2; i <= 2; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.0, 0.06), MAT.dark)
    bar.position.set(i * 1.4, 2.05, HALL.z1 - 0.1)
    scene.add(bar)
  }
}

buildHall()

// ---------------------------------------------------------------- characters
const bodyGeo = new THREE.CapsuleGeometry(0.2, 0.42, 4, 10)
const headGeo = new THREE.SphereGeometry(0.165, 16, 14)
const packGeo = new THREE.BoxGeometry(0.28, 0.32, 0.16)
const eyeGeo = new THREE.SphereGeometry(0.028, 8, 8)
// the leg hangs from its own top, so a hip rotation swings it like a leg
const legGeo = new THREE.BoxGeometry(0.13, 0.5, 0.15)
legGeo.translate(0, -0.25, 0)
const hairGeo = new THREE.SphereGeometry(0.172, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56)
const HAIR = ['#2a2118', '#4a3322', '#141414', '#6b4a2a', '#c8a15a'].map(
  (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95 }),
)
const blobGeo = new THREE.PlaneGeometry(1.0, 1.0)
const blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.9 })
const blobRot = -Math.PI / 2

function makeStudent(rng) {
  const g = new THREE.Group()
  const shirt = MAT.shirt[Math.floor(rng() * MAT.shirt.length)]
  const skin = MAT.skin[Math.floor(rng() * MAT.skin.length)]
  const hair = HAIR[Math.floor(rng() * HAIR.length)]

  const legL = new THREE.Mesh(legGeo, MAT.jeans)
  legL.position.set(-0.09, 0.5, 0)
  legL.castShadow = true
  const legR = legL.clone()
  legR.position.x = 0.09
  g.add(legL); g.add(legR)

  const body = new THREE.Mesh(bodyGeo, shirt)
  body.position.y = 0.86
  body.castShadow = true
  g.add(body)

  const head = new THREE.Mesh(headGeo, skin)
  head.position.y = 1.42
  head.castShadow = true
  g.add(head)

  const cap = new THREE.Mesh(hairGeo, hair)
  cap.position.y = 1.45
  cap.scale.set(1.04, 1.05, 1.04)
  g.add(cap)

  const pack = new THREE.Mesh(packGeo, MAT.jeans)
  pack.position.set(0, 0.95, -0.24)
  g.add(pack)

  const eyeL = new THREE.Mesh(eyeGeo, MAT.eye)
  eyeL.position.set(-0.058, 1.44, 0.148)
  const eyeR = eyeL.clone()
  eyeR.position.x = 0.058
  g.add(eyeL); g.add(eyeR)

  const blob = new THREE.Mesh(blobGeo, blobMat)
  blob.rotation.x = blobRot
  blob.position.y = 0.015
  g.add(blob)

  g.userData = { body, head, pack, eyeL, eyeR, legL, legR, cap, blob }
  return g
}

// -------------------------------------------------------------------- player
const P = {
  x: 0, z: 3, yaw: 0, pitch: 0,
  vx: 0, vz: 0, moving: 0, stepAt: 0,
  bob: 0, eye: 1.62,
}
const playerGroup = new THREE.Group()
scene.add(playerGroup) // not drawn; it only holds the world position for the camera

// --------------------------------------------------------------------- state
const game = {
  state: 'title',
  time: 0, period: 1, alarm: 0, score: 0,
  chain: 0, chainAt: 0, bestChain: 1,
  delivered: 0, lost: 0,
  students: [], messes: [], carts: [],
  shake: 0, hitstop: 0, acc: 0,
  spawnAt: 0, whisper: 0, lookCd: 0,
  rules: {}, rng: Math.random,
  hudAt: 0, tardyUsed: false, messAt: 0,
  cards: [], flash: 0, noise: 0,
}

const RULES = [
  { id: 'whistle', name: 'WARM WHISTLE', text: 'The whistle cooldown drops to 4 seconds.', note: 'One more breath per hall.' },
  { id: 'look', name: 'THE STARE', text: 'The look reaches 3 metres further.', note: 'You have a reputation.' },
  { id: 'longhall', name: 'PRESENCE', text: 'Your attention cone is 30% wider and longer.', note: 'Walk slower (5%).' },
  { id: 'buddy', name: 'BUDDY SYSTEM', text: 'Each delivery pulls one nearby friend along.', note: 'Great in a crowd, useless alone.' },
  { id: 'tardy', name: 'TARDY SLIP', text: 'The first student lost each period costs no alarm.', note: 'Forgives a mistake, not a habit.' },
  { id: 'clipboard', name: 'CLIPBOARD', text: 'The chain window is 50% longer.', note: 'Rewards a route, not a sprint.' },
  { id: 'radio', name: 'RADIO', text: '+15% attendance from every delivery.', note: 'One more mess each period.' },
  { id: 'nightshift', name: 'NIGHT SHIFT', text: 'The alarm fills 25% slower.', note: 'Students take 10% longer to convince.' },
]

// --------------------------------------------------------------- particles
const PARTS = 180
const partGeo = new THREE.BufferGeometry()
const partPos = new Float32Array(PARTS * 3)
const partCol = new Float32Array(PARTS * 3)
partGeo.setAttribute('position', new THREE.BufferAttribute(partPos, 3))
partGeo.setAttribute('color', new THREE.BufferAttribute(partCol, 3))
const points = new THREE.Points(partGeo, new THREE.PointsMaterial({ size: 0.09, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false }))
points.frustumCulled = false
scene.add(points)
const pool = []
for (let i = 0; i < PARTS; i++) pool.push({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 0, r: 1, g: 1, b: 1 })

function burst(x, z, color, n, y) {
  if (!store.data.motion) n = Math.min(4, n)
  const c = new THREE.Color(color)
  let made = 0
  for (const p of pool) {
    if (p.live) continue
    p.live = true
    p.x = x; p.y = y || 1; p.z = z
    const a = rand(0, TAU)
    const sp = rand(0.8, 3.4)
    p.vx = Math.cos(a) * sp; p.vz = Math.sin(a) * sp; p.vy = rand(1, 3.6)
    p.t = 0; p.life = rand(0.35, 0.8)
    p.r = c.r; p.g = c.g; p.b = c.b
    if (++made >= n) break
  }
}

function updateParticles(dt) {
  let i = 0
  for (const p of pool) {
    if (p.live) {
      p.t += dt
      p.vy -= 9 * dt
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      if (p.y < 0.06) { p.y = 0.06; p.vy *= -0.3 }
      if (p.t >= p.life) p.live = false
    }
    if (p.live) {
      partPos[i * 3] = p.x; partPos[i * 3 + 1] = p.y; partPos[i * 3 + 2] = p.z
      partCol[i * 3] = p.r; partCol[i * 3 + 1] = p.g; partCol[i * 3 + 2] = p.b
    } else {
      partPos[i * 3 + 1] = -100
      partCol[i * 3] = 0; partCol[i * 3 + 1] = 0; partCol[i * 3 + 2] = 0
    }
    i++
  }
  partGeo.attributes.position.needsUpdate = true
  partGeo.attributes.color.needsUpdate = true
}

// ------------------------------------------------------------------------ UI
const el = {
  hud: document.getElementById('hud'),
  title: document.getElementById('title'),
  bell: document.getElementById('bell'),
  bellCards: document.getElementById('bellCards'),
  bellTitle: document.getElementById('bellTitle'),
  bellSub: document.getElementById('bellSub'),
  end: document.getElementById('end'),
  score: document.getElementById('score'),
  combo: document.getElementById('combo'),
  clock: document.getElementById('clock'),
  alarm: document.getElementById('alarm'),
  period: document.getElementById('period'),
  grade: document.getElementById('grade'),
  sScore: document.getElementById('sScore'),
  sCount: document.getElementById('sCount'),
  sCombo: document.getElementById('sCombo'),
  sBest: document.getElementById('sBest'),
  endNote: document.getElementById('endNote'),
  endTitle: document.getElementById('endTitle'),
  toast: document.getElementById('toast'),
  whistle: document.getElementById('whistle'),
  cross: document.getElementById('cross'),
  prompt: document.getElementById('prompt'),
  btnSound: document.getElementById('btnSound'),
  btnMotion: document.getElementById('btnMotion'),
  btnPause: document.getElementById('btnPause'),
  loading: document.getElementById('loading'),
}
let toastTimer = 0
function toast(text, ms) {
  el.toast.textContent = text
  el.toast.classList.add('on')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.toast.classList.remove('on'), ms || 2000)
}
function show(node, on) {
  if (!node) return
  if (on) node.removeAttribute('hidden')
  else node.setAttribute('hidden', '')
}
function syncPrefs() {
  el.btnSound.setAttribute('aria-pressed', String(!!store.data.sound))
  el.btnMotion.setAttribute('aria-pressed', String(!!store.data.motion))
  // the fluorescent hum is a running oscillator, so it needs its own switch
  if (sound.hum) sound.hum.gain.value = store.data.sound ? 0.012 : 0
  if (sound.master) sound.master.gain.value = store.data.sound ? 0.3 : 0
}
el.btnSound.addEventListener('click', () => {
  store.data.sound = !store.data.sound
  store.save(); syncPrefs()
  if (store.data.sound) sound.tone(660, 0.08, 'sine', 0.26)
})
el.btnMotion.addEventListener('click', () => {
  store.data.motion = !store.data.motion
  store.save(); syncPrefs()
  toast(store.data.motion ? 'Full motion' : 'Reduced motion')
})
el.btnPause.addEventListener('click', () => {
  if (game.state === 'playing' || game.state === 'paused') togglePause()
})

function comboMultiplier(chain) {
  return Math.min(5, 1 + Math.floor((chain === undefined ? game.chain : chain) / 3) * 0.5)
}
function chainWindow() { return game.rules.clipboard ? 4.8 : 3.2 }

function syncHud(force) {
  if (!force && performance.now() - game.hudAt < 110) return
  game.hudAt = performance.now()
  el.score.firstChild.nodeValue = String(Math.round(game.score))
  el.combo.textContent = game.chain > 0 ? `CHAIN ×${comboMultiplier().toFixed(1)} · ${game.chain}` : ''
  const left = Math.max(0, BELL_SECONDS - (game.time - (game.period - 1) * BELL_SECONDS))
  el.clock.textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`
  el.alarm.style.width = `${clamp(game.alarm, 0, 100)}%`
  el.alarm.style.background = game.alarm > 66 ? '#ff6b6b' : game.alarm > 33 ? '#ffcf4d' : '#54d68a'
  el.period.textContent = `PERIOD ${game.period} / ${PERIODS}`
}

// ------------------------------------------------------------------ run flow
function resetRun() {
  game.rng = mulberry(todaySeed())
  game.time = 0; game.period = 1; game.alarm = 0; game.score = 0
  game.chain = 0; game.chainAt = 0; game.bestChain = 1
  game.delivered = 0; game.lost = 0
  game.shake = 0; game.hitstop = 0; game.acc = 0
  game.spawnAt = 0; game.whisper = 0; game.lookCd = 0
  game.rules = {}; game.tardyUsed = false; game.messAt = 0; game.cartAt = 0
  game.flash = 0; game.noise = 0
  for (const s of game.students) scene.remove(s.mesh)
  for (const m of game.messes) if (m.mesh) scene.remove(m.mesh)
  for (const c of game.carts) if (c.mesh) scene.remove(c.mesh)
  game.students = []; game.messes = []; game.carts = []
  P.x = 0; P.z = 3; P.yaw = 0; P.pitch = 0; P.vx = 0; P.vz = 0; P.bob = 0
  const first = spawnStudent(4, 9)
  first.state = 'idle'
  first.x = 1.4
}

function spawnStudent(zOff, forceZ) {
  const r = game.rng
  const mesh = makeStudent(r)
  const z = forceZ !== undefined ? forceZ : clamp(P.z + (zOff === undefined ? rand(10, 30) : zOff), 2, HALL.z1 - 2)
  const x = rand(-HALL.halfW + 1.1, HALL.halfW - 1.1)
  const s = {
    x, z, px: x, pz: z, vx: 0, vz: 0,
    state: 'wander', timer: 0, persuade: 0, target: null,
    speed: rand(0.85, 1.5), dir: rand(0, TAU), wob: r() * TAU,
    squash: 0, gone: false, mesh, runner: false, ring: null,
    skin: Math.floor(r() * 4),
  }
  mesh.position.set(x, 0, z)
  scene.add(mesh)
  game.students.push(s)
  return s
}

function spawnMess(type) {
  const r = game.rng
  const z = clamp(P.z + rand(12, 26), 4, HALL.z1 - 4)
  const side = r() < 0.5 ? -1 : 1
  const x = side * rand(1.6, 3.4)
  const group = new THREE.Group()
  if (type === 'phone') {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.3), MAT.dark)
    group.add(b)
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.24), MAT.glowRed)
    screen.rotation.x = -Math.PI / 2
    screen.position.y = 0.022
    group.add(screen)
  } else if (type === 'fight') {
    for (let i = 0; i < 3; i++) {
      const blob = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), MAT.glowAmber)
      blob.position.set(rand(-0.3, 0.3), 0.16, rand(-0.3, 0.3))
      group.add(blob)
    }
  }
  group.position.set(x, 0, z)
  scene.add(group)
  const m = { x, z, type, r: type === 'fight' ? 1.7 : 1.2, life: 0, settle: 0, wob: r() * TAU, mesh: group, dead: false }
  game.messes.push(m)
  return m
}

function spawnCart() {
  const fromFar = P.z < HALL.z1 / 2
  const z = fromFar ? HALL.z1 - 6 : 6
  const dir = fromFar ? -1 : 1
  const group = new THREE.Group()
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.62, 1.2), MAT.cart)
  box.position.y = 0.5
  box.castShadow = true
  group.add(box)
  for (const [wx, wz] of [[-0.34, -0.44], [0.34, -0.44], [-0.34, 0.44], [0.34, 0.44]]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 10), MAT.dark)
    wheel.rotation.z = Math.PI / 2
    wheel.position.set(wx, 0.13, wz)
    group.add(wheel)
  }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), MAT.glowAmber)
  lamp.position.set(0, 0.9, dir > 0 ? 0.6 : -0.6)
  group.add(lamp)
  group.position.set(rand(-2.6, 2.6), 0, z)
  scene.add(group)
  game.carts.push({ x: group.position.x, z, dir, speed: 4.4, mesh: group, dead: false })
}

// ------------------------------------------------------------------- verbs
function nearestDoor(x, z) {
  let best = DOORS[0]
  let bestD = Infinity
  for (const d of DOORS) {
    const dd = d2(x, z, d.x, d.z)
    if (dd < bestD) { bestD = dd; best = d }
  }
  return best
}

function toClass(s) {
  if (s.state === 'walk') return
  s.state = 'walk'
  s.target = nearestDoor(s.x, s.z)
  s.persuade = 1
  s.squash = 0.16
}

function deliver(s, door) {
  s.gone = true
  door.open = 1
  sound.creak()
  game.delivered += 1
  game.chain += 1
  game.chainAt = game.time
  game.bestChain = Math.max(game.bestChain, game.chain)
  const gain = (s.runner ? 24 : 12) * comboMultiplier() * (game.rules.radio ? 1.15 : 1)
  game.score += gain
  sound.deliver(game.chain)
  burst(door.x, door.z, '#ffcf4d', 10, 1.2)
  s.squash = 0.2
  game.flash = Math.min(1, game.flash + 0.12)
  if (game.rules.buddy) {
    let best = null
    let bestD = 6
    for (const o of game.students) {
      if (o === s || o.gone || o.state === 'walk') continue
      const dd = d2(o.x, o.z, s.x, s.z)
      if (dd < bestD) { bestD = dd; best = o }
    }
    if (best) toClass(best)
  }
}

function loseStudent(s) {
  s.gone = true
  game.lost += 1
  sound.lost()
  if (game.period > 1) {
    let add = game.rules.nightshift ? 5 : 7
    if (game.rules.tardy && !game.tardyUsed) { add = 0; game.tardyUsed = true }
    game.alarm = clamp(game.alarm + add, 0, 100)
    if (add > 0) burst(s.x, s.z, '#ff6b6b', 7, 1)
  }
  game.chain = 0
}

function inCone(s, range, cosHalf) {
  const dx = s.x - P.x
  const dz = s.z - P.z
  const d = Math.hypot(dx, dz) || 1
  if (d > range) return false
  const fx = Math.sin(P.yaw)
  const fz = Math.cos(P.yaw)
  return (dx * fx + dz * fz) / d > cosHalf
}

function aimTarget() {
  let best = null
  let bestScore = 0
  for (const s of game.students) {
    if (s.gone || s.state === 'walk') continue
    const dx = s.x - P.x
    const dz = s.z - P.z
    const d = Math.hypot(dx, dz)
    const range = 9 + (game.rules.look ? 3 : 0)
    if (d > range) continue
    const fx = Math.sin(P.yaw)
    const fz = Math.cos(P.yaw)
    const dot = (dx * fx + dz * fz) / (d || 1)
    if (dot < 0.86) continue
    const score = dot * 10 - d * 0.1
    if (score > bestScore) { bestScore = score; best = s }
  }
  return best
}

function doLook() {
  if (game.state !== 'playing' || game.lookCd > 0) return
  const s = aimTarget()
  if (!s) return
  game.lookCd = 4
  sound.look()
  game.flash = Math.min(1, game.flash + 0.3)
  burst(s.x, s.z, '#ffcf4d', 6, 1.3)
  s.persuade = 0
  toClass(s)
  if (s.runner) s.runner = false
}

function doWhistle() {
  if (game.state !== 'playing' || game.whisper > 0) return
  game.whisper = game.rules.whistle ? 4 : 8
  sound.whistle()
  const range = 16
  const cosHalf = 0.34
  for (const s of game.students) {
    if (s.gone || s.state === 'walk') continue
    if (inCone(s, range, cosHalf)) toClass(s)
  }
  game.flash = Math.min(1, game.flash + 0.18)
  burst(P.x + Math.sin(P.yaw) * 2, P.z + Math.cos(P.yaw) * 2, '#ffcf4d', 14, 0.6)
  toast('WHISTLE', 900)
}

// ------------------------------------------------------------------- input
const keys = new Set()
let pointerLocked = false
let dragging = false
let lastX = 0
let lastY = 0
let touchOnly = false
let touchRole = null
const touchMove = { active: false, x: 0, y: 0, ox: 0, oy: 0 }

/** Ask for pointer lock. Only ever called from a real gesture. */
function grabPointer() {
  if (touchOnly || pointerLocked || !canvas.requestPointerLock) return
  canvas.requestPointerLock()
}

canvas.addEventListener('click', (ev) => {
  sound.ready()
  if (ev && ev.pointerType === 'touch') touchOnly = true
  grabPointer()
})
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas
})
document.addEventListener('mousemove', (ev) => {
  if (!pointerLocked) return
  P.yaw -= ev.movementX * 0.0022
  P.pitch = clamp(P.pitch - ev.movementY * 0.0019, -0.62, 0.52)
})
canvas.addEventListener('pointerdown', (ev) => {
  sound.ready()
  if (pointerLocked) return
  if (ev.pointerType === 'touch') {
    // two thumbs: the left half walks, the right half looks. A mouse keeps
    // the single drag-to-look scheme it already had.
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
  P.pitch = clamp(P.pitch - (ev.clientY - lastY) * 0.003, -0.62, 0.52)
  lastX = ev.clientX
  lastY = ev.clientY
})

window.addEventListener('keydown', (ev) => {
  const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Spacebar', 'Shift'].includes(ev.key)) ev.preventDefault()
  keys.add(k)
  sound.ready()
  if (game.state === 'title' && (k === 'Enter' || k === ' ')) startRun()
  else if (game.state === 'end' && (k === 'r' || k === 'Enter')) startRun()
  else if (game.state === 'bell' && ['1', '2', '3'].includes(k)) pickCard(Number(k) - 1)
  else if (game.state === 'paused' && (k === 'Escape' || k === 'p')) togglePause()
  else if (game.state === 'playing' && (k === 'Escape' || k === 'p')) togglePause()
  else if (game.state === 'playing' && (k === ' ' || k === 'Spacebar')) doWhistle()
  else if (game.state === 'playing' && k === 'e') doLook()
})
window.addEventListener('keyup', (ev) => {
  keys.delete(ev.key.length === 1 ? ev.key.toLowerCase() : ev.key)
})
window.addEventListener('blur', () => {
  keys.clear()
  dragging = false
  if (game.state === 'playing') togglePause()
})

// -------------------------------------------------------------- flow states
function startRun() {
  sound.ready()
  resetRun()
  game.state = 'playing'
  show(el.title, false); show(el.bell, false); show(el.end, false); show(el.hud, true)
  syncHud(true)
  el.cross.style.display = 'block'
  grabPointer()
  if (!store.data.seen.includes('start')) {
    store.data.seen.push('start'); store.save()
    toast('Walk near students. They know what to do.', 3600)
  }
}

function bell() {
  sound.bell()
  game.period += 1
  if (game.period > PERIODS) return finish('dismissed')
  game.state = 'bell'
  game.tardyUsed = false
  game.messAt = 0
  const poolRules = RULES.filter((r) => !game.rules[r.id])
  game.cards = []
  while (game.cards.length < 3 && poolRules.length) {
    game.cards.push(poolRules.splice(Math.floor(game.rng() * poolRules.length), 1)[0])
  }
  if (!game.cards.length) game.cards = [RULES[0]]
  el.bellTitle.firstChild.nodeValue = `PERIOD ${game.period}`
  el.bellSub.textContent = 'Choose one rule for the next period'
  el.bellCards.innerHTML = ''
  game.cards.forEach((rule, i) => {
    const b = document.createElement('button')
    b.className = 'rule'
    b.innerHTML = `<b><span class="num">${i + 1}</span>${rule.name}</b><span>${rule.text}</span><i>${rule.note}</i>`
    b.addEventListener('click', () => pickCard(i))
    el.bellCards.appendChild(b)
  })
  show(el.bell, true)
  if (document.exitPointerLock) document.exitPointerLock()
}

function pickCard(i) {
  if (game.state !== 'bell') return
  const rule = game.cards[i]
  if (!rule) return
  game.rules[rule.id] = true
  if (!store.data.seen.includes(rule.id)) { store.data.seen.push(rule.id); store.save() }
  show(el.bell, false)
  game.state = 'playing'
  grabPointer()
  toast(`${rule.name} — in effect`, 1600)
  sound.tone(520, 0.1, 'triangle', 0.26)
}

const GRADES = [
  [1500, 'S', 'You ran that hall. Nobody noticed the bell.'],
  [1100, 'A', 'A clean six minutes. The principal would be suspicious.'],
  [800, 'B', 'Solid. The hall listened most of the time.'],
  [520, 'C', 'Half the hall, half the noise. Room to improve.'],
  [280, 'D', 'Loud bell. Quiet badge.'],
  [0, 'F', 'The hall won. It usually does the first time.'],
]

function finish(reason) {
  game.state = 'end'
  el.prompt.classList.remove('on')
  el.cross.classList.remove('hot')
  const grade = GRADES.find((g) => game.score >= g[0])
  store.data.runs += 1
  if (game.score > store.data.best) store.data.best = game.score
  store.save()
  el.grade.textContent = grade[1]
  el.grade.style.color = grade[1] === 'S' ? '#ffcf4d' : grade[1] === 'A' ? '#54d68a' : grade[1] === 'F' ? '#ff6b6b' : '#f3f0e9'
  el.sScore.textContent = String(Math.round(game.score))
  el.sCount.textContent = String(game.delivered)
  el.sCombo.textContent = `×${comboMultiplier(game.bestChain)}`
  el.sBest.textContent = String(store.data.best)
  el.endTitle.textContent = reason === 'alarm' ? 'PAGED TO THE OFFICE' : 'DISMISSED'
  el.endNote.textContent = reason === 'alarm' ? 'The alarm filled up. The office called. Next time, quieter.' : grade[2]
  if (reason === 'alarm') sound.page()
  show(el.end, true)
  show(el.hud, false)
  el.cross.style.display = 'none'
  if (document.exitPointerLock) document.exitPointerLock()
}

function togglePause() {
  if (game.state === 'playing') {
    game.state = 'paused'
    toast('Paused — press P or Esc', 60000)
    if (document.exitPointerLock) document.exitPointerLock()
  } else if (game.state === 'paused') {
    game.state = 'playing'
    grabPointer()
    el.toast.classList.remove('on')
  }
}

// ---------------------------------------------------------------------- sim
function update(dt) {
  game.time += dt
  game.flash = Math.max(0, game.flash - dt * 2.4)
  game.lookCd = Math.max(0, game.lookCd - dt)
  game.whisper = Math.max(0, game.whisper - dt)

  // ---- walking
  let fwd = 0
  let strafe = 0
  if (keys.has('w') || keys.has('ArrowUp')) fwd += 1
  if (keys.has('s') || keys.has('ArrowDown')) fwd -= 1
  if (keys.has('d') || keys.has('ArrowRight')) strafe += 1
  if (keys.has('a') || keys.has('ArrowLeft')) strafe -= 1
  if (touchMove.active) {
    strafe += touchMove.x
    fwd += touchMove.y
  }
  const running = keys.has('Shift')
  let speed = running ? 4.3 : 2.5
  if (game.rules.longhall) speed *= 0.95
  const fx = Math.sin(P.yaw)
  const fz = Math.cos(P.yaw)
  const rx = Math.cos(P.yaw)
  const rz = -Math.sin(P.yaw)
  let mx = fx * fwd + rx * strafe
  let mz = fz * fwd + rz * strafe
  const ml = Math.hypot(mx, mz)
  if (ml > 0) { mx /= ml; mz /= ml }

  P.x = clamp(P.x + mx * speed * dt, -HALL.halfW + 0.55, HALL.halfW - 0.55)
  P.z = clamp(P.z + mz * speed * dt, 1.2, HALL.z1 - 1.2)
  const movingNow = ml > 0
  P.moving = movingNow ? 1 : 0
  if (movingNow) {
    P.stepAt -= dt * (running ? 1.9 : 1.25)
    if (P.stepAt <= 0) { P.stepAt = 0.5; sound.footstep(running) }
    P.bob += dt * (running ? 11 : 7)
  }

  // ---- clock
  if (game.time >= game.period * BELL_SECONDS && game.period <= PERIODS) { bell(); return }

  // ---- spawn
  const cap = 10 + game.period * 3
  const interval = Math.max(0.45, 1.5 - game.period * 0.16)
  game.spawnAt -= dt
  if (game.spawnAt <= 0 && game.students.filter((s) => !s.gone).length < cap) {
    game.spawnAt = interval
    const s = spawnStudent()
    const roll = game.rng()
    if (game.period >= 2 && roll > 0.82) { s.runner = true; s.speed = 4.2; s.state = 'run' }
    else if (game.period >= 3 && roll > 0.62) {
      // a phone circle: two friends standing together
      s.state = 'idle'
      const friend = spawnStudent(0, s.z + rand(-1.2, 1.2))
      friend.state = 'idle'
      friend.x = clamp(s.x + rand(-1.2, 1.2), -HALL.halfW + 1, HALL.halfW - 1)
    }
  }

  // ---- messes and carts
  const periodTime = game.time - (game.period - 1) * BELL_SECONDS
  const wanted = game.period === 1 ? (periodTime > 42 ? 1 : 0) : Math.min(3, game.period - 1 + (game.rules.radio ? 1 : 0))
  if (game.messes.length < wanted && periodTime > 6 && game.time - game.messAt > 16) {
    spawnMess(game.period > 2 && game.rng() < 0.45 ? 'fight' : 'phone')
    game.messAt = game.time
  }
  if (game.period >= 3 && periodTime > 20 && !game.carts.length && game.cartAt !== game.period) {
    spawnCart()
    game.cartAt = game.period
  }

  for (const m of game.messes) {
    m.life += dt
    m.wob += dt
    const d = d2(m.x, m.z, P.x, P.z)
    if (d < m.r + 0.7) {
      m.settle += dt
      if (m.settle > (m.type === 'fight' ? 1.5 : 1.1)) {
        m.dead = true
        game.score += 20
        game.hitstop = 0.04
        game.shake = Math.max(game.shake, 0.3)
        sound.settle()
        burst(m.x, m.z, '#ffffff', 12, 0.8)
        toast('SETTLED +20', 900)
      }
    } else {
      m.settle = Math.max(0, m.settle - dt * 0.8)
    }
  }
  for (const m of game.messes) if (m.dead && m.mesh) scene.remove(m.mesh)
  game.messes = game.messes.filter((m) => !m.dead)

  for (const c of game.carts) {
    c.z += c.dir * c.speed * dt
    c.mesh.position.z = c.z
    const ahead = (P.z - c.z) * c.dir
    const lateral = Math.abs(P.x - c.x)
    if (ahead > -1 && ahead < 2.2 && lateral < 1.1) {
      c.dead = true
      game.score += 20
      game.shake = Math.max(game.shake, 0.45)
      sound.thud()
      burst(c.x, c.z, '#8fd3ff', 10, 0.8)
      toast('CART STOPPED +20', 1100)
    }
    if (c.z < 1 || c.z > HALL.z1 - 1) c.dead = true
    if (c.dead && c.mesh) scene.remove(c.mesh)
  }
  game.carts = game.carts.filter((c) => !c.dead)

  // ---- students
  const coneRange = 5.6 * (game.rules.longhall ? 1.3 : 1)
  const coneCos = game.rules.longhall ? 0.62 : 0.7
  for (const s of game.students) {
    if (s.gone) continue
    s.px = s.x
    s.pz = s.z
    s.wob += dt * 8
    s.squash = Math.max(0, s.squash - dt)
    const near = d2(s.x, s.z, P.x, P.z)

    if (s.state === 'walk' && s.target) {
      const dx = s.target.x - s.x
      const dz = s.target.z - s.z
      const dl = Math.hypot(dx, dz) || 1
      s.x += (dx / dl) * 3.4 * dt
      s.z += (dz / dl) * 3.4 * dt
      if (dl < 0.9) deliver(s, s.target)
      continue
    }

    if (s.state === 'run') {
      // a hall runner: they sprint until they are close to you, then give up
      const dx = s.x - P.x
      const dz = s.z - P.z
      const dl = Math.hypot(dx, dz) || 1
      if (dl < 2.4 || (game.whisper > 0 && dl < 14)) {
        s.runner = false
        toClass(s)
        toast('CAUGHT THE RUNNER', 1000)
        continue
      }
      s.x += (dx / dl) * s.speed * dt
      s.z += (dz / dl) * s.speed * dt
      if (s.z < 3 || s.z > HALL.z1 - 3) s.state = 'wander'
      continue
    }

    const seen = inCone(s, coneRange, coneCos)
    if (seen) {
      // standing in front of someone is enough, whether they were walking,
      // waiting, or pretending not to see you
      const need = 1.15 * (game.rules.nightshift ? 1.1 : 1)
      s.persuade += dt / need
      if (s.persuade >= 1) toClass(s)
    } else if (s.state === 'wander') {
      s.persuade = Math.max(0, s.persuade - dt * 0.4)
      s.dir += rand(-1.2, 1.2) * dt
      s.x += Math.cos(s.dir) * s.speed * 0.5 * dt
      s.z += Math.sin(s.dir) * s.speed * 0.5 * dt
      if (s.x < -HALL.halfW + 1 || s.x > HALL.halfW - 1) s.dir = Math.PI - s.dir
      if (s.z < 3 || s.z > HALL.z1 - 3) s.dir = -s.dir
    } else if (s.state === 'idle') {
      // standing around: after a while, they drift off. The patience clock is
      // advanced once, by the shared timer below, not here as well.
      if (s.timer > 22) {
        s.state = 'wander'
      }
    }

    if (game.period > 1) {
      s.timer += dt
      if (s.timer > 30 && s.state !== 'walk') loseStudent(s)
    }
  }
  for (const s of game.students) if (s.gone && s.mesh) scene.remove(s.mesh)
  game.students = game.students.filter((s) => !s.gone)

  if (game.period > 1) {
    const fights = game.messes.filter((m) => m.type === 'fight').length
    if (fights) game.alarm = clamp(game.alarm + dt * fights * (game.rules.nightshift ? 0.8 : 1.1), 0, 100)
  }
  if (game.alarm >= 100) return finish('alarm')

  if (game.chain > 0 && game.time - game.chainAt > chainWindow()) game.chain = 0

  updateParticles(dt)
  game.shake = Math.max(0, game.shake - dt * 1.2)
  syncHud()

  // the reticle says what E would do
  const target = aimTarget()
  el.cross.classList.toggle('hot', !!target && game.lookCd <= 0)
  el.prompt.classList.toggle('on', !!target && game.lookCd <= 0)
}

// ------------------------------------------------------------------ visuals
const clockT = { t: 0 }

function visual(dt, alpha) {
  clockT.t += dt
  const t = clockT.t

  // camera: eye height with a walk bob that is a little heavy, like a person
  const motion = !!store.data.motion
  const bobY = motion && P.moving ? Math.sin(P.bob) * 0.035 : Math.sin(t * 1.6) * 0.004
  const bobX = motion && P.moving ? Math.cos(P.bob * 0.5) * 0.018 : 0
  const shake = game.shake > 0 && motion ? rand(-game.shake, game.shake) * 0.05 : 0

  // a tiny roll into strides sells the walk more than the bob does
  const roll = motion && P.moving ? Math.sin(P.bob * 0.5) * 0.006 : 0
  camera.position.set(P.x + bobX, P.eye + bobY + shake, P.z)
  camera.rotation.set(P.pitch, P.yaw + Math.PI, roll)

  sun.position.set(P.x + 3, 14, P.z + 4)
  sun.target.position.set(P.x, 0, P.z + 1)
  sun.target.updateMatrixWorld()

  // doors
  for (const d of DOORS) {
    d.open = Math.max(0, d.open - dt * 1.6)
    d.pivot.rotation.y = -d.side * d.open * 1.15
  }

  // students
  for (const s of game.students) {
    const g = s.mesh
    if (!g) continue
    // beyond the fog nobody can see them, so nobody pays to draw them
    g.visible = d2(s.x, s.z, P.x, P.z) < 42
    g.position.x = lerp(s.px, s.x, alpha)
    g.position.z = lerp(s.pz, s.z, alpha)
    const walking = s.state === 'walk' || s.state === 'run' || s.state === 'wander'
    const bob = walking ? Math.abs(Math.sin(s.wob * 1.4)) * 0.04 : Math.sin(s.wob * 0.5) * 0.008
    g.position.y = bob
    const dx = g.position.x - P.x
    const dz = g.position.z - P.z
    const dd = Math.hypot(dx, dz)
    // close students look at you. that is the whole horror of a hall monitor.
    if (dd < 7) {
      const want = Math.atan2(dx, dz)
      let diff = ((want - g.rotation.y + Math.PI) % TAU) - Math.PI
      if (diff < -Math.PI) diff += TAU
      g.rotation.y += diff * 0.12
    } else if (walking) {
      const want = Math.atan2(s.x - s.px || Math.cos(s.dir), s.z - s.pz || Math.sin(s.dir))
      let diff = ((want - g.rotation.y + Math.PI) % TAU) - Math.PI
      if (diff < -Math.PI) diff += TAU
      g.rotation.y += diff * 0.08
    }
    const sq = s.squash > 0 ? 1 + s.squash * 1.2 : 1
    g.userData.body.scale.set(1 / sq, sq, 1 / sq)
    const swing = walking ? Math.sin(s.wob * 1.4) * 0.6 : 0
    g.userData.legL.rotation.x = swing
    g.userData.legR.rotation.x = -swing
    if (s.persuade > 0 && s.persuade < 1) {
      if (!s.ring) {
        s.ring = new THREE.Mesh(
          new THREE.RingGeometry(0.28, 0.34, 20),
          new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }),
        )
        s.ring.rotation.x = -Math.PI / 2
        s.ring.position.y = 0.03
        g.add(s.ring)
      }
      s.ring.scale.setScalar(0.7 + s.persuade * 0.7)
      s.ring.material.opacity = 0.2 + s.persuade * 0.55
      s.ring.visible = true
    } else if (s.ring) {
      s.ring.visible = false
    }
  }

  // messes breathe so they draw the eye
  for (const m of game.messes) {
    if (!m.mesh) continue
    m.mesh.rotation.y = Math.sin(m.wob) * 0.2
    const k = clamp(m.settle / (m.type === 'fight' ? 1.5 : 1.1), 0, 1)
    m.mesh.scale.setScalar(1 + k * 0.15)
  }

  // a warm flash on delivery, drawn as a full-screen tint
  if (game.flash > 0.01) {
    renderer.toneMappingExposure = 1.0 + game.flash * 0.16
  } else {
    renderer.toneMappingExposure = 1.0
  }
}

// ---------------------------------------------------------------------- loop
let last = performance.now()
let firstFrame = true

function frame(now) {
  const raw = Math.min(0.1, (now - last) / 1000)
  last = now
  if (game.state === 'playing') {
    if (game.hitstop > 0) game.hitstop -= raw
    else {
      game.acc += raw
      let guard = 0
      while (game.acc >= STEP && guard < 5) {
        update(STEP)
        game.acc -= STEP
        guard++
      }
    }
  }
  visual(raw, clamp(game.acc / STEP, 0, 1))
  // paused should look paused, not just sound paused
  if (game.state === 'paused') renderer.toneMappingExposure = 0.4
  renderer.render(scene, camera)
  if (firstFrame) {
    firstFrame = false
    el.loading.classList.add('gone')
  }
  requestAnimationFrame(frame)
}

// ---------------------------------------------------------------------- boot
document.getElementById('btnStart').addEventListener('click', startRun)
document.getElementById('btnAgain').addEventListener('click', startRun)
syncPrefs()
resize()
resetRun()
game.state = 'title'
camera.position.set(P.x, P.eye, P.z)
camera.rotation.set(0, Math.PI, 0)
requestAnimationFrame(frame)

window.__hall3d = {
  get state() { return game.state },
  get score() { return game.score },
  get period() { return game.period },
  get students() { return game.students.length },
  get calls() { return renderer.info.render.calls },
  get tris() { return renderer.info.render.triangles },
  get pos() { return { x: P.x, z: P.z, yaw: P.yaw } },
  skip() { game.time = game.period * BELL_SECONDS - 0.01 },
  start: startRun,
  key(k) { keys.add(k) },
  unkey(k) { keys.delete(k) },
  setPos(x, z) { P.x = x; P.z = z },
  look(yaw) { P.yaw = yaw },
}
