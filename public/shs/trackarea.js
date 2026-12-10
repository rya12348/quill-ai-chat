/**
 * Holden Field: the track, the turf, the bleachers and the event areas, all
 * built by hand.
 *
 * Everything here is made from canvases and geometry: no models are loaded.
 * The field paint is one texture, the goals are real frames with sagging
 * nets, the bleachers are tiers on a steel frame, and the throwing and
 * jumping areas have their circles, boards, pits and cages.
 *
 * The order of work: find the real polygons, build a local frame for each,
 * then stand each asset in its own frame. The field's long axis is not on the
 * compass, so its frame is taken from its own corners and the paint follows
 * that frame, not the world axes.
 */
import * as THREE from 'three'

const TAU = Math.PI * 2

/* ------------------------------------------------------------------ */
/* small tools                                                         */
/* ------------------------------------------------------------------ */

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
  t.anisotropy = 8
  t.encoding = THREE.sRGBEncoding
  return t
}

function inPoly(pts, x, z) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i]
    const [xj, zj] = pts[j]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside
  }
  return inside
}

function bboxOf(pts) {
  let x1 = Infinity, z1 = Infinity, x2 = -Infinity, z2 = -Infinity
  for (const [x, z] of pts) {
    x1 = Math.min(x1, x); x2 = Math.max(x2, x)
    z1 = Math.min(z1, z); z2 = Math.max(z2, z)
  }
  return { x1, z1, x2, z2, w: x2 - x1, d: z2 - z1, cx: (x1 + x2) / 2, cz: (z1 + z2) / 2 }
}

function shapeOf(pts) {
  return new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)))
}

function flatGeo(pts) {
  const geo = new THREE.ShapeGeometry(shapeOf(pts), 4)
  geo.rotateX(-Math.PI / 2)
  return geo
}

/**
 * A pile of simple parts that become one instanced mesh per material.
 * A bleacher is a few hundred planks; drawn one by one that is a few hundred
 * draw calls, which the frame cannot spare.
 */
class Kit {
  constructor() {
    this.buckets = new Map()
  }
  _b(m, kind, geo) {
    const key = m.uuid + kind
    let a = this.buckets.get(key)
    if (!a) this.buckets.set(key, (a = { m, geo, items: [] }))
    return a
  }
  box(m, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
    const a = this._b(m, 'b', new THREE.BoxGeometry(1, 1, 1))
    a.items.push({
      p: new THREE.Vector3(x, y, z),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      s: new THREE.Vector3(w, h, d),
    })
    return this
  }
  // a cylinder: its length runs along Y, then it is turned
  post(m, r, len, x, y, z, rx = 0, ry = 0, rz = 0) {
    const a = this._b(m, 'c', new THREE.CylinderGeometry(1, 1, 1, 10))
    a.items.push({
      p: new THREE.Vector3(x, y, z),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      s: new THREE.Vector3(r, len, r),
    })
    return this
  }
  ball(m, r, x, y, z, sx = 1, sy = 1, sz = 1) {
    const a = this._b(m, 's', new THREE.SphereGeometry(1, 12, 9))
    a.items.push({ p: new THREE.Vector3(x, y, z), q: new THREE.Quaternion(), s: new THREE.Vector3(r * sx, r * sy, r * sz) })
    return this
  }
  add(world, opts = {}) {
    const mtx = new THREE.Matrix4()
    for (const a of this.buckets.values()) {
      if (!a.items.length) continue
      const inst = new THREE.InstancedMesh(a.geo, a.m, a.items.length)
      a.items.forEach((it, i) => {
        mtx.compose(it.p, it.q, it.s)
        inst.setMatrixAt(i, mtx)
      })
      inst.instanceMatrix.needsUpdate = true
      inst.castShadow = opts.shadow !== false
      inst.receiveShadow = true
      world.add(inst)
    }
  }
}

/* ------------------------------------------------------------------ */
/* the field                                                           */
/* ------------------------------------------------------------------ */

/**
 * The field's own frame, taken from its corners. The polygon leans about half
 * a degree off the world axes; paint laid on world axes would run off the
 * sidelines by half a metre at the far end.
 */
function fieldFrame(pts) {
  const o = new THREE.Vector2(pts[0][0], pts[0][1])
  const u = new THREE.Vector2(pts[1][0] - o.x, pts[1][1] - o.y)
  const w = new THREE.Vector2(pts[3][0] - o.x, pts[3][1] - o.y)
  const lw = u.length()
  u.normalize()
  w.addScaledVector(u, -w.dot(u))
  const ld = w.length()
  w.normalize()
  return { o, u, w, lw, ld }
}

const FIELD_TURF = '#2c6633'
const FIELD_TURF_ALT = '#306a37'
const PAINT = '#f4f6f0'
const SOCCER = 'rgba(244,246,240,.5)'

/**
 * The turf and every line on it, drawn in field metres.
 *
 * American football comes first: 10-yard end zones, a line every 5 yards,
 * hash marks every yard, yard numbers on both sides, the team name in each
 * end zone and a midfield mark. Soccer lines go over it, thin and pale, so
 * the field reads as a football field that also hosts soccer.
 */
