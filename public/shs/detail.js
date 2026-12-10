/**
 * The campus, dressed.
 *
 * `build.js` lays out the real property: the concrete, the fields, the walls,
 * the rooms. This file puts the life a school has on top of it — the cars in
 * the lot, the students on the paths and in the halls, the light poles, the
 * benches, the bins, the rooftop units, the trees that line the walk.
 *
 * It is kept apart from the building on purpose. Everything here is instanced:
 * one drawing call for every car body, one for every pair of legs, one for every
 * light pole. A school with forty people, twenty cars and a hundred bits of
 * street furniture costs a couple of dozen calls, not a thousand, so the page
 * still runs on a Chromebook.
 */
import * as THREE from 'three'
import { DATA, inPoly } from './build.js'

const TAU = Math.PI * 2
const rand = (a, b) => a + Math.random() * (b - a)
const pick = (l) => l[Math.floor(Math.random() * l.length)]

function bboxPts(pts) {
  let x1 = Infinity
  let z1 = Infinity
  let x2 = -Infinity
  let z2 = -Infinity
  for (const [x, z] of pts) {
    if (x < x1) x1 = x
    if (x > x2) x2 = x
    if (z < z1) z1 = z
    if (z > z2) z2 = z
  }
  return { x1, z1, x2, z2, w: x2 - x1, d: z2 - z1, cx: (x1 + x2) / 2, cz: (z1 + z2) / 2 }
}

const SKINS = ['#c08a63', '#8d5a3b', '#e2b894', '#6f4a2f', '#a9714b', '#d8a077', '#5c3a25']
const SHIRTS = ['#25445c', '#7a2f33', '#2f5d3a', '#5c636b', '#c9a13a', '#3b3f6b', '#8a4c8f', '#d9d2c2', '#b8543c']
const PANTS = ['#2b3340', '#3d3a34', '#22303c', '#4a4038', '#556070']
const HAIRS = ['#2a2320', '#4b3526', '#8d6b3f', '#b08d57', '#1d1b19']
const CAR_COLORS = ['#8f2f2f', '#2f5d8f', '#c9c4b6', '#2f6b4a', '#3a3d42', '#7a4a2a', '#e6e3d8', '#4a5f7a']

