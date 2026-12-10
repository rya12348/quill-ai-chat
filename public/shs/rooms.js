/**
 * Every classroom, furnished by hand.
 *
 * `build.js` makes the shell: walls, floors, ceilings, doors, the whiteboard.
 * This file walks the 344 rooms it found and sets each one up around its own
 * board — desks facing it, a chair behind every desk, a teacher's desk in
 * front, shelves, cabinets, sinks, easels, risers, monitors, bins, vents and
 * the one poster that room type has.
 *
 * Nothing here is one repeated block. The layout is chosen from the room's
 * type and its own board wall, and a room's place in the list decides the
 * small differences: which desks carry a bag, which wall gets the map, where
 * the bin stands. Two classrooms are never quite the same room.
 *
 * Everything is instanced by part, so 344 rooms of furniture cost about thirty
 * drawing calls. A desk is a top and four legs; a chair is a seat, a back and
 * four legs; a lab bench has a sink and a tap.
 */
import * as THREE from 'three'
import { inPoly } from './build.js'

const TAU = Math.PI * 2
const rand = (a, b) => a + Math.random() * (b - a)
const pick = (l) => l[Math.floor(Math.random() * l.length)]

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return [c, c.getContext('2d')]
}

function tex(c, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(rx, ry)
  t.encoding = THREE.sRGBEncoding
  return t
}

/* ------------------------------------------------------------------ */
/* the pictures on the walls                                           */
/* ------------------------------------------------------------------ */

function posterSheet(kind) {
  const [c, x] = canvas(192, 256)
  const bg = { class: '#f7f4e8', science: '#eef4f6', arts: '#f6efe4', music: '#f2eef6', media: '#eef1f4' }[kind] || '#f7f4e8'
  x.fillStyle = bg
  x.fillRect(0, 0, 192, 256)
  const head = { class: '#2f6b5a', science: '#2b4a6b', arts: '#8a5a2a', music: '#4a2f5a', media: '#2f3f4a' }[kind] || '#2f6b5a'
  x.fillStyle = head
  x.fillRect(0, 0, 192, 44)
  x.fillStyle = '#f7f4e8'
  x.font = 'bold 19px Arial'
  x.textAlign = 'center'
  const title = { class: 'TROJANS', science: 'LAB SAFETY', arts: 'MAKE ART', music: 'BAND', media: 'DIGITAL' }[kind] || 'SHS'
  x.fillText(title, 96, 29)
  if (kind === 'science') {
    // a flask and a test tube
    x.strokeStyle = '#2b4a6b'
    x.lineWidth = 5
    x.beginPath()
    x.moveTo(70, 80)
    x.lineTo(70, 120)
    x.lineTo(46, 168)
    x.lineTo(94, 168)
    x.lineTo(70, 120)
    x.stroke()
    x.fillStyle = '#7fb3c9'
    x.beginPath()
    x.moveTo(56, 148)
    x.lineTo(84, 148)
    x.lineTo(94, 168)
    x.lineTo(46, 168)
    x.closePath()
    x.fill()
    x.fillStyle = '#c9a13a'
    x.fillRect(120, 96, 18, 72)
    x.fillStyle = '#2b4a6b'
    x.fillRect(120, 96, 18, 8)
  } else if (kind === 'arts') {
    x.fillStyle = '#c9a13a'
    x.beginPath(); x.arc(70, 120, 34, 0, TAU); x.fill()
    x.fillStyle = '#7a2f33'
    x.beginPath(); x.moveTo(120, 86); x.lineTo(158, 158); x.lineTo(82, 158); x.closePath(); x.fill()
    x.fillStyle = '#2f6b5a'
    x.fillRect(52, 172, 88, 10)
  } else if (kind === 'music') {
    x.fillStyle = '#4a2f5a'
    x.font = 'bold 96px Arial'
    x.fillText('♪', 96, 150)
    x.fillStyle = '#c9a13a'
    x.fillRect(40, 176, 112, 6)
  } else if (kind === 'media') {
    x.fillStyle = '#2f3f4a'
    x.fillRect(46, 84, 100, 66)
    x.fillStyle = '#7fb3c9'
    x.fillRect(52, 90, 88, 54)
    x.fillStyle = '#2f3f4a'
    x.fillRect(84, 150, 24, 14)
    x.fillRect(66, 164, 60, 6)
  } else {
    x.fillStyle = '#c9a13a'
    x.beginPath(); x.arc(96, 116, 42, 0, TAU); x.fill()
    x.fillStyle = '#7a2f33'
    x.beginPath(); x.moveTo(96, 82); x.lineTo(126, 146); x.lineTo(66, 146); x.closePath(); x.fill()
  }
  x.fillStyle = '#5b5b52'
  for (let i = 0; i < 5; i++) x.fillRect(30, 196 + i * 11, 132 - (i % 3) * 24, 4)
  return tex(c)
}