function fieldSurface(pts) {
  const F = fieldFrame(pts)
  const { lw, ld } = F
  const S = 26 // pixels per metre: fine enough that paint still reads at 25 m
  const cw = Math.round(lw * S)
  const ch = Math.round(ld * S)
  const [c, x] = canvas(cw, ch)
  const X = (u) => u * S
  const Y = (v) => v * S

  // turf, mown in bands across the short axis
  x.fillStyle = FIELD_TURF
  x.fillRect(0, 0, cw, ch)
  const bands = 18
  for (let i = 0; i < bands; i++) {
    x.fillStyle = i % 2 ? FIELD_TURF_ALT : FIELD_TURF
    x.fillRect(0, (i * ch) / bands, cw, ch / bands + 1)
  }
  // the fine grain of the artificial grass
  for (let i = 0; i < 26000; i++) {
    const g = Math.random()
    x.fillStyle = g > 0.5 ? 'rgba(255,255,255,.045)' : 'rgba(0,20,0,.055)'
    x.fillRect(Math.random() * cw, Math.random() * ch, 2, 1)
  }

  const G1 = 9.14 // goal line, north end
  const G2 = G1 + 91.44 // goal line, south end
  const SL = 0.9 // sidelines, this far in from the turf edge
  const u1 = SL
  const u2 = lw - SL
  const mid = lw / 2

  // end zones: a darker green and a white back line
  x.fillStyle = 'rgba(0,0,0,.10)'
  x.fillRect(0, 0, cw, Y(G1))
  x.fillRect(0, Y(G2), cw, ch - Y(G2))

  // the playing surface lines
  x.strokeStyle = PAINT
  x.lineWidth = 0.12 * S
  x.lineCap = 'butt'
  x.strokeRect(X(u1), Y(G1), X(u2) - X(u1), Y(G2) - Y(G1))
  // a line every five yards
  x.lineWidth = 0.10 * S
  for (let i = 1; i < 20; i++) {
    const v = G1 + (i * 91.44) / 20
    x.beginPath()
    x.moveTo(X(u1), Y(v))
    x.lineTo(X(u2), Y(v))
    x.stroke()
  }
  // hash marks, one a yard, two rows
  const hashU = [mid - 8.075, mid + 8.075]
  x.lineWidth = 0.10 * S
  for (let v = G1 + 0.9144; v < G2 - 0.4; v += 0.9144) {
    for (const hu of hashU) {
      x.beginPath()
      x.moveTo(X(hu - 0.46), Y(v))
      x.lineTo(X(hu + 0.46), Y(v))
      x.stroke()
    }
  }

  // the coaching box: a broken line along the west touchline
  x.lineWidth = 0.10 * S
  x.setLineDash([1.2 * S, 1.2 * S])
  x.beginPath()
  x.moveTo(X(u1 + 2.6), Y(G1 + 18))
  x.lineTo(X(u1 + 2.6), Y(G2 - 18))
  x.stroke()
  x.setLineDash([])

  /* --- text --- */
  // The ground shows the canvas mirrored left to right (the uv u and the
  // world u run opposite ways), so every glyph is mirrored in x here. It then
  // lands the right way up and reads left to right from the field. The canvas
  // y grows southward, so the words sit upright from the field side.
  const draw = (str, u, v, h, rot) => {
    x.save()
    x.translate(X(u), Y(v))
    x.rotate(rot)
    x.scale(-1, 1)
    x.fillStyle = PAINT
    x.font = `900 ${Math.round(h * S)}px Arial, Helvetica, sans-serif`
    x.textAlign = 'center'
    x.textBaseline = 'middle'
    x.fillText(str, 0, 0)
    x.restore()
  }
  // Letters spread across the end zone. Each one is turned so the word is
  // read from the field, looking at the end line: the way a player sees it.
  const spread = (str, ua, ub, v, h, rot) => {
    const n = str.length
    for (let i = 0; i < n; i++) draw(str[i], ua + ((ub - ua) * (i + 0.5)) / n, v, h, rot)
  }
  // The team name in each end zone. The canvas top row is the north edge
  // and its y grows southward, so plain upright text lands upright from the
  // field and its words run west to east, left to right for the reader.
  spread('SIMSBURY', u1 + 8, u2 - 8, G1 / 2 + 0.4, 3.1, 0)
  spread('TROJANS', u1 + 8, u2 - 8, (G2 + ld) / 2 - 0.4, 3.1, Math.PI)

  // yard numbers, both sides, tops toward the middle of the field
  for (let i = 1; i <= 9; i++) {
    const v = G1 + (i * 91.44) / 10
    const label = i <= 5 ? String(i * 10) : String((10 - i) * 10)
    draw(label, u1 + 5.4, v, 2.0, Math.PI / 2)
    draw(label, u2 - 5.4, v, 2.0, -Math.PI / 2)
  }

  // midfield: a ring with the school initial
  x.strokeStyle = PAINT
  x.lineWidth = 0.14 * S
  x.beginPath()
  x.arc(X(mid), Y((G1 + G2) / 2), 5.4 * S, 0, TAU)
  x.stroke()
  draw('S', mid, (G1 + G2) / 2 + 0.15, 5.2, Math.PI / 2)

  /* --- soccer, thin and pale --- */
  const sv1 = 3.6
  const sv2 = ld - 3.6
  const su1 = 2.6
  const su2 = lw - 2.6
  x.strokeStyle = SOCCER
  x.lineWidth = 0.08 * S
  x.strokeRect(X(su1), Y(sv1), X(su2) - X(su1), Y(sv2) - Y(sv1))
  x.beginPath()
  x.moveTo(X(su1), Y((sv1 + sv2) / 2))
  x.lineTo(X(su2), Y((sv1 + sv2) / 2))
  x.stroke()
  x.beginPath()
  x.arc(X(mid), Y((sv1 + sv2) / 2), 9.15 * S, 0, TAU)
  x.stroke()
  x.beginPath()
  x.arc(X(mid), Y((sv1 + sv2) / 2), 0.25 * S, 0, TAU)
  x.fillStyle = SOCCER
  x.fill()
  for (const [end, dir] of [[sv1, 1], [sv2, -1]]) {
    const box = (deep, wide) => {
      x.strokeRect(X(mid - wide / 2), Y(dir > 0 ? end : end - deep), X(mid + wide / 2) - X(mid - wide / 2), deep * S)
    }
    box(16.5, 40.32)
    box(5.5, 18.32)
    // the penalty spot
    x.beginPath()
    x.arc(X(mid), Y(end + dir * 11), 0.2 * S, 0, TAU)
    x.fill()
  }

  const t = tex(c)
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  t.anisotropy = 16
  // the field mesh carries the canvas's own v: without this the whole paint
  // turns upside down, and the team names end up in the wrong end zones
  t.flipY = false
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.94 })
}

/** A polygon with the field frame's own UVs. */
function fieldMesh(pts, mat, y = 0.05) {
  const F = fieldFrame(pts)
  const geo = flatGeo(pts)
  const p = geo.attributes.position
  const uv = geo.attributes.uv
  const v = new THREE.Vector2()
  for (let i = 0; i < p.count; i++) {
    v.set(p.getX(i) - F.o.x, p.getZ(i) - F.o.y)
    uv.setXY(i, v.dot(F.u) / F.lw, v.dot(F.w) / F.ld)
  }
  uv.needsUpdate = true
  const m = new THREE.Mesh(geo, mat)
  m.position.y = y
  m.receiveShadow = true
  return m
}

/* ------------------------------------------------------------------ */
/* nets                                                                */
/* ------------------------------------------------------------------ */

