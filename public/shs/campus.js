/**
 * Simsbury High School, rebuilt by hand.
 *
 * Everything here is geometry and canvas paint: brick, glass, turf, the
 * six tennis courts, Holden Field and its track, the parking lot, the pond,
 * and the inside of the building -- lobby, main hall, classrooms, gym,
 * auditorium, cafeteria and library. No downloaded models.
 *
 * The module returns the two scene groups (outdoor, indoor), the solid
 * boxes the player and the students collide with, a few walking paths, and
 * the shapes the minimap draws.
 */
import * as THREE from 'three'

const TAU = Math.PI * 2

/* ------------------------------------------------------------------ */
/* canvas textures                                                     */
/* ------------------------------------------------------------------ */

function canvas(size, w = size, h = size) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')]
}

function tex(c, repeatX = 1, repeatY = 1) {
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeatX, repeatY)
  t.anisotropy = 4
  t.encoding = THREE.sRGBEncoding
  return t
}

function noise(ctx, w, h, amount, dark = true) {
  for (let i = 0; i < amount; i++) {
    const a = Math.random() * 0.08
    ctx.fillStyle = dark ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`
    ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3)
  }
}

function brickTexture() {
  const [c, x] = canvas(512)
  x.fillStyle = '#8d4b3a'
  x.fillRect(0, 0, 512, 512)
  const bw = 64
  const bh = 26
  for (let row = 0; row < 512 / bh; row++) {
    const off = row % 2 ? bw / 2 : 0
    for (let col = -1; col < 512 / bw + 1; col++) {
      const v = Math.random() * 0.16 - 0.08
      x.fillStyle = `rgb(${150 + v * 120}, ${79 + v * 70}, ${61 + v * 50})`
      x.fillRect(col * bw + off + 2, row * bh + 2, bw - 4, bh - 4)
    }
  }
  noise(x, 512, 512, 2200)
  return tex(c, 1, 1)
}

function concreteTexture() {
  const [c, x] = canvas(512)
  x.fillStyle = '#b9b7b0'
  x.fillRect(0, 0, 512, 512)
  noise(x, 512, 512, 5000)
  x.strokeStyle = 'rgba(70,70,70,.35)'
  x.lineWidth = 3
  for (let i = 0; i <= 512; i += 128) {
    x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.stroke()
    x.beginPath(); x.moveTo(0, i); x.lineTo(512, i); x.stroke()
  }
  return tex(c)
}

function asphaltTexture() {
  const [c, x] = canvas(512)
  x.fillStyle = '#4b4d50'
  x.fillRect(0, 0, 512, 512)
  noise(x, 512, 512, 9000)
  noise(x, 512, 512, 2600, false)
  return tex(c)
}

function grassTexture(base = '#3f6b35', light = '#4a763a') {
  const [c, x] = canvas(512)
  x.fillStyle = base
  x.fillRect(0, 0, 512, 512)
  // mown stripes, six on a tile
  for (let i = 0; i < 6; i++) {
    x.fillStyle = i % 2 ? light : base
    x.fillRect(0, i * (512 / 6), 512, 512 / 6)
  }
  for (let i = 0; i < 12000; i++) {
    x.fillStyle = Math.random() > 0.5 ? 'rgba(30,50,20,.10)' : 'rgba(180,200,140,.08)'
    x.fillRect(Math.random() * 512, Math.random() * 512, 2, 3)
  }
  return tex(c)
}

function turfTexture() {
  const [c, x] = canvas(1024)
  x.fillStyle = '#3f7a44'
  x.fillRect(0, 0, 1024, 1024)
  for (let i = 0; i < 8; i++) {
    x.fillStyle = i % 2 ? '#437f48' : '#3b7440'
    x.fillRect(0, i * 128, 1024, 128)
  }
  noise(x, 1024, 1024, 9000, false)
  noise(x, 1024, 1024, 4000)
  return tex(c)
}

function trackTexture() {
  const [c, x] = canvas(1024)
  x.fillStyle = '#b4553c'
  x.fillRect(0, 0, 1024, 1024)
  noise(x, 1024, 1024, 12000)
  x.strokeStyle = 'rgba(255,255,255,.75)'
  x.lineWidth = 3
  // eight lane lines on an oval
  for (let i = 0; i < 9; i++) {
    x.beginPath()
    x.ellipse(512, 512, 150 + i * 24, 240 + i * 24, 0, 0, TAU)
    x.stroke()
  }
  return tex(c)
}

function courtTexture() {
  const [c, x] = canvas(1024)
  x.fillStyle = '#2f6f52'
  x.fillRect(0, 0, 1024, 1024)
  const cw = 330
  const ch = 470
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 2; j++) {
      const ox = 14 + i * 340
      const oy = 22 + j * 488
      x.fillStyle = '#3f7fa8'
      x.fillRect(ox, oy, cw, ch)
      x.strokeStyle = '#f4f7f5'
      x.lineWidth = 4
      x.strokeRect(ox + 24, oy + 24, cw - 48, ch - 48) // singles
      x.strokeRect(ox + 8, oy + 8, cw - 16, ch - 16) // doubles
      x.beginPath(); x.moveTo(ox + 24, oy + ch / 2); x.lineTo(ox + cw - 24, oy + ch / 2); x.stroke()
      x.beginPath(); x.moveTo(ox + cw / 2, oy + 24); x.lineTo(ox + cw / 2, oy + ch / 2 - 60); x.stroke()
      x.beginPath(); x.moveTo(ox + cw / 2, oy + ch / 2 + 60); x.lineTo(ox + cw / 2, oy + ch - 24); x.stroke()
      x.beginPath(); x.moveTo(ox + cw / 2 - 90, oy + 24); x.lineTo(ox + cw / 2 - 90, oy + ch / 2); x.stroke()
      x.beginPath(); x.moveTo(ox + cw / 2 + 90, oy + 24); x.lineTo(ox + cw / 2 + 90, oy + ch / 2); x.stroke()
      x.beginPath(); x.moveTo(ox + cw / 2 - 90, oy + ch - 24); x.lineTo(ox + cw / 2 - 90, oy + ch / 2); x.stroke()
      x.beginPath(); x.moveTo(ox + cw / 2 + 90, oy + ch - 24); x.lineTo(ox + cw / 2 + 90, oy + ch / 2); x.stroke()
    }
  }
  return tex(c)
}

function diamondTexture() {
  const [c, x] = canvas(1024)
  x.fillStyle = '#557a40'
  x.fillRect(0, 0, 1024, 1024)
  noise(x, 1024, 1024, 12000)
  // infield dirt: a square rotated 45deg around the home plate corner
  x.save()
  x.translate(170, 854)
  x.rotate(-Math.PI / 4)
  x.fillStyle = '#a9835b'
  x.fillRect(-40, -40, 700, 700)
  x.restore()
  x.strokeStyle = 'rgba(255,255,255,.8)'
  x.lineWidth = 5
  x.beginPath()
  x.moveTo(170, 854) // home
  x.lineTo(640, 384) // first
  x.lineTo(170, -86 + 940) // second (off tile, clipped)
  x.stroke()
  x.beginPath(); x.moveTo(170, 854); x.lineTo(640, 384); x.stroke()
  x.beginPath(); x.moveTo(640, 384); x.lineTo(1100, 854 - 470); x.stroke()
  // bases
  x.fillStyle = '#ffffff'
  for (const [bx, by] of [[170, 854], [640, 384], [1100, 854 - 470 + 470 - 470], [1100, 854]]) {
    x.fillRect(bx - 10, by - 10, 20, 20)
  }
  // mound
  x.fillStyle = '#b08a61'
  x.beginPath(); x.arc(640, 620, 42, 0, TAU); x.fill()
  return tex(c)
}

function windowTexture() {
  const [c, x] = canvas(128, 192)
  const g = x.createLinearGradient(0, 0, 0, 192)
  g.addColorStop(0, '#5d7f95')
  g.addColorStop(0.45, '#2f4a5c')
  g.addColorStop(1, '#22343f')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 192)
  x.fillStyle = 'rgba(230,240,250,.18)'
  x.beginPath(); x.moveTo(0, 0); x.lineTo(128, 0); x.lineTo(0, 130); x.fill()
  x.strokeStyle = '#d9d6cb'
  x.lineWidth = 10
  x.strokeRect(0, 0, 128, 192)
  x.lineWidth = 6
  x.beginPath(); x.moveTo(0, 96); x.lineTo(128, 96); x.stroke()
  return tex(c)
}

function chainTexture() {
  const [c, x] = canvas(128)
  x.clearRect(0, 0, 128, 128)
  x.strokeStyle = 'rgba(150,158,162,.5)'
  x.lineWidth = 1.6
  for (let i = -16; i < 32; i++) {
    x.beginPath(); x.moveTo(i * 8, 0); x.lineTo(i * 8 + 128, 128); x.stroke()
    x.beginPath(); x.moveTo(i * 8 + 128, 0); x.lineTo(i * 8, 128); x.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(3, 1)
  t.encoding = THREE.sRGBEncoding
  return t
}

function lockerTexture() {
  const [c, x] = canvas(256, 256)
  x.fillStyle = '#2f6b6a'
  x.fillRect(0, 0, 256, 256)
  const g = x.createLinearGradient(0, 0, 256, 0)
  g.addColorStop(0, 'rgba(255,255,255,.14)')
  g.addColorStop(0.5, 'rgba(0,0,0,.06)')
  g.addColorStop(1, 'rgba(0,0,0,.22)')
  x.fillStyle = g
  x.fillRect(0, 0, 256, 256)
  x.strokeStyle = 'rgba(0,0,0,.35)'
  x.lineWidth = 6
  x.strokeRect(3, 3, 250, 250)
  // vents
  x.fillStyle = 'rgba(0,0,0,.28)'
  for (let i = 0; i < 4; i++) x.fillRect(58, 22 + i * 12, 140, 5)
  // handle plate
  x.fillStyle = '#c9cdd2'
  x.fillRect(196, 118, 18, 40)
  x.fillStyle = '#7b8288'
  x.fillRect(200, 126, 10, 24)
  // number plate
  x.fillStyle = '#d9d6cb'
  x.fillRect(96, 168, 64, 34)
  x.fillStyle = '#2b3a3a'
  x.font = 'bold 24px Arial'
  x.textAlign = 'center'
  x.fillText('312', 128, 193)
  return tex(c)
}

function terrazzoTexture() {
  const [c, x] = canvas(512)
  x.fillStyle = '#d7d2c6'
  x.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 1400; i++) {
    x.fillStyle = ['#8f8a7d', '#e8e3d5', '#a99f8c', '#6f7d75'][i % 4]
    x.globalAlpha = 0.35
    x.beginPath()
    x.arc(Math.random() * 512, Math.random() * 512, 0.5 + Math.random() * 1.5, 0, TAU)
    x.fill()
  }
  x.globalAlpha = 1
  x.strokeStyle = 'rgba(90,90,80,.35)'
  x.lineWidth = 3
  for (let i = 0; i <= 512; i += 256) {
    x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.stroke()
    x.beginPath(); x.moveTo(0, i); x.lineTo(512, i); x.stroke()
  }
  return tex(c, 30, 8)
}

function drywallTexture() {
  const [c, x] = canvas(0, 64, 256)
  const g = x.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, '#e6e1d4')
  g.addColorStop(0.86, '#ded8ca')
  g.addColorStop(0.87, '#b9b2a2')
  g.addColorStop(0.93, '#a9a292')
  g.addColorStop(0.94, '#d6d0c2')
  g.addColorStop(1, '#d6d0c2')
  x.fillStyle = g
  x.fillRect(0, 0, 64, 256)
  return tex(c)
}

function ceilingTexture() {
  const [c, x] = canvas(256)
  x.fillStyle = '#e7e5df'
  x.fillRect(0, 0, 256, 256)
  x.strokeStyle = 'rgba(150,150,145,.6)'
  x.lineWidth = 3
  x.strokeRect(0, 0, 128, 128)
  x.strokeRect(128, 0, 128, 128)
  x.strokeRect(0, 128, 128, 128)
  x.strokeRect(128, 128, 128, 128)
  noise(x, 256, 256, 900)
  return tex(c, 34, 10)
}

function gymFloorTexture() {
  const [c, x] = canvas(1024)
  const g = x.createLinearGradient(0, 0, 1024, 1024)
  g.addColorStop(0, '#c99a5f')
  g.addColorStop(0.5, '#d8ab6d')
  g.addColorStop(1, '#c1935a')
  x.fillStyle = g
  x.fillRect(0, 0, 1024, 1024)
  for (let i = 0; i < 40; i++) {
    x.strokeStyle = 'rgba(120,80,40,.10)'
    x.lineWidth = 2
    x.beginPath(); x.moveTo(0, i * 26); x.lineTo(1024, i * 26 + 40); x.stroke()
  }
  x.strokeStyle = '#f6f2e6'
  x.lineWidth = 8
  x.strokeRect(60, 60, 904, 904)
  x.beginPath(); x.moveTo(512, 60); x.lineTo(512, 964); x.stroke()
  x.beginPath(); x.arc(512, 512, 150, 0, TAU); x.stroke()
  x.beginPath(); x.arc(512, 512, 60, 0, TAU); x.stroke()
  x.fillStyle = '#1f6b4f'
  x.font = 'bold 54px Arial'
  x.textAlign = 'center'
  x.fillText('TROJANS', 512, 512 - 190)
  return tex(c)
}

function signTexture(lines, opts = {}) {
  const w = opts.w || 512
  const h = opts.h || 128
  const [c, x] = canvas(0, w, h)
  x.fillStyle = opts.bg || '#0f2b25'
  x.fillRect(0, 0, w, h)
  if (opts.border !== false) {
    x.strokeStyle = opts.fg || '#d8c07a'
    x.lineWidth = 6
    x.strokeRect(8, 8, w - 16, h - 16)
  }
  x.fillStyle = opts.fg || '#d8c07a'
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  const list = Array.isArray(lines) ? lines : [lines]
  list.forEach((line, i) => {
    x.font = `${opts.bold === false ? '' : 'bold '}${opts.size || 56}px Arial`
    x.fillText(line, w / 2, h / 2 + (i - (list.length - 1) / 2) * (opts.size || 56) * 1.1)
  })
  return tex(c)
}

function posterTexture(kind) {
  const [c, x] = canvas(0, 256, 340)
  x.fillStyle = '#f2ede1'
  x.fillRect(0, 0, 256, 340)
  if (kind === 0) {
    x.fillStyle = '#1f3f7a'
    x.fillRect(0, 0, 256, 90)
    x.fillStyle = '#f2ede1'
    x.font = 'bold 34px Arial'
    x.textAlign = 'center'
    x.fillText('WINTER', 128, 42)
    x.fillText('CONCERT', 128, 78)
    x.fillStyle = '#2a2a2a'
    x.font = 'bold 24px Arial'
    x.fillText('DEC 18 · 7 PM', 128, 150)
    x.fillText('AUDITORIUM', 128, 182)
    x.fillStyle = '#b23a48'
    x.beginPath(); x.arc(128, 255, 46, 0, TAU); x.fill()
  } else if (kind === 1) {
    x.fillStyle = '#123f2c'
    x.fillRect(0, 0, 256, 340)
    x.fillStyle = '#d8c07a'
    x.font = 'bold 44px Arial'
    x.textAlign = 'center'
    x.fillText('TROJANS', 128, 140)
    x.fillText('GOLD', 128, 196)
    x.font = 'bold 26px Arial'
    x.fillText('HOME OPENER', 128, 260)
  } else {
    x.fillStyle = '#e5e0d4'
    x.fillRect(0, 0, 256, 340)
    x.strokeStyle = '#8a2b2b'
    x.lineWidth = 10
    x.strokeRect(14, 14, 228, 312)
    x.fillStyle = '#2b3a2f'
    x.font = 'bold 30px Arial'
    x.textAlign = 'center'
    x.fillText('HONOR', 128, 100)
    x.fillText('RESPECT', 128, 145)
    x.fillText('RESPONSE', 128, 190)
    x.font = '20px Arial'
    x.fillText('THE TROJAN CODE', 128, 250)
  }
  return tex(c)
}

/* ------------------------------------------------------------------ */
/* main builder                                                        */
/* ------------------------------------------------------------------ */

export function buildCampus(scene) {
  const colliders = []
  const outdoor = new THREE.Group()
  const indoor = new THREE.Group()
  outdoor.name = 'outdoor'
  indoor.name = 'indoor'
  scene.add(outdoor)
  scene.add(indoor)

  /* textures */
  const T = {
    brick: brickTexture(),
    concrete: concreteTexture(),
    asphalt: asphaltTexture(),
    grass: grassTexture(),
    turf: turfTexture(),
    track: trackTexture(),
    court: courtTexture(),
    diamond: diamondTexture(),
    window: windowTexture(),
    chain: chainTexture(),
    locker: lockerTexture(),
    terrazzo: terrazzoTexture(),
    ceiling: ceilingTexture(),
    gym: gymFloorTexture(),
    poster0: posterTexture(0),
    poster1: posterTexture(1),
    poster2: posterTexture(2),
    water: null,
  }
  T.grass.repeat.set(40, 30)
  T.turf.repeat.set(8, 6)
  T.asphalt.repeat.set(10, 4)
  T.concrete.repeat.set(6, 1)
  T.brick.repeat.set(1, 1)

  /* materials */
  const M = {
    brick: new THREE.MeshLambertMaterial({ map: T.brick }),
    concrete: new THREE.MeshLambertMaterial({ map: T.concrete }),
    asphalt: new THREE.MeshLambertMaterial({ map: T.asphalt }),
    grass: new THREE.MeshLambertMaterial({ map: T.grass }),
    turf: new THREE.MeshLambertMaterial({ map: T.turf }),
    farGrass: new THREE.MeshLambertMaterial({ color: '#4d6f3a' }),
    track: new THREE.MeshLambertMaterial({ map: T.track }),
    court: new THREE.MeshLambertMaterial({ map: T.court }),
    diamond: new THREE.MeshLambertMaterial({ map: T.diamond }),
    window: new THREE.MeshLambertMaterial({ map: T.window, emissive: '#22333f', emissiveIntensity: 0.25 }),
    glass: new THREE.MeshLambertMaterial({ color: '#9fc0cc', transparent: true, opacity: 0.42 }),
    chain: new THREE.MeshLambertMaterial({ map: T.chain, transparent: true, alphaTest: 0.18, side: THREE.DoubleSide }),
    metal: new THREE.MeshLambertMaterial({ color: '#8d949a' }),
    darkMetal: new THREE.MeshLambertMaterial({ color: '#3a4045' }),
    roof: new THREE.MeshLambertMaterial({ color: '#5a5c5e' }),
    white: new THREE.MeshLambertMaterial({ color: '#e9e6dd' }),
    cream: new THREE.MeshLambertMaterial({ color: '#d9d2c2' }),
    drywall: new THREE.MeshLambertMaterial({ map: null, color: '#ffffff' }),
    trim: new THREE.MeshLambertMaterial({ color: '#cfc8b8' }),
    wood: new THREE.MeshLambertMaterial({ color: '#8a6239' }),
    woodLight: new THREE.MeshLambertMaterial({ color: '#b98d58' }),
    terrazzo: new THREE.MeshLambertMaterial({ map: T.terrazzo }),
    ceiling: new THREE.MeshLambertMaterial({ map: T.ceiling }),
    light: new THREE.MeshBasicMaterial({ color: '#fdfaf0' }),
    locker: new THREE.MeshLambertMaterial({ map: T.locker }),
    gym: new THREE.MeshLambertMaterial({ map: T.gym }),
    seat: new THREE.MeshLambertMaterial({ color: '#5a1520' }),
    curtain: new THREE.MeshLambertMaterial({ color: '#6b1d28' }),
    stage: new THREE.MeshLambertMaterial({ color: '#6b4a2c' }),
    door: new THREE.MeshLambertMaterial({ color: '#6f5a44' }),
    doorBlue: new THREE.MeshLambertMaterial({ color: '#34556e' }),
    book: new THREE.MeshLambertMaterial({ color: '#7c5b3a' }),
    green: new THREE.MeshLambertMaterial({ color: '#1f6b4f' }),
    gold: new THREE.MeshLambertMaterial({ color: '#d8c07a' }),
    trunk: new THREE.MeshLambertMaterial({ color: '#5a4635' }),
    leaf: new THREE.MeshLambertMaterial({ color: '#a8542a' }),
    water: new THREE.MeshLambertMaterial({ color: '#3c5d63' }),
    stone: new THREE.MeshLambertMaterial({ color: '#9a988f' }),
    bus: new THREE.MeshLambertMaterial({ color: '#e3a326' }),
    carBlue: new THREE.MeshLambertMaterial({ color: '#3f5f8a' }),
    carRed: new THREE.MeshLambertMaterial({ color: '#8a3a3a' }),
    carGrey: new THREE.MeshLambertMaterial({ color: '#9aa0a4' }),
    tire: new THREE.MeshLambertMaterial({ color: '#24262a' }),
    flag: new THREE.MeshLambertMaterial({ color: '#b9bec4', side: THREE.DoubleSide }),
    red: new THREE.MeshLambertMaterial({ color: '#a33636' }),
    blue: new THREE.MeshLambertMaterial({ color: '#2f4f7f' }),
    poster0: new THREE.MeshLambertMaterial({ map: T.poster0 }),
    poster1: new THREE.MeshLambertMaterial({ map: T.poster1 }),
    poster2: new THREE.MeshLambertMaterial({ map: T.poster2 }),
  }

  M.drywall.map = drywallTexture()
  M.drywall.needsUpdate = true

  const geoBox = new THREE.BoxGeometry(1, 1, 1)
  const geoPlane = new THREE.PlaneGeometry(1, 1)

  function mesh(geo, mat, parent = outdoor) {
    const m = new THREE.Mesh(geo, mat)
    parent.add(m)
    return m
  }

  /** A box with its base at y, centred at x,z. */
  function box(w, h, d, mat, x, z, y = 0, parent = outdoor) {
    const m = mesh(geoBox, mat, parent)
    m.scale.set(w, h, d)
    m.position.set(x, y + h / 2, z)
    return m
  }

  /** A flat quad on the ground (or at any height). */
  function flat(w, d, mat, x, z, y = 0.02, parent = outdoor) {
    const m = mesh(geoPlane, mat, parent)
    m.rotation.x = -Math.PI / 2
    m.scale.set(w, d, 1)
    m.position.set(x, y, z)
    return m
  }

  /** An interior wall from (x1,z1) to (x2,z2), added to the collider list. */
  function wall(x1, z1, x2, z2, h = 3.4, mat = M.drywall, y0 = 0, parent = indoor, thick = 0.18) {
    const dx = x2 - x1
    const dz = z2 - z1
    const len = Math.hypot(dx, dz)
    const m = mesh(geoBox, mat, parent)
    m.scale.set(Math.abs(dx) > Math.abs(dz) ? len : thick, h, Math.abs(dx) > Math.abs(dz) ? thick : len)
    m.position.set((x1 + x2) / 2, y0 + h / 2, (z1 + z2) / 2)
    if (Math.abs(dx) > Math.abs(dz)) {
      colliders.push({ x1: Math.min(x1, x2), z1: z1 - thick / 2, x2: Math.max(x1, x2), z2: z1 + thick / 2, h: y0 + h })
    } else {
      colliders.push({ x1: x1 - thick / 2, z1: Math.min(z1, z2), x2: x1 + thick / 2, z2: Math.max(z1, z2), h: y0 + h })
    }
    return m
  }

  /** A solid box collider, no draw. */
  function block(x1, z1, x2, z2) {
    colliders.push({ x1, z1, x2, z2, h: 999 })
  }

  function labelPlane(texture, w, h, x, y, z, ry = 0, parent = indoor) {
    const m = mesh(geoPlane, new THREE.MeshLambertMaterial({ map: texture }), parent)
    m.scale.set(w, h, 1)
    m.position.set(x, y, z)
    m.rotation.y = ry
    return m
  }

  /* ================================================================ */
  /* OUTSIDE                                                          */
  /* ================================================================ */

  // ground far out, then the mown lawn on campus
  const ground = flat(700, 700, M.farGrass, 0, 40, -0.05)
  ground.material = M.farGrass
  flat(340, 230, M.grass, 20, 50, 0)

  // parking lot and drive
  flat(150, 34, M.asphalt, -6, -25, 0.03)
  flat(70, 11, M.asphalt, -100, -23, 0.03)
  flat(11, 30, M.asphalt, -66, -30, 0.03)
  // painted stalls (one texture-free set of quads would be 40 meshes, so paint
  // them as thin white boxes instanced below)
  const stallGeo = new THREE.PlaneGeometry(0.14, 5.2)
  const stalls = new THREE.InstancedMesh(stallGeo, M.white, 70)
  const mtx = new THREE.Matrix4()
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0))
  let si = 0
  for (let i = 0; i < 35; i++) {
    const x = -78 + i * 4.2
    if (x > 66) break
    for (const z of [-30.5, -19.5]) {
      if (si >= 70) break
      mtx.compose(new THREE.Vector3(x, 0.05, z), q, new THREE.Vector3(1, 1, 1))
      stalls.setMatrixAt(si++, mtx)
    }
  }
  stalls.count = si
  stalls.instanceMatrix.needsUpdate = true
  outdoor.add(stalls)

  // walkways
  flat(6, 26, M.concrete, 0, -14, 0.04)
  flat(136, 3.2, M.concrete, 0, -3.4, 0.04)
  flat(4, 52, M.concrete, -64, 16, 0.04)
  flat(98, 3.2, M.concrete, 111, 76, 0.04)
  flat(60, 3.2, M.concrete, -88, -3.4, 0.04)
  // crosswalk stripes in front of the entrance
  for (let i = 0; i < 7; i++) flat(0.5, 8, M.white, -3 + i, -8.5, 0.05)

  // pond with a stone edge
  flat(36, 22, M.water, -92, -16, 0.06)
  {
    const stoneGeo = new THREE.IcosahedronGeometry(0.55, 0)
    const stones = new THREE.InstancedMesh(stoneGeo, M.stone, 60)
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU
      const rx = 18 + Math.sin(a * 3) * 0.8
      const rz = 11 + Math.cos(a * 2) * 0.8
      mtx.compose(
        new THREE.Vector3(-92 + Math.cos(a) * rx, 0.15, -16 + Math.sin(a) * rz),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a, 0)),
        new THREE.Vector3(1, 0.6, 1),
      )
      stones.setMatrixAt(i, mtx)
    }
    stones.instanceMatrix.needsUpdate = true
    outdoor.add(stones)
    block(-110, -27, -74, -5)
  }

  /* ---------- the school building shell ---------- */
  const B = { x1: -62, x2: 62, z1: 0, z2: 34, h: 9.6 }
  // walls: brick boxes, with the window strips as instanced quads on top.
  // The south wall has a hole for the front doors and the north wall one for
  // the field exit, so it is built in pieces.
  const doorS = 4.8
  const doorN = 2.2
  // brick has to tile at a real brick size, so every wall gets its own repeat
  function brickWall(w, h, d, x, z, y = 0) {
    const t = T.brick.clone()
    t.needsUpdate = true
    t.repeat.set(Math.max(1, w / 4.2), Math.max(1, h / 4.2))
    const mat = new THREE.MeshLambertMaterial({ map: t })
    return box(w, h, d, mat, x, z, y)
  }
  const halfS = (B.x2 - B.x1) / 2 - doorS
  brickWall(halfS, B.h, 0.6, B.x1 + halfS / 2, B.z1) // south west
  brickWall(halfS, B.h, 0.6, B.x2 - halfS / 2, B.z1) // south east
  brickWall(doorS * 2, B.h - 3.9, 0.6, 0, B.z1, 3.9) // lintel over the doors
  const halfN = (B.x2 - B.x1) / 2 - doorN
  brickWall(halfN, B.h, 0.6, B.x1 + halfN / 2, B.z2) // north west
  brickWall(halfN, B.h, 0.6, B.x2 - halfN / 2, B.z2) // north east
  brickWall(doorN * 2, B.h - 3, 0.6, 0, B.z2, 3) // north lintel
  brickWall(0.6, B.h, B.z2 - B.z1, B.x1, (B.z1 + B.z2) / 2)
  brickWall(0.6, B.h, B.z2 - B.z1, B.x2, (B.z1 + B.z2) / 2)
  // the shell, as four thin solid runs with the two door gaps
  block(B.x1 - 0.3, B.z1 - 0.3, -doorS, B.z1 + 0.3)
  block(doorS, B.z1 - 0.3, B.x2 + 0.3, B.z1 + 0.3)
  block(B.x1 - 0.3, B.z2 - 0.3, -doorN, B.z2 + 0.3)
  block(doorN, B.z2 - 0.3, B.x2 + 0.3, B.z2 + 0.3)
  block(B.x1 - 0.3, B.z1, B.x1 + 0.3, B.z2)
  block(B.x2 - 0.3, B.z1, B.x2 + 0.3, B.z2)
  // roof slab and parapet
  box(B.x2 - B.x1 + 1.2, 0.5, B.z2 - B.z1 + 1.2, M.roof, 0, (B.z1 + B.z2) / 2, B.h)
  box(B.x2 - B.x1 + 1.4, 0.7, 0.7, M.trim, 0, B.z1, B.h + 0.4)
  box(B.x2 - B.x1 + 1.4, 0.7, 0.7, M.trim, 0, B.z2, B.h + 0.4)
  // rooftop units
  for (const [x, z, w, d] of [[-34, 8, 6, 4], [-4, 24, 7, 5], [30, 12, 8, 5], [48, 26, 5, 4]]) {
    box(w, 1.4, d, M.metal, x, z, B.h + 0.5)
    box(w * 0.5, 0.5, d * 0.5, M.darkMetal, x, z, B.h + 1.9)
  }

  // windows, instanced: south, north, east, west
  const winGeo = new THREE.PlaneGeometry(2.3, 2.4)
  const winMat = M.window
  const wins = []
  for (let x = B.x1 + 5; x < B.x2 - 3; x += 4.1) {
    if (Math.abs(x) > 8.2) {
      wins.push({ x, z: B.z1 - 0.33, ry: Math.PI, y: 2.9 }) // keep the front doors clear
    }
    if (Math.abs(x) > 2.8) {
      wins.push({ x, z: B.z2 + 0.33, ry: 0, y: 2.9 }) // keep the field exit clear
    }
    wins.push({ x, z: B.z1 - 0.33, ry: Math.PI, y: 6.4 })
    wins.push({ x, z: B.z2 + 0.33, ry: 0, y: 6.4 })
  }
  for (let z = B.z1 + 4; z < B.z2 - 2; z += 4.1) {
    wins.push({ x: B.x1 - 0.33, z, ry: -Math.PI / 2, y: 2.9 })
    wins.push({ x: B.x1 - 0.33, z, ry: -Math.PI / 2, y: 6.4 })
    wins.push({ x: B.x2 + 0.33, z, ry: Math.PI / 2, y: 2.9 })
    wins.push({ x: B.x2 + 0.33, z, ry: Math.PI / 2, y: 6.4 })
  }
  const winMesh = new THREE.InstancedMesh(winGeo, winMat, wins.length)
  wins.forEach((w, i) => {
    mtx.compose(
      new THREE.Vector3(w.x, w.y, w.z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, w.ry, 0)),
      new THREE.Vector3(1, 1, 1),
    )
    winMesh.setMatrixAt(i, mtx)
  })
  winMesh.instanceMatrix.needsUpdate = true
  outdoor.add(winMesh)

  // entrance: glass vestibule, canopy, steps, sign
  box(doorS * 2 + 0.2, 3.6, 4.4, M.glass, 0, -2.2, 0)
  box(doorS * 2 + 1.6, 0.4, 5.6, M.trim, 0, -2.2, 3.6)
  box(doorS * 2 + 0.2, 0.28, 4.2, M.red, 0, -2.2, 3.98) // red canopy top, SHS style
  for (const x of [-4.2, -2.1, 2.1, 4.2]) box(0.22, 3.6, 0.22, M.darkMetal, x, -4.2, 0)
  box(15, 0.14, 4, M.concrete, 0, -4.6, 0)
  box(15, 0.14, 2, M.concrete, 0, -6.2, -0.14)
  labelPlane(signTexture('SIMSBURY HIGH SCHOOL', { w: 768, h: 128, size: 52 }), 10, 1.6, 0, 6.4, -0.7, Math.PI, outdoor)
  labelPlane(signTexture('HOME OF THE TROJANS', { w: 768, h: 96, size: 44, bg: '#123f2c' }), 8, 1, 0, 4.9, -0.7, Math.PI, outdoor)

  // corner lettering on the brick, east wing
  labelPlane(signTexture('SHS', { w: 256, h: 256, size: 120, bg: '#0f2b25' }), 3.4, 3.4, 40, 5.6, -0.7, Math.PI, outdoor)

  /* ---------- tennis courts ---------- */
  const TN = { x1: -116, x2: -68, z1: 2, z2: 40 }
  flat(TN.x2 - TN.x1 - 2, TN.z2 - TN.z1 - 2, M.court, (TN.x1 + TN.x2) / 2, (TN.z1 + TN.z2) / 2, 0.06)
  {
    // fence line: posts every 3 m, chain panel between
    const posts = []
    const addLine = (x1, z1, x2, z2) => {
      const len = Math.hypot(x2 - x1, z2 - z1)
      const n = Math.max(1, Math.round(len / 3))
      for (let i = 0; i <= n; i++) posts.push([x1 + ((x2 - x1) * i) / n, z1 + ((z2 - z1) * i) / n])
      const m = mesh(geoPlane, M.chain, outdoor)
      m.scale.set(len, 3.4, 1)
      m.position.set((x1 + x2) / 2, 1.7, (z1 + z2) / 2)
      m.rotation.y = Math.atan2(x2 - x1, z2 - z1) + Math.PI / 2
      m.material = M.chain
      if (Math.abs(x1 - x2) < 0.01) block(x1 - 0.2, Math.min(z1, z2), x1 + 0.2, Math.max(z1, z2))
      else block(Math.min(x1, x2), z1 - 0.2, Math.max(x1, x2), z1 + 0.2)
    }
    addLine(TN.x1, TN.z1, TN.x2, TN.z1)
    addLine(TN.x1, TN.z2, TN.x2, TN.z2)
    addLine(TN.x1, TN.z1, TN.x1, TN.z2)
    // the east side has a gate at z 21..27, so the courts can be entered
    addLine(TN.x2, TN.z1, TN.x2, 21)
    addLine(TN.x2, 27, TN.x2, TN.z2)
    addLine((TN.x1 + TN.x2) / 2, TN.z1, (TN.x1 + TN.x2) / 2, 21)
    addLine((TN.x1 + TN.x2) / 2, 27, (TN.x1 + TN.x2) / 2, TN.z2)
    const postGeo = new THREE.CylinderGeometry(0.06, 0.06, 3.4, 5)
    const postMesh = new THREE.InstancedMesh(postGeo, M.darkMetal, posts.length)
    posts.forEach(([x, z], i) => {
      mtx.compose(new THREE.Vector3(x, 1.7, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1))
      postMesh.setMatrixAt(i, mtx)
    })
    postMesh.instanceMatrix.needsUpdate = true
    outdoor.add(postMesh)
  }
  // net posts and nets for the six courts
  {
    const netGeo = new THREE.PlaneGeometry(11.6, 0.9)
    const netMat = new THREE.MeshLambertMaterial({ color: '#1b1d1f', transparent: true, opacity: 0.6, side: THREE.DoubleSide })
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 2; col++) {
        const cx = -104 + row * 12.5
        const cz = 12 + col * 19
        const net = mesh(netGeo, netMat, outdoor)
        net.position.set(cx + 6.2, 0.7, cz)
        net.rotation.y = Math.PI / 2
        box(0.09, 1.1, 0.09, M.darkMetal, cx, cz - 5.8, 0.06)
        box(0.09, 1.1, 0.09, M.darkMetal, cx, cz + 5.8, 0.06)
      }
    }
  }

  /* ---------- Holden Field: turf, track, bleachers, scoreboard ---------- */
  const ST = { x1: 78, x2: 178, z1: -18, z2: 70, cx: 128, cz: 26 }
  flat(104, 92, M.track, ST.cx, ST.cz, 0.05)
  flat(64, 44, M.turf, ST.cx, ST.cz, 0.09)
  // soccer + football lines painted onto the turf as thin quads
  const lineMat = M.white
  const lineY = 0.11
  flat(0.3, 44, lineMat, ST.cx, ST.cz, lineY)
  flat(64, 0.3, lineMat, ST.cx, ST.cz - 22, lineY)
  flat(64, 0.3, lineMat, ST.cx, ST.cz + 22, lineY)
  for (const s of [-1, 1]) {
    flat(16, 0.3, lineMat, ST.cx + s * 32, ST.cz, lineY)
    flat(0.3, 24, lineMat, ST.cx + s * 32, ST.cz, lineY)
  }
  {
    const center = new THREE.Mesh(new THREE.RingGeometry(3.8, 4.1, 32), M.white)
    center.rotation.x = -Math.PI / 2
    center.position.set(ST.cx, lineY, ST.cz)
    outdoor.add(center)
  }
  // goals: soccer (white) at each end, football (yellow) beyond
  for (const s of [-1, 1]) {
    const gx = ST.cx + s * 32
    for (const dz of [-3.7, 3.7]) box(0.16, 2.4, 0.16, M.white, gx, ST.cz + dz, 0.1)
    box(0.16, 0.16, 7.4, M.white, gx, ST.cz, 2.4)
    const yx = ST.cx + s * 48
    for (const dz of [-7, 7]) box(0.2, 5.2, 0.2, M.gold, yx, ST.cz + dz, 0.1)
    box(0.2, 0.2, 14, M.gold, yx, ST.cz, 5.2)
  }
  // bleachers on the west side: instanced rows
  {
    const rowGeo = new THREE.BoxGeometry(30, 0.42, 1.1)
    const rows = new THREE.InstancedMesh(rowGeo, M.metal, 9)
    for (let i = 0; i < 9; i++) {
      mtx.compose(new THREE.Vector3(95, 0.2 + i * 0.42, ST.cz - 14 + i * 0.9), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1))
      rows.setMatrixAt(i, mtx)
    }
    rows.instanceMatrix.needsUpdate = true
    outdoor.add(rows)
    box(30.5, 1.4, 10.5, M.concrete, 95, ST.cz - 9.6, 0)
    box(0.3, 2.6, 10.5, M.trim, 80, ST.cz - 9.6, 0)
    block(79, ST.cz - 16, 111, ST.cz - 4)
    // press box
    box(8, 2.4, 3.4, M.cream, 95, ST.cz - 15.4, 4.2)
    box(8.4, 0.3, 3.8, M.roof, 95, ST.cz - 15.4, 6.6)
  }
  // scoreboard at the north end
  {
    const sb = signTexture(['HOLDEN FIELD', 'HOME 00   GUEST 00'], { w: 512, h: 256, size: 54, bg: '#111410' })
    const panel = labelPlane(sb, 10, 5, ST.cx, 4.6, ST.z2 - 2, Math.PI, outdoor)
    box(11, 6.6, 0.5, M.darkMetal, ST.cx, ST.z2 - 2, 1.1)
    panel.position.z = ST.z2 - 2.3
    for (const dx of [-4.6, 4.6]) box(0.3, 6.6, 0.3, M.darkMetal, ST.cx + dx, ST.z2 - 1.7, 0)
    block(ST.cx - 5.6, ST.z2 - 2.4, ST.cx + 5.6, ST.z2 - 1.6)
  }
  // team benches and mesh fence around the stadium
  for (const dz of [-26, 26]) {
    box(12, 0.5, 0.8, M.gold, ST.cx - 24, ST.cz + dz, 0.6)
    box(12, 0.5, 0.8, M.gold, ST.cx + 24, ST.cz + dz, 0.6)
  }

  /* ---------- baseball diamond ---------- */
  const BB = { x1: 82, x2: 158, z1: 82, z2: 152 }
  flat(BB.x2 - BB.x1, BB.z2 - BB.z1, M.diamond, (BB.x1 + BB.x2) / 2, (BB.z1 + BB.z2) / 2, 0.05)
  {
    // backstop arc of chain link around home plate (south-west corner)
    const pts = []
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * (0.5 + i / 10)
      pts.push([BB.x1 + 20 + Math.cos(a) * 16, BB.z2 - 4 + Math.sin(a) * 6])
    }
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, z1] = pts[i]
      const [x2, z2] = pts[i + 1]
      const len = Math.hypot(x2 - x1, z2 - z1)
      const m = mesh(geoPlane, M.chain, outdoor)
      m.scale.set(len, 4, 1)
      m.position.set((x1 + x2) / 2, 2, (z1 + z2) / 2)
      m.rotation.y = Math.atan2(x2 - x1, z2 - z1) + Math.PI / 2
    }
    // dugouts
    box(8, 2.2, 3, M.concrete, BB.x1 + 6, BB.z2 - 8, 0.05)
    box(8, 0.2, 3.2, M.roof, BB.x1 + 6, BB.z2 - 8, 2.3)
    // foul poles
    box(0.2, 9, 0.2, M.gold, BB.x1 + 2, BB.z2 - 2, 0)
    // solid: the backstop and the dugout only, not a wall across the field
    block(BB.x1 + 2, BB.z2 - 12, BB.x1 + 12, BB.z2 - 3)
  }

  /* ---------- trees, autumn ---------- */
  {
    const trunks = []
    const leavesA = []
    const leavesB = []
    const spot = (x, z, s = 1) => {
      trunks.push([x, z, s])
      const pick = Math.random() < 0.45
      if (pick) leavesA.push([x, z, s])
      else leavesB.push([x, z, s])
    }
    for (let i = 0; i < 26; i++) spot(-124 + i * 12.5, -44 - Math.random() * 4, 0.9 + Math.random() * 0.5)
    for (let i = 0; i < 20; i++) spot(-120 + i * 15, 150 + Math.random() * 3, 0.9 + Math.random() * 0.5)
    for (let i = 0; i < 9; i++) spot(184, -20 + i * 20, 1 + Math.random() * 0.3)
    for (let i = 0; i < 7; i++) spot(-118, 50 + i * 13, 0.9 + Math.random() * 0.4)
    for (const [x, z] of [[-70, -6], [-58, -8], [-40, -6], [-24, -7], [-8, -6], [10, -7], [26, -6], [42, -8], [58, -6], [-50, 42], [-30, 44], [4, 40], [20, 42], [52, 42], [70, 46], [70, 2], [-126, 44], [-60, 60], [-20, 62]])
      spot(x, z, 0.9 + Math.random() * 0.4)
    const trunkMesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.22, 0.32, 4.4, 6), M.trunk, trunks.length)
    trunks.forEach(([x, z, s], i) => {
      mtx.compose(new THREE.Vector3(x, 2.2 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s))
      trunkMesh.setMatrixAt(i, mtx)
    })
    trunkMesh.instanceMatrix.needsUpdate = true
    outdoor.add(trunkMesh)
    const leafGeo = new THREE.IcosahedronGeometry(2.5, 1)
    for (const [list, color] of [[leavesA, '#a8542a'], [leavesB, '#6e6a2c']]) {
      const lm = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ color }), list.length)
      list.forEach(([x, z, s], i) => {
        mtx.compose(
          new THREE.Vector3(x, 4.4 * s + 1.9, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random(), Math.random(), Math.random())),
          new THREE.Vector3(s * (1 + Math.random() * 0.3), s * 0.9, s * (1 + Math.random() * 0.3)),
        )
        lm.setMatrixAt(i, mtx)
      })
      lm.instanceMatrix.needsUpdate = true
      outdoor.add(lm)
    }
  }

  /* ---------- lamp posts along the walk ---------- */
  for (const [x, z] of [[-9, -20], [9, -20], [-9, -6], [9, -6], [-64, 8], [-64, 30], [70, 66], [70, 40]]) {
    box(0.16, 5.2, 0.16, M.darkMetal, x, z, 0)
    box(1.1, 0.16, 0.4, M.darkMetal, x, z, 5.2)
    box(0.9, 0.1, 0.3, M.light, x, z, 5.12)
  }

  /* ---------- cars and buses ---------- */
  {
    const carBody = new THREE.BoxGeometry(4.2, 1.05, 1.85)
    const carTop = new THREE.BoxGeometry(2.3, 0.75, 1.7)
    const wheel = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 10)
    const bodies = []
    for (let i = 0; i < 22; i++) {
      const x = -74 + (i % 11) * 13 + (i % 2 ? 1.4 : 0)
      const z = -28.6 + Math.floor(i / 11) * 14
      bodies.push([x, z])
    }
    const parked = bodies.filter((_, i) => i % 4 !== 0)
    const carColors = ['#3f5f8a', '#8a3a3a', '#9aa0a4', '#e9e6dd', '#2b2e33', '#4d6b57']
    const shells = new THREE.InstancedMesh(carBody, new THREE.MeshLambertMaterial({ color: '#ffffff' }), parked.length)
    const tops = new THREE.InstancedMesh(carTop, M.window, parked.length)
    const wheels = new THREE.InstancedMesh(wheel, M.tire, parked.length * 4)
    const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0))
    const carQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0))
    parked.forEach(([x, z], i) => {
      colliders.push({ x1: x - 0.95, z1: z - 2.1, x2: x + 0.95, z2: z + 2.1, h: 1.5 })
      mtx.compose(new THREE.Vector3(x, 0.62, z), carQ, new THREE.Vector3(1, 1, 1))
      shells.setMatrixAt(i, mtx)
      shells.setColorAt(i, new THREE.Color(carColors[i % carColors.length]))
      mtx.compose(new THREE.Vector3(x, 1.55, z), carQ, new THREE.Vector3(1, 1, 1))
      tops.setMatrixAt(i, mtx)
      let w = 0
      for (const dx of [-1.3, 1.3]) {
        for (const dz of [-0.95, 0.95]) {
          mtx.compose(new THREE.Vector3(x + dz, 0.33, z + dx), spin, new THREE.Vector3(1, 1, 1))
          wheels.setMatrixAt(i * 4 + w++, mtx)
        }
      }
    })
    shells.instanceMatrix.needsUpdate = true
    shells.instanceColor.needsUpdate = true
    tops.instanceMatrix.needsUpdate = true
    wheels.instanceMatrix.needsUpdate = true
    outdoor.add(shells, tops, wheels)
    // two buses by the west lot
    for (const [x, z, ry] of [[-88, -27, 0], [-88, -21, 0]]) {
      const b = box(2.6, 2.6, 10.5, M.bus, x, z, 0.15)
      b.rotation.y = ry
      const win = box(2.7, 0.9, 8.5, M.window, x, z, 1.5)
      win.rotation.y = ry
      for (const dz of [-3.6, 3.6]) {
        const w = mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.3, 10), M.tire, outdoor)
        w.rotation.x = Math.PI / 2
        w.position.set(x + 1, 0.5, z + dz)
      }
    }
  }

  /* ---------- campus fence: the edge you cannot cross ---------- */
  {
    const box_ = { x1: -126, x2: 184, z1: -50, z2: 154 }
    const postSpots = []
    const fence = (x1, z1, x2, z2) => {
      const len = Math.hypot(x2 - x1, z2 - z1)
      const m = mesh(geoPlane, M.chain, outdoor)
      m.scale.set(len, 2.6, 1)
      m.position.set((x1 + x2) / 2, 1.3, (z1 + z2) / 2)
      m.rotation.y = Math.atan2(x2 - x1, z2 - z1) + Math.PI / 2
      const n = Math.round(len / 6)
      for (let i = 0; i <= n; i++) postSpots.push([x1 + ((x2 - x1) * i) / n, z1 + ((z2 - z1) * i) / n])
      block(x1 - 0.3, z1 - 0.3, x2 + 0.3, z2 + 0.3)
    }
    fence(box_.x1, box_.z1, box_.x2, box_.z1)
    fence(box_.x1, box_.z2, box_.x2, box_.z2)
    fence(box_.x1, box_.z1, box_.x1, box_.z2)
    fence(box_.x2, box_.z1, box_.x2, box_.z2)
    const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 2.7, 5)
    const posts = new THREE.InstancedMesh(postGeo, M.metal, postSpots.length)
    postSpots.forEach(([x, z], i) => {
      mtx.compose(new THREE.Vector3(x, 1.35, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1))
      posts.setMatrixAt(i, mtx)
    })
    posts.instanceMatrix.needsUpdate = true
    outdoor.add(posts)
    // entrance sign on the lawn by the drive
    const stone = box(6, 1.5, 0.7, M.stone, -104, -34, 0)
    stone.rotation.y = -Math.PI / 2
    labelPlane(signTexture(['SIMSBURY HIGH SCHOOL', '34 FARMS VILLAGE RD'], { w: 768, h: 192, size: 48, bg: '#6f6d64', border: false }), 6, 1.5, -104, 1.2, -34.4, -Math.PI / 2, outdoor)
    // flagpole
    box(0.12, 11, 0.12, M.metal, 14, -8, 0)
    const flag = mesh(geoPlane, M.flag, outdoor)
    flag.scale.set(2.6, 1.4, 1)
    flag.position.set(15.4, 9.9, -8)
    flag.rotation.y = Math.PI / 2
    const stripe = mesh(geoPlane, M.red, outdoor)
    stripe.scale.set(2.6, 0.5, 1)
    stripe.position.set(15.4, 10.3, -7.99)
    stripe.rotation.y = Math.PI / 2
  }

  /* ================================================================ */
  /* INSIDE                                                           */
  /* ================================================================ */

  // floor and ceiling
  flat(B.x2 - B.x1 - 0.6, B.z2 - B.z1 - 0.2, M.terrazzo, 0, 16.9, 0.10, indoor)
  const ceil = mesh(geoPlane, M.ceiling, indoor)
  ceil.rotation.x = Math.PI / 2
  ceil.scale.set(B.x2 - B.x1 - 0.6, B.z2 - B.z1 - 0.2, 1)
  ceil.position.set(0, 3.5, 17)
  // light panels
  {
    const lg = new THREE.PlaneGeometry(2.4, 0.6)
    const list = []
    for (let x = -56; x <= 56; x += 6) {
      list.push([x, 14.1], [x, 4.6], [x, 9.2], [x, 24.5])
    }
    for (let z = 2; z < 11; z += 3) {
      list.push([-4.5, z], [0, z], [4.5, z])
    }
    for (let z = 18; z < 32; z += 6) list.push([-46, z], [-15, z], [14, z], [44, z])
    const lights = new THREE.InstancedMesh(lg, M.light, list.length)
    list.forEach(([x, z], i) => {
      mtx.compose(new THREE.Vector3(x, 3.47, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1))
      lights.setMatrixAt(i, mtx)
    })
    lights.instanceMatrix.needsUpdate = true
    indoor.add(lights)
  }

  // inner face of the shell
  const IX = B.x2 - 0.4
  wall(-IX, 0.4, -5, 0.4, 3.6, M.drywall, 0, indoor)
  wall(5, 0.4, IX, 0.4, 3.6, M.drywall, 0, indoor)
  // the lobby is its own room, 10 m wide, open to the hall at its north end
  wall(-5, 0.4, -5, 12, 3.4, M.drywall, 0, indoor)
  wall(5, 0.4, 5, 12, 3.4, M.drywall, 0, indoor)
  labelPlane(signTexture('SIMSBURY HIGH', { w: 512, h: 96, size: 46 }), 2.8, 0.5, 0, 3.0, 0.62, 0, indoor)
  wall(-IX, 33.6, -2.2, 33.6, 3.6, M.drywall, 0, indoor)
  wall(2.2, 33.6, IX, 33.6, 3.6, M.drywall, 0, indoor)
  wall(-IX, 0.4, -IX, 33.6, 3.6, M.drywall, 0, indoor)
  wall(IX, 0.4, IX, 33.6, 3.6, M.drywall, 0, indoor)
  // the front wall is mostly glass: punch it out above the doors
  labelPlane(signTexture('WELCOME TO SIMSBURY HIGH', { w: 768, h: 96, size: 40, bg: '#123f2c' }), 7, 0.9, 0, 2.9, 0.75, 0, indoor)

  // main corridor: walls at z=12 and z=16, with door gaps
  const hallDoorsS = [-52, -44, -36, -20, -12, -4, 12, 20, 28, 44, 52]
  const hallDoorsN = [-50, -40, -22, -14, 6, 14, 24, 40, 50]
  const segments = (z, doors, hole) => {
    const sorted = [...doors].sort((a, b) => a - b)
    const pieces = []
    let from = -58
    for (const d of sorted) {
      if (d - 0.9 > from) pieces.push([from, d - 0.9])
      from = d + 0.9
    }
    if (from < 58) pieces.push([from, 58])
    for (const [a, b] of pieces) {
      if (!hole || b <= hole[0] || a >= hole[1]) {
        wall(a, z, b, z, 3.4)
      } else {
        if (a < hole[0]) wall(a, z, hole[0], z, 3.4)
        if (b > hole[1]) wall(hole[1], z, b, z, 3.4)
      }
    }
  }
  segments(12, hallDoorsS, [-5, 5]) // the lobby opens into the hall
  segments(16, hallDoorsN, [-2, 2]) // and the hall into the back corridor

  // door leaves at each gap, most standing open into the room
  {
    const leafGeo = new THREE.BoxGeometry(1.7, 2.15, 0.07)
    const leaves = [...hallDoorsS.map((x) => [x, 12, -1]), ...hallDoorsN.map((x) => [x, 16, 1])]
    const doors = new THREE.InstancedMesh(leafGeo, M.door, leaves.length)
    leaves.forEach(([x, z, s], i) => {
      mtx.compose(
        new THREE.Vector3(x, 1.1, z + s * 0.9),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s * -1.35, 0)),
        new THREE.Vector3(1, 1, 1),
      )
      doors.setMatrixAt(i, mtx)
      // a small room number plate above every door
    })
    doors.instanceMatrix.needsUpdate = true
    indoor.add(doors)
  }
  // room numbers over the doors
  {
    let n = 101
    const nums = []
    for (const x of hallDoorsS) nums.push([x, 11.8, 2.55, 0])
    for (const x of hallDoorsN) nums.push([x, 16.2, 2.55, Math.PI])
    for (const [x, z, y, ry] of nums) {
      const t = signTexture(String(n++), { w: 128, h: 96, size: 62, bg: '#efe9da', fg: '#2b3a33', border: true })
      labelPlane(t, 0.58, 0.42, x, y, z, ry, indoor)
    }
  }

  // lockers along the hall, instanced
  {
    const lockerGeo = new THREE.BoxGeometry(0.62, 1.9, 0.42)
    const positions = []
    for (let x = -55; x < 56; x += 0.66) {
      if (hallDoorsS.some((d) => Math.abs(x - d) < 1.4)) continue
      if (x > -4 && x < 4) continue // lobby opening
      positions.push([x, 12.42, 0])
    }
    for (let x = -55; x < 56; x += 0.66) {
      if (hallDoorsN.some((d) => Math.abs(x - d) < 1.4)) continue
      if (x > -4 && x < 4) continue
      positions.push([x, 15.58, Math.PI])
    }
    // only half the wall is lockers: keep it light and leave room for posters
    const filtered = positions.filter((_, i) => i % 3 !== 2)
    const lockers = new THREE.InstancedMesh(lockerGeo, M.locker, filtered.length)
    filtered.forEach(([x, z, ry], i) => {
      mtx.compose(new THREE.Vector3(x, 0.95, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1))
      lockers.setMatrixAt(i, mtx)
    })
    lockers.instanceMatrix.needsUpdate = true
    indoor.add(lockers)
    for (const [x, z] of filtered.filter((_, i) => i % 12 === 0)) {
      if (Math.abs(x - 0) < 5) continue
      const p = mesh(geoPlane, [M.poster0, M.poster1, M.poster2][Math.abs(Math.round(x)) % 3], indoor)
      p.scale.set(0.9, 1.2, 1)
      p.position.set(x, 2.35, z + (z > 14 ? -0.3 : 0.3))
      p.rotation.y = z > 14 ? Math.PI : 0
    }
  }

  // trophy cases against the lobby walls
  for (const s of [-1, 1]) {
    box(0.5, 2.2, 2.6, M.wood, s * 4.55, 4.4, 0)
    box(0.3, 1.4, 2.4, M.glass, s * 4.35, 4.4, 1.2)
    labelPlane(signTexture(s < 0 ? 'TROJAN HALL OF FAME' : 'CLASS OF 2026', { w: 512, h: 96, size: 44 }), 2.2, 0.42, s * 4.28, 2.9, 4.4, s < 0 ? Math.PI / 2 : -Math.PI / 2, indoor)
  }

  // main office: a counter in the lobby wall, a desk behind it
  box(0.6, 1.05, 2.4, M.woodLight, -4.7, 3.4, 0)
  labelPlane(signTexture('MAIN OFFICE', { w: 512, h: 96, size: 52 }), 2.2, 0.42, -4.35, 2.9, 3.4, Math.PI / 2, indoor)
  box(2.2, 0.75, 0.9, M.woodLight, -7.6, 3.4, 0)
  for (const z of [2.2, 4.6]) box(0.6, 0.9, 0.6, M.doorBlue, -7.6, z, 0)

  // B-wing: south rooms, opened shells with furniture
  const roomSouth = (x1, x2, name) => {
    // side walls
    wall(x1, 1, x1, 11.9, 3.4)
    wall(x2, 1, x2, 11.9, 3.4)
    // whiteboard and name above the door line
    labelPlane(signTexture(name, { w: 512, h: 96, size: 46 }), 2.2, 0.4, (x1 + x2) / 2, 3.1, 1.3, 0, indoor)
  }
  const southRooms = [
    [-58, -36, 'ART STUDIO'],
    [-34, -20, 'SCIENCE LAB'],
    [-16, -6, 'MAIN OFFICE'],
    [8, 24, 'MATH'],
    [26, 56, 'TECH ED'],
  ]
  for (const [x1, x2, name] of southRooms) roomSouth(x1, x2, name)
  // furniture: desks for the classrooms, benches for the labs
  {
    const deskGeo = new THREE.BoxGeometry(1.3, 0.06, 0.7)
    const legGeo = new THREE.BoxGeometry(0.06, 0.7, 0.06)
    const deskCount = 5 * 4 * 2
    const desks = new THREE.InstancedMesh(deskGeo, M.woodLight, deskCount)
    const legs = new THREE.InstancedMesh(legGeo, M.darkMetal, deskCount * 4)
    let i = 0
    let li = 0
    const putDesk = (x, z) => {
      colliders.push({ x1: x - 0.66, z1: z - 0.36, x2: x + 0.66, z2: z + 0.36, h: 1 })
      mtx.compose(new THREE.Vector3(x, 0.72, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1))
      desks.setMatrixAt(i++, mtx)
      for (const dx of [-0.55, 0.55]) {
        for (const dz of [-0.25, 0.25]) {
          mtx.compose(new THREE.Vector3(x + dx, 0.35, z + dz), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1))
          legs.setMatrixAt(li++, mtx)
        }
      }
    }
    for (const [x1, x2] of [[-32, -22], [10, 22]]) {
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 5; c++) putDesk(x1 + 1.4 + c * 2.6, 4 + r * 2.2)
      }
    }
    desks.count = i
    legs.count = li
    desks.instanceMatrix.needsUpdate = true
    legs.instanceMatrix.needsUpdate = true
    indoor.add(desks, legs)
    // lab benches along the walls of the science rooms
    for (const [x1, x2] of [[-34, -20], [26, 56]]) {
      for (const z of [3.2, 9.6]) {
        box(x2 - x1 - 2, 0.9, 0.9, M.cream, (x1 + x2) / 2, z, 0)
        box(x2 - x1 - 2.2, 0.08, 0.5, M.darkMetal, (x1 + x2) / 2, z, 0.95)
      }
    }
    // whiteboards on the south wall of the classrooms
    for (const [x1, x2] of [[-58, -36], [-34, -20], [-16, -6], [8, 24], [26, 56]]) {
      const b = box(x2 - x1 - 4, 1.2, 0.08, M.white, (x1 + x2) / 2, 1.6, 0.8)
      b.material = M.white
    }
  }

  // north rooms: auditorium, cafeteria, library, gym
  // auditorium shell -58..-32
  wall(-32, 16.2, -32, 33.4, 3.4)
  wall(-58, 16.2, -58, 33.4, 3.4)
  {
    box(24, 0.9, 14, M.stage, -45, 30, 0)
    box(24, 0.3, 1.4, M.stage, -45, 23, 0.9)
    // seats, instanced, six rows by twelve
    const seatGeo = new THREE.BoxGeometry(0.62, 0.9, 0.62)
    const seats = new THREE.InstancedMesh(seatGeo, M.seat, 6 * 12)
    let k = 0
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < 12; c++) {
        mtx.compose(new THREE.Vector3(-54 + c * 1.7, 0.55, 18.6 + r * 1.5), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1))
        seats.setMatrixAt(k++, mtx)
      }
    }
    seats.instanceMatrix.needsUpdate = true
    indoor.add(seats)
    labelPlane(signTexture('AUDITORIUM', { w: 512, h: 96, size: 50 }), 3, 0.5, -45, 3.1, 16.3, Math.PI, indoor)
  }

  // cafeteria -28..-2
  wall(-28, 16.2, -28, 33.4, 3.4)
  wall(-2, 16.2, -2, 33.4, 3.4)
  {
    const tableGeo = new THREE.BoxGeometry(3.2, 0.08, 1.2)
    const benchGeo = new THREE.BoxGeometry(3.2, 0.45, 0.36)
    const tables = new THREE.InstancedMesh(tableGeo, M.woodLight, 12)
    const benches = new THREE.InstancedMesh(benchGeo, M.woodLight, 24)
    let t = 0
    let b = 0
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        const x = -25 + c * 6.4
        const z = 21 + r * 4
        colliders.push({ x1: x - 1.6, z1: z - 0.9, x2: x + 1.6, z2: z + 0.9, h: 1 })
        mtx.compose(new THREE.Vector3(x, 0.76, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1))
        tables.setMatrixAt(t++, mtx)
        for (const dz of [-0.9, 0.9]) {
          mtx.compose(new THREE.Vector3(x, 0.24, z + dz), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1))
          benches.setMatrixAt(b++, mtx)
        }
      }
    }
    tables.instanceMatrix.needsUpdate = true
    benches.instanceMatrix.needsUpdate = true
    indoor.add(tables, benches)
    // serving line
    box(14, 1.05, 1.4, M.metal, -15, 31.6, 0)
    box(1.4, 0.1, 1.4, M.light, -8.8, 31.6, 1.6)
    labelPlane(signTexture(['HOT LUNCH', 'TROJAN CAFE'], { w: 512, h: 192, size: 44, bg: '#7a2230' }), 3, 1.1, -15, 2.9, 33.2, Math.PI, indoor)
    labelPlane(signTexture('CAFETERIA', { w: 512, h: 96, size: 50 }), 2.6, 0.5, -15, 3.1, 16.3, Math.PI, indoor)
  }

  // library 2..26
  wall(2, 16.2, 2, 33.4, 3.4)
  wall(26, 16.2, 26, 33.4, 3.4)
  {
    const shelfGeo = new THREE.BoxGeometry(0.5, 2.1, 3.2)
    const shelves = []
    for (let i = 0; i < 5; i++) shelves.push([6 + i * 0.9, 21], [6 + i * 0.9, 26], [19 + i * 0.9, 21], [19 + i * 0.9, 26])
    const sm = new THREE.InstancedMesh(shelfGeo, M.book, shelves.length)
    shelves.forEach(([x, z], i) => {
      colliders.push({ x1: x - 0.3, z1: z - 1.7, x2: x + 0.3, z2: z + 1.7, h: 2 })
      mtx.compose(new THREE.Vector3(x, 1.05, z), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1))
      sm.setMatrixAt(i, mtx)
    })
    sm.instanceMatrix.needsUpdate = true
    indoor.add(sm)
    box(3.6, 1.1, 1.5, M.woodLight, 14, 30.4, 0)
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 3; c++) box(2, 0.08, 1.2, M.woodLight, 7.5 + c * 3.4, 24 + r * 4, 0.74)
    }
    labelPlane(signTexture('LIBRARY  ·  MEDIA CENTER', { w: 768, h: 96, size: 40 }), 4, 0.5, 14, 3.1, 16.3, Math.PI, indoor)
  }

  // gold gym 28..58
  wall(28, 16.2, 28, 33.4, 3.4)
  wall(58, 16.2, 58, 33.4, 3.4)
  {
    flat(28, 16, M.gym, 43, 25, 0.115, indoor)
    // hoops
    for (const x of [30, 56]) {
      box(0.14, 3.2, 0.14, M.darkMetal, x, 25, 0)
      box(1.6, 1.1, 0.08, M.white, x + (x < 40 ? 0.85 : -0.85), 25, 2.6)
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 6, 14), M.red)
      rim.rotation.x = Math.PI / 2
      rim.position.set(x + (x < 40 ? 1.1 : -1.1), 2.35, 25)
      indoor.add(rim)
    }
    // bleachers, four rows on the north wall
    for (let i = 0; i < 4; i++) box(22, 0.36, 0.8, M.metal, 43, 32.2 - i * 0.8, 0.18 + i * 0.36)
    // banners
    for (const [x, name] of [[33, 'TROJANS'], [43, '2026'], [53, 'GOLD GYM']]) {
      labelPlane(signTexture(name, { w: 512, h: 96, size: 46 }), 2.6, 0.5, x, 3.1, 16.3, Math.PI, indoor)
    }
    labelPlane(signTexture('TROJAN GYMNASIUM', { w: 768, h: 96, size: 42, bg: '#123f2c' }), 5, 0.6, 43, 3.15, 32.6, 0, indoor)
  }

  // back hall between cafeteria and library, to the north door
  // (corridor at x -2..2, z 16..33)
  wall(-2, 16.2, -2, 33.4, 3.4, M.drywall, 0, indoor, 0.01)
  wall(2, 16.2, 2, 33.4, 3.4, M.drywall, 0, indoor, 0.01)
  // north exit doors, standing open
  labelPlane(signTexture('HOLDEN FIELD →', { w: 512, h: 96, size: 44 }), 2.2, 0.42, 0, 2.9, 33.2, Math.PI, indoor)

  // a few messes and paper balls are spawned by the game, not here

  // InstancedMesh looks at its geometry centre when it decides to cull, which
  // is wrong for a mesh whose copies span the campus. Draw them all instead.
  for (const g of [outdoor, indoor]) {
    g.traverse((o) => {
      if (o.isInstancedMesh) o.frustumCulled = false
    })
  }

  /* walking paths, used by students and by the minimap */
  const paths = {
    hall: [[-52, 14], [-24, 14], [0, 14], [24, 14], [52, 14]],
    lobby: [[0, 6], [0, 14]],
    west: [[-52, 14], [-52, 6], [-45, 6]],
    courts: [[-40, 2.8], [-66, 2.8], [-66, 20], [-90, 20]],
    stadium: [[0, -2], [40, -2], [70, 20], [100, 26], [126, 26]],
    baseball: [[70, 60], [110, 70], [118, 84]],
    parking: [[0, -8], [-30, -18], [-60, -22], [-90, -22]],
  }

  const campus = {
    building: B,
    tennis: TN,
    stadium: ST,
    baseball: BB,
    pond: { x: -92, z: -16, rx: 18, rz: 11 },
    bounds: { x1: -126, x2: 184, z1: -50, z2: 154 },
    entrance: { x: 0, z: -2 },
    parking: { x: -6, z: -25, w: 150, d: 34 },
  }

  return { outdoor, indoor, colliders, paths, campus }
}
