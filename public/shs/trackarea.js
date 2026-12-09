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

const FIELD_TURF = '#2f6d35'
const FIELD_TURF_ALT = '#336f3a'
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
  const S = 20 // pixels per metre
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
  const draw = (str, u, v, h, rot) => {
    x.save()
    x.translate(X(u), Y(v))
    x.rotate(rot)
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
  spread('SIMSBURY', u2 - 8, u1 + 8, G1 / 2 + 0.3, 2.9, Math.PI)
  spread('TROJANS', u1 + 8, u2 - 8, (G2 + ld) / 2 - 0.3, 2.9, 0)

  // yard numbers, both sides, tops toward the middle of the field
  for (let i = 1; i <= 9; i++) {
    const v = G1 + (i * 91.44) / 10
    const label = i <= 5 ? String(i * 10) : String((10 - i) * 10)
    draw(label, u1 + 5.4, v, 2.0, -Math.PI / 2)
    draw(label, u2 - 5.4, v, 2.0, Math.PI / 2)
  }

  // midfield: a ring with the school initial
  x.strokeStyle = PAINT
  x.lineWidth = 0.14 * S
  x.beginPath()
  x.arc(X(mid), Y((G1 + G2) / 2), 5.4 * S, 0, TAU)
  x.stroke()
  draw('S', mid, (G1 + G2) / 2 + 0.15, 5.2, -Math.PI / 2)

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

function netTexture() {
  const [c, x] = canvas(64, 64)
  x.clearRect(0, 0, 64, 64)
  x.strokeStyle = 'rgba(250,250,246,.96)'
  x.lineWidth = 2.6
  for (let i = 0; i <= 64; i += 16) {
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
      if (mask[j] > 127 && d <= OUT) {
        // the rubber, with its grain
        const n = (Math.random() - 0.5) * 13
        R = 0xa8 + n
        G = 0x4c + n
        B = 0x37 + n
        // a lane line every 1.22 m, then the kerb at the inner edge
        const half = 0.045
        let ink = 0
        for (let lane = 1; lane <= 8; lane++) {
          const t = 1 - (Math.abs(d - lane * LANE) - half) / feather
          if (t > ink) ink = t
        }
        const kerb = 1 - (Math.abs(d - OUT) - 0.06) / feather
        if (kerb > ink) ink = kerb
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

  /* --- the paint that sits on the lanes --- */
  const bandZ = b.cz + b.d * 0.28
  const cx = (v) => toX(v)
  const cy = (v) => toY(v)
  // start and finish: a white band across every lane
  mctx.fillStyle = '#f7f6ef'
  mctx.fillRect(0, cy(bandZ) - 0.11 / mz / 2, S, 0.11 / mz)
  // lane numbers, just past the line, read from the infield
  mctx.save()
  mctx.fillStyle = '#f7f6ef'
  mctx.textAlign = 'center'
  mctx.textBaseline = 'middle'
  const numZ = bandZ + 3.2
  for (let lane = 1; lane <= 8; lane++) {
    const d = (8.5 - lane) * LANE + 0.16 // lane 8 sits on the outside
    let ex = Infinity
    for (let c = 0; c < S; c++) {
      if (mask[(Math.round(cy(numZ)) * S + c) * 4] > 127) {
        ex = b.x1 + (c + 0.5) * mx
        break
      }
    }
    if (!Number.isFinite(ex)) continue
    const px = cx(ex + d + 0.2)
    const py = cy(numZ)
    mctx.translate(px, py)
    mctx.rotate(-Math.PI / 2)
    mctx.font = `700 ${Math.round(1.0 / mz)}px Arial, sans-serif`
    mctx.fillText(String(lane), 0, 0)
    mctx.setTransform(1, 0, 0, 1, 0, 0)
  }
  mctx.restore()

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

  kit.add(world)
  const x1 = Math.min(bx1, xF - ROWS * RUN) - 0.5
  colliderAt(x1, zA - 0.6, xF + 0.6, zB + 0.6, 0)
  return { x1, zA, zB }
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
  }
  const nt = netTexture()
  nt.repeat.set(1 / 0.11, 1 / 0.11)
  M.net = new THREE.MeshStandardMaterial({
    map: nt,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.9,
    color: '#ffffff',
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

  return { field: fbox, frame: fframe, bank, track: track ? bboxOf(track.pts) : null }
}