function netTexture(cell = 16, line = 2.6, ink = 'rgba(250,250,246,.96)') {
  const [c, x] = canvas(64, 64)
  x.clearRect(0, 0, 64, 64)
  x.strokeStyle = ink
  x.lineWidth = line
  for (let i = 0; i <= 64; i += cell) {
    x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.stroke()
    x.beginPath(); x.moveTo(0, i); x.lineTo(64, i); x.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.encoding = THREE.sRGBEncoding
  t.anisotropy = 4
  return t
}

/**
 * One net panel between four corners, with a sag in the middle.
 *
 * A flat quad reads as glass. Real net hangs, so each panel bulges along its
 * normal, most in the middle, and keeps its edges straight where it is tied
 * to the frame.
 */
function panel(a, b, c, d, sag) {
  const N = 14
  const M = 8
  const pos = []
  const uv = []
  const idx = []
  const P = (u, v) => {
    const p1 = a.clone().lerp(b, u)
    const p2 = d.clone().lerp(c, u)
    return p1.lerp(p2, v)
  }
  const n = new THREE.Vector3()
  const e1 = new THREE.Vector3()
  const e2 = new THREE.Vector3()
  e1.subVectors(b, a)
  e2.subVectors(d, a)
  n.crossVectors(e1, e2).normalize()
  const du = a.distanceTo(b)
  const dv = a.distanceTo(d)
  for (let j = 0; j <= M; j++) {
    for (let i = 0; i <= N; i++) {
      const u = i / N
      const v = j / M
      const p = P(u, v)
      p.addScaledVector(n, sag * Math.sin(Math.PI * u) * Math.sin(Math.PI * v))
      pos.push(p.x, p.y, p.z)
      uv.push(u * du, v * dv)
    }
  }
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < N; i++) {
      const k = j * (N + 1) + i
      idx.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function mergeGeos(geos) {
  let n = 0
  for (const g of geos) n += g.attributes.position.count
  const pos = new Float32Array(n * 3)
  const uv = new Float32Array(n * 2)
  const idx = []
  let vo = 0
  for (const g of geos) {
    pos.set(g.attributes.position.array, vo * 3)
    uv.set(g.attributes.uv.array, vo * 2)
    const gi = g.index.array
    for (let i = 0; i < gi.length; i++) idx.push(gi[i] + vo)
    vo += g.attributes.position.count
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  out.setIndex(idx)
  out.computeVertexNormals()
  return out
}

/* ------------------------------------------------------------------ */
/* soccer goal                                                         */
/* ------------------------------------------------------------------ */

/**
 * A box goal: square posts, a crossbar, a rear frame at 1.9 m and a net that
 * hangs between them. Built facing +Z, so one turn puts it on either end.
 */
function soccerGoal(world, mats, colliderAt, x, z, turn) {
  const W = 7.32
  const H = 2.44
  const D = 1.9 // the ground frame, behind the line
  const topBack = 1.32 // the top rail, behind the line
  const hb = H * 0.62
  const kit = new Kit()
  const g = new THREE.Group()
  g.position.set(x, 0, z)
  g.rotation.y = turn

  const post = 0.06
  // uprights and crossbar
  for (const s of [-1, 1]) kit.post(mats.post, post, H, (s * W) / 2, H / 2, 0)
  kit.post(mats.post, post, W, 0, H, 0, 0, 0, Math.PI / 2)
  // the rear frame: two slanted struts, a top rail and a ground bar
  for (const s of [-1, 1]) {
    const px = s * W * 0.48
    kit.post(mats.post, 0.045, Math.hypot(hb, topBack), px, hb / 2, -topBack / 2, Math.atan2(topBack, hb), 0, 0)
    kit.post(mats.post, 0.045, D - topBack, px, hb / 2, -(topBack + (D - topBack) / 2) - 0.02, 0, 0, 0)
  }
  kit.post(mats.post, 0.045, W, 0, hb, -topBack, 0, 0, Math.PI / 2)
  kit.post(mats.post, 0.045, W, 0, 0.05, -D, 0, 0, Math.PI / 2)
  kit.box(mats.post, W, 0.05, 0.05, 0, 0.03, -D)
  // the net: top, back, two sides
  const geos = []
  const p = (px, py, pz) => new THREE.Vector3(px, py, pz)
  // top: crossbar to the top rear rail
  geos.push(panel(p(-W / 2, H, 0), p(W / 2, H, 0), p(W / 2, hb, -topBack), p(-W / 2, hb, -topBack), -0.16))
  // back: top rear rail down to the ground bar
  geos.push(panel(p(-W / 2, hb, -topBack), p(W / 2, hb, -topBack), p(W / 2, 0.03, -D), p(-W / 2, 0.03, -D), -0.2))
  // sides: post to the rear frame, a triangle cut into a quad with the
  // bottom edge on the ground
  for (const s of [-1, 1]) {
    geos.push(panel(p((s * W) / 2, H, 0), p((s * W) / 2, 0.03, 0), p((s * W) / 2, 0.03, -D), p((s * W) / 2, hb, -topBack), -0.12))
  }
  const net = new THREE.Mesh(mergeGeos(geos), mats.net)
  net.castShadow = false
  g.add(net)
  kit.add(g)
  world.add(g)
  g.updateMatrixWorld(true)
  // the two posts are solid
  for (const s of [-1, 1]) {
    const p = new THREE.Vector3((s * W) / 2, 0, 0).applyMatrix4(g.matrixWorld)
    colliderAt(p.x - 0.09, p.z - 0.09, p.x + 0.09, p.z + 0.09, 0)
  }
  return g
}

/* ------------------------------------------------------------------ */
/* football uprights                                                   */
/* ------------------------------------------------------------------ */

/**
 * High school uprights: a 23'4" crossbar at 10 ft, posts to 35 ft, held on a
 * single gooseneck that curves out of a padded base. Built facing +Z.
 */
function footballGoal(world, mats, colliderAt, x, z, turn) {
  const W = 7.11
  const BAR = 3.05
  const TOP = 10.67
  const kit = new Kit()
  const g = new THREE.Group()
  g.position.set(x, 0.02, z)
  g.rotation.y = turn

  // the base plate and the gooseneck
  kit.box(mats.pad, 0.5, 0.12, 0.5, 0, 0.06, 0)
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.1, 0),
    new THREE.Vector3(0, 0.55, -0.1),
    new THREE.Vector3(0, 1.5, 0.12),
    new THREE.Vector3(0, 2.55, 0.02),
    new THREE.Vector3(0, BAR, 0),
  ])
  const neck = new THREE.Mesh(new THREE.TubeGeometry(curve, 22, 0.085, 10, false), mats.goal)
  neck.castShadow = true
  g.add(neck)
  // the pad over the bottom of the neck
  kit.box(mats.pad, 0.34, 1.15, 0.34, 0, 0.62, -0.02)

  // crossbar and uprights
  kit.post(mats.goal, 0.075, W, 0, BAR, 0, 0, 0, Math.PI / 2)
  for (const s of [-1, 1]) kit.post(mats.goal, 0.075, TOP - BAR, (s * W) / 2, BAR + (TOP - BAR) / 2, 0)
  // the white sleeve at the top of each upright
  for (const s of [-1, 1]) kit.post(mats.white, 0.085, 0.4, (s * W) / 2, TOP - 0.2, 0)
  kit.add(g)
  world.add(g)
  g.updateMatrixWorld(true)
  const base = new THREE.Vector3(0, 0, 0).applyMatrix4(g.matrixWorld)
  colliderAt(base.x - 0.28, base.z - 0.28, base.x + 0.28, base.z + 0.28, 0)
}

/* ------------------------------------------------------------------ */
/* the ball                                                            */
/* ------------------------------------------------------------------ */

/**
 * A football: a prolate spheroid with pointed tips, white end stripes and a
 * raised lace panel. It lies on the turf, laces up, so the shape reads from
 * a distance.
 */
function football(world, mats, x, z, yaw) {
  const g = new THREE.Group()
  g.position.set(x, 0.142, z) // the turf is at 0.05, then the ball's radius
  g.rotation.y = yaw

  const R = 0.085
  const L = 0.29
  const prof = []
  for (let i = 0; i <= 26; i++) {
    const t = i / 26
    const r = R * Math.pow(Math.sin(Math.PI * t), 0.62)
    prof.push(new THREE.Vector2(Math.max(r, 0.0001), (t - 0.5) * L))
  }
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 26), mats.leather)
  body.rotation.z = Math.PI / 2
  body.castShadow = true
  body.receiveShadow = true
  g.add(body)

  // white stripes near each tip
  for (const s of [-1, 1]) {
    const t = s * 0.088
    const r = R * Math.pow(Math.sin(Math.PI * (t / L + 0.5)), 0.62)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.0007, 0.0065, 6, 20), mats.ballWhite)
    ring.position.x = t
    ring.rotation.y = Math.PI / 2
    g.add(ring)
  }

  // the lace panel: a strap and its stitches, on the top
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.008, 0.026), mats.ballWhite)
  strap.position.set(0, R - 0.006, 0)
  g.add(strap)
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.009, 0.05), mats.ballWhite)
    s.position.set(-0.045 + i * 0.018, R - 0.004, 0)
    g.add(s)
  }
  world.add(g)
  return g
}

/* ------------------------------------------------------------------ */
/* the track                                                           */
/* ------------------------------------------------------------------ */

/**
 * The running track: rubber, eight lanes, the kerb, the start line and the
 * lane numbers.
 *
 * The lanes are the set of points a fixed distance from the real outline, so
 * no line can cross its neighbour or leave the ring. The distance is worked
 * out one edge at a time, over a band each side of that edge: the whole
 * picture at 2048 would cost a second of load time, the band costs about a
 * tenth of that and gives a lane line one pixel wide instead of a smear.
 */