export function dressWorld(scene, worldData, opts = {}) {
  const lite = !!opts.lite
  const entry = worldData.entry
  const SB = worldData.box
  const school = DATA.building.outer
  const colliders = worldData.colliders
  const out = new THREE.Group()
  out.name = 'detail'
  scene.add(out)

  const M4 = new THREE.Matrix4()
  const Q = new THREE.Quaternion()
  const V = new THREE.Vector3()
  const ONE = new THREE.Vector3(1, 1, 1)

  const matCache = new Map()
  function mat(color, rough = 0.85, extra) {
    const key = `${color}|${rough}|${extra ? JSON.stringify(extra) : ''}`
    let m = matCache.get(key)
    if (!m) {
      m = new THREE.MeshStandardMaterial({ color, roughness: rough, ...(extra || {}) })
      matCache.set(key, m)
    }
    return m
  }

  // one instanced mesh, filled by a list of placements
  function instanced(geo, material, list, fill, colors) {
    if (!list.length) return null
    const mesh = new THREE.InstancedMesh(geo, material, list.length)
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    list.forEach((item, i) => {
      fill(item, M4, i)
      mesh.setMatrixAt(i, M4)
      if (colors) mesh.setColorAt(i, colors(item, i))
    })
    mesh.instanceMatrix.needsUpdate = true
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    mesh.castShadow = !lite
    mesh.receiveShadow = !lite
    out.add(mesh)
    return mesh
  }

  const put = (x, y, z, ry = 0, rx = 0, sx = 1, sy = 1, sz = 1) => {
    Q.setFromEuler(new THREE.Euler(rx, ry, 0))
    return M4.compose(V.set(x, y, z), Q, new THREE.Vector3(sx, sy, sz))
  }

  const lotPoly = DATA.polys.find((p) => p.k === 'parking')
  const lot = lotPoly ? bboxPts(lotPoly.pts) : null
  const field = DATA.polys.find((p) => p.sport === 'american_football')
  const fieldBox = field ? bboxPts(field.pts) : null
  const campusBox = worldData.campusBox

  /* ------------------------------------------------------------------ */
  /* cars in the lot                                                     */
  /* ------------------------------------------------------------------ */

  // The player opens in the lot, so no car may stand where he lands: the first
  // thing a new visitor knows about a car is what it looks like from ten metres
  // away, not the inside of its door.
  const keepClear = opts.keepClear || null
  const roomHere = (x, z) => !keepClear || Math.hypot(x - keepClear[0], z - keepClear[1]) > 17

  const carSpots = []
  for (const s of worldData.stalls || []) {
    if (!roomHere(s.x, s.z)) continue
    // a school day: most stalls are taken, a few are empty
    if (Math.random() < 0.2) continue
    carSpots.push({ x: s.x, z: s.z, ry: s.ry, color: pick(CAR_COLORS) })
  }
  // one car pulled up by the doors, well off the walk so it does not stand in
  // front of the person when the page opens
  if (entry) {
    const cx = entry.mx + entry.nx * 15 + entry.dx * 11
    const cz = entry.mz + entry.nz * 15 + entry.dz * 11
    if (roomHere(cx, cz)) {
      carSpots.push({ x: cx, z: cz, ry: Math.atan2(entry.dx, entry.dz) + Math.PI / 2, color: '#7a4a2a' })
    }
  }

  {
    const paint = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.32, metalness: 0.42 })
    const glass = new THREE.MeshStandardMaterial({ color: '#202d36', roughness: 0.1, metalness: 0.6 })
    const tyre = new THREE.MeshStandardMaterial({ color: '#191b1e', roughness: 0.95 })
    const trim = new THREE.MeshStandardMaterial({ color: '#b9c0c6', roughness: 0.3, metalness: 0.85 })
    const head = new THREE.MeshBasicMaterial({ color: '#fff6d2' })
    const tail = new THREE.MeshBasicMaterial({ color: '#d63a30' })
    const colorOf = (c) => new THREE.Color(c.color)
    // a point in the car's own frame: x across it, z along it
    const loc = (c, lx, lz) => [c.x + Math.cos(c.ry) * lx + Math.sin(c.ry) * lz, c.z - Math.sin(c.ry) * lx + Math.cos(c.ry) * lz]

    // body, cabin, glass, trim, wheels and lights: a dozen calls for every car
    instanced(new THREE.BoxGeometry(1.86, 0.66, 4.35), paint, carSpots, (c, m) => put(c.x, 0.72, c.z, c.ry), colorOf)
    instanced(new THREE.BoxGeometry(1.62, 0.62, 2.15), paint, carSpots, (c, m) => {
      const [x, z] = loc(c, 0, -0.15)
      return put(x, 1.34, z, c.ry)
    }, colorOf)
    instanced(new THREE.BoxGeometry(1.66, 0.42, 2.05), glass, carSpots, (c, m) => {
      const [x, z] = loc(c, 0, -0.15)
      return put(x, 1.36, z, c.ry)
    })
    for (const s of [-1, 1]) {
      instanced(new THREE.BoxGeometry(1.9, 0.18, 0.24), trim, carSpots, (c, m) => {
        const [x, z] = loc(c, 0, s * 2.16)
        return put(x, 0.44, z, c.ry)
      })
      instanced(new THREE.BoxGeometry(0.44, 0.17, 0.1), head, carSpots, (c, m) => {
        const [x, z] = loc(c, s * 0.62, 2.2)
        return put(x, 0.9, z, c.ry)
      })
      instanced(new THREE.BoxGeometry(0.4, 0.15, 0.09), tail, carSpots, (c, m) => {
        const [x, z] = loc(c, s * 0.64, -2.2)
        return put(x, 0.92, z, c.ry)
      })
    }
    // four wheels per car, in one call
    const wheels = carSpots.flatMap((c) => [-1, 1].flatMap((sx) => [-1, 1].map((sz) => ({ c, sx, sz }))))
    // the cylinder stands on its end by default: lay it down so its axle runs
    // across the car, then the car's own yaw turns it with the body
    instanced(new THREE.CylinderGeometry(0.38, 0.38, 0.26, 14).rotateZ(Math.PI / 2), tyre, wheels, (w, m) => {
      const [x, z] = loc(w.c, w.sx * 0.96, w.sz * 1.42)
      return put(x, 0.38, z, w.c.ry, 0, 1, 1, 1)
    })
    // one capsule per car, along the body, so an angled nose and tail still
    // stop a walker just outside the paint
    for (const c of carSpots) {
      const dx = Math.sin(c.ry) * 1.245
      const dz = Math.cos(c.ry) * 1.245
      colliders.push({ seg: [c.x - dx, c.z - dz, c.x + dx, c.z + dz], floor: 0, r: 0.95 })
    }
  }

  /* ------------------------------------------------------------------ */
  /* people                                                              */
  /* ------------------------------------------------------------------ */

  const paths = DATA.lines.filter((l) => l.k === 'footway' || l.k === 'path' || l.k === 'cycleway')
  const people = []

  const plaza = entry
    ? { x: entry.mx + entry.nx * 9, z: entry.mz + entry.nz * 9 }
    : { x: lot ? lot.cx : 0, z: lot ? lot.cz : 0 }

  // walkers follow a real footpath, from one end to the other and back
  for (let i = 0; i < (lite ? 10 : 16) && paths.length; i++) {
    const line = pick(paths)
    if (line.pts.length < 2) continue
    const walk = measurePath(line.pts)
    people.push({
      walk,
      s: Math.random() * walk.total,
      dir: Math.random() < 0.5 ? 1 : -1,
      speed: rand(1.1, 1.9),
      x: 0,
      z: 0,
      h: 0,
      phase: rand(0, TAU),
      still: false,
      shirt: pick(SHIRTS),
      pants: pick(PANTS),
      skin: pick(SKINS),
      hair: pick(HAIRS),
      y: 0,
    })
  }
  // a couple of people standing about on the walk, clear of the hedges
  for (let i = 0; i < 3; i++) {
    const along = entry ? 9 + i * 2.4 : rand(-4, 4)
    const side = (i % 2 ? 1 : -1) * rand(2.6, 4.2)
    people.push({
      x: entry ? entry.mx + entry.nx * along + entry.dx * side : plaza.x + rand(-4, 4),
      z: entry ? entry.mz + entry.nz * along + entry.dz * side : plaza.z + rand(-4, 4),
      h: rand(0, TAU),
      speed: 0,
      phase: rand(0, TAU),
      still: true,
      shirt: pick(SHIRTS),
      pants: pick(PANTS),
      skin: pick(SKINS),
      hair: pick(HAIRS),
      y: 0,
    })
  }
  // the inside: students and staff around the big rooms and the halls
  const FLOOR = SB.floor
  for (const z of worldData.zones || []) {
    const y = z.floor === 2 ? FLOOR : 0.1
    // in the natatorium the basin fills the middle, so the people stand on the deck
    const deck = z.id === 'pool'
    for (let i = 0; i < 3; i++) {
      const px = deck ? rand(z.x2 - 2.6, z.x2 - 1.2) : rand(z.x1 + 1.5, z.x2 - 1.5)
      const pz = rand(z.z1 + 1.5, z.z2 - 1.5)
      // a raked room lifts the people who stand in it too
      const sl = (worldData.slopes || []).find((s) => px > s.x1 && px < s.x2 && pz > s.z1 && pz < s.z2)
      people.push({
        x: px,
        z: pz,
        h: rand(0, TAU),
        speed: 0,
        phase: rand(0, TAU),
        still: true,
        shirt: pick(SHIRTS),
        pants: pick(PANTS),
        skin: pick(SKINS),
        hair: pick(HAIRS),
        y: sl ? sl.y0 + (sl.z2 - pz) * sl.rate : y,
      })
    }
  }
  const hallLights = (worldData.lightSpots || []).filter((s) => s[3])
  for (let i = 0; i < hallLights.length; i += 7) {
    const [x, z, y] = hallLights[i]
    people.push({
      x: x + rand(-1.2, 1.2),
      z: z + rand(-1.2, 1.2),
      h: rand(0, TAU),
      speed: 0,
      phase: rand(0, TAU),
      still: true,
      shirt: pick(SHIRTS),
      pants: pick(PANTS),
      skin: pick(SKINS),
      hair: pick(HAIRS),
      y: y - (FLOOR - 0.35),
    })
  }

  /**
   * The crowd is one instanced mesh per body part, and the walking legs are
   * turned by rewriting those instances each frame: thirty people cost seven
   * drawing calls, not three hundred.
   */
  const crowd = (() => {
    const n = people.length
    if (!n) return null
    const skinMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85 })
    const shirtMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 })
    const pantsMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 })
    const hairMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 })
    const shoeMat = new THREE.MeshStandardMaterial({ color: '#202226', roughness: 0.85 })
    const parts = {
      torso: { geo: new THREE.BoxGeometry(0.5, 0.64, 0.3), mat: shirtMat, at: [0, 1.27, 0] },
      hips: { geo: new THREE.BoxGeometry(0.46, 0.2, 0.3), mat: pantsMat, at: [0, 0.94, 0] },
      head: { geo: new THREE.BoxGeometry(0.26, 0.28, 0.26), mat: skinMat, at: [0, 1.8, 0] },
      hair: { geo: new THREE.BoxGeometry(0.28, 0.1, 0.28), mat: hairMat, at: [0, 1.94, 0.01] },
      legL: { geo: new THREE.BoxGeometry(0.18, 0.84, 0.2), mat: pantsMat, pivot: [-0.11, 0.9, 0] },
      legR: { geo: new THREE.BoxGeometry(0.18, 0.84, 0.2), mat: pantsMat, pivot: [0.11, 0.9, 0] },
      armL: { geo: new THREE.BoxGeometry(0.14, 0.56, 0.16), mat: shirtMat, pivot: [-0.32, 1.52, 0] },
      armR: { geo: new THREE.BoxGeometry(0.14, 0.56, 0.16), mat: shirtMat, pivot: [0.32, 1.52, 0] },
    }
    const built = {}
    for (const [key, p] of Object.entries(parts)) {
      const mesh = new THREE.InstancedMesh(p.geo, p.mat, n)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.castShadow = !lite
      mesh.receiveShadow = !lite
      mesh.frustumCulled = false
      out.add(mesh)
      built[key] = mesh
    }
    people.forEach((p, i) => {
      const skin = new THREE.Color(p.skin)
      const shirt = new THREE.Color(p.shirt)
      const pants = new THREE.Color(p.pants)
      const hair = new THREE.Color(p.hair)
      built.torso.setColorAt(i, shirt)
      built.hips.setColorAt(i, pants)
      built.head.setColorAt(i, skin)
      built.hair.setColorAt(i, hair)
      built.legL.setColorAt(i, pants)
      built.legR.setColorAt(i, pants)
      built.armL.setColorAt(i, shirt)
      built.armR.setColorAt(i, shirt)
    })
    for (const m of Object.values(built)) if (m.instanceColor) m.instanceColor.needsUpdate = true

    function write(dt) {
      people.forEach((p, i) => {
        const body = new THREE.Matrix4().makeRotationY(p.h)
        body.setPosition(p.x, p.y, p.z)
        for (const key of ['torso', 'hips', 'head', 'hair']) {
          const part = parts[key]
          M4.copy(body).multiply(new THREE.Matrix4().makeTranslation(part.at[0], part.at[1], part.at[2]))
          built[key].setMatrixAt(i, M4)
        }
        const swing = Math.sin(p.phase) * (p.still ? 0.06 : 0.62)
        for (const [key, side] of [['legL', -1], ['legR', 1]]) {
          const part = parts[key]
          M4.copy(body)
            .multiply(new THREE.Matrix4().makeTranslation(part.pivot[0], part.pivot[1], part.pivot[2]))
            .multiply(new THREE.Matrix4().makeRotationX(swing * side))
            .multiply(new THREE.Matrix4().makeTranslation(0, -0.42, 0))
          built[key].setMatrixAt(i, M4)
        }
        for (const [key, side] of [['armL', -1], ['armR', 1]]) {
          const part = parts[key]
          M4.copy(body)
            .multiply(new THREE.Matrix4().makeTranslation(part.pivot[0], part.pivot[1], part.pivot[2]))
            .multiply(new THREE.Matrix4().makeRotationX(-swing * side * 0.8))
            .multiply(new THREE.Matrix4().makeTranslation(0, -0.28, 0))
          built[key].setMatrixAt(i, M4)
        }
      })
      for (const m of Object.values(built)) m.instanceMatrix.needsUpdate = true
    }
    write(0)
    return { write }
  })()

  // A route is a list of points, and the gap between two points is not a set
  // length. A walker who steps by point index runs at whatever speed those
  // points happen to be apart, which on a real footpath is tens of metres a
  // second. Measure the route once, then walk it in metres.
  function measurePath(pts) {
    const cum = [0]
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    }
    return { pts, cum, total: cum[cum.length - 1] }
  }

  function stepPeople(dt) {
    for (const p of people) {
      if (p.still || !p.walk) continue
      const { pts, cum, total } = p.walk
      p.s += p.dir * p.speed * dt
      if (p.s >= total) {
        p.s = total
        p.dir = -1
      } else if (p.s <= 0) {
        p.s = 0
        p.dir = 1
      }
      let k = 0
      while (k < pts.length - 2 && cum[k + 1] < p.s) k += 1
      const len = cum[k + 1] - cum[k]
      const f = len > 0 ? Math.min(1, Math.max(0, (p.s - cum[k]) / len)) : 0
      const a = pts[k]
      const b = pts[k + 1]
      p.x = a[0] + (b[0] - a[0]) * f
      p.z = a[1] + (b[1] - a[1]) * f
      p.h = Math.atan2(b[0] - a[0], b[1] - a[1])
      p.phase += dt * p.speed * 4.6
    }
  }

  /* ------------------------------------------------------------------ */
  /* the poles, the benches, the bins, the rest of the street furniture  */
  /* ------------------------------------------------------------------ */

  const steel = new THREE.MeshStandardMaterial({ color: '#8d949a', roughness: 0.4, metalness: 0.6 })
  const dark = new THREE.MeshStandardMaterial({ color: '#3a4045', roughness: 0.55, metalness: 0.3 })
  const concrete = new THREE.MeshStandardMaterial({ color: '#b9b6ad', roughness: 0.9 })
  const bark = new THREE.MeshStandardMaterial({ color: '#574434', roughness: 0.95 })
  const leafMat = new THREE.MeshStandardMaterial({ color: '#6f7f3a', roughness: 0.95, flatShading: true })
  const white = new THREE.MeshStandardMaterial({ color: '#f4f2ea', roughness: 0.5 })
  const lampGlow = new THREE.MeshStandardMaterial({
    color: '#fff3cf',
    emissive: '#fff0c4',
    emissiveIntensity: 1.6,
    roughness: 0.6,
  })

  // light poles down both sides of the lot
  const poles = []
  if (lot) {
    for (let z = lot.z1 + 10; z < lot.z2; z += 24) {
      poles.push({ x: lot.x1 - 3, z }, { x: lot.x2 + 3, z })
    }
  }
  {
    instanced(new THREE.CylinderGeometry(0.1, 0.14, 8.4, 8), dark, poles, (p, m) => put(p.x, 4.2, p.z))
    instanced(new THREE.BoxGeometry(0.5, 0.18, 1.5), dark, poles, (p, m) => put(p.x, 8.4, p.z, 0))
    instanced(new THREE.BoxGeometry(0.4, 0.08, 1.2), lampGlow, poles, (p, m) => put(p.x, 8.28, p.z, 0))
  }

  // benches, each with its bin, along the walk to the doors
  const benches = []
  if (entry) {
    for (const s of [-1, 1]) {
      for (let k = 1; k <= 3; k++) {
        benches.push({
          x: entry.mx + entry.nx * (8 + k * 9) + entry.dx * s * 4.6,
          z: entry.mz + entry.nz * (8 + k * 9) + entry.dz * s * 4.6,
          ry: Math.atan2(entry.dx, entry.dz) + (s > 0 ? Math.PI : 0),
        })
      }
    }
  }
  if (lot) {
    benches.push({ x: lot.x1 + 2, z: lot.cz, ry: Math.PI / 2 }, { x: lot.x2 - 2, z: lot.cz, ry: -Math.PI / 2 })
  }
  {
    const wood = mat('#8a6440', 0.8)
    instanced(new THREE.BoxGeometry(1.9, 0.1, 0.52), wood, benches, (b, m) => put(b.x, 0.46, b.z, b.ry))
    instanced(new THREE.BoxGeometry(1.9, 0.5, 0.09), wood, benches, (b, m) =>
      put(b.x - Math.sin(b.ry) * 0.24, 0.72, b.z - Math.cos(b.ry) * 0.24, b.ry))
    for (const s of [-1, 1]) {
      const legs = benches.map((b) => ({ ...b, s }))
      instanced(new THREE.BoxGeometry(0.1, 0.44, 0.44), dark, legs, (b, m) =>
        put(b.x + Math.cos(b.ry) * b.s * 0.8, 0.22, b.z - Math.sin(b.ry) * b.s * 0.8, b.ry))
    }
  }
  {
    const bins = benches.map((b) => ({
      x: b.x + Math.cos(b.ry) * 1.5,
      z: b.z - Math.sin(b.ry) * 1.5,
    }))
    instanced(new THREE.CylinderGeometry(0.3, 0.26, 0.9, 10), dark, bins, (b, m) => put(b.x, 0.45, b.z))
    instanced(new THREE.CylinderGeometry(0.33, 0.33, 0.07, 10), steel, bins, (b, m) => put(b.x, 0.93, b.z))
  }

  // bollards across the front of the doors, planters either side
  if (entry) {
    const bol = []
    for (let k = -3; k <= 3; k++) {
      bol.push({
        x: entry.mx + entry.nx * 7.4 + entry.dx * k * 1.9,
        z: entry.mz + entry.nz * 7.4 + entry.dz * k * 1.9,
      })
    }
    instanced(new THREE.CylinderGeometry(0.11, 0.13, 0.95, 8), steel, bol, (b, m) => put(b.x, 0.48, b.z))
    instanced(new THREE.SphereGeometry(0.12, 8, 6), steel, bol, (b, m) => put(b.x, 0.98, b.z))
    const planters = [-1, 1].map((s) => ({
      x: entry.mx + entry.nx * 4.4 + entry.dx * s * 6.6,
      z: entry.mz + entry.nz * 4.4 + entry.dz * s * 6.6,
    }))
    instanced(new THREE.BoxGeometry(1.5, 0.7, 1.5), concrete, planters, (p, m) => put(p.x, 0.35, p.z))
    instanced(new THREE.IcosahedronGeometry(0.75, 1), leafMat, planters, (p, m) => put(p.x, 1.05, p.z))
    // the flagpole on the plaza
    const fx = entry.mx + entry.nx * 14 + entry.dx * -9
    const fz = entry.mz + entry.nz * 14 + entry.dz * -9
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 11, 8), steel)
    pole.position.set(fx, 5.5, fz)
    out.add(pole)
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), mat('#d8c07a', 0.35, { metalness: 0.6 }))
    ball.position.set(fx, 11.1, fz)
    out.add(ball)
    // the flag over the entrance is the United States flag
    const flagTex = (() => {
      const cv = document.createElement('canvas')
      cv.width = 260
      cv.height = 150
      const x = cv.getContext('2d')
      for (let i = 0; i < 13; i++) {
        x.fillStyle = i % 2 ? '#f4f2ea' : '#b22234'
        x.fillRect(0, (i * 150) / 13, 260, 150 / 13 + 1)
      }
      x.fillStyle = '#3c3b6e'
      x.fillRect(0, 0, 104, 80)
      x.fillStyle = '#ffffff'
      for (let r = 0; r < 7; r++) {
        for (let s = 0; s < 6; s++) {
          x.beginPath()
          x.arc(8 + s * 17 + (r % 2) * 8.5, 7 + r * 11, 1.9, 0, Math.PI * 2)
          x.fill()
        }
      }
      const t = new THREE.CanvasTexture(cv)
      t.encoding = THREE.sRGBEncoding
      return t
    })()
    const flag = new THREE.Mesh(
      new THREE.PlaneGeometry(2.6, 1.5, 8, 1),
      new THREE.MeshStandardMaterial({ map: flagTex, roughness: 0.9, side: THREE.DoubleSide }),
    )
    const fp = flag.geometry.attributes.position
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i)
      fp.setZ(i, Math.sin((x + 1.3) * 1.6) * 0.16 * ((x + 1.3) / 2.6))
    }
    fp.needsUpdate = true
    flag.geometry.computeVertexNormals()
    flag.position.set(fx + 1.35, 10.1, fz)
    flag.rotation.y = Math.atan2(entry.nx, entry.nz) + Math.PI / 2
    out.add(flag)
    const hydrant = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.72, 10), mat('#a33a2c', 0.7))
    hydrant.position.set(entry.mx + entry.nx * 5.5 + entry.dx * 15, 0.36, entry.mz + entry.nz * 5.5 + entry.dz * 15)
    out.add(hydrant)
  }

  // rooftop plant: air handlers and vents, which is what a flat roof looks like
  {
    const units = []
    for (let i = 0; i < 9; i++) {
      const x = SB.x1 + SB.w * (0.12 + (i % 3) * 0.36) + rand(-4, 4)
      const z = SB.z1 + SB.d * (0.16 + Math.floor(i / 3) * 0.32) + rand(-4, 4)
      if (!inPoly(school, x, z)) continue
      if (DATA.building.holes.some((h) => inPoly(h, x, z))) continue
      units.push({ x, z, s: rand(0.8, 1.5) })
    }
    instanced(new THREE.BoxGeometry(2.4, 1.1, 1.8), concrete, units, (u, m) => put(u.x, SB.wallH + 0.55, u.z, 0, 0, u.s, u.s, u.s))
    instanced(new THREE.CylinderGeometry(0.42, 0.42, 0.5, 10), steel, units, (u, m) => put(u.x + 1.1 * u.s, SB.wallH + 1.2, u.z, 0, 0, u.s, u.s, u.s))
  }

  // trees that hug the building and the walk, so the lawn is not a green sea
  {
    const spots = []
    const push = (x, z) => {
      if (!inPoly(DATA.campus, x, z)) return
      if (inPoly(school, x, z)) return
      if (DATA.building.holes.some((h) => inPoly(h, x, z))) return
      if (DATA.polys.some((p) => (p.k === 'parking' || p.k === 'track') && inPoly(p.pts, x, z))) return
      if (spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 9)) return
      // nothing tall within sight of the front doors: the sign has to read
      if (entry && Math.hypot(x - entry.mx, z - entry.mz) < 30) return
      spots.push([x, z])
    }
    // a ring around the school, twelve metres off the wall
    const ring = 26
    for (let i = 0; i < ring; i++) {
      const t = i / ring
      const x = SB.x1 - 13 + Math.cos(t * TAU) * (SB.w / 2 + 15)
      const z = SB.cz + Math.sin(t * TAU) * (SB.d / 2 + 15)
      if (Math.random() < 0.35) continue
      if (entry && Math.hypot(x - entry.mx, z - entry.mz) < 26) continue
      push(x, z)
    }
    // and along the walk from the lot, well off the pavement
    if (entry) {
      for (let d = 24; d < 80; d += 12) {
        for (const s of [-1, 1]) push(entry.mx + entry.nx * d + entry.dx * s * 12, entry.mz + entry.nz * d + entry.dz * s * 12)
      }
    }
    if (fieldBox) {
      for (let i = 0; i < 10; i++) push(fieldBox.x1 - 8, fieldBox.z1 + (fieldBox.d * i) / 9)
    }
    const trunkGeo = new THREE.CylinderGeometry(0.18, 0.32, 5.4, 7)
    const crownGeo = new THREE.IcosahedronGeometry(1, 1)
    const crowns = spots.flatMap(([x, z]) => {
      const s = rand(0.85, 1.3)
      return [0, 1, 2].map((k) => ({
        x: x + [0, 1.5, -1.4][k] * s,
        z: z + [0, 0.9, -1.0][k] * s,
        y: [5.4, 6.6, 6.2][k] * s,
        s: [2.35, 1.75, 1.65][k] * s,
      }))
    })
    instanced(trunkGeo, bark, spots, ([x, z], m) => put(x, 2.7, z))
    instanced(crownGeo, leafMat, crowns, (c, m) => put(c.x, c.y, c.z, rand(0, TAU), 0, c.s, c.s * 0.85, c.s), () =>
      new THREE.Color(pick(['#a8542a', '#8f7a34', '#6e6a2c', '#b2703a', '#5c6b34', '#9a6b2f', '#7a8b3c'])))
  }

  // hedges along the entrance walk: a low green wall that frames the doors
  if (entry) {
    const hedges = []
    for (let d = 6; d < 46; d += 4.2) {
      for (const s of [-1, 1]) {
        hedges.push({
          x: entry.mx + entry.nx * d + entry.dx * s * 6.2,
          z: entry.mz + entry.nz * d + entry.dz * s * 6.2,
          ry: Math.atan2(entry.dx, entry.dz),
        })
      }
    }
    instanced(new THREE.BoxGeometry(4.0, 0.9, 0.9), leafMat, hedges, (h, m) => put(h.x, 0.45, h.z, h.ry))
  }

  /* ------------------------------------------------------------------ */
  /* inside: what a school hall has that a corridor of boxes does not     */
  /* ------------------------------------------------------------------ */

  {
    // Exit signs sit over a doorway, so they always land on a real wall. They
    // are the one thing every school corridor has that a corridor of boxes
    // does not, and they cost one drawing call for the whole building.
    const exitMat = new THREE.MeshStandardMaterial({
      color: '#0f6b45',
      emissive: '#35c489',
      emissiveIntensity: 0.85,
      roughness: 0.7,
      side: THREE.DoubleSide,
    })
    const doors = (worldData.doorways || []).map((d) => ({
      x: d.x,
      z: d.z,
      y: (d.f === 0 ? 0.1 : d.f * FLOOR + 0.1) + 3.0,
      ry: d.ry === 0 ? 0 : Math.PI / 2,
    }))
    instanced(new THREE.PlaneGeometry(0.98, 0.32), exitMat, doors, (d, m) => put(d.x, d.y, d.z, d.ry))
  }

  {
    // notice boards on the corridor walls, one poster sheet as the picture
    const sheets = (() => {
      const c = document.createElement('canvas')
      c.width = 256
      c.height = 160
      const g = c.getContext('2d')
      g.fillStyle = '#6b4a2e'
      g.fillRect(0, 0, 256, 160)
      const cols = ['#f2efe3', '#e8d9a8', '#c7dbe8', '#f0c9c4', '#dfe8cf']
      for (let i = 0; i < 9; i++) {
        g.save()
        g.translate(12 + (i % 3) * 78, 10 + Math.floor(i / 3) * 48)
        g.rotate(rand(-0.06, 0.06))
        g.fillStyle = pick(cols)
        g.fillRect(0, 0, 62, 40)
        g.fillStyle = 'rgba(30,40,35,.55)'
        for (let l = 0; l < 4; l++) g.fillRect(6, 8 + l * 7, 46 - l * 5, 2)
        g.restore()
      }
      const t = new THREE.CanvasTexture(c)
      t.encoding = THREE.sRGBEncoding
      return t
    })()
    // A board hangs on a wall, and the only wall positions this pass knows are
    // the doorways. Two boards per corridor stretch, either side of a door, sit
    // on the wall it opens through.
    const boardMat = new THREE.MeshStandardMaterial({ map: sheets, roughness: 0.85 })
    const frames = []
    for (const d of worldData.doorways || []) {
      if (d.type !== 'class' && d.type !== 'science') continue
      if (Math.random() < 0.55) continue
      const base = (d.f === 0 ? 0.1 : d.f * FLOOR + 0.1) + 1.75
      const along = d.ry === 0 ? [1, 0] : [0, 1]
      frames.push({
        x: d.x - along[0] * 2.1,
        z: d.z - along[1] * 2.1,
        y: base,
        ry: d.ry === 0 ? 0 : Math.PI / 2,
      })
    }
    instanced(new THREE.PlaneGeometry(1.1, 0.72), boardMat, frames, (f, m) => put(f.x, f.y, f.z, f.ry))
  }

  /* ------------------------------------------------------------------ */
  /* animation                                                          */
  /* ------------------------------------------------------------------ */

  function animate(dt) {
    stepPeople(dt)
    if (crowd) crowd.write(dt)
  }

  return { animate, people, cars: carSpots }
}