function mapSheet() {
  const [c, x] = canvas(256, 160)
  x.fillStyle = '#cfe0e8'
  x.fillRect(0, 0, 256, 160)
  x.fillStyle = '#c9c39a'
  const blobs = [
    [40, 60, 44, 30], [96, 44, 30, 22], [140, 70, 40, 34], [196, 52, 34, 24], [70, 116, 30, 20], [170, 120, 26, 18],
  ]
  for (const [bx, by, bw, bh] of blobs) {
    x.beginPath()
    x.ellipse(bx, by, bw, bh, 0.3, 0, TAU)
    x.fill()
  }
  x.strokeStyle = 'rgba(90,110,120,.5)'
  x.lineWidth = 1
  for (let i = 0; i < 8; i++) {
    x.beginPath(); x.moveTo(0, i * 20); x.lineTo(256, i * 20); x.stroke()
  }
  x.strokeStyle = '#7a5a3a'
  x.lineWidth = 5
  x.strokeRect(0, 0, 256, 160)
  return tex(c)
}

function periodicSheet() {
  const [c, x] = canvas(256, 176)
  x.fillStyle = '#f4f2e8'
  x.fillRect(0, 0, 256, 176)
  const cols = ['#c96a2a', '#2f6b5a', '#2b4a6b', '#8a5a2a', '#7a2f33', '#4a2f5a']
  for (let r = 0; r < 7; r++) {
    for (let i = 0; i < 18; i++) {
      if (r === 0 && (i < 1 || i > 16)) continue
      if (r === 1 && (i < 2 || i > 15)) continue
      if (r > 2 && i > 11) continue
      x.fillStyle = cols[(i + r) % cols.length]
      x.fillRect(6 + i * 13.6, 8 + r * 22, 11, 18)
    }
  }
  return tex(c)
}

function artSheet() {
  const [c, x] = canvas(160, 200)
  x.fillStyle = '#efe6d6'
  x.fillRect(0, 0, 160, 200)
  x.fillStyle = '#c9a13a'
  x.beginPath(); x.arc(60, 70, 40, 0, TAU); x.fill()
  x.fillStyle = '#2f6b5a'
  x.fillRect(20, 110, 120, 26)
  x.fillStyle = '#7a2f33'
  x.beginPath(); x.moveTo(80, 20); x.lineTo(140, 120); x.lineTo(20, 120); x.closePath(); x.fill()
  x.strokeStyle = '#3a3a34'
  x.lineWidth = 6
  x.strokeRect(0, 0, 160, 200)
  return tex(c)
}

function bookSheet() {
  const [c, x] = canvas(256, 64)
  x.fillStyle = '#3a2c20'
  x.fillRect(0, 0, 256, 64)
  const cols = ['#8c3f38', '#2f5d6b', '#c9a23f', '#4a6b3c', '#7b4a7a', '#b06a33', '#d9d2c2']
  let px = 2
  while (px < 254) {
    const w = 6 + Math.floor(Math.random() * 7)
    x.fillStyle = cols[Math.floor(Math.random() * cols.length)]
    x.fillRect(px, 4, w, 56)
    x.fillStyle = 'rgba(0,0,0,.18)'
    x.fillRect(px + w - 1, 4, 1, 56)
    px += w + 1
  }
  return tex(c)
}

function corkSheet() {
  const [c, x] = canvas(256, 160)
  x.fillStyle = '#b98a52'
  x.fillRect(0, 0, 256, 160)
  for (let i = 0; i < 2200; i++) {
    x.fillStyle = Math.random() > 0.5 ? 'rgba(90,60,30,.18)' : 'rgba(230,200,150,.18)'
    x.fillRect(Math.random() * 256, Math.random() * 160, 2, 2)
  }
  const cols = ['#f2efe3', '#e8d9a8', '#c7dbe8', '#f0c9c4', '#dfe8cf']
  for (let i = 0; i < 6; i++) {
    x.save()
    x.translate(14 + (i % 3) * 80, 12 + Math.floor(i / 3) * 76)
    x.rotate(rand(-0.05, 0.05))
    x.fillStyle = pick(cols)
    x.fillRect(0, 0, 62, 58)
    x.fillStyle = 'rgba(30,40,35,.5)'
    for (let l = 0; l < 5; l++) x.fillRect(6, 10 + l * 8, 48 - l * 4, 2)
    x.restore()
  }
  return tex(c)
}