function trackTexture(pts) {
  const b = bboxOf(pts)
  const LANE = 1.22
  const OUT = 8 * LANE + 0.85 // the outer edge to the inner kerb
  const S = 2048
  const mx = b.w / S
  const mz = b.d / S
  const toX = (v) => ((v - b.x1) / b.w) * S
  const toY = (v) => ((v - b.z1) / b.d) * S

  const edges = pts.map((a, i) => {
    const q = pts[(i + 1) % pts.length]
    const dx = q[0] - a[0]
    const dz = q[1] - a[1]
    return { ax: a[0], az: a[1], dx, dz, len2: dx * dx + dz * dz || 1e-9 }
  })

  // how far is each pixel from the outline: only pixels near the ring matter
  const dist = new Float32Array(S * S).fill(999)
  const pad = OUT + 1.2
  for (const e of edges) {
    const ex1 = Math.min(e.ax, e.ax + e.dx) - pad
    const ex2 = Math.max(e.ax, e.ax + e.dx) + pad
    const ez1 = Math.min(e.az, e.az + e.dz) - pad
    const ez2 = Math.max(e.az, e.az + e.dz) + pad
    const c0 = Math.max(0, Math.floor(toX(ex1)))
    const c1 = Math.min(S - 1, Math.ceil(toX(ex2)))
    const r0 = Math.max(0, Math.floor(toY(ez1)))
    const r1 = Math.min(S - 1, Math.ceil(toY(ez2)))
    for (let r = r0; r <= r1; r++) {
      const z = b.z1 + (r + 0.5) * mz
      for (let c = c0; c <= c1; c++) {
        const x = b.x1 + (c + 0.5) * mx
        let t = ((x - e.ax) * e.dx + (z - e.az) * e.dz) / e.len2
        t = t < 0 ? 0 : t > 1 ? 1 : t
        const ddx = x - (e.ax + e.dx * t)
        const ddz = z - (e.az + e.dz * t)
        const d2 = ddx * ddx + ddz * ddz
        const i = r * S + c
        if (d2 < dist[i] * dist[i]) dist[i] = Math.sqrt(d2)
      }
    }
  }

  // which pixels are inside the ring
  const [mc, mctx] = canvas(S, S)
  mctx.fillStyle = '#000'
  mctx.fillRect(0, 0, S, S)
  mctx.fillStyle = '#fff'
  mctx.beginPath()
  pts.forEach(([x, z], i) => (i ? mctx.lineTo(toX(x), toY(z)) : mctx.moveTo(toX(x), toY(z))))
  mctx.closePath()
  mctx.fill()
  const mask = mctx.getImageData(0, 0, S, S).data

  const img = mctx.createImageData(S, S)
  const o = img.data
  const feather = 1.4 * Math.max(mx, mz)
  const bandZ = b.cz + b.d * 0.28
  for (let r = 0; r < S; r++) {
    const z = b.z1 + (r + 0.5) * mz
    for (let c = 0; c < S; c++) {
      const i = r * S + c
      const j = i * 4
      // the infield grass, mown in bands across the property
      let g = 0.5 + 0.5 * Math.sin(z * 0.42)
      let R = 0x40 + g * 5
      let G = 0x64 + g * 6
      let B = 0x37 + g * 4
      const d = dist[i]
      // the mesh cuts the ring out of this texture, so the paint does not have
      // to stop at the polygon edge: painting past it keeps that edge clean
      if (d <= OUT + mx) {
        // the rubber, with its grain
        const n = (Math.random() - 0.5) * 13
        // a soft last half metre at the inner kerb, so the edge is a line and
        // not a flight of stairs
        const t = Math.min(1, Math.max(0, (OUT - d) / (mx * 1.6)))
        R += (0xa8 + n - R) * t
        G += (0x4c + n - G) * t
        B += (0x37 + n - B) * t
        // a lane line every 1.22 m, then the kerb at the inner edge
        const half = 0.045
        let ink = 0
        for (let lane = 1; lane <= 8; lane++) {
          const t = 1 - (Math.abs(d - lane * LANE) - half) / feather
          if (t > ink) ink = t
        }
        const kerb = 1 - (Math.abs(d - OUT) - 0.06) / feather
        if (kerb > ink) ink = kerb
        // the start and finish line, across the lanes only
        if (Math.abs(z - bandZ) < 0.055) ink = 1
        if (ink > 0) {
          const a = (ink > 1 ? 1 : ink) * 0.95
          R += (0xf6 - R) * a
          G += (0xf6 - G) * a
          B += (0xef - B) * a
        }
      }
      o[j] = R
      o[j + 1] = G
      o[j + 2] = B
      o[j + 3] = 255
    }
  }
  mctx.putImageData(img, 0, 0)


  const t = tex(mc)
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  t.anisotropy = 16
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.97 })
}

function trackMesh(world, pts, mat) {
  const b = bboxOf(pts)
  const geo = flatGeo(pts)
  const p = geo.attributes.position
  const uv = geo.attributes.uv
  for (let i = 0; i < p.count; i++) {
    uv.setXY(i, (p.getX(i) - b.x1) / b.w, (b.z2 - p.getZ(i)) / b.d)
  }
  uv.needsUpdate = true
  const m = new THREE.Mesh(geo, mat)
  m.position.y = 0.035
  m.receiveShadow = true
  world.add(m)
  return m
}

/* ------------------------------------------------------------------ */
/* the bleachers                                                       */
/* ------------------------------------------------------------------ */

/**
 * The west bank: ten tiers of aluminium seats on a steel frame, three
 * aisles with stairs and handrails, a guard rail at the front, a rail at the
 * back, and the press box on top. The mapped outline of the bank is the plan
 * of the tiers, so the seats follow it rather than a plain box.
 */
function bleachers(world, pts, colliderAt, mats) {
  const b = bboxOf(pts)
  const ROWS = 10
  const RISE = 0.335
  const RUN = 0.83
  const zA = b.z1 + 2.6
  const zB = b.z2 - 2.6
  const zMid = (zA + zB) / 2
  const L = zB - zA
  // the front edge of the lowest tier, clear of the track's outer edge
  const xF = b.x2 - 1.9
  const aisleW = 1.15
  const aisleAt = [zA + L * 0.26, zA + L * 0.74]
  const kit = new Kit()

  // the pad the frame stands on
  kit.box(mats.pad, Math.abs(xF - (xF - ROWS * RUN)) + 1.5, 0.16, L + 1.6, xF - (ROWS * RUN) / 2 - 0.2, 0.03, zMid)

  // seat decks, risers, seats
  for (let i = 0; i < ROWS; i++) {
    const x0 = xF - i * RUN
    const y = 0.62 + i * RISE
    // three lengths of deck, the aisles left open
    const segs = []
    let from = zA
    for (const a of aisleAt) {
      segs.push([from, a - aisleW / 2])
      from = a + aisleW / 2
    }
    segs.push([from, zB])
    for (const [s1, s2] of segs) {
      const len = s2 - s1
      if (len < 0.2) continue
      const cz = (s1 + s2) / 2
      // the riser under the front of this tier
      kit.box(mats.steel, 0.05, RISE + 0.02, len, x0, y - RISE / 2, cz)
      // the foot deck
      kit.box(mats.seat, RUN - 0.02, 0.055, len, x0 - RUN / 2, y, cz)
      // the seat plank, with a small lip at its back
      kit.box(mats.seat, 0.27, 0.045, len, x0 - 0.21, y + 0.4, cz)
      kit.box(mats.steel, 0.04, 0.055, len, x0 - 0.345, y + 0.425, cz)
    }
    // the seat brackets, a pair per seat bay
    for (let z = zA + 0.6; z < zB - 0.4; z += 1.9) {
      if (aisleAt.some((a) => Math.abs(z - a) < aisleW / 2 + 0.2)) continue
      kit.box(mats.steel, 0.05, 0.4, 0.05, x0 - 0.2, y + 0.2, z)
    }
    // the frame: a column at the front of every tier
    for (let z = zA + 0.4; z <= zB - 0.4; z += 2.55) {
      if (aisleAt.some((a) => Math.abs(z - a) < aisleW / 2 + 0.25)) continue
      kit.box(mats.steel, 0.08, y, 0.08, x0 - 0.02, y / 2, z)
    }
    // a diagonal brace in every other bay, under the deck
    if (i % 2 === 0 && i > 0) {
      for (let z = zA + 1.3; z <= zB - 1; z += 5.1) {
        kit.box(mats.steel, 0.05, RUN * 1.35, 0.05, x0 - RUN / 2, y - RISE / 2, z, 0, 0, Math.PI / 2.6)
      }
    }
  }

  // the aisle stairs: treads that climb the bank between the seats
  for (const a of aisleAt) {
    for (let i = 0; i < ROWS; i++) {
      const y = 0.62 + i * RISE
      kit.box(mats.seat, RUN, 0.06, aisleW - 0.06, xF - i * RUN - RUN / 2, y, a)
      // a nosing on each tread
      kit.box(mats.step, 0.07, 0.02, aisleW - 0.06, xF - i * RUN - RUN + 0.035, y + 0.04, a)
    }
    // the handrails either side of the aisle
    for (const s of [-1, 1]) {
      const zz = a + (s * (aisleW + 0.16)) / 2
      kit.box(mats.rail, 0.05, 0.05, 0.05, xF + 0.1, 1.1, zz)
      kit.box(mats.rail, 0.05, 0.05, 0.05, xF - ROWS * RUN, 0.62 + ROWS * RISE + 1, zz)
      kit.box(mats.rail, Math.hypot(ROWS * RUN, ROWS * RISE) + 0.2, 0.045, 0.045, xF - (ROWS * RUN) / 2, 0.62 + (ROWS * RISE) / 2 + 1.05, zz, 0, 0, Math.atan2(ROWS * RISE, ROWS * RUN))
      for (let i = 0; i <= ROWS; i += 2) {
        const y = 0.62 + i * RISE
        kit.box(mats.rail, 0.04, 1.0, 0.04, xF - i * RUN, y + 0.5, zz)
      }
    }
  }

  // a guard rail along the front, and a rail along the top
  const railRun = (x, y, h) => {
    for (let z = zA + 0.3; z <= zB - 0.2; z += 2.4) kit.box(mats.rail, 0.05, h, 0.05, x, y + h / 2, z)
    kit.box(mats.rail, 0.05, 0.05, L - 0.2, x, y + h, zMid)
    kit.box(mats.rail, 0.04, 0.04, L - 0.2, x, y + h * 0.55, zMid)
  }
  railRun(xF + 0.55, 0, 1.02)
  railRun(xF - ROWS * RUN, 0.62 + (ROWS - 1) * RISE, 1.04)
  // the ends: a sloping rail up the bank
  for (const zz of [zA + 0.2, zB - 0.2]) {
    kit.box(mats.rail, Math.hypot(ROWS * RUN, ROWS * RISE) + 0.4, 0.05, 0.05, xF - (ROWS * RUN) / 2, 0.62 + (ROWS * RISE) / 2 + 0.95, zz, 0, 0, Math.atan2(ROWS * RISE, ROWS * RUN))
    for (let i = 0; i < ROWS; i += 2) {
      const y = 0.62 + i * RISE
      kit.box(mats.rail, 0.04, 0.95, 0.04, xF - i * RUN - 0.1, y + 0.47, zz)
    }
  }

  /* --- the press box, on the top deck --- */
  const topY = 0.62 + (ROWS - 1) * RISE
  const bx1 = xF - ROWS * RUN - 3.1
  const bx2 = xF - ROWS * RUN + 0.1
  const bz1 = zMid - 4.5
  const bz2 = zMid + 4.5
  const bx = (bx1 + bx2) / 2
  const bz = (bz1 + bz2) / 2
  const W = bx2 - bx1
  const D = bz2 - bz1
  const floor = topY + 0.06
  const H = 2.65
  // the floor slab, the walls and the roof
  kit.box(mats.concrete, W + 0.3, 0.22, D + 0.3, bx, floor, bz)
  kit.box(mats.wall, W, H, D, bx, floor + H / 2, bz)
  kit.box(mats.roof, W + 0.7, 0.16, D + 0.7, bx, floor + H + 0.08, bz)
  kit.box(mats.roof, W + 0.7, 0.1, D + 0.7, bx, floor + H + 0.17, bz)
  // the window band, with mullions, on the field side and both ends
  const glassY = floor + 1.62
  kit.box(mats.glass, 0.04, 1.15, D - 0.9, bx2 + 0.01, glassY, bz)
  for (let z = bz1 + 0.6; z < bz2 - 0.4; z += 1.1) kit.box(mats.trim, 0.08, 1.2, 0.07, bx2 + 0.02, glassY, z)
  for (const zz of [bz1, bz2]) {
    kit.box(mats.glass, W - 0.9, 1.1, 0.04, bx, glassY, zz + (zz === bz1 ? -0.01 : 0.01))
  }
  // a door at the south end, a step up to it
  kit.box(mats.door, 0.06, 1.95, 0.95, bx2 + 0.02, floor + 0.98, bz1 + 1.2)
  kit.box(mats.concrete, 1.4, 0.18, 1.3, bx2 + 0.7, topY, bz1 + 1.2)
  // the columns that carry it, down to the ground
  for (const zz of [bz1 + 0.9, bz2 - 0.9]) for (const xx of [bx1 + 0.4, bx2 - 0.4]) kit.box(mats.steel, 0.16, floor, 0.16, xx, floor / 2, zz)
  // a vent on the roof
  kit.box(mats.steel, 1.1, 0.55, 0.9, bx + 1.2, floor + H + 0.4, bz - 1.6)

  // the sign over the windows, facing the field
  const [sc, sx] = canvas(560, 100)
  sx.fillStyle = '#153b2c'
  sx.fillRect(0, 0, 560, 100)
  sx.strokeStyle = '#c9b46a'
  sx.lineWidth = 5
  sx.strokeRect(5, 5, 550, 90)
  sx.fillStyle = '#e9e3d0'
  sx.font = '700 46px Arial, Helvetica, sans-serif'
  sx.textAlign = 'center'
  sx.textBaseline = 'middle'
  sx.fillText('HOLDEN FIELD', 280, 52)
  const st = new THREE.CanvasTexture(sc)
  st.encoding = THREE.sRGBEncoding
  st.anisotropy = 8
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 0.66), new THREE.MeshStandardMaterial({ map: st, roughness: 0.7 }))
  sign.position.set(bx2 + 0.06, floor + H - 0.34, bz)
  sign.rotation.y = Math.PI / 2
  world.add(sign)

  kit.add(world)
  const x1 = Math.min(bx1, xF - ROWS * RUN) - 0.5
  colliderAt(x1, zA - 0.6, xF + 0.6, zB + 0.6, 0)
  return { x1, zA, zB }
}

/* ------------------------------------------------------------------ */
/* the throwing ground                                                 */
/* ------------------------------------------------------------------ */

function sandTexture() {
  const [c, x] = canvas(256, 256)
  x.fillStyle = '#c9b184'
  x.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 9000; i++) {
    const g = Math.random()
    x.fillStyle = g > 0.5 ? 'rgba(255,248,225,.5)' : 'rgba(150,128,92,.35)'
    x.fillRect(Math.random() * 256, Math.random() * 256, 1.6, 1.2)
  }
  // the rake: shallow lines along the pit
  for (let i = 0; i < 256; i += 7) {
    x.strokeStyle = 'rgba(150,128,92,.22)'
    x.lineWidth = 1.4
    x.beginPath()
    x.moveTo(0, i + Math.random() * 2)
    x.lineTo(256, i + Math.random() * 2)
    x.stroke()
  }
  return tex(c)
}

/**
 * A flat apron on a real polygon, with its markings drawn in metres.
 * `paint` gets the canvas, a world-to-pixel map and the polygon's box, so a
 * circle lands on the real centre of a real circle.
 */
function apronSurface(world, pts, paint, base = '#94523f', y = 0.045) {
  const b = bboxOf(pts)
  const S = 40
  const W = Math.max(2, Math.round(b.w * S))
  const H = Math.max(2, Math.round(b.d * S))
  const [c, x] = canvas(W, H)
  x.fillStyle = base
  x.fillRect(0, 0, W, H)
  for (let i = 0; i < W * H * 0.12; i++) {
    x.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.06)'
    x.fillRect(Math.random() * W, Math.random() * H, 2, 1.4)
  }
  if (paint) paint(x, (v) => (v - b.x1) * S, (v) => (v - b.z1) * S, S, b)
  const mat = new THREE.MeshStandardMaterial({ map: tex(c), roughness: 0.96 })
  const geo = flatGeo(pts)
  const p = geo.attributes.position
  const uv = geo.attributes.uv
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - b.x1) / b.w, (b.z2 - p.getZ(i)) / b.d)
  uv.needsUpdate = true
  const m = new THREE.Mesh(geo, mat)
  m.position.y = y
  m.receiveShadow = true
  world.add(m)
  return m
}