/* ------------------------------------------------------------------ */
/* the furniture                                                       */
/* ------------------------------------------------------------------ */

export function furnishRooms(worldData, opts = {}) {
  const lite = !!opts.lite
  const rooms = worldData.rooms || []
  const FLOOR = worldData.box.floor
  const school = worldData.school
  const holes = worldData.holes || []
  // the big pieces are solid: a desk, a shelf or a piano is not a ghost
  const colliders = worldData.colliders || []
  const SOLID = new Set(['deskTop', 'tableTop', 'shelfUnit', 'cabinet', 'labTop', 'pianoBody', 'riser'])
  // a cell at the edge of the outline runs past the wall: nothing may be put
  // where the building is not
  const inside = (x, z) => inPoly(school, x, z) && !holes.some((h) => inPoly(h, x, z))
  const group = new THREE.Group()
  group.name = 'room-furniture'
  worldData.indoor.add(group)

  const M4 = new THREE.Matrix4()
  const Q = new THREE.Quaternion()
  const V = new THREE.Vector3()
  const S = new THREE.Vector3()
  const E = new THREE.Euler()

  const parts = new Map()
  function part(key, geo, material) {
    if (!parts.has(key)) parts.set(key, { geo, material, list: [] })
    return parts.get(key)
  }
  function put(key, x, y, z, ry = 0, rx = 0, color) {
    const p = parts.get(key)
    if (!p) return
    if (!inside(x, z)) return
    if (SOLID.has(key)) {
      const g = p.geo.parameters || {}
      // a little inside the drawing, so a desk edge does not feel like a wall
      const hw = ((g.width || 0.4) / 2) * 0.85
      const hd = ((g.depth || 0.4) / 2) * 0.85
      const c = Math.abs(Math.cos(ry))
      const s = Math.abs(Math.sin(ry))
      const ax = hw * c + hd * s
      const az = hw * s + hd * c
      // nothing may stand in the wall or in the room next door
      if (roomBox && (x - ax < roomBox.x - roomBox.hw || x + ax > roomBox.x + roomBox.hw || z - az < roomBox.z - roomBox.hd || z + az > roomBox.z + roomBox.hd)) return
      colliders.push({ x1: x - ax, z1: z - az, x2: x + ax, z2: z + az, floor: y > 2 ? Math.round((y - 0.1) / FLOOR) + 1 : 1 })
    }
    p.list.push({ x, y, z, ry, rx, color })
  }

  const wood = new THREE.MeshStandardMaterial({ color: '#a8794a', roughness: 0.72 })
  const woodDark = new THREE.MeshStandardMaterial({ color: '#7d5a38', roughness: 0.78 })
  const metal = new THREE.MeshStandardMaterial({ color: '#8d949a', roughness: 0.42, metalness: 0.6 })
  const darkMetal = new THREE.MeshStandardMaterial({ color: '#3a4045', roughness: 0.5, metalness: 0.35 })
  const plastic = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.62 })
  const stone = new THREE.MeshStandardMaterial({ color: '#cfc9bd', roughness: 0.55 })
  const screen = new THREE.MeshStandardMaterial({ color: '#1b2a33', roughness: 0.22, emissive: '#2a4a5a', emissiveIntensity: 0.5 })
  const fabric = new THREE.MeshStandardMaterial({ color: '#4a5f7a', roughness: 0.95 })
  const red = new THREE.MeshStandardMaterial({ color: '#a33a2c', roughness: 0.6 })
  const paper = new THREE.MeshStandardMaterial({ color: '#f4f2e8', roughness: 0.85 })
  const accent = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 })
  const bookMat = new THREE.MeshStandardMaterial({ map: bookSheet(), roughness: 0.85 })
  const corkMat = new THREE.MeshStandardMaterial({ map: corkSheet(), roughness: 0.95 })

  // one geometry per part, reused by every room
  part('deskTop', new THREE.BoxGeometry(1.25, 0.05, 0.6), wood)
  part('deskBox', new THREE.BoxGeometry(0.55, 0.14, 0.42), woodDark)
  part('deskLeg', new THREE.BoxGeometry(0.045, 0.74, 0.045), metal)
  part('chairSeat', new THREE.BoxGeometry(0.42, 0.05, 0.42), plastic)
  part('chairBack', new THREE.BoxGeometry(0.42, 0.42, 0.05), plastic)
  part('chairLeg', new THREE.BoxGeometry(0.035, 0.45, 0.035), metal)
  part('tableTop', new THREE.BoxGeometry(1.9, 0.06, 1.0), wood)
  part('tableLeg', new THREE.BoxGeometry(0.07, 0.72, 0.07), metal)
  part('stoolSeat', new THREE.CylinderGeometry(0.17, 0.17, 0.05, 12), plastic)
  part('stoolLeg', new THREE.CylinderGeometry(0.03, 0.03, 0.44, 8), metal)
  part('shelfUnit', new THREE.BoxGeometry(0.9, 1.85, 0.32), woodDark)
  part('shelfBoard', new THREE.BoxGeometry(0.86, 0.03, 0.3), wood)
  part('bookRow', new THREE.BoxGeometry(0.8, 0.24, 0.22), bookMat)
  part('cabinet', new THREE.BoxGeometry(1.1, 0.95, 0.5), darkMetal)
  part('cabinetDoor', new THREE.BoxGeometry(0.5, 0.8, 0.03), metal)
  part('bin', new THREE.CylinderGeometry(0.2, 0.17, 0.55, 10), metal)
  part('monitor', new THREE.BoxGeometry(0.5, 0.3, 0.04), screen)
  part('monitorStand', new THREE.BoxGeometry(0.06, 0.18, 0.06), darkMetal)
  part('keyboard', new THREE.BoxGeometry(0.4, 0.02, 0.13), darkMetal)
  part('labTop', new THREE.BoxGeometry(2.2, 0.06, 0.85), stone)
  part('labLeg', new THREE.BoxGeometry(0.06, 0.8, 0.06), metal)
  part('sink', new THREE.BoxGeometry(0.5, 0.1, 0.36), darkMetal)
  part('tap', new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8), metal)
  part('easelLeg', new THREE.BoxGeometry(0.05, 1.6, 0.05), woodDark)
  part('easelBoard', new THREE.BoxGeometry(0.7, 0.9, 0.03), paper)
  part('standPole', new THREE.CylinderGeometry(0.02, 0.02, 1.15, 8), darkMetal)
  part('standPlate', new THREE.BoxGeometry(0.42, 0.3, 0.02), darkMetal)
  part('pianoBody', new THREE.BoxGeometry(1.5, 0.9, 0.6), woodDark)
  part('pianoKeys', new THREE.BoxGeometry(1.3, 0.05, 0.18), paper)
  part('riser', new THREE.BoxGeometry(2.4, 0.2, 0.6), woodDark)
  part('panel', new THREE.BoxGeometry(1.2, 1.8, 0.06), fabric)
  part('vent', new THREE.BoxGeometry(0.6, 0.04, 0.6), darkMetal)
  part('sprinkler', new THREE.CylinderGeometry(0.02, 0.02, 0.08, 6), metal)
  part('fireExt', new THREE.CylinderGeometry(0.09, 0.09, 0.5, 10), red)
  part('accent', new THREE.PlaneGeometry(2.8, 2.6), accent)
  part('poster', new THREE.PlaneGeometry(0.92, 1.22), paper)
  part('map', new THREE.PlaneGeometry(1.8, 1.15), new THREE.MeshStandardMaterial({ map: mapSheet(), roughness: 0.9 }))
  part('periodic', new THREE.PlaneGeometry(1.6, 1.1), new THREE.MeshStandardMaterial({ map: periodicSheet(), roughness: 0.9 }))
  part('artPrint', new THREE.PlaneGeometry(0.9, 1.12), new THREE.MeshStandardMaterial({ map: artSheet(), roughness: 0.9 }))
  part('cork', new THREE.PlaneGeometry(1.7, 1.05), corkMat)
  part('bag', new THREE.BoxGeometry(0.32, 0.4, 0.2), plastic)

  const POSTERS = {
    class: posterSheet('class'),
    science: posterSheet('science'),
    arts: posterSheet('arts'),
    music: posterSheet('music'),
    media: posterSheet('media'),
  }
  const posterMats = {}
  for (const [k, t] of Object.entries(POSTERS)) {
    posterMats[k] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 })
  }

  const ACCENTS = { class: '#2f5d4a', science: '#2b4a6b', arts: '#8a5a2a', music: '#4a2f5a', media: '#2f3f4a' }
  const CHAIRS = ['#3b5b72', '#7a2f33', '#2f5d3a', '#4a4038', '#556070', '#8a4c8f']
  const BAGS = ['#3a4a5c', '#7a2f33', '#2f5d3a', '#4a4038', '#8a4c8f', '#c9a13a']

  let roomIndex = 0
  // the cell a room is drawn in, so a piece can never cross its wall
  let roomBox = null
  for (const r of rooms) {
    const b = r.board
    if (!b) continue
    roomIndex += 1
    roomBox = { x: r.x, z: r.z, hw: (r.w || 9.4) / 2 - 0.3, hd: (r.d || 8.8) / 2 - 0.3 }
    const y = r.f === 0 ? 0.1 : r.f * FLOOR + 0.1
    const nx = Math.sin(b.yaw)
    const nz = Math.cos(b.yaw)
    const tx = Math.cos(b.yaw)
    const tz = -Math.sin(b.yaw)
    // u runs into the room from the board wall, v runs along it. The layout is
    // drawn for a 6.6 m deep, 7.6 m wide room and stretched to the room the
    // board is actually in, which is 9.4 by 8.8 m in this school.
    const alongX = Math.abs(Math.sin(b.yaw)) > 0.5
    const Rw = r.w || 9.4
    const Rd = r.d || 8.8
    const D = alongX ? Rw : Rd
    const Wd = alongX ? Rd : Rw
    const us = D / 6.6
    const vs = Wd / 7.6
    const at = (u, v) => [r.x + nx * (u * us - D / 2) + tx * v * vs, r.z + nz * (u * us - D / 2) + tz * v * vs]
    // the board stands to one side of the door, so the piece in front of it
    // does too (layout units, which `at` stretches back to metres)
    const bv = (b.off || 0) / vs
    const chairYaw = b.yaw + Math.PI
    const seed = roomIndex

    // the feature wall behind the board, in the colour of the subject
    put('accent', b.x + nx * 0.03, y + 1.95, b.z + nz * 0.03, b.yaw, 0, ACCENTS[r.type] || '#2f5d4a')

    // a vent and a sprinkler head, so the ceiling is not a clean sheet
    put('vent', r.x, y + 4.18, r.z)
    put('sprinkler', r.x + 1.4, y + 4.16, r.z - 1.1)

    // a bin by the door wall, and a fire extinguisher on a bracket
    const [binX, binZ] = at(6.0, 3.1)
    put('bin', binX, y + 0.28, binZ)
    const [extX, extZ] = at(6.15, -3.25)
    put('fireExt', extX, y + 1.15, extZ)

    // one poster on a side wall, different from the two by the board
    const side = seed % 2 ? 1 : -1
    const [poX, poZ] = at(3.6, side * 3.62)
    const wallYaw = b.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2)
    put('poster', poX, y + 1.75, poZ, wallYaw, 0, '#ffffff')

    if (r.type === 'office' || r.type === 'staff') {
      // an office: two desks facing each other, a chair each, a shelf
      for (const v of [-1.7, 1.7]) {
        const [ox, oz] = at(3.1, v)
        put('deskTop', ox, y + 0.76, oz, b.yaw)
        put('deskBox', ox, y + 0.66, oz, b.yaw)
        for (const [lx, lz] of [[-0.55, -0.24], [0.55, -0.24], [-0.55, 0.24], [0.55, 0.24]]) {
          put('deskLeg', ox + tx * lx + nx * lz, y + 0.37, oz + tz * lx + nz * lz, b.yaw)
        }
        const [cx, cz] = at(2.4, v)
        put('chairSeat', cx, y + 0.45, cz, chairYaw, 0, '#4a4038')
        put('chairBack', cx + nx * 0.19, y + 0.68, cz + nz * 0.19, chairYaw, 0, '#4a4038')
        for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
          put('chairLeg', cx + tx * lx + nx * lz, y + 0.225, cz + tz * lx + nz * lz, chairYaw)
        }
      }
      const [sx, sz] = at(4.9, 3.5)
      put('shelfUnit', sx, y + 0.93, sz, b.yaw)
      for (const h of [0.55, 1.05, 1.55]) put('shelfBoard', sx, y + h, sz, b.yaw)
      const [px, pz] = at(4.6, -3.5)
      put('poster', px, y + 1.7, pz, b.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2), 0, '#ffffff')
    } else if (r.type === 'conference') {
      // one long table made of four desks in a row, six chairs round it
      for (let i = 0; i < 4; i++) {
        const [dx, dz] = at(2.6 + i * 1.2, 0)
        put('deskTop', dx, y + 0.76, dz, b.yaw)
        put('deskBox', dx, y + 0.66, dz, b.yaw)
      }
      for (const v of [-1.35, 1.35]) {
        for (const u of [3.2, 5.0]) {
          const [cx, cz] = at(u, v)
          put('chairSeat', cx, y + 0.45, cz, chairYaw, 0, '#3b4a5c')
          put('chairBack', cx + nx * 0.19, y + 0.68, cz + nz * 0.19, chairYaw, 0, '#3b4a5c')
          for (const [lx, lz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
            put('chairLeg', cx + tx * lx + nx * lz, y + 0.225, cz + tz * lx + nz * lz, chairYaw)
          }
        }
      }
      const [kx, kz] = at(6.4, 0)
      put('cork', kx, y + 1.6, kz, b.yaw + Math.PI)
    } else if (r.type === 'storage') {
      // a store room: shelves on three walls and a bin
      for (const v of [-3.4, 0, 3.4]) {
        const [sx, sz] = at(5.4, v)
        put('shelfUnit', sx, y + 0.93, sz, b.yaw)
        for (const h of [0.55, 1.05, 1.55]) put('shelfBoard', sx, y + h, sz, b.yaw)
      }
      const [bx, bz] = at(6.2, 6.6)
      put('bin', bx, y + 0.28, bz)
    } else if (r.type === 'class') {
      // three rows of three desks, every one facing the board
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 3; col++) {
          const u = 2.5 + row * 1.45
          const v = (col - 1) * 2.05
          const [dx, dz] = at(u, v)
          put('deskTop', dx, y + 0.76, dz, b.yaw)
          put('deskBox', dx, y + 0.66, dz, b.yaw)
          for (const [ox, oz] of [[-0.55, -0.24], [0.55, -0.24], [-0.55, 0.24], [0.55, 0.24]]) {
            const lx = dx + tx * ox + nx * oz
            const lz = dz + tz * ox + nz * oz
            put('deskLeg', lx, y + 0.37, lz, b.yaw)
          }
          const [cx, cz] = at(u + 0.62, v)
          const chairCol = CHAIRS[(seed + row * 3 + col) % CHAIRS.length]
          put('chairSeat', cx, y + 0.45, cz, chairYaw, 0, chairCol)
          put('chairBack', cx + nx * 0.19, y + 0.68, cz + nz * 0.19, chairYaw, 0, chairCol)
          for (const [ox, oz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
            const lx = cx + tx * ox + nx * oz
            const lz = cz + tz * ox + nz * oz
            put('chairLeg', lx, y + 0.225, lz, chairYaw)
          }
          // a bag on one desk in three, on the floor beside it
          if ((seed + row + col) % 3 === 0) {
            const [bx2, bz2] = at(u + 0.15, v + 0.55)
            put('bag', bx2, y + 0.2, bz2, b.yaw, 0, BAGS[(seed + col) % BAGS.length])
          }
        }
      }
      // the teacher's desk, with its chair turned to the room
      const [tdx, tdz] = at(1.35, bv)
      put('deskTop', tdx, y + 0.76, tdz, b.yaw)
      put('deskBox', tdx, y + 0.66, tdz, b.yaw)
      for (const [ox, oz] of [[-0.55, -0.24], [0.55, -0.24], [-0.55, 0.24], [0.55, 0.24]]) {
        put('deskLeg', tdx + tx * ox + nx * oz, y + 0.37, tdz + tz * ox + nz * oz, b.yaw)
      }
      const [tcx, tcz] = at(0.55, bv + 1.15)
      put('chairSeat', tcx, y + 0.45, tcz, chairYaw, 0, '#4a4038')
      put('chairBack', tcx + nx * 0.19, y + 0.68, tcz + nz * 0.19, chairYaw, 0, '#4a4038')
      for (const [ox, oz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
        put('chairLeg', tcx + tx * ox + nx * oz, y + 0.225, tcz + tz * ox + nz * oz, chairYaw)
      }
      // a shelf of books against a side wall
      const [sx, sz] = at(4.9, -3.55)
      put('shelfUnit', sx, y + 0.93, sz, b.yaw)
      for (const h of [0.55, 1.05, 1.55]) {
        put('shelfBoard', sx, y + h, sz, b.yaw)
        put('bookRow', sx, y + h + 0.15, sz, b.yaw)
      }
      // the map, on the other side wall
      const [mx, mz] = at(3.4, -side * 3.62)
      put('map', mx, y + 1.8, mz, b.yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2))
      // a cork board by the door, on the wall the door is in
      const [kx, kz] = at(6.5, 1.6)
      put('cork', kx, y + 1.7, kz, b.yaw + Math.PI)
    } else if (r.type === 'science') {
      // two lab benches, each with a sink and a tap, stools on both sides
      for (let i = 0; i < 2; i++) {
        const u = 2.7 + i * 1.9
        const [bx2, bz2] = at(u, 0)
        put('labTop', bx2, y + 0.82, bz2, b.yaw)
        for (const [ox, oz] of [[-1.0, -0.32], [1.0, -0.32], [-1.0, 0.32], [1.0, 0.32]]) {
          put('labLeg', bx2 + tx * ox + nx * oz, y + 0.41, bz2 + tz * ox + nz * oz, b.yaw)
        }
        const [skx, skz] = at(u, 0.62)
        put('sink', skx, y + 0.86, skz, b.yaw)
        put('tap', skx, y + 1.0, skz, b.yaw)
        for (const s of [-1, 1]) {
          for (const v of [-0.75, 0, 0.75]) {
            const [stx, stz] = at(u + s * 0.85, v)
            put('stoolSeat', stx, y + 0.46, stz, 0, 0, CHAIRS[(seed + i) % CHAIRS.length])
            put('stoolLeg', stx, y + 0.22, stz)
          }
        }
      }
      // a demo bench at the front, in front of the board and not the door
      const [dbx, dbz] = at(1.45, bv)
      put('labTop', dbx, y + 0.82, dbz, b.yaw)
      for (const [ox, oz] of [[-1.0, -0.32], [1.0, -0.32], [-1.0, 0.32], [1.0, 0.32]]) {
        put('labLeg', dbx + tx * ox + nx * oz, y + 0.41, dbz + tz * ox + nz * oz, b.yaw)
      }
      for (const v of [-2.6, 2.6]) {
        const [cx2, cz2] = at(6.3, v)
        put('cabinet', cx2, y + 0.48, cz2, b.yaw)
        put('cabinetDoor', cx2 + nx * -0.26, y + 0.5, cz2 + nz * -0.26, b.yaw)
      }
      const [px, pz] = at(3.6, -side * 3.62)
      put('periodic', px, y + 1.8, pz, b.yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2))
    } else if (r.type === 'arts') {
      // two big work tables, four stools each
      for (let i = 0; i < 2; i++) {
        const u = 2.8 + i * 1.95
        const [tx2, tz2] = at(u, 0)
        put('tableTop', tx2, y + 0.74, tz2, b.yaw)
        for (const [ox, oz] of [[-0.8, -0.38], [0.8, -0.38], [-0.8, 0.38], [0.8, 0.38]]) {
          put('tableLeg', tx2 + tx * ox + nx * oz, y + 0.37, tz2 + tz * ox + nz * oz, b.yaw)
        }
        for (const [ox, oz] of [[-0.6, -0.85], [0.6, -0.85], [-0.6, 0.85], [0.6, 0.85]]) {
          const [stx, stz] = at(u + oz, ox)
          put('stoolSeat', stx, y + 0.46, stz, 0, 0, CHAIRS[(seed + i) % CHAIRS.length])
          put('stoolLeg', stx, y + 0.22, stz)
        }
      }
      // easels along one wall, turned to the room
      for (let i = 0; i < 3; i++) {
        const [ex, ez] = at(2.6 + i * 1.5, side * 3.15)
        const yaw = b.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2)
        put('easelBoard', ex, y + 1.15, ez, yaw)
        for (const s of [-1, 1]) {
          put('easelLeg', ex + tx * s * 0.3, y + 0.8, ez + tz * s * 0.3, yaw, s * 0.12)
        }
        put('easelLeg', ex - nx * 0.35, y + 0.8, ez - nz * 0.35, yaw, -0.12)
      }
      // a paint cabinet and a sink
      const [cx2, cz2] = at(6.3, -2.4)
      put('cabinet', cx2, y + 0.48, cz2, b.yaw)
      put('cabinetDoor', cx2 + nx * -0.26, y + 0.5, cz2 + nz * -0.26, b.yaw)
      // the sink stands on a cabinet, not in the air
      const [skx, skz] = at(6.3, 2.4)
      put('cabinet', skx, y + 0.48, skz, b.yaw)
      put('sink', skx, y + 0.98, skz, b.yaw)
      put('tap', skx, y + 1.12, skz, b.yaw)
      const [ax, az] = at(3.4, -side * 3.62)
      put('artPrint', ax, y + 1.8, az, b.yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2))
    } else if (r.type === 'music') {
      // three risers at the back, a chair on each step
      for (let i = 0; i < 3; i++) {
        const u = 4.5 + i * 0.62
        const [rx2, rz2] = at(u, 0)
        put('riser', rx2, y + 0.1 + i * 0.2, rz2, b.yaw)
        for (const v of [-1.5, -0.5, 0.5, 1.5]) {
          const [cx2, cz2] = at(u, v)
          put('chairSeat', cx2, y + 0.65 + i * 0.2, cz2, chairYaw, 0, CHAIRS[(seed + i) % CHAIRS.length])
          put('chairBack', cx2 + nx * 0.19, y + 0.88 + i * 0.2, cz2 + nz * 0.19, chairYaw, 0, CHAIRS[(seed + i) % CHAIRS.length])
        }
      }
      // music stands in an arc, and the piano by the board
      for (let i = 0; i < 6; i++) {
        const v = (i - 2.5) * 1.05
        const [sx, sz] = at(2.9 + Math.abs(v) * 0.12, v)
        put('standPole', sx, y + 0.58, sz)
        put('standPlate', sx, y + 1.18, sz, b.yaw + Math.PI)
      }
      const [px, pz] = at(1.5, -2.5)
      put('pianoBody', px, y + 0.45, pz, b.yaw)
      put('pianoKeys', px + nx * 0.2, y + 0.93, pz + nz * 0.2, b.yaw)
      // acoustic panels on both side walls
      for (const s of [-1, 1]) {
        for (const u of [2.6, 4.2]) {
          const [ax, az] = at(u, s * 3.62)
          put('panel', ax, y + 1.9, az, b.yaw + (s > 0 ? -Math.PI / 2 : Math.PI / 2))
        }
      }
    } else if (r.type === 'media') {
      // two rows of three computer desks, a chair at each
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 3; col++) {
          const u = 2.6 + row * 1.7
          const v = (col - 1) * 2.05
          const [dx, dz] = at(u, v)
          put('deskTop', dx, y + 0.76, dz, b.yaw)
          put('deskBox', dx, y + 0.66, dz, b.yaw)
          for (const [ox, oz] of [[-0.55, -0.24], [0.55, -0.24], [-0.55, 0.24], [0.55, 0.24]]) {
            put('deskLeg', dx + tx * ox + nx * oz, y + 0.37, dz + tz * ox + nz * oz, b.yaw)
          }
          put('monitor', dx, y + 1.06, dz, b.yaw)
          put('monitorStand', dx, y + 0.87, dz, b.yaw)
          put('keyboard', dx, y + 0.79, dz + nz * 0.18, b.yaw)
          const [cx2, cz2] = at(u + 0.62, v)
          const chairCol = CHAIRS[(seed + row * 3 + col) % CHAIRS.length]
          put('chairSeat', cx2, y + 0.45, cz2, chairYaw, 0, chairCol)
          put('chairBack', cx2 + nx * 0.19, y + 0.68, cz2 + nz * 0.19, chairYaw, 0, chairCol)
          for (const [ox, oz] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) {
            put('chairLeg', cx2 + tx * ox + nx * oz, y + 0.225, cz2 + tz * ox + nz * oz, chairYaw)
          }
        }
      }
      // a server rack and a printer against the back wall
      const [rx2, rz2] = at(6.3, -2.6)
      put('cabinet', rx2, y + 0.48, rz2, b.yaw)
      put('cabinetDoor', rx2 + nx * -0.26, y + 0.5, rz2 + nz * -0.26, b.yaw)
      const [prx, prz] = at(6.3, 2.6)
      put('cabinet', prx, y + 0.48, prz, b.yaw)
      put('cabinetDoor', prx + nx * -0.26, y + 0.5, prz + nz * -0.26, b.yaw)
    }
  }

  /* ------------------------------------------------------------------ */
  /* the halls: extinguishers, bins, benches                             */
  /* ------------------------------------------------------------------ */

  const halls = (worldData.lightSpots || []).filter((s) => s[3])
  halls.forEach(([x, z, y], i) => {
    const base = y - (FLOOR - 0.35)
    if (i % 9 === 3) put('fireExt', x + 2.9, base + 1.15, z)
    if (i % 11 === 5) put('bin', x - 2.6, base + 0.28, z + 1.4)
    if (i % 13 === 7) put('cork', x + 3.4, base + 1.7, z, -Math.PI / 2)
  })

  /* ------------------------------------------------------------------ */
  /* build the instances                                                 */
  /* ------------------------------------------------------------------ */

  let made = 0
  for (const [key, p] of parts) {
    if (!p.list.length) continue
    const mesh = new THREE.InstancedMesh(p.geo, p.material, p.list.length)
    p.list.forEach((it, i) => {
      E.set(it.rx || 0, it.ry || 0, 0)
      Q.setFromEuler(E)
      M4.compose(V.set(it.x, it.y, it.z), Q, S.set(1, 1, 1))
      mesh.setMatrixAt(i, M4)
      if (it.color) mesh.setColorAt(i, new THREE.Color(it.color))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.castShadow = !lite
    mesh.receiveShadow = !lite
    mesh.frustumCulled = false
    group.add(mesh)
    made += 1
  }

  return { rooms: rooms.length, parts: made, group }
}