/** A throwing circle: the concrete pad, the steel rim and the toe board. */
function throwCircle(world, kit, mats, x, z, r, dir) {
  kit.post(mats.concrete, r, 0.06, x, 0.07, z)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.028, 6, 40), mats.chrome)
  rim.rotation.x = Math.PI / 2
  rim.position.set(x, 0.1, z)
  rim.castShadow = true
  world.add(rim)
  // the toe board on the front edge, square to the throw
  const bx = x + Math.cos(dir) * r
  const bz = z + Math.sin(dir) * r
  kit.box(mats.white, 0.12, 0.1, 1.22, bx, 0.05, bz, 0, -dir, 0)
}

/**
 * The throwing ground: a discus cage, a discus circle, a shot put circle and
 * the painted sectors, on the real apron south of the track.
 */
function throwingArea(world, pts, colliderAt, mats) {
  const DISC = [-210.5, -181.5]
  const SHOT = [-198.5, -172.5]
  const shotDir = Math.atan2(-0.78, 0.62)

  apronSurface(world, pts, (x, X, Z, S) => {
    // the sectors: 34.92 degrees each side, out to the apron's edge
    const sector = (cx, cz, dir, r) => {
      x.strokeStyle = 'rgba(250,250,246,.9)'
      x.lineWidth = 0.09 * S
      for (const s of [-1, 1]) {
        x.beginPath()
        x.moveTo(X(cx), Z(cz))
        x.lineTo(X(cx + Math.cos(dir + s * 0.6095) * r), Z(cz + Math.sin(dir + s * 0.6095) * r))
        x.stroke()
      }
      x.lineWidth = 0.06 * S
      for (const d of [6, 10]) {
        x.beginPath()
        x.arc(X(cx), Z(cz), d * S, dir - 0.6095, dir + 0.6095)
        x.stroke()
      }
    }
    sector(DISC[0], DISC[1], 0, 14)
    sector(SHOT[0], SHOT[1], shotDir, 9)
    // the circles themselves, in concrete grey, with a pale rim
    for (const [cx, cz, r] of [[DISC[0], DISC[1], 1.25], [SHOT[0], SHOT[1], 1.067]]) {
      x.fillStyle = '#b3afa5'
      x.beginPath()
      x.arc(X(cx), Z(cz), r * S, 0, TAU)
      x.fill()
      x.strokeStyle = 'rgba(250,250,246,.85)'
      x.lineWidth = 0.06 * S
      x.stroke()
    }
  })

  const kit = new Kit()
  throwCircle(world, kit, mats, DISC[0], DISC[1], 1.25, 0)
  throwCircle(world, kit, mats, SHOT[0], SHOT[1], 1.067, shotDir)

  /* --- the cage: nine posts round the back, netting between them --- */
  const R = 4.2
  const H = 4.1
  const posts = []
  for (let i = 0; i <= 8; i++) {
    const a = -2.44 + (i * 4.88) / 8 // a 280 degree sweep, opening to the east
    const px = DISC[0] + Math.cos(a) * R
    const pz = DISC[1] + Math.sin(a) * R
    posts.push([px, pz])
    kit.post(mats.cage, 0.075, H, px, H / 2, pz)
    // the foot plate
    kit.box(mats.cage, 0.3, 0.05, 0.3, px, 0.03, pz)
    // the gate post is heavier
    if (i === 0 || i === 8) kit.post(mats.cage, 0.1, H, px, H / 2, pz)
  }
  const netGeos = []
  for (let i = 0; i < 8; i++) {
    const [ax, az] = posts[i]
    const [bx, bz] = posts[i + 1]
    const a = new THREE.Vector3(ax, H, az)
    const b = new THREE.Vector3(bx, H, bz)
    const c2 = new THREE.Vector3(bx, 0.02, bz)
    const d2 = new THREE.Vector3(ax, 0.02, az)
    netGeos.push(panel(a, b, c2, d2, 0.22))
    // the top rail, along the chord
    kit.box(mats.cage, 0.06, 0.06, Math.hypot(bx - ax, bz - az), (ax + bx) / 2, H, (az + bz) / 2, 0, Math.atan2(bx - ax, bz - az), 0)
  }
  const cageNet = new THREE.Mesh(mergeGeos(netGeos), mats.cageNet)
  cageNet.castShadow = false
  world.add(cageNet)
  // the two front posts are solid
  for (const i of [0, 8]) colliderAt(posts[i][0] - 0.14, posts[i][1] - 0.14, posts[i][0] + 0.14, posts[i][1] + 0.14, 0)

  /* --- the shot and the discus, lying by their circles --- */
  kit.ball(mats.chrome, 0.061, SHOT[0] + 1.3, 0.11, SHOT[1] + 0.5)
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.042, 24), mats.chrome)
  disc.position.set(DISC[0] + 1.7, 0.075, DISC[1] + 1.0)
  disc.rotation.z = 0.06
  disc.castShadow = true
  world.add(disc)
  const discRim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.014, 6, 24), mats.discusRim)
  discRim.position.copy(disc.position)
  discRim.rotation.x = Math.PI / 2
  world.add(discRim)

  kit.add(world)
}

/* ------------------------------------------------------------------ */
/* the jumping ground                                                  */
/* ------------------------------------------------------------------ */

/**
 * The jumping ground: a rubber runway on the real apron, a take-off board, a
 * second board for the triple jump, and a sand pit with its concrete curb.
 * The apron's real edge is a wedge, so the runway follows the long edge.
 */
function jumpingArea(world, pts, colliderAt, mats) {
  const A = [-187, -183]
  const C = [-146, -170]
  const U = new THREE.Vector2(C[0] - A[0], C[1] - A[1]).normalize()
  const N = new THREE.Vector2(U.y, -U.x) // into the apron, toward B
  const P = (a, b) => new THREE.Vector2(A[0] + U.x * a + N.x * b, A[1] + U.y * a + N.y * b)
  const turn = -Math.atan2(U.y, U.x)

  apronSurface(world, pts, null, '#5c7a48')
  const kit = new Kit()

  // the runway
  const runA = 9.4
  const runB = 33.5
  const mid = P((runA + runB) / 2, 4.0)
  kit.box(mats.runway, runB - runA, 0.03, 1.22, mid.x, 0.06, mid.y, 0, turn, 0)
  // its pale edges
  for (const s of [-1, 1]) {
    const e = P((runA + runB) / 2, 4.0 + s * 0.63)
    kit.box(mats.white, runB - runA, 0.02, 0.04, e.x, 0.075, e.y, 0, turn, 0)
  }
  // the two boards: long jump at the pit, triple jump further back
  for (const [a, label] of [[runA + 0.1, 'long'], [runA + 6.2, 'triple']]) {
    const p = P(a, 4.0)
    kit.box(mats.board, 0.22, 0.045, 1.22, p.x, 0.085, p.y, 0, turn, 0)
    // the steel lip on the pit side
    const q = P(a - 0.13, 4.0)
    kit.box(mats.chrome, 0.05, 0.05, 1.22, q.x, 0.088, q.y, 0, turn, 0)
  }

  // the pit: sand in a concrete curb
  const pl = 7.6
  const pw = 2.9
  const pc = P(2.0 + pl / 2, 4.0)
  // the curb is a frame, not a slab: the sand sits inside it
  for (const s of [-1, 1]) {
    const e = P(2.0 + pl / 2, 4.0 + s * (pw / 2 + 0.1))
    kit.box(mats.curb, pl + 0.4, 0.16, 0.2, e.x, 0.07, e.y, 0, turn, 0)
  }
  for (const a of [2.0 - 0.1, 2.0 + pl + 0.1]) {
    const f = P(a, 4.0)
    kit.box(mats.curb, 0.2, 0.16, pw + 0.4, f.x, 0.07, f.y, 0, turn, 0)
  }
  kit.box(mats.sand, pl - 0.05, 0.05, pw - 0.05, pc.x, 0.085, pc.y, 0, turn, 0)

  // a rake and a marker board at the pit's side, the way a pit is kept
  const rakeAt = P(1.4, 6.3)
  kit.box(mats.wood, 1.3, 0.04, 0.06, rakeAt.x, 0.16, rakeAt.y, 0, turn + 0.4, 0)
  kit.box(mats.steel, 0.5, 0.03, 0.5, rakeAt.x, 0.02, rakeAt.y, 0, turn, 0)

  kit.add(world)
  colliderAt(pc.x - pl / 2 - 0.3, pc.y - pw / 2 - 0.3, pc.x + pl / 2 + 0.3, pc.y + pw / 2 + 0.3, 0)
  return { a: A, u: U, n: N }
}

/* ------------------------------------------------------------------ */
/* the things round the field                                          */
/* ------------------------------------------------------------------ */

/**
 * A stadium light tower: a concrete foot, a steel pole and a head of fifteen
 * lamps turned to the middle of the field. Four of them stand at the corners
 * of the track, which is what gives the field its shape at a distance.
 */
function lightTower(world, kit, mats, x, z, cx, cz, colliderAt) {
  const H = 16.2
  const yaw = Math.atan2(cx - x, cz - z)
  kit.box(mats.concrete, 0.9, 0.55, 0.9, x, 0.27, z)
  kit.post(mats.pole, 0.18, H, x, H / 2 + 0.3, z)

  const head = new THREE.Group()
  head.position.set(x, H + 0.2, z)
  head.rotation.order = 'YXZ'
  head.rotation.y = yaw
  head.rotation.x = -0.34
  const hk = new Kit()
  hk.box(mats.pole, 4.8, 0.18, 0.6, 0, 0.05, 0)
  hk.box(mats.pole, 4.8, 0.14, 0.55, 0, 1.78, 0)
  hk.box(mats.pole, 0.12, 1.9, 0.14, -2.3, 0.9, 0)
  hk.box(mats.pole, 0.12, 1.9, 0.14, 2.3, 0.9, 0)
  for (let i = 0; i < 5; i++) {
    for (let r = 0; r < 3; r++) {
      hk.box(mats.lamp, 0.72, 0.44, 0.22, -1.76 + i * 0.88, 0.4 + r * 0.62, -0.2)
    }
  }
  hk.add(head)
  world.add(head)
  colliderAt(x - 0.55, z - 0.55, x + 0.55, z + 0.55, 0)
}

/** A park bin: a dark drum with a lid, beside the team benches. */
function bin(kit, mats, x, z, colliderAt) {
  kit.post(mats.bin, 0.36, 0.92, x, 0.46, z)
  kit.post(mats.binLid, 0.4, 0.1, x, 0.95, z)
  kit.post(mats.binLid, 0.2, 0.06, x, 1.02, z)
  colliderAt(x - 0.4, z - 0.4, x + 0.4, z + 0.4, 0)
}


/** Two team benches on the west touchline, the way a sideline is set up. */
function teamBench(world, kit, mats, x, z, colliderAt) {
  const L = 4.8
  // the seat, with a lip at the front
  kit.box(mats.benchSeat, 0.3, 0.05, L, x, 0.46, z)
  kit.box(mats.benchSeat, 0.06, 0.03, L, x + 0.14, 0.455, z)
  // the back rest, leaning a little
  kit.box(mats.benchSeat, 0.05, 0.34, L, x - 0.2, 0.71, z, 0, 0, 0.12)
  // four legs and a foot rail
  for (const s of [-1, 1]) {
    for (const t of [-1, 1]) kit.box(mats.benchFrame, 0.06, 0.46, 0.06, x, 0.23, z + s * 2.0 + t * 0.12)
    kit.box(mats.benchFrame, 0.05, 0.5, 0.05, x - 0.22, 0.68, z + s * 2.0, 0, 0, 0.1)
  }
  kit.box(mats.benchFrame, 0.04, 0.04, L - 0.4, x, 0.18, z)
  kit.box(mats.benchFrame, 0.05, 0.05, L - 0.4, x - 0.22, 0.9, z)
  colliderAt(x - 0.3, z - L / 2, x + 0.25, z + L / 2, 0)
}

/** A scoreboard on two posts, with a hood and a small walkway under it. */
function scoreboard(world, mats, x, z, colliderAt) {
  const W = 4.4
  const H = 2.3
  const y0 = 2.7
  const kit = new Kit()
  for (const s of [-1, 1]) {
    kit.box(mats.scorePost, 0.16, y0 + H + 0.35, 0.16, x + s * (W / 2 + 0.15), (y0 + H + 0.35) / 2, z)
  }
  // the frame round the board, and the hood over the top
  kit.box(mats.scorePost, W + 0.4, 0.14, 0.22, x, y0 + H + 0.08, z)
  kit.box(mats.scorePost, W + 0.4, 0.14, 0.22, x, y0 - 0.05, z)
  for (const s of [-1, 1]) kit.box(mats.scorePost, 0.14, H + 0.1, 0.22, x + s * (W / 2 + 0.13), y0 + H / 2, z)
  kit.box(mats.scorePost, W + 0.6, 0.08, 0.6, x, y0 + H + 0.2, z)
  // the walkway in front of the board
  kit.box(mats.scorePost, W, 0.06, 0.45, x, y0 - 0.15, z - 0.35)
  kit.box(mats.rail, W, 0.04, 0.04, x, y0 + 0.7, z - 0.55)
  for (const s of [-1, 1]) kit.box(mats.rail, 0.04, 0.85, 0.04, x + s * (W / 2 - 0.1), y0 + 0.25, z - 0.55)
  kit.add(world)

  // the face: the school, the two scores and the clock
  const [c, g] = canvas(512, 268)
  g.fillStyle = '#0e1a15'
  g.fillRect(0, 0, 512, 268)
  g.strokeStyle = '#c9b46a'
  g.lineWidth = 4
  g.strokeRect(6, 6, 500, 256)
  g.fillStyle = '#f2efe3'
  g.font = '700 34px Arial, sans-serif'
  g.textAlign = 'center'
  g.fillText('SIMSBURY', 256, 44)
  g.fillStyle = '#c9b46a'
  g.fillRect(60, 58, 392, 2)
  const cell = (cx, label, value) => {
    g.fillStyle = '#8fa79a'
    g.font = '700 19px Arial, sans-serif'
    g.fillText(label, cx, 92)
    g.fillStyle = '#ffb43a'
    g.font = '700 78px Arial, sans-serif'
    g.fillText(value, cx, 176)
  }
  cell(140, 'HOME', '0')
  cell(372, 'VISITOR', '0')
  g.fillStyle = '#c9b46a'
  g.fillRect(250, 74, 2, 128)
  g.fillStyle = '#e8e4d6'
  g.font = '700 22px Arial, sans-serif'
  g.fillText('QTR', 256, 220)
  g.fillStyle = '#ffb43a'
  g.font = '700 34px Arial, sans-serif'
  g.fillText('1', 256, 252)
  const t = new THREE.CanvasTexture(c)
  t.encoding = THREE.sRGBEncoding
  t.anisotropy = 8
  const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 }))
  face.position.set(x, y0 + H / 2, z - 0.13)
  face.rotation.y = Math.PI
  world.add(face)
  // the back of the board
  const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.1), mats.scorePost)
  back.position.set(x, y0 + H / 2, z)
  world.add(back)
  colliderAt(x - W / 2, z - 0.4, x + W / 2, z + 0.4, 0)
}

/* ------------------------------------------------------------------ */
/* the main build                                                      */
/* ------------------------------------------------------------------ */

export function buildFieldArea(world, { DATA, colliderAt }) {
  const M = {
    post: new THREE.MeshStandardMaterial({ color: '#f2f3ef', roughness: 0.42, metalness: 0.12 }),
    goal: new THREE.MeshStandardMaterial({ color: '#e6c23a', roughness: 0.44, metalness: 0.35 }),
    white: new THREE.MeshStandardMaterial({ color: '#f4f2ea', roughness: 0.5 }),
    pad: new THREE.MeshStandardMaterial({ color: '#23262a', roughness: 0.85 }),
    leather: new THREE.MeshStandardMaterial({ color: '#6d3a20', roughness: 0.62 }),
    ballWhite: new THREE.MeshStandardMaterial({ color: '#f3f0e6', roughness: 0.5 }),
    // the banks
    seat: new THREE.MeshStandardMaterial({ color: '#c3c8cd', roughness: 0.36, metalness: 0.55 }),
    steel: new THREE.MeshStandardMaterial({ color: '#3b4146', roughness: 0.5, metalness: 0.55 }),
    rail: new THREE.MeshStandardMaterial({ color: '#2e3438', roughness: 0.42, metalness: 0.6 }),
    step: new THREE.MeshStandardMaterial({ color: '#d9b32f', roughness: 0.6 }),
    concrete: new THREE.MeshStandardMaterial({ color: '#9d9a91', roughness: 0.93 }),
    wall: new THREE.MeshStandardMaterial({ color: '#e2ddd0', roughness: 0.8 }),
    roof: new THREE.MeshStandardMaterial({ color: '#4c5154', roughness: 0.72, metalness: 0.2 }),
    trim: new THREE.MeshStandardMaterial({ color: '#b8b4a9', roughness: 0.7 }),
    door: new THREE.MeshStandardMaterial({ color: '#6d7274', roughness: 0.6, metalness: 0.3 }),
    glass: new THREE.MeshStandardMaterial({ color: '#243640', roughness: 0.08, metalness: 0.75 }),
    // the throwing and jumping grounds
    chrome: new THREE.MeshStandardMaterial({ color: '#b7bcc0', roughness: 0.3, metalness: 0.85 }),
    cage: new THREE.MeshStandardMaterial({ color: '#8b9298', roughness: 0.42, metalness: 0.6 }),
    discusRim: new THREE.MeshStandardMaterial({ color: '#c8a13a', roughness: 0.4, metalness: 0.6 }),
    // A flat rubber strip catches the sky at a grazing angle, and a smooth
    // material turns it into pale glass. Lambert has no gloss, so the runway
    // keeps its colour from every angle, which is what rubber does.
    runway: new THREE.MeshLambertMaterial({ color: '#7f4333' }),
    board: new THREE.MeshLambertMaterial({ color: '#e6e3d6' }),
    curb: new THREE.MeshLambertMaterial({ color: '#a8a49a' }),
    sand: new THREE.MeshLambertMaterial({ map: sandTexture() }),
    wood: new THREE.MeshStandardMaterial({ color: '#9c7a4e', roughness: 0.8 }),
    benchSeat: new THREE.MeshStandardMaterial({ color: '#9aa1a7', roughness: 0.42, metalness: 0.45 }),
    benchFrame: new THREE.MeshStandardMaterial({ color: '#3b4146', roughness: 0.5, metalness: 0.55 }),
    scorePost: new THREE.MeshStandardMaterial({ color: '#3a4145', roughness: 0.55, metalness: 0.45 }),
    pole: new THREE.MeshStandardMaterial({ color: '#6d7479', roughness: 0.52, metalness: 0.55 }),
    lamp: new THREE.MeshStandardMaterial({ color: '#cdd6d2', roughness: 0.3, metalness: 0.2, emissive: '#fff3cf', emissiveIntensity: 0.18 }),
    bin: new THREE.MeshStandardMaterial({ color: '#2f4a3a', roughness: 0.8 }),
    binLid: new THREE.MeshStandardMaterial({ color: '#1d2621', roughness: 0.8 }),
  }
  // one tile of the net carries four meshes, so a repeat of 1/0.56 is a
  // square every 14 cm
  // a plain colour, in this renderer, goes to the screen without the sRGB
  // step that a texture gets: the rubber would come out pale brick. One
  // conversion puts it back where it belongs.
  for (const k of ['runway', 'curb', 'board', 'benchSeat', 'benchFrame']) M[k].color.convertSRGBToLinear()

  const nt = netTexture(16, 2.0)
  nt.repeat.set(1 / 0.56, 1 / 0.56)
  // the cage mesh is finer, eight squares a tile, so a square every 6 cm
  const cn = netTexture(8, 1.5, 'rgba(232,236,230,.95)')
  cn.repeat.set(1 / 0.48, 1 / 0.48)
  M.net = new THREE.MeshStandardMaterial({
    map: nt,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.9,
    color: '#ffffff',
  })
  M.cageNet = new THREE.MeshStandardMaterial({
    map: cn,
    alphaTest: 0.24,
    side: THREE.DoubleSide,
    roughness: 0.85,
    color: '#cdd2cb',
  })
  const field = DATA.polys.find((p) => p.sport === 'american_football')
  const bankPoly = DATA.polys.find((p) => p.k === 'bleachers')
  const track = DATA.polys.find((p) => p.k === 'track')

  let fbox = null
  let fframe = null
  if (field) {
    const fm = fieldSurface(field.pts)
    world.add(fieldMesh(field.pts, fm, 0.05))
    fbox = bboxOf(field.pts)
    fframe = fieldFrame(field.pts)
    const mid = (v) => new THREE.Vector2(fframe.o.x, fframe.o.y)
      .addScaledVector(fframe.u, fframe.lw / 2)
      .addScaledVector(fframe.w, v)
    // soccer goals sit at the very end of the turf, facing in
    const g1 = mid(1.2)
    const g2 = mid(fframe.ld - 1.2)
    soccerGoal(world, M, colliderAt, g1.x, g1.y, 0)
    soccerGoal(world, M, colliderAt, g2.x, g2.y, Math.PI)
    // uprights on each goal line
    const u1 = mid(9.14)
    const u2 = mid(101.0)
    footballGoal(world, M, colliderAt, u1.x, u1.y, 0)
    footballGoal(world, M, colliderAt, u2.x, u2.y, Math.PI)
    // a ball on the turf, on the west hash at the 50
    const bp = mid(52)
    bp.addScaledVector(fframe.u, -8.075)
    football(world, M, bp.x, bp.y, 0.7)
  }

  if (track) {
    const tm = trackTexture(track.pts)
    trackMesh(world, track.pts, tm)
  }

  let bank = null
  if (bankPoly) bank = bleachers(world, bankPoly.pts, colliderAt, M)

  // The sideline props are placed off the field's own frame, so they follow
  // the field if its polygon moves, and the towers come off the track's box.
  if (fframe) {
    const { o, u, w, lw, ld } = fframe
    const at = (v, off) => new THREE.Vector2(o.x, o.y).addScaledVector(u, lw / 2 + off).addScaledVector(w, v)
    const benches = [ld * 0.4, ld * 0.59]
    const k = new Kit()
    for (const v of benches) {
      const p = at(v, 3.0)
      teamBench(world, k, M, p.x, p.y, colliderAt)
    }
    k.add(world)
    const drums = new Kit()
    for (const v of benches) {
      const p = at(v + 4.3, 3.0)
      bin(drums, M, p.x, p.y, colliderAt)
    }
    drums.add(world)
    // the scoreboard stands past the north end, clear of the track
    const sb = at(-34, 0)
    scoreboard(world, M, sb.x, sb.y, colliderAt)

    // four light towers at the corners of the track, aimed at the middle
    const tb = track ? bboxOf(track.pts) : fbox
    const fc = at(ld / 2, 0)
    const towers = new Kit()
    for (const x of [tb.x1 - 5.5, tb.x2 + 9]) {
      for (const z of [tb.z1 + tb.d * 0.21, tb.z1 + tb.d * 0.78]) {
        lightTower(world, towers, M, x, z, fc.x, fc.y, colliderAt)
      }
    }
    towers.add(world)
  }

  // the two aprons south of the track: throwing in the west one, jumping in
  // the east one
  for (const p of DATA.polys) {
    if (p.k !== 'athletics') continue
    const b = bboxOf(p.pts)
    if (b.cz > -150) continue
    if (b.cx < -200) throwingArea(world, p.pts, colliderAt, M)
    else jumpingArea(world, p.pts, colliderAt, M)
  }

  return { field: fbox, frame: fframe, bank, track: track ? bboxOf(track.pts) : null }
}
