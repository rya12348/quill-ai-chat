/**
 * Simsbury High School, built from the real campus data.
 *
 * Every footprint in here comes from OpenStreetMap: the building outline
 * (64 corners, one courtyard hole), the parking lot, the tennis courts,
 * the track, the baseball and softball fields, the turf, the pond, the
 * bleachers and the footpaths. Nothing is guessed except the inside of the
 * building, which no public map carries: the rooms are laid out on a grid
 * inside the real outline, with two floors and stairs.
 */
import * as THREE from 'three'
import { REAL } from './real.js'

const TAU = Math.PI * 2
const rand = (a, b) => a + Math.random() * (b - a)
export const DATA = REAL

/* ------------------------------------------------------------------ */
/* textures                                                            */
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
  t.anisotropy = 2
  t.encoding = THREE.sRGBEncoding
  return t
}

// Every wall carries its own copy of this texture, so it stays small: each
// copy is a separate picture on the graphics card, and there are many walls.
function brickTex() {
  const [c, x] = canvas(256, 256)
  x.fillStyle = '#8e4c3b'
  x.fillRect(0, 0, 256, 256)
  const bw = 32
  const bh = 13
  for (let r = 0; r < 20; r++) {
    const off = r % 2 ? bw / 2 : 0
    for (let i = -1; i < 9; i++) {
      const v = Math.random() * 0.14 - 0.07
      x.fillStyle = `rgb(${150 + v * 110}, ${80 + v * 60}, ${62 + v * 45})`
      x.fillRect(i * bw + off + 1, r * bh + 1, bw - 2, bh - 2)
    }
  }
  for (let i = 0; i < 900; i++) {
    x.fillStyle = `rgba(0,0,0,${Math.random() * 0.07})`
    x.fillRect(Math.random() * 256, Math.random() * 256, 1, 1)
  }
  return tex(c)
}

function grassTex(base = '#436b38', light = '#4f7a3f') {
  const [c, x] = canvas(256, 256)
  x.fillStyle = base
  x.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 8; i++) {
    x.fillStyle = i % 2 ? light : base
    x.fillRect(0, i * 32, 256, 32)
  }
  for (let i = 0; i < 3000; i++) {
    x.fillStyle = Math.random() > 0.5 ? 'rgba(20,40,15,.10)' : 'rgba(190,210,150,.07)'
    x.fillRect(Math.random() * 256, Math.random() * 256, 1, 2)
  }
  return tex(c)
}

function turfTex() {
  const [c, x] = canvas(256, 256)
  x.fillStyle = '#3d7a44'
  x.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 8; i++) {
    x.fillStyle = i % 2 ? '#427f49' : '#39723f'
    x.fillRect(0, i * 32, 256, 32)
  }
  for (let i = 0; i < 2000; i++) {
    x.fillStyle = 'rgba(255,255,255,.05)'
    x.fillRect(Math.random() * 256, Math.random() * 256, 1, 1)
  }
  return tex(c)
}

function courtTex() {
  const [c, x] = canvas(256, 512)
  x.scale(0.5, 0.5)
  x.fillStyle = '#2f6f52'
  x.fillRect(0, 0, 512, 1024)
  x.fillStyle = '#3d7ea6'
  x.fillRect(28, 28, 456, 968)
  x.strokeStyle = '#f2f5f2'
  x.lineWidth = 6
  x.strokeRect(76, 76, 360, 872)
  x.strokeRect(44, 44, 424, 936)
  x.beginPath(); x.moveTo(44, 512); x.lineTo(468, 512); x.stroke()
  x.beginPath(); x.moveTo(256, 76); x.lineTo(256, 512 - 120); x.stroke()
  x.beginPath(); x.moveTo(256, 512 + 120); x.lineTo(256, 948); x.stroke()
  x.beginPath(); x.moveTo(76, 512 - 120); x.lineTo(436, 512 - 120); x.stroke()
  x.beginPath(); x.moveTo(76, 512 + 120); x.lineTo(436, 512 + 120); x.stroke()
  x.beginPath(); x.moveTo(256, 76); x.lineTo(256, 948); x.stroke()
  x.strokeStyle = 'rgba(255,255,255,.5)'
  x.lineWidth = 4
  x.beginPath(); x.moveTo(44, 512 - 180); x.lineTo(468, 512 - 180); x.stroke()
  x.beginPath(); x.moveTo(44, 512 + 180); x.lineTo(468, 512 + 180); x.stroke()
  return tex(c)
}

function diamondTex() {
  const [c, x] = canvas(256, 256)
  x.scale(0.5, 0.5)
  x.fillStyle = '#4c7039'
  x.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 6000; i++) {
    x.fillStyle = 'rgba(30,50,20,.12)'
    x.fillRect(Math.random() * 512, Math.random() * 512, 2, 2)
  }
  x.save()
  x.translate(120, 400)
  x.rotate(-Math.PI / 4)
  x.fillStyle = '#a9835b'
  x.fillRect(-30, -30, 330, 330)
  x.restore()
  x.strokeStyle = 'rgba(255,255,255,.75)'
  x.lineWidth = 3
  x.beginPath(); x.moveTo(120, 400); x.lineTo(290, 230); x.beginPath(); x.moveTo(120, 400); x.lineTo(290, 230); x.stroke()
  x.beginPath(); x.moveTo(290, 230); x.lineTo(460, 400); x.stroke()
  x.fillStyle = '#fff'
  for (const [bx, by] of [[120, 400], [290, 230], [460, 400]]) x.fillRect(bx - 5, by - 5, 10, 10)
  return tex(c)
}

function windowTex() {
  const [c, x] = canvas(128, 192)
  const g = x.createLinearGradient(0, 0, 0, 192)
  g.addColorStop(0, '#65869b')
  g.addColorStop(0.45, '#37566a')
  g.addColorStop(1, '#243b47')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 192)
  x.fillStyle = 'rgba(235,245,255,.16)'
  x.beginPath(); x.moveTo(0, 0); x.lineTo(128, 0); x.lineTo(0, 130); x.fill()
  x.strokeStyle = '#d8d4c8'
  x.lineWidth = 10
  x.strokeRect(0, 0, 128, 192)
  x.lineWidth = 6
  x.beginPath(); x.moveTo(0, 96); x.lineTo(128, 96); x.stroke()
  return tex(c)
}

function chainTex() {
  const [c, x] = canvas(128, 128)
  x.strokeStyle = 'rgba(165,172,176,.55)'
  x.lineWidth = 1.5
  for (let i = -16; i < 32; i++) {
    x.beginPath(); x.moveTo(i * 8, 0); x.lineTo(i * 8 + 128, 128); x.stroke()
    x.beginPath(); x.moveTo(i * 8 + 128, 0); x.lineTo(i * 8, 128); x.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(4, 1)
  t.encoding = THREE.sRGBEncoding
  return t
}

function signTex(lines, opts = {}) {
  const w = opts.w || 512
  const h = opts.h || 128
  const [c, x] = canvas(w, h)
  x.fillStyle = opts.bg || '#0f2b25'
  x.fillRect(0, 0, w, h)
  x.strokeStyle = opts.fg || '#d8c07a'
  x.lineWidth = 6
  x.strokeRect(8, 8, w - 16, h - 16)
  x.fillStyle = opts.fg || '#d8c07a'
  x.textAlign = 'center'
  x.textBaseline = 'middle'
  const list = Array.isArray(lines) ? lines : [lines]
  list.forEach((line, i) => {
    x.font = `bold ${opts.size || 54}px Arial`
    x.fillText(line, w / 2, h / 2 + (i - (list.length - 1) / 2) * (opts.size || 54) * 1.15)
  })
  return tex(c)
}

function shelfTex() {
  const [c, x] = canvas(256, 256)
  x.fillStyle = '#5d4a37'
  x.fillRect(0, 0, 256, 256)
  const cols = ['#8c3f38', '#2f5d6b', '#c9a23f', '#4a6b3c', '#7b4a7a', '#b06a33']
  for (let row = 0; row < 5; row++) {
    const y = 10 + row * 49
    x.fillStyle = '#3a2c20'
    x.fillRect(0, y + 37, 256, 6)
    for (let i = 0; i < 22; i++) {
      x.fillStyle = cols[(i + row) % cols.length]
      const w = 8 + ((i * 7) % 5)
      x.fillRect(6 + i * 11, y + 4, w, 33)
    }
  }
  return tex(c)
}

function gymFloorTex() {
  const [c, x] = canvas(768, 495)
  x.scale(0.75, 0.75)
  // maple boards, then the court paint on top
  for (let i = 0; i < 660; i += 14) {
    x.fillStyle = (i / 14) % 2 ? '#cf9f63' : '#c6974f'
    x.fillRect(0, i, 1024, 14)
    x.fillStyle = 'rgba(120,80,40,.16)'
    x.fillRect(0, i, 1024, 1)
  }
  x.strokeStyle = '#f7f3e6'
  x.lineWidth = 5
  x.strokeRect(34, 34, 1024 - 68, 660 - 68)
  x.beginPath()
  x.moveTo(512, 34)
  x.lineTo(512, 626)
  x.stroke()
  x.beginPath()
  x.arc(512, 330, 92, 0, TAU)
  x.stroke()
  for (const s of [0, 1]) {
    const bx = s ? 1024 - 34 : 34
    const dir = s ? -1 : 1
    x.strokeRect(bx, 198, dir * 150, 264)
    x.beginPath()
    x.arc(bx + dir * 150, 330, 60, 0, TAU)
    x.stroke()
    x.strokeRect(bx, 286, dir * 60, 88)
  }
  x.fillStyle = 'rgba(247,243,230,.85)'
  x.font = 'bold 44px Arial'
  x.textAlign = 'center'
  x.fillText('TROJANS', 512, 330)
  x.fillStyle = 'rgba(247,243,230,.5)'
  x.font = 'bold 40px Arial'
  x.fillText('SIMSBURY', 512, 560)
  // one court on one floor: the texture must not tile, and the floor's plane
  // reads the canvas bottom up, so the v axis is flipped here
  const t = tex(c)
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping
  t.repeat.set(1, 1)
  t.flipY = false
  return t
}

function terrazzoTex() {
  const [c, x] = canvas(256, 256)
  x.scale(0.5, 0.5)
  x.fillStyle = '#c3bcae'
  x.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 1800; i++) {
    x.fillStyle = ['#8f8a7d', '#e8e3d5', '#a99f8c'][i % 3]
    x.globalAlpha = 0.3
    x.beginPath()
    x.arc(Math.random() * 512, Math.random() * 512, Math.random() * 1.6, 0, TAU)
    x.fill()
  }
  x.globalAlpha = 1
  // the floor's UVs are in metres, so half a tile is one every two metres
  return tex(c, 0.45, 0.45)
}

/** Ceiling: soft acoustic tiles, a grid, and a couple that have seen a leak. */
function ceilingTex() {
  const [c, x] = canvas(256, 256)
  x.fillStyle = '#ece8dd'
  x.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 1600; i++) {
    x.fillStyle = 'rgba(112,108,98,.13)'
    x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2)
  }
  x.strokeStyle = 'rgba(116,113,103,.6)'
  x.lineWidth = 3
  for (const p of [0, 128, 256]) {
    x.beginPath(); x.moveTo(p, 0); x.lineTo(p, 256); x.stroke()
    x.beginPath(); x.moveTo(0, p); x.lineTo(256, p); x.stroke()
  }
  for (let i = 0; i < 3; i++) {
    const cx = Math.random() * 256
    const cy = Math.random() * 256
    const r = 20 + Math.random() * 26
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r)
    g.addColorStop(0, 'rgba(150,138,110,.22)')
    g.addColorStop(1, 'rgba(150,138,110,0)')
    x.fillStyle = g
    x.beginPath()
    x.arc(cx, cy, r, 0, TAU)
    x.fill()
  }
  // two tiles across the picture: one every 1.2 m, as a hall really is
  return tex(c, 1 / 1.2, 1 / 1.2)
}

/** One locker door: vents, a handle, a number plate, a shadow at the frame. */
function lockerTex() {
  const [c, x] = canvas(128, 256)
  const g = x.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, '#3d807d')
  g.addColorStop(0.5, '#306d6b')
  g.addColorStop(1, '#275a59')
  x.fillStyle = g
  x.fillRect(0, 0, 128, 256)
  x.strokeStyle = 'rgba(14,34,34,.55)'
  x.lineWidth = 5
  x.strokeRect(2, 2, 124, 252)
  x.fillStyle = 'rgba(12,30,30,.5)'
  for (let i = 0; i < 5; i++) x.fillRect(22, 20 + i * 8, 84, 4)
  x.fillStyle = '#cfd8d5'
  x.fillRect(98, 116, 7, 36)
  x.fillStyle = '#e8e4d4'
  x.fillRect(42, 196, 44, 22)
  x.fillStyle = '#2b2b26'
  x.font = 'bold 15px Arial'
  x.textAlign = 'center'
  x.fillText('312', 64, 212)
  for (let i = 0; i < 500; i++) {
    x.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`
    x.fillRect(Math.random() * 128, Math.random() * 256, 1, 2)
  }
  return tex(c)
}

/** Painted cinder block: the inside face of an outside wall. */
function blockTex() {
  const [c, x] = canvas(256, 256)
  x.fillStyle = '#e4dfd0'
  x.fillRect(0, 0, 256, 256)
  x.strokeStyle = 'rgba(148,143,130,.5)'
  x.lineWidth = 2
  for (let r = 0; r < 6; r++) {
    const y = r * 42
    x.beginPath(); x.moveTo(0, y); x.lineTo(256, y); x.stroke()
    const off = r % 2 ? 42 : 0
    for (let i = 0; i < 4; i++) {
      const bx = off + i * 84
      x.beginPath(); x.moveTo(bx, y); x.lineTo(bx, y + 42); x.stroke()
    }
  }
  for (let i = 0; i < 1100; i++) {
    x.fillStyle = 'rgba(120,115,100,.07)'
    x.fillRect(Math.random() * 256, Math.random() * 256, 2, 2)
  }
  return tex(c)
}

/** A poster for a classroom wall: a shape, a heading, a few lines of text. */
function posterTex() {
  const [c, x] = canvas(192, 256)
  x.fillStyle = '#f7f4e8'
  x.fillRect(0, 0, 192, 256)
  x.fillStyle = '#2f6b5a'
  x.fillRect(0, 0, 192, 46)
  x.fillStyle = '#f7f4e8'
  x.font = 'bold 22px Arial'
  x.textAlign = 'center'
  x.fillText('TROJANS', 96, 31)
  x.fillStyle = '#c9a13a'
  x.beginPath()
  x.arc(96, 118, 44, 0, TAU)
  x.fill()
  x.fillStyle = '#7a2f33'
  x.beginPath()
  x.moveTo(96, 84)
  x.lineTo(126, 148)
  x.lineTo(66, 148)
  x.closePath()
  x.fill()
  x.fillStyle = '#5b5b52'
  for (let i = 0; i < 6; i++) x.fillRect(28, 182 + i * 12, 136 - (i % 3) * 22, 4)
  return tex(c)
}

/* ------------------------------------------------------------------ */
/* small shape helpers                                                 */
/* ------------------------------------------------------------------ */

function shapeOf(pts, holes = []) {
  const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)))
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))))
  return s
}

function polysOf(shape) {
  const geo = new THREE.ShapeGeometry(shape, 4)
  geo.rotateX(-Math.PI / 2)
  return geo
}

export function inPoly(pts, x, z) {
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

/** Add a polygon to the current canvas path; call beginPath first. */
function tracePath(ctx, pts, toX, toY) {
  pts.forEach(([x, z], i) => (i ? ctx.lineTo(toX(x), toY(z)) : ctx.moveTo(toX(x), toY(z))))
  ctx.closePath()
}

/**
 * The track surface: rubber in the ring, grass in the infield, eight white
 * lanes.
 *
 * Every lane is a fixed distance from the real outline, and the picture is
 * painted from that distance: pixel by pixel, how far is the nearest edge. The
 * old way moved the outline inward once per lane, and at the sharp bends those
 * copies crossed each other and ran off the ring. A distance field cannot: a
 * line is the set of points one lane width from the same edge, so it stays
 * parallel to its neighbour and inside the ring.
 */
function trackSurfaceTex(pts) {
  const b = bboxOf(pts)
  const LANE = 1.22
  const OUT = 8 * LANE + 0.7 // the ring: the outline to the inner kerb
  // 1024, not 512: the ring here is 170 m long, and a lane line is 10 cm. At
  // 512 the lanes are under two pixels apart and merge into one white band.
  const S = 1024
  const toX = (v) => ((v - b.x1) / b.w) * S
  const toY = (v) => ((v - b.z1) / b.d) * S
  const [c, x] = canvas(S, S)

  // a metre is not a pixel: the two sides of the box differ
  const mx = b.w / S
  const mz = b.d / S
  const feather = 0.45 * Math.max(mx, mz)

  // which pixels are inside the ring: fill it, then read the fill back
  x.fillStyle = '#000'
  x.fillRect(0, 0, S, S)
  x.fillStyle = '#fff'
  x.beginPath()
  tracePath(x, pts, toX, toY)
  x.fill()
  const mask = x.getImageData(0, 0, S, S).data

  const edges = pts.map((a, i) => {
    const q = pts[(i + 1) % pts.length]
    const dx = q[0] - a[0]
    const dz = q[1] - a[1]
    return { ax: a[0], az: a[1], dx, dz, len2: dx * dx + dz * dz || 1e-9 }
  })
  const bandZ = b.cz + b.d * 0.28
  const img = x.createImageData(S, S)
  const o = img.data
  for (let row = 0; row < S; row++) {
    const z = b.z1 + (row + 0.5) * mz
    for (let col = 0; col < S; col++) {
      const i = (row * S + col) * 4
      let r = 0x55, g = 0x7a, bl = 0x3f // the grass
      if (mask[i] > 127) {
        const xw = b.x1 + (col + 0.5) * mx
        // the nearest edge of the real outline
        let best = Infinity
        for (const e of edges) {
          let t = ((xw - e.ax) * e.dx + (z - e.az) * e.dz) / e.len2
          t = t < 0 ? 0 : t > 1 ? 1 : t
          const ddx = xw - (e.ax + e.dx * t)
          const ddz = z - (e.az + e.dz * t)
          const d2 = ddx * ddx + ddz * ddz
          if (d2 < best) best = d2
        }
        const d = Math.sqrt(best)
        if (d <= OUT) {
          // the rubber, with its speckle
          const j = (Math.random() - 0.5) * 14
          r = 0xb8 + j
          g = 0x54 + j
          bl = 0x3c + j
          // one white line per lane, then the bolder inner kerb
          const half = 0.09
          let ink = 0
          for (let lane = 1; lane <= 8; lane++) {
            const t = 1 - (Math.abs(d - lane * LANE) - half) / feather
            if (t > ink) ink = t
          }
          const kerb = 1 - (Math.abs(d - OUT) - half * 2) / feather
          if (kerb > ink) ink = kerb
          // the start and finish band, across every lane
          if (Math.abs(z - bandZ) < 0.3) ink = 1
          if (ink > 0) {
            const a = (ink > 1 ? 1 : ink) * 0.94
            r += (0xfa - r) * a
            g += (0xfa - g) * a
            bl += (0xf4 - bl) * a
          }
        }
      }
      o[i] = r
      o[i + 1] = g
      o[i + 2] = bl
      o[i + 3] = 255
    }
  }
  x.putImageData(img, 0, 0)
  return tex(c)
}

/** Painted markings for the turf: soccer pitch lines over faint football yards. */
function fieldTex(pts) {
  const b = bboxOf(pts)
  const PX = 7
  const W = Math.round(b.w * PX)
  const H = Math.round(b.d * PX)
  const [c, x] = canvas(W, H)
  const px = (v) => (v - b.x1) * PX
  const pz = (v) => (v - b.z1) * PX
  x.fillStyle = '#3d7a44'
  x.fillRect(0, 0, W, H)
  for (let i = 0; i < 10; i++) {
    x.fillStyle = i % 2 ? '#427f49' : '#39723f'
    x.fillRect((i * W) / 10, 0, W / 10, H)
  }
  // american football yard lines, faint, across the long axis
  x.strokeStyle = 'rgba(255,255,255,.34)'
  x.lineWidth = 2
  for (let z = b.z1 + 6; z < b.z2 - 4; z += 9.14) {
    x.beginPath()
    x.moveTo(px(b.x1 + 4), pz(z))
    x.lineTo(px(b.x2 - 4), pz(z))
    x.stroke()
  }
  // soccer pitch, inside the turf
  const x1 = b.x1 + 2.6, x2 = b.x2 - 2.6, z1 = b.z1 + 3.0, z2 = b.z2 - 3.0
  x.strokeStyle = 'rgba(255,255,255,.92)'
  x.lineWidth = 4
  x.strokeRect(px(x1), pz(z1), px(x2) - px(x1), pz(z2) - pz(z1))
  x.beginPath()
  x.moveTo(px(x1), pz((z1 + z2) / 2))
  x.lineTo(px(x2), pz((z1 + z2) / 2))
  x.stroke()
  x.beginPath()
  x.arc(px((x1 + x2) / 2), pz((z1 + z2) / 2), 9.15 * PX, 0, TAU)
  x.stroke()
  for (const end of [z1, z2]) {
    const dir = end === z1 ? 1 : -1
    const box = (depth, width) => {
      x.strokeRect(px((x1 + x2) / 2 - width / 2), pz(end) + (dir > 0 ? 0 : -depth * PX), width * PX, depth * PX)
    }
    box(16.5, 40.3)
    box(5.5, 18.3)
  }
  return tex(c)
}

/** Painted two-tone wall: cream above, green wainscot below. */
function paintTex() {
  const [c, x] = canvas(64, 256)
  x.fillStyle = '#efe9da'
  x.fillRect(0, 0, 64, 256)
  x.fillStyle = '#2f6b5a'
  x.fillRect(0, 196, 64, 60)
  x.fillStyle = '#d8cfbb'
  x.fillRect(0, 190, 64, 7)
  for (let i = 0; i < 240; i++) {
    x.fillStyle = 'rgba(0,0,0,.03)'
    x.fillRect(Math.random() * 64, Math.random() * 256, 1, 2)
  }
  return tex(c)
}

/** A goal net: a fine grid you can see through. */
function netTex() {
  const [c, x] = canvas(64, 64)
  x.clearRect(0, 0, 64, 64)
  x.strokeStyle = 'rgba(245,245,240,.95)'
  x.lineWidth = 1
  for (let i = 0; i <= 64; i += 8) {
    x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 64); x.stroke()
    x.beginPath(); x.moveTo(0, i); x.lineTo(64, i); x.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(6, 3)
  t.encoding = THREE.sRGBEncoding
  return t
}

/* ------------------------------------------------------------------ */
/* world                                                               */
/* ------------------------------------------------------------------ */

export function buildWorld(scene, opts = {}) {
  const lite = !!opts.lite
  const world = new THREE.Group()
  scene.add(world)

  const colliders = [] // {x1,z1,x2,z2,floor} or {seg:[ax,az,bx,bz],floor}
  const colliderAt = (x1, z1, x2, z2, floor = 0) => {
    colliders.push({ x1: Math.min(x1, x2), z1: Math.min(z1, z2), x2: Math.max(x1, x2), z2: Math.max(z1, z2), floor })
  }
  // a wall that is not on an axis needs a segment, not a box round it
  const wallSegCollider = (ax, az, bx, bz, floor = 0) => {
    colliders.push({ seg: [ax, az, bx, bz], floor, r: 0.3 })
  }

  const M = {
    brick: new THREE.MeshLambertMaterial({ map: brickTex() }),
    glass: new THREE.MeshLambertMaterial({ color: '#a9c4ce', transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
    window: new THREE.MeshLambertMaterial({ map: windowTex(), emissive: '#1d2c35', emissiveIntensity: 0.3 }),
    trim: new THREE.MeshLambertMaterial({ color: '#cfc8b8' }),
    roof: new THREE.MeshLambertMaterial({ color: '#5b5d5f' }),
    concrete: new THREE.MeshLambertMaterial({ color: '#b9b6ad' }),
    asphalt: new THREE.MeshLambertMaterial({ color: '#4b4d50' }),
    metal: new THREE.MeshLambertMaterial({ color: '#8d949a' }),
    darkMetal: new THREE.MeshLambertMaterial({ color: '#3a4045' }),
    chain: new THREE.MeshLambertMaterial({ map: chainTex(), transparent: true, alphaTest: 0.15, side: THREE.DoubleSide }),
    white: new THREE.MeshLambertMaterial({ color: '#eeeadd' }),
    red: new THREE.MeshLambertMaterial({ color: '#9d2f33' }),
    gold: new THREE.MeshLambertMaterial({ color: '#d8c07a' }),
    drywall: new THREE.MeshLambertMaterial({ map: (() => {
      const [c, x] = canvas(32, 256)
      const g = x.createLinearGradient(0, 0, 0, 256)
      g.addColorStop(0, '#ded8ca')
      g.addColorStop(0.63, '#e6e0d2')
      g.addColorStop(0.64, '#8a9187')
      g.addColorStop(0.66, '#7d857c')
      g.addColorStop(0.9, '#7d857c')
      g.addColorStop(0.91, '#c9c2b2')
      g.addColorStop(1, '#b9b2a3')
      x.fillStyle = g
      x.fillRect(0, 0, 32, 256)
      return tex(c)
    })() }),
    terrazzo: new THREE.MeshLambertMaterial({ map: terrazzoTex() }),
    ceiling: new THREE.MeshLambertMaterial({ map: ceilingTex(), side: THREE.DoubleSide }),
    light: new THREE.MeshBasicMaterial({ color: '#fdfbf3' }),
    wood: new THREE.MeshLambertMaterial({ color: '#a8794a' }),
    greens: new THREE.MeshLambertMaterial({ color: '#1f6b4f' }),
    locker: new THREE.MeshLambertMaterial({ map: lockerTex() }),
    trunk: new THREE.MeshLambertMaterial({ color: '#574434' }),
    water: new THREE.MeshLambertMaterial({ color: '#3b5f66' }),
    stone: new THREE.MeshLambertMaterial({ color: '#9a988f' }),
    tire: new THREE.MeshLambertMaterial({ color: '#24262a' }),
    car: new THREE.MeshLambertMaterial({ color: '#ffffff' }),
    seat: new THREE.MeshLambertMaterial({ color: '#5a1520' }),
    grass: new THREE.MeshLambertMaterial({ map: grassTex() }),
    turf: new THREE.MeshLambertMaterial({ map: turfTex() }),
    clay: new THREE.MeshLambertMaterial({ color: '#a9543c' }),
    court: new THREE.MeshLambertMaterial({ map: courtTex() }),
    diamond: new THREE.MeshLambertMaterial({ map: diamondTex() }),
  }

  // a physically lit pass: the same colours, but with roughness so the
  // brick, glass and steel read as different materials under the sun
  {
    const rough = { glass: 0.06, water: 0.1, window: 0.05, metal: 0.34, darkMetal: 0.42, car: 0.26, trim: 0.55, roof: 0.95, asphalt: 0.92, concrete: 0.88, grass: 1, turf: 1, track: 0.95, court: 0.7, brick: 0.92, lockers: 0.5, wood: 0.7, light: 1, ceiling: 0.9, drywall: 0.9, terrazzo: 0.5, white: 0.6, red: 0.5, gold: 0.42, green: 0.6 }
    const metal = { glass: 0.05, metal: 0.85, darkMetal: 0.7, car: 0.55, window: 0.15, gold: 0.5, water: 0.15, trim: 0.1 }
    for (const k of Object.keys(M)) {
      const m = M[k]
      if (!m || !m.isMeshLambertMaterial) continue
      M[k] = new THREE.MeshStandardMaterial({
        map: m.map || null,
        color: m.color ? m.color.clone() : new THREE.Color('#ffffff'),
        emissive: m.emissive && m.emissive.getHex() ? m.emissive.clone() : new THREE.Color('#000000'),
        emissiveIntensity: m.emissiveIntensity || 0,
        transparent: !!m.transparent,
        opacity: m.opacity,
        alphaTest: m.alphaTest || 0,
        side: m.side,
        roughness: rough[k] === undefined ? 0.85 : rough[k],
        metalness: metal[k] === undefined ? 0 : metal[k],
      })
    }
    // the ceiling fixtures are the only light indoors: make them glow
    // (a basic material has no emissive uniform, so this one is rebuilt)
    M.light = new THREE.MeshStandardMaterial({
      color: '#fdfbf3',
      emissive: '#fff4dc',
      emissiveIntensity: 1.5,
      roughness: 1,
    })
  }

  const paint = new THREE.MeshStandardMaterial({ map: paintTex(), roughness: 0.9 })
  const enamel = new THREE.MeshStandardMaterial({ color: '#ded7c6', roughness: 0.55 })
  const doorWood = new THREE.MeshStandardMaterial({ color: '#8a6440', roughness: 0.62 })
  const board = new THREE.MeshStandardMaterial({ color: '#f7f7f1', roughness: 0.32 })
  const chair = new THREE.MeshStandardMaterial({ color: '#3b5b72', roughness: 0.7 })
  const white = new THREE.MeshStandardMaterial({ color: '#f4f2ea', roughness: 0.45 })
  const yellow = new THREE.MeshStandardMaterial({ color: '#e8c53c', roughness: 0.5 })
  const net = new THREE.MeshStandardMaterial({ map: netTex(), transparent: true, opacity: 0.85, side: THREE.DoubleSide, roughness: 0.9 })

  const planeGeo = new THREE.PlaneGeometry(1, 1)
  const boxGeo = new THREE.BoxGeometry(1, 1, 1)
  const tf = new THREE.Matrix4()
  const q = new THREE.Quaternion()
  const one = new THREE.Vector3(1, 1, 1)
  const pos = new THREE.Vector3()

  function flatPoly(pts, mat, y = 0.03, holes = []) {
    const geo = polysOf(shapeOf(pts, holes))
    const m = new THREE.Mesh(geo, mat)
    m.position.y = y
    world.add(m)
    return m
  }

  // an exact UV per vertex: a canvas drawn on the polygon's own box then lays
  // its lanes and its paint on the real outline, not on an axis-aligned guess
  function flatUV(pts, mat, y, mapUv) {
    const geo = polysOf(shapeOf(pts))
    const pos = geo.attributes.position
    const uv = geo.attributes.uv
    for (let i = 0; i < pos.count; i++) {
      const [u, v] = mapUv(pos.getX(i), pos.getZ(i))
      uv.setXY(i, u, v)
    }
    uv.needsUpdate = true
    const m = new THREE.Mesh(geo, mat)
    m.position.y = y
    world.add(m)
    return m
  }

  function flat(w, d, mat, x, z, y = 0.03) {
    const m = new THREE.Mesh(planeGeo, mat)
    m.rotation.x = -Math.PI / 2
    m.scale.set(w, d, 1)
    m.position.set(x, y, z)
    world.add(m)
    return m
  }

  function box(w, h, d, mat, x, z, y = 0) {
    const m = new THREE.Mesh(boxGeo, mat)
    m.scale.set(w, h, d)
    m.position.set(x, y + h / 2, z)
    world.add(m)
    return m
  }

  /* ---------------- ground and the property ---------------- */
  const CB = bboxOf(DATA.campus)
  flat(1400, 1400, new THREE.MeshLambertMaterial({ color: '#4a6a3d' }), CB.cx, CB.cz, -0.06)
  const campusGrass = M.grass.clone()
  campusGrass.map = M.grass.map.clone()
  campusGrass.map.needsUpdate = true
  campusGrass.map.repeat.set(CB.w / 22, CB.d / 22)
  flatPoly(DATA.campus, campusGrass, 0)

  // tree line and a low fence at the property line
  const school = DATA.building.outer
  const SB = bboxOf(school)

  /* ---------------- paths and roads ---------------- */
  const byKind = { footway: [], path: [], service: [], cycleway: [], residential: [], secondary: [], tertiary: [], unclassified: [] }
  for (const line of DATA.lines) {
    if (byKind[line.k]) byKind[line.k].push(line)
  }
  function ribbons(lines, width, y, mat) {
    const posArr = []
    const idx = []
    const uvArr = []
    let base = 0
    let run = 0
    for (const line of lines) {
      let prev = null
      for (const [x, z] of line.pts) {
        if (prev) {
          const dx = x - prev[0]
          const dz = z - prev[1]
          const len = Math.hypot(dx, dz)
          if (len > 0.2) {
            const nx = (-dz / len) * (width / 2)
            const nz = (dx / len) * (width / 2)
            posArr.push(
              prev[0] - nx, y, prev[1] - nz, prev[0] + nx, y, prev[1] + nz,
              x - nx, y, z - nz, x + nx, y, z + nz,
            )
            uvArr.push(0, run, 0, run + 1, 1, run, 1, run + 1)
            idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
            base += 4
            run += 1
          }
        }
        prev = [x, z]
      }
    }
    if (!posArr.length) return
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const m = new THREE.Mesh(geo, mat)
    world.add(m)
  }
  ribbons([...byKind.footway, ...byKind.path, ...byKind.cycleway], 1.9, 0.08, new THREE.MeshLambertMaterial({ color: '#b5b2a8' }))
  ribbons([...byKind.service, ...byKind.unclassified], 6.4, 0.06, M.asphalt)
  ribbons([...byKind.residential, ...byKind.secondary, ...byKind.tertiary], 8, 0.045, M.asphalt)

  /* ---------------- parking ---------------- */
  const parkingPolys = DATA.polys.filter((p) => p.k === 'parking')
  for (const p of parkingPolys) {
    flatPoly(p.pts, M.asphalt, 0.07)
    const b = bboxOf(p.pts)
    // stall lines, two banks of rows
    const linePos = []
    const lineGeo = []
    let n = 0
    for (let z = b.z1 + 6; z < b.z2 - 4; z += 17) {
      for (let x = b.x1 + 4; x < b.x2 - 2; x += 2.9) {
        if (!inPoly(p.pts, x, z)) continue
        linePos.push([x, z])
        n++
      }
    }
    const lines = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.12, 5.4), M.white, n)
    let i = 0
    for (const [x, z] of linePos) {
      tf.compose(new THREE.Vector3(x, 0.1, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), one)
      lines.setMatrixAt(i++, tf)
    }
    lines.instanceMatrix.needsUpdate = true
    world.add(lines)
    // The cars are not built here: `detail.js` puts real bodies, wheels and
    // lights in the stalls once the whole property exists, and adds their
    // colliders. The lines are all this pass has to draw.
  }

  /* ---------------- fields and courts ---------------- */
  const pitchMats = {
    american_football: M.turf,
    lacrosse: M.turf,
    field_hockey: M.turf,
    baseball: M.diamond,
    softball: M.diamond,
  }
  for (const p of DATA.polys) {
    if (p.k === 'parking' || p.k === 'building' || p.k === 'water' || p.k === 'tennis' || p.k === 'track' || p.k === 'bleachers') continue
    if (p.k === 'athletics') {
      // the throwing and jumping aprons: clay, not a second lane ring
      flatPoly(p.pts, M.clay, 0.05)
      continue
    }
    const m = pitchMats[p.sport]
    if (!m) continue
    const b = bboxOf(p.pts)
    if (p.sport === 'american_football') {
      const fmat = new THREE.MeshStandardMaterial({ map: fieldTex(p.pts), roughness: 1 })
      flatUV(p.pts, fmat, 0.05, (x, z) => [(x - b.x1) / b.w, (b.z2 - z) / b.d])
      continue
    }
    const mat = m.clone()
    if (mat.map) {
      mat.map = mat.map.clone()
      mat.map.needsUpdate = true
      // the shape gives UVs in metres, so a repeat of 1/18 tiles every 18 m
      mat.map.repeat.set(1 / 18, 1 / 18)
    }
    flatPoly(p.pts, mat, 0.045)
  }

  // baseball and softball get a diamond painted over the outfield
  for (const p of DATA.polys) {
    if (p.sport !== 'baseball' && p.sport !== 'softball') continue
    const b = bboxOf(p.pts)
    const infield = new THREE.Mesh(polysOf(shapeOf(p.pts)), M.diamond)
    infield.position.y = 0.06
    world.add(infield)
  }

  // the track: the real outline, with eight lanes drawn along its bends
  for (const p of DATA.polys.filter((f) => f.k === 'track')) {
    const b = bboxOf(p.pts)
    const mat = new THREE.MeshStandardMaterial({ map: trackSurfaceTex(p.pts), roughness: 0.95 })
    flatUV(p.pts, mat, 0.035, (x, z) => [(x - b.x1) / b.w, (b.z2 - z) / b.d])
  }

  // tennis courts, one by one, with nets and a fence
  const tennis = DATA.polys.filter((p) => p.k === 'tennis')
  for (const t of tennis) {
    const b = bboxOf(t.pts)
    const courtMat = M.court.clone()
    courtMat.map = M.court.map.clone()
    courtMat.map.needsUpdate = true
    courtMat.map.repeat.set(1 / b.w, 1 / b.d)
    const m = new THREE.Mesh(polysOf(shapeOf(t.pts)), courtMat)
    m.position.y = 0.08
    world.add(m)
    // net across the short middle of the court
    const alongZ = b.d > b.w
    const netW = alongZ ? b.w - 1 : b.d - 1
    const net = new THREE.Mesh(new THREE.PlaneGeometry(netW, 0.9), new THREE.MeshLambertMaterial({ color: '#1b1d1f', transparent: true, opacity: 0.65, side: THREE.DoubleSide }))
    net.position.set(b.cx, 0.7, b.cz)
    net.rotation.y = alongZ ? 0 : Math.PI / 2
    world.add(net)
    for (const s of [-1, 1]) {
      box(0.09, 1.1, 0.09, M.darkMetal, b.cx + (alongZ ? (s * netW) / 2 : 0), b.cz + (alongZ ? 0 : (s * netW) / 2), 0.08)
    }
  }
  if (tennis.length) {
    const all = tennis.flatMap((t) => t.pts)
    const b = bboxOf(all)
    const fence = (x1, z1, x2, z2) => {
      const len = Math.hypot(x2 - x1, z2 - z1)
      const m = new THREE.Mesh(planeGeo, M.chain)
      m.scale.set(len, 3.2, 1)
      m.position.set((x1 + x2) / 2, 1.6, (z1 + z2) / 2)
      m.rotation.y = Math.atan2(-(z2 - z1), x2 - x1)
      world.add(m)
      colliderAt(Math.min(x1, x2) - 0.2, Math.min(z1, z2) - 0.2, Math.max(x1, x2) + 0.2, Math.max(z1, z2) + 0.2, 0)
    }
    const pad = 6
    fence(b.x1 - pad, b.z1 - pad, b.x2 + pad, b.z1 - pad)
    fence(b.x1 - pad, b.z2 + pad, b.x2 + pad, b.z2 + pad)
    fence(b.x1 - pad, b.z1 - pad, b.x1 - pad, b.z1 + 4)
    fence(b.x1 - pad, b.z2 - 4, b.x1 - pad, b.z2 + pad)
    fence(b.x2 + pad, b.z1 - pad, b.x2 + pad, b.z1 + 4)
    fence(b.x2 + pad, b.z2 - 4, b.x2 + pad, b.z2 + pad)
  }

  /* ---------------- pond ---------------- */
  for (const p of DATA.polys.filter((f) => f.k === 'water')) {
    flatPoly(p.pts, M.water, 0.055)
  }

  /* ---------------- bleachers ---------------- */
  for (const p of DATA.polys.filter((f) => f.k === 'bleachers')) {
    const b = bboxOf(p.pts)
    for (let i = 0; i < 8; i++) box(b.w, 0.42, 0.9, M.metal, b.cx, b.z1 + 1.2 + i * 1.1, 0.18 + i * 0.42)
    colliderAt(b.x1, b.z1, b.x2, b.z2, 0)
    box(b.w, 0.25, b.d, M.concrete, b.cx, b.cz, 0)
  }

  /* ---------------- goals ---------------- */
  {
    const field = DATA.polys.find((p) => p.sport === 'american_football')
    if (field) {
      const b = bboxOf(field.pts)
      const postGeo = new THREE.CylinderGeometry(0.065, 0.065, 1, 10)
      const goalW = 7.32
      const goalH = 2.44
      const depth = 1.9
      const upright = (x, z, h, y0 = 0) => {
        const m = new THREE.Mesh(postGeo, white)
        m.scale.y = h
        m.position.set(x, y0 + h / 2, z)
        world.add(m)
      }
      const bar = (x1, z1, x2, z2, y, r = 0.065, mat = white) => {
        const len = Math.hypot(x2 - x1, z2 - z1)
        const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), mat)
        m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2)
        m.rotation.z = Math.PI / 2
        m.rotation.y = Math.atan2(-(z2 - z1), x2 - x1)
        world.add(m)
        return m
      }
      // a soccer goal on each end line, mouth facing the field
      for (const end of [-1, 1]) {
        const line = b.cz + end * (b.d / 2 - 3.0)
        const back = line + end * depth
        for (const s of [-1, 1]) {
          upright(b.cx + s * goalW / 2, line, goalH)
          upright(b.cx + s * goalW / 2, back, goalH * 0.62)
          colliderAt(b.cx + s * goalW / 2 - 0.12, back - 0.12, b.cx + s * goalW / 2 + 0.12, back + 0.12, 0)
          const side = new THREE.Mesh(new THREE.PlaneGeometry(depth, goalH), net)
          side.position.set(b.cx + s * (goalW / 2), goalH / 2, line + (end * depth) / 2)
          side.rotation.y = Math.PI / 2
          world.add(side)
          colliderAt(b.cx + s * goalW / 2 - 0.12, line - 0.12, b.cx + s * goalW / 2 + 0.12, line + 0.12, 0)
        }
        bar(b.cx - goalW / 2, line, b.cx + goalW / 2, line, goalH)
        const backNet = new THREE.Mesh(new THREE.PlaneGeometry(goalW, goalH * 0.62), net)
        backNet.position.set(b.cx, goalH * 0.31, back)
        world.add(backNet)
        const top = new THREE.Mesh(new THREE.PlaneGeometry(goalW, depth), net)
        top.position.set(b.cx, goalH, line + (end * depth) / 2)
        top.rotation.x = Math.PI / 2
        world.add(top)
      }
      // football uprights, behind each end line
      for (const end of [-1, 1]) {
        const base = b.cz + end * (b.d / 2 + 1.4)
        const h = 3.05
        upright(b.cx, base, h, 0)
        bar(b.cx - 2.8, base, b.cx + 2.8, base, h, 0.07, yellow)
        for (const s of [-1, 1]) {
          const m = new THREE.Mesh(postGeo, yellow)
          m.scale.y = 5.6
          m.position.set(b.cx + s * 2.8, h + 2.8, base)
          world.add(m)
        }
      }
    }
  }

  /* ---------------- trees ---------------- */
  {
    const spots = []
    const campus = DATA.campus
    for (let i = 0; i < campus.length; i++) {
      const [x1, z1] = campus[i]
      const [x2, z2] = campus[(i + 1) % campus.length]
      const len = Math.hypot(x2 - x1, z2 - z1)
      const n = Math.floor(len / 14)
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n
        spots.push([x1 + (x2 - x1) * t + rand(-4, 4), z1 + (z2 - z1) * t + rand(-4, 4)])
      }
    }
    // scan a few hundred random points across the property for open lawn
    for (let i = 0; i < 400; i++) {
      const x = CB.x1 + Math.random() * CB.w
      const z = CB.z1 + Math.random() * CB.d
      if (!inPoly(campus, x, z)) continue
      if (inPoly(school, x, z)) continue
      if (DATA.polys.some((p) => inPoly(p.pts, x, z))) continue
      if (Math.random() < 0.6) continue
      spots.push([x, z])
    }
    const geoTrunk = new THREE.CylinderGeometry(0.2, 0.36, 5.2, 7)
    const geoLeaf = new THREE.IcosahedronGeometry(1, 1)
    const trunks = new THREE.InstancedMesh(geoTrunk, M.trunk, spots.length)
    const leaves = new THREE.InstancedMesh(geoLeaf, new THREE.MeshStandardMaterial({ color: '#8a6a33', roughness: 0.95, flatShading: true }), spots.length * 3)
    const cols = ['#a8542a', '#8f7a34', '#6e6a2c', '#b2703a', '#5c6b34', '#9a6b2f']
    // three overlapping crowns per tree read as foliage, not one ball
    const crown = [
      [0, 5.4, 0, 2.9],
      [1.5, 6.5, 0.9, 2.1],
      [-1.4, 6.2, -1.0, 2.0],
    ]
    spots.forEach(([x, z], i) => {
      const s = 0.85 + Math.random() * 0.5
      const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(-0.05, 0.05), rand(0, 6.283), rand(-0.05, 0.05)))
      tf.compose(new THREE.Vector3(x, 2.6 * s, z), tilt, new THREE.Vector3(s, s, s))
      trunks.setMatrixAt(i, tf)
      crown.forEach((c, k) => {
        const idx = i * 3 + k
        tf.compose(
          new THREE.Vector3(x + c[0] * s, c[1] * s, z + c[2] * s),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, 6.28), rand(0, 6.28), 0)),
          new THREE.Vector3(c[3] * s, c[3] * 0.85 * s, c[3] * s),
        )
        leaves.setMatrixAt(idx, tf)
        leaves.setColorAt(idx, new THREE.Color(cols[(i + k) % cols.length]))
      })
    })
    trunks.instanceMatrix.needsUpdate = true
    leaves.instanceMatrix.needsUpdate = true
    leaves.instanceColor.needsUpdate = true
    world.add(trunks, leaves)
  }

  /* ---------------- the school ---------------- */
  const FLOOR = 4.45
  const WALL_H = 8.9
  const brickMat = M.brick
  brickMat.map.repeat.set(1, 1)

  // wall segments along the real outline, each with windows
  const edges = []
  for (let i = 0; i < school.length; i++) {
    const a = school[i]
    const b = school[(i + 1) % school.length]
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (len < 0.4) continue
    edges.push({ a, b, len })
  }
  const brickAt = (len) => {
    const mat = M.brick.clone()
    mat.map = M.brick.map.clone()
    mat.map.needsUpdate = true
    mat.map.repeat.set(Math.max(1, len / 4.4), Math.max(1, WALL_H / 4.4))
    return mat
  }
  // the front doors: the west wall nearest the middle of the parking lot
  const lot = DATA.polys.find((p) => p.k === 'parking')
  const lb = lot ? bboxOf(lot.pts) : { cx: -90, cz: -120 }
  let entry = null
  for (const e of edges) {
    const mx = (e.a[0] + e.b[0]) / 2
    const mz = (e.a[1] + e.b[1]) / 2
    const dx = (e.b[0] - e.a[0]) / e.len
    const dz = (e.b[1] - e.a[1]) / e.len
    // a wall that faces the lot: its normal points west, so the wall itself
    // runs north-south
    if (Math.abs(dx) > 0.5 || -dz > -0.5) continue
    const score = Math.hypot(mx - lb.cx, mz - lb.cz)
    if (!entry || score < entry.score) entry = { e, score, mx, mz, dx, dz, nx: -dz, nz: dx }
  }
  const winPts = []
  for (const e of edges) {
    const dx = (e.b[0] - e.a[0]) / e.len
    const dz = (e.b[1] - e.a[1]) / e.len
    const nx = -dz
    const nz = dx
    // a box is long on its X axis, so this turns that axis onto the edge
    const angle = Math.atan2(-dz, dx)
    const cx = (e.a[0] + e.b[0]) / 2
    const cz = (e.a[1] + e.b[1]) / 2
    if (entry && entry.e === e) {
      // a real 9 m opening in the facade, with a lintel over it
      const opening = 9
      const piece = e.len / 2 - opening / 2
      for (const s of [-1, 1]) {
        if (piece <= 0.5) continue
        const px = cx + dx * s * (opening / 2 + piece / 2)
        const pz = cz + dz * s * (opening / 2 + piece / 2)
        const m = box(piece, WALL_H, 0.5, brickAt(piece), px, pz, 0)
        m.rotation.y = angle
        wallSegCollider(px - (dx * piece) / 2, pz - (dz * piece) / 2, px + (dx * piece) / 2, pz + (dz * piece) / 2)
      }
      const lint = box(opening, WALL_H - 4, 0.55, brickAt(opening), cx, cz, 4)
      lint.rotation.y = angle
    } else {
      const m = box(e.len, WALL_H, 0.5, brickAt(e.len), cx, cz, 0)
      m.rotation.y = angle
      wallSegCollider(e.a[0], e.a[1], e.b[0], e.b[1])
    }
    // windows every 4.2 m, both floors, on the outside face
    const n = Math.floor(e.len / 4.2)
    for (let i = 1; i < n; i++) {
      const t = i / n
      const wx = e.a[0] + (e.b[0] - e.a[0]) * t + nx * 0.32
      const wz = e.a[1] + (e.b[1] - e.a[1]) * t + nz * 0.32
      winPts.push({ x: wx, z: wz, angle: Math.atan2(nx, nz), y: 2.3 })
      winPts.push({ x: wx, z: wz, angle: Math.atan2(nx, nz), y: 6.1 })
    }
  }
  {
    const wg = new THREE.PlaneGeometry(2.1, 2.5)
    const wins = new THREE.InstancedMesh(wg, M.window, winPts.length)
    // a sill under a framed pane: the pane texture carries its own trim
    const sillGeo = new THREE.BoxGeometry(2.5, 0.14, 0.4)
    const sills = new THREE.InstancedMesh(sillGeo, M.stone, winPts.length)
    winPts.forEach((w, i) => {
      const qy = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, w.angle, 0))
      tf.compose(new THREE.Vector3(w.x, w.y, w.z), qy, one)
      wins.setMatrixAt(i, tf)
      tf.compose(new THREE.Vector3(w.x, w.y - 1.4, w.z), qy, one)
      sills.setMatrixAt(i, tf)
    })
    wins.instanceMatrix.needsUpdate = true
    sills.instanceMatrix.needsUpdate = true
    wins.frustumCulled = false
    world.add(wins, sills)
  }
  // courtyard walls: the holes in the outline
  for (const hole of DATA.building.holes) {
    for (let i = 0; i < hole.length; i++) {
      const a = hole[i]
      const b = hole[(i + 1) % hole.length]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (len < 0.5) continue
      const m = box(len, WALL_H, 0.4, brickAt(len), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0)
      m.rotation.y = Math.atan2(-(b[1] - a[1]), b[0] - a[0])
      const dx = (b[0] - a[0]) / len
      const dz = (b[1] - a[1]) / len
      const cx = (a[0] + b[0]) / 2
      const cz = (a[1] + b[1]) / 2
      wallSegCollider(a[0], a[1], b[0], b[1])
    }
  }

  // roof and floors, with the courtyard and the stairwells as holes
  const holes = DATA.building.holes.slice()
  const stairs = []
  {
    // three stairwells on corridor intersections, spread across the building
    const cand = [
      [SB.x1 + SB.w * 0.22, SB.z1 + SB.d * 0.35],
      [SB.x1 + SB.w * 0.55, SB.z1 + SB.d * 0.62],
      [SB.x1 + SB.w * 0.8, SB.z1 + SB.d * 0.3],
    ]
    for (const [sx, sz] of cand) {
      if (!inPoly(school, sx, sz)) continue
      stairs.push({ x: sx, z: sz, w: 4.2, d: 9.5, dir: 'z' })
    }
  }

  const roofShape = shapeOf(school, DATA.building.holes)
  for (const s of stairs) {
    roofShape.holes.push(new THREE.Path(rectPts(s.x - s.w / 2, s.z - s.d / 2, s.w, s.d).map(([x, z]) => new THREE.Vector2(x, -z))))
  }
  const roof = new THREE.Mesh(polysOf(roofShape), M.roof)
  roof.position.y = WALL_H
  world.add(roof)
  const slab = new THREE.Mesh(polysOf(roofShape), M.terrazzo)
  slab.position.y = FLOOR
  world.add(slab)
  const groundFloor = new THREE.Mesh(polysOf(shapeOf(school, DATA.building.holes)), M.terrazzo)
  groundFloor.position.y = 0.1
  world.add(groundFloor)
  // the stairwells stay open, so the ceiling takes the same holes as the roof
  const ceil = new THREE.Mesh(polysOf(roofShape), M.ceiling)
  ceil.position.y = FLOOR - 0.12
  world.add(ceil)
  const ceil2 = new THREE.Mesh(polysOf(roofShape), M.ceiling)
  ceil2.position.y = WALL_H - 0.12
  world.add(ceil2)

  function rectPts(x, z, w, d) {
    return [[x, z], [x + w, z], [x + w, z + d], [x, z + d]]
  }

  // stairs: a ramp in each stairwell, with rails
  for (const s of stairs) {
    const run = s.d - 2.4
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(s.w - 0.6, 0.25, Math.hypot(run, FLOOR)), M.concrete)
    ramp.position.set(s.x, FLOOR / 2, s.z)
    ramp.rotation.x = -Math.atan2(FLOOR, run)
    world.add(ramp)
    for (const dx of [-1, 1]) {
      box(0.18, 1.05, s.d, M.trim, s.x + (dx * (s.w - 0.3)) / 2, s.z, 0.9)
      box(0.18, 1.05, s.d, M.trim, s.x + (dx * (s.w - 0.3)) / 2, s.z, FLOOR + 0.9)
    }
    colliderAt(s.x - s.w / 2, s.z - s.d / 2, s.x - s.w / 2 + 0.2, s.z + s.d / 2, 0)
    colliderAt(s.x + s.w / 2 - 0.2, s.z - s.d / 2, s.x + s.w / 2, s.z + s.d / 2, 0)
    // a half wall across the top of the well: on the second floor the ramp
    // starts here, and a step off the edge would drop a player to the ground
    box(s.w - 0.3, 1.05, 0.12, M.trim, s.x, s.z - s.d / 2 - 0.06, FLOOR + 0.05)
    colliderAt(s.x - s.w / 2, s.z - s.d / 2 - 0.18, s.x + s.w / 2, s.z - s.d / 2 + 0.06, 2)
  }

  /* ---------------- interior ---------------- */
  // The inside of the school goes in one group: a player out in the lot is
  // behind a wall he cannot see through, so a thousand desks, two thousand
  // door panels and the ceiling lights are not drawn for him at all. In the
  // software path this was half of every frame.
  const indoor = new THREE.Group()
  const indoorFrom = world.children.length
  const CELL_W = 7.6
  const CELL_D = 6.6
  const corridors = { x: 5, z: 4 }
  const wallSegs = [] // per floor
  const doorways = []
  const rooms = []
  const deskSpots = []
  const lockerSpots = []
  const lightSpots = []
  const cols = Math.ceil(SB.w / CELL_W)
  const rows = Math.ceil(SB.d / CELL_D)

  const cellX = (i) => SB.x1 + (i + 0.5) * CELL_W
  const cellZ = (j) => SB.z1 + (j + 0.5) * CELL_D
  // inside the brick and not in the courtyard: the floor plan stops there
  const inSchool = (x, z) => inPoly(school, x, z) && !DATA.building.holes.some((h) => inPoly(h, x, z))
  const inStair = (x, z, pad = 0) =>
    stairs.some(
      (s) =>
        x > s.x - s.w / 2 - pad && x < s.x + s.w / 2 + pad && z > s.z - s.d / 2 - pad && z < s.z + s.d / 2 + pad,
    )
  function cellInside(i, j) {
    return inSchool(cellX(i), cellZ(j))
  }
  // a cell the stairwell reaches into: no room wall may cross the shaft
  function stairCell(i, j) {
    const x1 = SB.x1 + i * CELL_W
    const z1 = SB.z1 + j * CELL_D
    return stairs.some(
      (s) => s.x - s.w / 2 < x1 + CELL_W && s.x + s.w / 2 > x1 && s.z - s.d / 2 < z1 + CELL_D && s.z + s.d / 2 > z1,
    )
  }
  // a hall has no walls of its own: it is not a wall to hang a locker on
  const hallCell = (i, j) =>
    cellInside(i, j) && (i % corridors.x === 0 || j % corridors.z === 0 || stairCell(i, j))
  const FLOOR_Y = (f) => (f === 0 ? 0.1 : FLOOR)

  // four big rooms: each takes a 4 x 3 block of cells that the outline covers
  const ZONE_DEFS = [
    { id: 'gym', label: 'GYM', f: 0, w: 4, d: 3, at: [SB.x1 + SB.w * 0.3, SB.z1 + SB.d * 0.72] },
    { id: 'cafeteria', label: 'CAFETERIA', f: 0, w: 4, d: 3, at: [SB.x1 + SB.w * 0.7, SB.z1 + SB.d * 0.28] },
    { id: 'library', label: 'LIBRARY', f: 1, w: 4, d: 3, at: [SB.x1 + SB.w * 0.28, SB.z1 + SB.d * 0.3] },
    { id: 'auditorium', label: 'AUDITORIUM', f: 1, w: 4, d: 3, at: [SB.x1 + SB.w * 0.72, SB.z1 + SB.d * 0.7] },
  ]
  const zones = []
  const blockFree = (i0, j0, w, d, f) => {
    for (let i = i0; i < i0 + w; i++) {
      for (let j = j0; j < j0 + d; j++) {
        if (!cellInside(i, j)) return false
        if (i % corridors.x === 0 || j % corridors.z === 0) return false
        if (stairCell(i, j)) return false
        for (const z of zones) if (z.f === f && i >= z.i0 && i < z.i0 + z.w && j >= z.j0 && j < z.j0 + z.d) return false
      }
    }
    return true
  }
  for (const def of ZONE_DEFS) {
    let best = null
    for (let i0 = 0; i0 + def.w <= cols; i0++) {
      for (let j0 = 0; j0 + def.d <= rows; j0++) {
        if (!blockFree(i0, j0, def.w, def.d, def.f)) continue
        const x = SB.x1 + (i0 + def.w / 2) * CELL_W
        const z = SB.z1 + (j0 + def.d / 2) * CELL_D
        const dist = Math.hypot(x - def.at[0], z - def.at[1])
        if (!best || dist < best.dist) best = { i0, j0, dist }
      }
    }
    if (!best) continue
    const x1 = SB.x1 + best.i0 * CELL_W
    const z1 = SB.z1 + best.j0 * CELL_D
    zones.push({
      ...def,
      i0: best.i0,
      j0: best.j0,
      x1,
      z1,
      x2: x1 + def.w * CELL_W,
      z2: z1 + def.d * CELL_D,
      cx: x1 + (def.w * CELL_W) / 2,
      cz: z1 + (def.d * CELL_D) / 2,
      floor: def.f + 1,
    })
  }
  const zoneAt = (i, j, f) => zones.find((z) => z.f === f && i >= z.i0 && i < z.i0 + z.w && j >= z.j0 && j < z.j0 + z.d)

  // the small rooms are not all the same: a number picks the fittings
  const ROOM_TYPES = ['class', 'class', 'class', 'science', 'arts', 'music', 'media']
  const roomType = (i, j, f) => ROOM_TYPES[(((i * 73856093) ^ (j * 19349663) ^ (f * 83492791)) >>> 0) % ROOM_TYPES.length]

  const headerSpots = []
  const openings = []
  for (let f = 0; f < 2; f++) {
    const y = FLOOR_Y(f)
    const segs = []
    const seenWall = new Set()
    const seenDoor = new Set()
    const seenOpen = new Set()

    // A wall run can pass the shell at a corner of the outline, or cross the
    // courtyard. Keep only the parts inside the brick, so no partition pokes
    // out through the outside wall and no room hangs over the courtyard.
    const spansInside = (x1, z1, x2, z2) => {
      const len = Math.hypot(x2 - x1, z2 - z1)
      if (len < 0.3) return []
      const n = Math.max(2, Math.ceil(len / 0.25))
      const spans = []
      let start = null
      for (let k = 0; k <= n; k++) {
        const t = k / n
        const ok = inSchool(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t)
        if (ok && start === null) start = t
        if (!ok && start !== null) {
          spans.push([start, (k - 1) / n])
          start = null
        }
      }
      if (start !== null) spans.push([start, 1])
      return spans
        .map(([a, b]) => ({
          x1: x1 + (x2 - x1) * a,
          z1: z1 + (z2 - z1) * a,
          x2: x1 + (x2 - x1) * b,
          z2: z1 + (z2 - z1) * b,
        }))
        .filter((s) => Math.hypot(s.x2 - s.x1, s.z2 - s.z1) >= 0.5)
    }
    // Every wall is built by both cells that touch it. It goes in once, or two
    // boxes sit on the same line and fight over the same pixels.
    const addWall = (x1, z1, x2, z2) => {
      for (const s of spansInside(x1, z1, x2, z2)) {
        const key = `${Math.round(s.x1 * 20)}:${Math.round(s.z1 * 20)}:${Math.round(s.x2 * 20)}:${Math.round(s.z2 * 20)}`
        if (seenWall.has(key)) continue
        seenWall.add(key)
        const len = Math.hypot(s.x2 - s.x1, s.z2 - s.z1)
        let stair = false
        for (let k = 0; k <= len; k += 0.4) {
          const t = len ? k / len : 0
          if (inStair(s.x1 + (s.x2 - s.x1) * t, s.z1 + (s.z2 - s.z1) * t, 0.4)) stair = true
        }
        if (stair) continue
        segs.push(s)
      }
    }
    // A hole in a wall: a plain walk-through opening, or a door with a frame,
    // a leaf and a name plate. A header goes over it, so a door is not a slot
    // all the way to the ceiling.
    const addOpening = (x, z, ry, width, type) => {
      const along = ry === 0 ? [1, 0] : [0, 1]
      const half = width / 2
      if (!inSchool(x, z) || inStair(x, z, 0.3)) return
      if (!inSchool(x - along[0] * half, z - along[1] * half)) return
      if (!inSchool(x + along[0] * half, z + along[1] * half)) return
      const key = `${Math.round(x * 10)}:${Math.round(z * 10)}`
      if (seenOpen.has(key)) return
      seenOpen.add(key)
      headerSpots.push({ f, x, z, len: width, ry })
      openings.push({ f, x, z, ry, width })
      if (!type || seenDoor.has(key)) return
      seenDoor.add(key)
      doorways.push({ f, x, z, ry, type })
    }
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        if (!cellInside(i, j)) continue
        const x1 = SB.x1 + i * CELL_W
        const z1 = SB.z1 + j * CELL_D
        const x2 = x1 + CELL_W
        const z2 = z1 + CELL_D
        const cx = (x1 + x2) / 2
        const cz = (z1 + z2) / 2
        const isHall = hallCell(i, j)
        if (isHall) {
          lightSpots.push([cx, cz, y + FLOOR - 0.35, true])
          // lockers stand against a room wall, never in the open at a crossing
          const wallAt = (ii, jj) => cellInside(ii, jj) && !hallCell(ii, jj)
          // a stair opens into the hall: nothing may stand in the way out
          const clear = (x, z) => inSchool(x, z) && !inStair(x, z, 1.3)
          for (const s of [-1, 1]) {
            if (wallAt(i - 1, j) && clear(x1 + 0.55, cz + s * 2.1)) lockerSpots.push([x1 + 0.55, cz + s * 2.1, y, 0])
            if (wallAt(i + 1, j) && clear(x2 - 0.55, cz + s * 2.1)) lockerSpots.push([x2 - 0.55, cz + s * 2.1, y, 0])
          }
          continue
        }
        const zone = zoneAt(i, j, f)
        const type = zone ? zone.id : roomType(i, j, f)
        lightSpots.push([cx, cz, y + FLOOR - 0.35, false])
        if (!zone) {
          rooms.push({ f, x: cx, z: cz, type })
          if (type !== 'science') {
            for (const [ox, oz] of [[-1.6, 0], [1.6, 0], [0, -1.6], [0, 1.6]]) {
              if (inSchool(cx + ox, cz + oz)) deskSpots.push([cx + ox, cz + oz, type, f])
            }
          }
        }
        // One opening in the middle of every wall that leads somewhere, but a
        // big room has no walls inside it. A room gets a real door where it
        // meets a hall or a big room; two small rooms meet through a plain
        // opening, so the halls are not lined with signs.
        const sameZone = (ii, jj) => !!zone && zoneAt(ii, jj, f) === zone
        const doorType = (ii, jj) => (zoneAt(ii, jj, f) || zone)?.id || type
        const side = (ii, jj) => {
          const full = isHall || hallCell(ii, jj) || !!zone
          return { half: full ? 1.15 : 0.8, type: full ? doorType(ii, jj) : '' }
        }
        if (cellInside(i + 1, j) && !sameZone(i + 1, j)) {
          const s = side(i + 1, j)
          addWall(x2, z1, x2, cz - s.half)
          addWall(x2, cz + s.half, x2, z2)
          addOpening(x2, cz, Math.PI / 2, s.half * 2, s.type)
        }
        if (cellInside(i - 1, j) && !sameZone(i - 1, j)) {
          const s = side(i - 1, j)
          addWall(x1, z1, x1, cz - s.half)
          addWall(x1, cz + s.half, x1, z2)
          addOpening(x1, cz, Math.PI / 2, s.half * 2, s.type)
        }
        if (cellInside(i, j + 1) && !sameZone(i, j + 1)) {
          const s = side(i, j + 1)
          addWall(x1, z2, cx - s.half, z2)
          addWall(cx + s.half, z2, x2, z2)
          addOpening(cx, z2, 0, s.half * 2, s.type)
        }
        if (cellInside(i, j - 1) && !sameZone(i, j - 1)) {
          const s = side(i, j - 1)
          addWall(x1, z1, cx - s.half, z1)
          addWall(cx + s.half, z1, x2, z1)
          addOpening(cx, z1, 0, s.half * 2, s.type)
        }
      }
    }
    wallSegs.push({ f, segs })
  }

  // instanced interior walls, one box per wall, resting on its own floor
  for (const { f, segs } of wallSegs) {
    const g = new THREE.BoxGeometry(1, FLOOR - 0.2, 0.16)
    const base = FLOOR_Y(f)
    const inst = new THREE.InstancedMesh(g, paint, segs.length)
    let i = 0
    for (const s of segs) {
      const len = Math.hypot(s.x2 - s.x1, s.z2 - s.z1)
      if (len < 0.1) continue
      const ang = Math.atan2(-(s.z2 - s.z1), s.x2 - s.x1)
      tf.compose(
        new THREE.Vector3((s.x1 + s.x2) / 2, base + (FLOOR - 0.2) / 2, (s.z1 + s.z2) / 2),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ang, 0)),
        new THREE.Vector3(len, 1, 1),
      )
      inst.setMatrixAt(i++, tf)
      if (Math.abs(s.x1 - s.x2) < 0.01) colliderAt(s.x1 - 0.12, Math.min(s.z1, s.z2), s.x1 + 0.12, Math.max(s.z1, s.z2), f + 1)
      else colliderAt(Math.min(s.x1, s.x2), s.z1 - 0.12, Math.max(s.x1, s.x2), s.z1 + 0.12, f + 1)
    }
    inst.count = i
    inst.instanceMatrix.needsUpdate = true
    inst.frustumCulled = false
    world.add(inst)
  }
  // a wall again over every opening, so a door is not a slot to the ceiling
  {
    const hg = new THREE.BoxGeometry(1, FLOOR - 0.2 - 2.1, 0.16)
    // cream: the wall texture carries a green wainscot, and a header cut from
    // it would hang a green beam over every door
    const headerMat = new THREE.MeshStandardMaterial({ color: '#efe9da', roughness: 0.9 })
    const inst = new THREE.InstancedMesh(hg, headerMat, headerSpots.length)
    let n = 0
    for (const h of headerSpots) {
      const ang = h.ry === 0 ? 0 : Math.PI / 2
      tf.compose(
        new THREE.Vector3(h.x, FLOOR_Y(h.f) + 2.1 + (FLOOR - 0.2 - 2.1) / 2, h.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ang, 0)),
        new THREE.Vector3(h.len, 1, 1),
      )
      inst.setMatrixAt(n++, tf)
    }
    inst.count = n
    inst.instanceMatrix.needsUpdate = true
    inst.frustumCulled = false
    world.add(inst)
  }

  // desks, lockers, ceiling lights
  {
    const dg = new THREE.BoxGeometry(1.35, 0.07, 0.72)
    const desks = new THREE.InstancedMesh(dg, M.wood, deskSpots.length)
    let n = 0
    for (const [x, z, , df] of deskSpots) {
      tf.compose(new THREE.Vector3(x, 0.82 + (df ? FLOOR : 0), z), new THREE.Quaternion(), one)
      desks.setMatrixAt(n++, tf)
    }
    desks.count = n
    desks.instanceMatrix.needsUpdate = true
    // rooms.js furnishes the small rooms now: a desk here as well would put two
    // desks in the same place

    // a bag on every third desk: a room of empty tables reads as a showroom
    const bagSpots = deskSpots.filter((_, i) => i % 3 === 0)
    const bags = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.34, 0.42, 0.22),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92 }),
      bagSpots.length,
    )
    const bagCols = ['#3a4a5c', '#7a2f33', '#2f5d3a', '#4a4038', '#8a4c8f', '#c9a13a']
    bagSpots.forEach(([x, z, , df], i) => {
      tf.compose(new THREE.Vector3(x + 0.42, 0.82 + (df ? FLOOR : 0) + 0.21, z), new THREE.Quaternion(), one)
      bags.setMatrixAt(i, tf)
      bags.setColorAt(i, new THREE.Color(bagCols[i % bagCols.length]))
    })
    bags.instanceMatrix.needsUpdate = true
    if (bags.instanceColor) bags.instanceColor.needsUpdate = true

    const lg = new THREE.BoxGeometry(0.64, 1.9, 0.44)
    const lockers = new THREE.InstancedMesh(lg, M.locker, lockerSpots.length * 2)
    n = 0
    for (const [x, z, y] of lockerSpots) {
      tf.compose(new THREE.Vector3(x, y + 1.05, z), new THREE.Quaternion(), one)
      lockers.setMatrixAt(n++, tf)
      colliderAt(x - 0.34, z - 0.24, x + 0.34, z + 0.24, y > 1 ? 2 : 1)
    }
    lockers.count = n
    lockers.instanceMatrix.needsUpdate = true
    world.add(lockers)

    const pg = new THREE.PlaneGeometry(1.5, 0.5)
    const panels = new THREE.InstancedMesh(pg, M.light, lightSpots.length)
    // a fixture around every glowing panel: a bare white rectangle floating on
    // the ceiling reads as a hole, a framed one reads as a light
    const frames = new THREE.InstancedMesh(new THREE.BoxGeometry(1.66, 0.08, 0.66), enamel, lightSpots.length)
    n = 0
    for (const [x, z, y] of lightSpots) {
      tf.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), one)
      panels.setMatrixAt(n, tf)
      tf.compose(new THREE.Vector3(x, y + 0.04, z), new THREE.Quaternion(), one)
      frames.setMatrixAt(n, tf)
      n += 1
    }
    panels.count = n
    frames.count = n
    panels.instanceMatrix.needsUpdate = true
    frames.instanceMatrix.needsUpdate = true
    world.add(panels, frames)
  }

  // doors: a frame in every opening, and a leaf standing open against the wall
  {
    const leafW = 1.0
    const leafH = 2.05
    // the lobby carries no room walls, so it carries no doors either
    const placed = doorways.filter((d) => !entry || Math.hypot(d.x - entry.mx, d.z - entry.mz) >= 8)
    const leaves = new THREE.InstancedMesh(new THREE.BoxGeometry(leafW, leafH, 0.045), doorWood, placed.length)
    const jambs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, leafH + 0.12, 0.17), enamel, placed.length * 2)
    const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(2.5, 0.14, 0.17), enamel, placed.length)
    const open = 1.62
    placed.forEach((d, k) => {
      const y = (d.f === 0 ? 0.1 : FLOOR + 0.1)
      const along = d.ry === 0 ? [1, 0] : [0, 1]
      const norm = d.ry === 0 ? [0, 1] : [1, 0]
      // the leaf hangs on one jamb and stands almost against the wall
      const hx = d.x - along[0] * 1.0
      const hz = d.z - along[1] * 1.0
      const cx = hx + along[0] * Math.cos(open) * (leafW / 2) + norm[0] * Math.sin(open) * (leafW / 2)
      const cz = hz + along[1] * Math.cos(open) * (leafW / 2) + norm[1] * Math.sin(open) * (leafW / 2)
      const yaw = d.ry === 0 ? open : Math.PI / 2 + open
      tf.compose(new THREE.Vector3(cx, y + leafH / 2, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), one)
      leaves.setMatrixAt(k, tf)
      for (const s of [-1, 1]) {
        tf.compose(
          new THREE.Vector3(d.x + along[0] * s * 1.13, y + (leafH + 0.12) / 2, d.z + along[1] * s * 1.13),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, d.ry, 0)),
          one,
        )
        jambs.setMatrixAt(k * 2 + (s > 0 ? 1 : 0), tf)
      }
      tf.compose(new THREE.Vector3(d.x, y + leafH + 0.14, d.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, d.ry, 0)), one)
      heads.setMatrixAt(k, tf)
    })
    // a name plate over each door, both sides, so a room says what it is
    const DOOR_NAMES = {
      class: 'CLASSROOM',
      science: 'SCIENCE LAB',
      arts: 'ART ROOM',
      music: 'MUSIC',
      media: 'MEDIA CENTER',
      gym: 'GYM',
      cafeteria: 'CAFETERIA',
      auditorium: 'AUDITORIUM',
      library: 'LIBRARY',
    }
    for (const [type, label] of Object.entries(DOOR_NAMES)) {
      const list = placed.filter((d) => d.type === type)
      if (!list.length) continue
      const mat = new THREE.MeshLambertMaterial({
        map: signTex(label, { w: 512, h: 112, size: 46, bg: '#123a33', fg: '#f0e6c8' }),
        side: THREE.DoubleSide,
      })
      const inst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.35, 0.32), mat, list.length * 2)
      let n = 0
      for (const d of list) {
        const y = (d.f === 0 ? 0.1 : FLOOR + 0.1) + 2.46
        const norm = d.ry === 0 ? [0, 1] : [1, 0]
        const yaw = d.ry === 0 ? 0 : Math.PI / 2
        for (const s of [-1, 1]) {
          tf.compose(
            new THREE.Vector3(d.x + norm[0] * s * 0.11, y, d.z + norm[1] * s * 0.11),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s > 0 ? yaw : yaw + Math.PI, 0)),
            one,
          )
          inst.setMatrixAt(n++, tf)
        }
      }
      inst.count = n
      inst.instanceMatrix.needsUpdate = true
      inst.frustumCulled = false
      world.add(inst)
    }
    for (const m of [leaves, jambs, heads]) {
      m.instanceMatrix.needsUpdate = true
      m.frustumCulled = false
      world.add(m)
    }
  }

  // classroom kit: a whiteboard on the back wall and fittings for the room type
  {
    const boards = new THREE.InstancedMesh(new THREE.PlaneGeometry(3.1, 1.25), board, rooms.length)
    const trays = new THREE.InstancedMesh(new THREE.BoxGeometry(3.2, 0.07, 0.14), M.metal, rooms.length)
    const seats = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.44, 0.42), chair, rooms.length * 4)
    const backs = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.5, 0.07), chair, rooms.length * 4)
    const teacherDesks = new THREE.InstancedMesh(new THREE.BoxGeometry(1.7, 0.76, 0.72), M.wood, rooms.length)
    const darkMat = new THREE.MeshStandardMaterial({ color: '#24282c', roughness: 0.4 })
    const monitors = new THREE.InstancedMesh(new THREE.BoxGeometry(0.48, 0.32, 0.06), darkMat, rooms.length * 4)
    const easels = new THREE.InstancedMesh(new THREE.BoxGeometry(0.72, 0.98, 0.06), white, rooms.length * 3)
    const stands = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.5, 0.05), darkMat, rooms.length * 4)
    const benches = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 0.07, 0.85), darkMat, rooms.length * 2)
    const stools = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.48, 8), M.metal, rooms.length * 4)
    const posterSpots = []
    const clockSpots = []
    let bn = 0
    let sn = 0
    let mn = 0
    let ec = 0
    let mc = 0
    let bnc = 0
    let stc = 0
    for (const r of rooms) {
      {
        const f = r.f
        const y = (f === 0 ? 0.1 : FLOOR + 0.1)
        // the board goes on the wall opposite the door: that is a real wall of
        // the room, never the corridor side of a cell at the edge of the plan
        const door = openings.find((d) => d.f === f && d.x > r.x1 && d.x < r.x2 && d.z > r.z1 && d.z < r.z2)
        let walls = [
          [r.x, r.z - CELL_D / 2 + 0.18, 0],
          [r.x, r.z + CELL_D / 2 - 0.18, Math.PI],
          [r.x - CELL_W / 2 + 0.18, r.z, Math.PI / 2],
          [r.x + CELL_W / 2 - 0.18, r.z, -Math.PI / 2],
        ]
        if (door) {
          const dx = door.x - r.x
          const dz = door.z - r.z
          const sx = Math.abs(dx) > Math.abs(dz) ? Math.sign(dx) : 0
          const sz = sx === 0 ? Math.sign(dz) : 0
          walls = walls.filter(([, , wy]) => {
            const nx2 = Math.sin(wy)
            const nz2 = Math.cos(wy)
            return sx !== 0 ? nx2 * sx > 0.5 : nz2 * sz > 0.5
          })
        }
        const allWalls = walls.slice()
        const test = ([bx, bz, wy]) => {
          if (openings.some((d) => d.f === f && Math.hypot(d.x - bx, d.z - bz) < 2.7)) return false
          // the wall has to be there: a cell at the edge of the outline can have
          // a side that is outside the building, and a board on it would stand
          // in the next room. A real wall has building on at least one side.
          const nx2 = Math.sin(wy)
          const nz2 = Math.cos(wy)
          const a = inPoly(school, bx + nx2 * 0.12, bz + nz2 * 0.12)
          const b2 = inPoly(school, bx - nx2 * 0.12, bz - nz2 * 0.12)
          return (a || b2) && !DATA.building.holes.some((h) => inPoly(h, bx + nx2 * 0.12, bz + nz2 * 0.12))
        }
        let spot = walls.find(test)
        if (!spot) spot = allWalls.find(test)
        if (!spot) continue
        const [bx, bz, yaw] = spot
        // the room keeps the wall its board is on: the furniture pass lays the
        // desks out facing it, so every room is set up around its own board
        r.board = { x: bx, z: bz, yaw }
        const qy = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0))
        // the board stands off the wall, so the colour panel behind it is a
        // frame and not a sheet over the board
        tf.compose(new THREE.Vector3(bx + Math.sin(yaw) * 0.07, y + 1.7, bz + Math.cos(yaw) * 0.07), qy, one)
        boards.setMatrixAt(bn, tf)
        tf.compose(new THREE.Vector3(bx + Math.sin(yaw) * 0.16, y + 1.05, bz + Math.cos(yaw) * 0.16), qy, one)
        trays.setMatrixAt(bn, tf)
        bn += 1
        // the wall the board is on is the one wall this pass knows, so the
        // poster and the clock go there too, either side of the board
        const ax = Math.cos(yaw)
        const az = -Math.sin(yaw)
        posterSpots.push({ x: bx + ax * 2.45, z: bz + az * 2.45, y: y + 1.82, yaw })
        posterSpots.push({ x: bx - ax * 2.45, z: bz - az * 2.45, y: y + 1.82, yaw })
        clockSpots.push({ x: bx, z: bz, y: y + 2.62, yaw })
        for (const [ox, oz] of [[-1.6, 0.9], [1.6, 0.9], [-1.6, -0.9], [1.6, -0.9]]) {
          tf.compose(new THREE.Vector3(r.x + ox, y + 0.23, r.z + oz), new THREE.Quaternion(), one)
          seats.setMatrixAt(sn, tf)
          tf.compose(new THREE.Vector3(r.x + ox, y + 0.62, r.z + oz + 0.2), new THREE.Quaternion(), one)
          backs.setMatrixAt(sn, tf)
          sn += 1
        }
        // the teacher's desk, in front of the board
        tf.compose(new THREE.Vector3(bx + Math.sin(yaw) * 1.6, y + 0.38, bz + Math.cos(yaw) * 1.6), qy, one)
        teacherDesks.setMatrixAt(bn - 1, tf)
        // the fittings that tell one room from another
        if (r.type === 'science') {
          for (const s of [-1, 1]) {
            tf.compose(new THREE.Vector3(r.x, y + 0.9, r.z + s * 2.3), new THREE.Quaternion(), one)
            benches.setMatrixAt(bnc++, tf)
            for (const ox of [-0.85, 0.85]) {
              tf.compose(new THREE.Vector3(r.x + ox, y + 0.24, r.z + s * 1.5), new THREE.Quaternion(), one)
              stools.setMatrixAt(stc++, tf)
            }
          }
        } else if (r.type === 'arts') {
          for (const oz of [-1.9, 0, 1.9]) {
            tf.compose(
              new THREE.Vector3(r.x - 2.4, y + 0.95, r.z + oz),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)),
              one,
            )
            easels.setMatrixAt(ec++, tf)
          }
        } else if (r.type === 'music') {
          for (const [ox, oz] of [[-1.6, -1.4], [1.6, -1.4], [-1.6, 1.4], [1.6, 1.4]]) {
            tf.compose(
              new THREE.Vector3(r.x + ox, y + 1.05, r.z + oz),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(-ox, -oz), 0)),
              one,
            )
            stands.setMatrixAt(mc++, tf)
          }
        } else if (r.type === 'media') {
          for (const [ox, oz] of [[-1.6, 0], [1.6, 0], [0, -1.6], [0, 1.6]]) {
            tf.compose(
              new THREE.Vector3(r.x + ox, y + 0.98, r.z + oz),
              new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(-ox, -oz), 0)),
              one,
            )
            monitors.setMatrixAt(mn++, tf)
          }
        }
      }
    }
    // posters and a clock, on the same wall as the board
    const posterMat = new THREE.MeshStandardMaterial({ map: posterTex(), roughness: 0.9 })
    const posters = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.92, 1.22), posterMat, posterSpots.length)
    posterSpots.forEach((p, i) => {
      tf.compose(
        new THREE.Vector3(p.x, p.y, p.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.yaw, 0)),
        one,
      )
      posters.setMatrixAt(i, tf)
    })
    posters.instanceMatrix.needsUpdate = true
    posters.frustumCulled = false

    const clockFace = (() => {
      const [c, x] = canvas(64, 64)
      x.fillStyle = '#f7f5ec'
      x.beginPath(); x.arc(32, 32, 30, 0, TAU); x.fill()
      x.strokeStyle = '#2b2b26'
      x.lineWidth = 3
      x.beginPath(); x.arc(32, 32, 30, 0, TAU); x.stroke()
      x.lineWidth = 2.5
      x.beginPath(); x.moveTo(32, 32); x.lineTo(32, 14); x.stroke()
      x.beginPath(); x.moveTo(32, 32); x.lineTo(45, 38); x.stroke()
      return tex(c)
    })()
    const clocks = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.24, 18),
      new THREE.MeshStandardMaterial({ map: clockFace, roughness: 0.6 }),
      clockSpots.length,
    )
    clockSpots.forEach((p, i) => {
      tf.compose(
        new THREE.Vector3(p.x, p.y, p.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, p.yaw, 0)),
        one,
      )
      clocks.setMatrixAt(i, tf)
    })
    clocks.instanceMatrix.needsUpdate = true
    clocks.frustumCulled = false
    world.add(clocks)

    boards.count = bn
    trays.count = bn
    seats.count = sn
    backs.count = sn
    teacherDesks.count = bn
    monitors.count = mn
    easels.count = ec
    stands.count = mc
    benches.count = bnc
    stools.count = stc
    // the board and its tray stay: rooms.js hangs the room around them
    for (const m of [boards, trays]) {
      m.instanceMatrix.needsUpdate = true
      m.frustumCulled = false
      world.add(m)
    }
  }

  /* ---------------- the four big rooms ---------------- */
  {
    const gymMat = new THREE.MeshStandardMaterial({ map: gymFloorTex(), roughness: 0.4 })
    const orange = new THREE.MeshStandardMaterial({ color: '#c96a2a', roughness: 0.5 })
    const red = new THREE.MeshStandardMaterial({ color: '#7c2230', roughness: 0.85 })
    const shelfMat = new THREE.MeshStandardMaterial({ map: shelfTex(), color: '#ffffff', roughness: 0.8 })
    const tile = new THREE.MeshStandardMaterial({ color: '#d9d2c2', roughness: 0.55 })
    const bleacherMat = new THREE.MeshStandardMaterial({ color: '#3d5a6b', roughness: 0.55 })
    const padMat = new THREE.MeshStandardMaterial({ color: '#1f3b52', roughness: 0.9 })
    const steelMat = new THREE.MeshStandardMaterial({ color: '#39424b', roughness: 0.45 })
    for (const z of zones) {
      const y = z.f === 0 ? 0.1 : FLOOR + 0.1
      const lvl = z.f + 1
      const w = z.x2 - z.x1
      const dd = z.z2 - z.z1
      // the name of the room, high on the wall you walk in from
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.min(7, w * 0.42), 1.05),
        new THREE.MeshLambertMaterial({ map: signTex(z.label, { w: 768, h: 112, size: 52, bg: '#0f2b25', fg: '#e7d7a2' }) }),
      )
      sign.position.set(z.cx, y + 3.3, z.z1 + 0.14)
      world.add(sign)

      if (z.id === 'gym') {
        flat(w - 0.6, dd - 0.6, gymMat, z.cx, z.cz, y + 0.02)
        // two team banners, hung high on the wall you walk in from
        for (const s of [-1, 1]) {
          const banner = new THREE.Mesh(
            new THREE.PlaneGeometry(1.15, 3.1),
            new THREE.MeshStandardMaterial({
              map: signTex('TROJANS', { w: 256, h: 640, size: 40, bg: '#123f2c', fg: '#d8c07a' }),
              roughness: 0.9,
              side: THREE.DoubleSide,
            }),
          )
          banner.position.set(z.cx + s * w * 0.3, y + 3.4, z.z1 + 0.16)
          world.add(banner)
        }
        for (const s of [-1, 1]) {
          const hx = z.cx + s * (w / 2 - 1.1)
          box(0.26, 3.5, 0.26, steelMat, hx, z.cz, y)
          box(0.36, 0.55, 1.1, padMat, hx, z.cz, y)
          box(0.1, 1.15, 1.95, steelMat, hx + s * 0.28, z.cz, y + 2.66)
          box(0.08, 1.0, 1.8, white, hx + s * 0.34, z.cz, y + 2.73)
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.23, 0.035, 6, 18), orange)
          rim.position.set(hx + s * 0.62, y + 2.85, z.cz)
          rim.rotation.x = Math.PI / 2
          world.add(rim)
        }
        // bleachers down the long side
        for (let k = 0; k < 4; k++) {
          box(w * 0.62, 0.4 * (k + 1), 1.05, k % 2 ? M.trim : bleacherMat, z.cx, z.z2 - 0.7 - k * 1.05, y)
        }
        // solid, with the middle door in that wall left clear
        colliderAt(z.cx - w * 0.31, z.z2 - 4.4, z.cx - 1.3, z.z2 - 0.15, lvl)
        colliderAt(z.cx + 1.3, z.z2 - 4.4, z.cx + w * 0.31, z.z2 - 0.15, lvl)
      } else if (z.id === 'cafeteria') {
        for (let a = 0; a < 3; a++) {
          for (let b = 0; b < 3; b++) {
            const tx = z.x1 + w * (0.26 + a * 0.24)
            const tz = z.z1 + dd * (0.3 + b * 0.2)
            const top = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.07, 16), M.wood)
            top.position.set(tx, y + 0.76, tz)
            world.add(top)
            box(0.16, 0.72, 0.16, M.metal, tx, tz, y)
            for (const [ox, oz] of [[-1.2, 0], [1.2, 0], [0, -1.2], [0, 1.2]]) box(0.42, 0.45, 0.42, chair, tx + ox, tz + oz, y)
            colliderAt(tx - 1.4, tz - 1.4, tx + 1.4, tz + 1.4, lvl)
          }
        }
        // the serving line along the far wall, in two runs with the door left clear
        for (const s of [-1, 1]) {
          const runLen = dd * 0.28
          const runZ = z.cz + s * (dd * 0.3)
          box(1.0, 1.0, runLen, M.metal, z.x2 - 0.65, runZ, y)
          box(1.1, 0.5, runLen - 0.1, tile, z.x2 - 0.65, runZ, y + 1.4)
          colliderAt(z.x2 - 1.25, runZ - runLen / 2, z.x2 - 0.15, runZ + runLen / 2, lvl)
        }
      } else if (z.id === 'auditorium') {
        // stage at the far end with a curtain, seats facing it
        box(w - 1.4, 1.1, 5.2, M.wood, z.cx, z.z2 - 3.2, y)
        colliderAt(z.x1 + 0.7, z.z2 - 5.8, z.x2 - 0.7, z.z2 - 0.6, lvl)
        box(w - 2.0, 3.0, 0.14, red, z.cx, z.z2 - 0.25, y + 1.1)
        for (let k = 0; k < 2; k++) box(2.4, 0.38 * (k + 1), 0.55, M.trim, z.cx, z.z2 - 6.1 - k * 0.55, y)
        const seatSpots = []
        for (let r2 = 0; r2 < 7; r2++) {
          for (let c2 = 0; c2 < 22; c2++) seatSpots.push([z.cx - 7.25 + c2 * 0.69, z.z1 + 1.4 + r2 * 1.5])
        }
        const seatMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.54, 0.44, 0.5), chair, seatSpots.length)
        const backMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.54, 0.52, 0.09), chair, seatSpots.length)
        seatSpots.forEach(([sx, sz], i2) => {
          tf.compose(new THREE.Vector3(sx, y + 0.32, sz), new THREE.Quaternion(), one)
          seatMesh.setMatrixAt(i2, tf)
          tf.compose(new THREE.Vector3(sx, y + 0.8, sz + 0.25), new THREE.Quaternion(), one)
          backMesh.setMatrixAt(i2, tf)
        })
        for (const m of [seatMesh, backMesh]) {
          m.instanceMatrix.needsUpdate = true
          m.frustumCulled = false
          world.add(m)
        }
      } else if (z.id === 'library') {
        for (let k = 0; k < 4; k++) {
          const sx = z.x1 + 1.7 + k * ((w - 3.4) / 3)
          // two runs per row, so the doors in the middle of the walls stay clear
          for (const s of [-1, 1]) {
            const runLen = dd * 0.26
            const runZ = z.cz + s * (dd * 0.3)
            box(0.72, 2.0, runLen, shelfMat, sx, runZ, y)
            colliderAt(sx - 0.42, runZ - runLen / 2, sx + 0.42, runZ + runLen / 2, lvl)
          }
        }
        for (const oz of [-2.3, 2.3]) {
          box(2.6, 0.07, 1.0, M.wood, z.cx, z.cz + oz, y + 0.76)
          for (const ox of [-1.1, 1.1]) box(0.1, 0.76, 0.7, M.metal, z.cx + ox, z.cz + oz, y)
          colliderAt(z.cx - 1.3, z.cz + oz - 0.5, z.cx + 1.3, z.cz + oz + 0.5, lvl)
          for (const s of [-1, 1]) box(0.5, 0.42, 0.5, chair, z.cx + s * 1.15, z.cz + oz, y)
        }
      }
    }
  }

  /* ---------------- hall furniture ---------------- */
  {
    if (entry) {
      const ang = Math.atan2(-entry.dz, entry.dx)
      const ix = entry.mx - entry.nx * 7 + entry.dx * 6
      const iz = entry.mz - entry.nz * 7 + entry.dz * 6
      box(2.6, 1.3, 0.55, doorWood, ix, iz, 0.1).rotation.y = ang
      colliderAt(ix - 1.4, iz - 0.5, ix + 1.4, iz + 0.5, 0)
      const glass = new THREE.MeshStandardMaterial({ color: '#bfe0ea', roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.32 })
      box(2.45, 1.0, 0.06, glass, ix - entry.nx * 0.3, iz - entry.nz * 0.3, 0.36).rotation.y = ang
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.1, 0.5, 12), M.gold)
      cup.position.set(ix - entry.dx * 0.7, 1.15, iz - entry.dz * 0.7)
      world.add(cup)
      // two plants flanking the lobby, so the hall has something alive in it
      const shrubMat = new THREE.MeshStandardMaterial({ color: '#3f6b3a', roughness: 0.95, flatShading: true })
      for (const s of [-1, 1]) {
        const px = entry.mx - entry.nx * 3.4 + entry.dx * s * 4.8
        const pz = entry.mz - entry.nz * 3.4 + entry.dz * s * 4.8
        box(0.62, 0.56, 0.62, M.concrete, px, pz, 0.1)
        colliderAt(px - 0.35, pz - 0.35, px + 0.35, pz + 0.35, 0)
        const shrub = new THREE.Mesh(new THREE.IcosahedronGeometry(0.58, 1), shrubMat)
        shrub.position.set(px, 1.02, pz)
        world.add(shrub)
      }
      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(3.8, 1.15),
        new THREE.MeshStandardMaterial({ map: signTex('SHS TROJANS', { w: 640, h: 192, size: 62 }), roughness: 0.8 }),
      )
      banner.position.set(entry.mx - entry.nx * 0.85 + entry.dx * -9, 3.2, entry.mz - entry.nz * 0.85 + entry.dz * -9)
      banner.rotation.y = Math.atan2(-entry.nx, -entry.nz)
      world.add(banner)
    }
    // a water fountain every so often along a corridor
    const spots = lightSpots
      .filter((s) => s[3] && !inStair(s[0] + 1.6, s[1], 1.3))
      .filter((_, i) => i % 11 === 0)
      .slice(0, 16)
    const fount = new THREE.InstancedMesh(new THREE.BoxGeometry(0.52, 0.86, 0.42), enamel, spots.length)
    spots.forEach(([x, z, y], i) => {
      const base = y - (FLOOR - 0.35)
      tf.compose(new THREE.Vector3(x + 1.6, base + 0.43, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI / 2, 0)), one)
      fount.setMatrixAt(i, tf)
      colliderAt(x + 1.3, z - 0.25, x + 1.9, z + 0.25, base > 1 ? 2 : 1)
    })
    fount.instanceMatrix.needsUpdate = true
    world.add(fount)
  }

  /* ---------------- the inside face of the outside walls ---------------- */
  // A wall box carries brick on both faces, so a hall looked like the outside
  // of the building. One merged sheet of painted block, a hand's width inside
  // the brick, gives every corridor a real inner wall for a single draw call.
  {
    const pos = []
    const uv = []
    const idx = []
    let base = 0
    const quad = (ax, az, bx, bz, y0, y1, flip) => {
      let len = Math.hypot(bx - ax, bz - az)
      if (len < 0.3) return
      if (flip) {
        const tx = ax
        const tz = az
        ax = bx
        az = bz
        bx = tx
        bz = tz
      }
      // run each sheet a hand's width past the corner, or the wall ends show
      // as red brick posts inside the hall
      const ex = ((bx - ax) / len) * 0.3
      const ez = ((bz - az) / len) * 0.3
      ax -= ex
      az -= ez
      bx += ex
      bz += ez
      len += 0.6
      const u = len / 2.4
      const v = (y1 - y0) / 2.4
      // wound so the face looks into the building, not out of it
      pos.push(ax, y0, az, ax, y1, az, bx, y1, bz, bx, y0, bz)
      uv.push(0, 0, 0, v, u, v, u, 0)
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
      base += 4
    }
    for (const e of edges) {
      const dx = (e.b[0] - e.a[0]) / e.len
      const dz = (e.b[1] - e.a[1]) / e.len
      const nx = -dz
      const nz = dx
      const inset = 0.27
      const ax = e.a[0] - nx * inset
      const az = e.a[1] - nz * inset
      const bx = e.b[0] - nx * inset
      const bz = e.b[1] - nz * inset
      if (entry && entry.e === e) {
        // the doorway is a hole in the wall, so the lining is three pieces
        const half = 4.5
        const mx = (ax + bx) / 2
        const mz = (az + bz) / 2
        quad(ax, az, mx - dx * half, mz - dz * half, 0, WALL_H)
        quad(mx + dx * half, mz + dz * half, bx, bz, 0, WALL_H)
        quad(mx - dx * half, mz - dz * half, mx + dx * half, mz + dz * half, 3.35, WALL_H)
      } else {
        quad(ax, az, bx, bz, 0, WALL_H)
      }
    }
    // the courtyard walls face the other way: the building is outside the hole,
    // so their lining looks away from the courtyard
    for (const hole of DATA.building.holes) {
      for (let i = 0; i < hole.length; i++) {
        const a = hole[i]
        const b = hole[(i + 1) % hole.length]
        const len = Math.hypot(b[0] - a[0], b[1] - a[1])
        if (len < 0.4) continue
        const dx = (b[0] - a[0]) / len
        const dz = (b[1] - a[1]) / len
        let nx = -dz
        let nz = dx
        const mx = (a[0] + b[0]) / 2
        const mz = (a[1] + b[1]) / 2
        if (inPoly(hole, mx + nx * 0.6, mz + nz * 0.6)) {
          nx = -nx
          nz = -nz
        }
        quad(a[0] + nx * 0.34, a[1] + nz * 0.34, b[0] + nx * 0.34, b[1] + nz * 0.34, 0, WALL_H, true)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    // two-sided on purpose: the courtyard walls run the other way round, and a
    // sheet that faces the wrong way would leave a red brick wall in a library
    const lining = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ map: blockTex(), roughness: 0.92, side: THREE.DoubleSide }),
    )
    lining.receiveShadow = !lite
    world.add(lining)
  }

  /* ---------------- done with the inside ---------------- */
  for (const o of world.children.slice(indoorFrom)) indoor.add(o)
  world.add(indoor)

  /* ---------------- entrance ---------------- */
  let lobby = null
  {
    // the west side faces the parking lot: put the front doors there
    // the doors go on the wall nearest the middle of the parking lot
    const lot = DATA.polys.find((p) => p.k === 'parking')
    const lb = lot ? bboxOf(lot.pts) : { cx: -90, cz: -120 }
    if (entry) {
      const e = entry.e
      const mx = (e.a[0] + e.b[0]) / 2
      const mz = (e.a[1] + e.b[1]) / 2
      const dx = (e.b[0] - e.a[0]) / e.len
      const dz = (e.b[1] - e.a[1]) / e.len
      const ang = Math.atan2(-dz, dx)
      const nx = -dz
      const nz = dx
      // canopy and glass doors, pushed out from the wall
      const canopy = box(10, 0.32, 5.2, M.trim, mx + nx * 2.4, mz + nz * 2.4, 3.9)
      canopy.rotation.y = ang
      // the doors stand open either side of a middle walkway
      for (const s of [-1, 1]) {
        const door = box(3, 3.4, 0.3, M.glass, mx + nx * 0.5 + dx * s * 3.1, mz + nz * 0.5 + dz * s * 3.1, 0.1)
        door.rotation.y = ang
      }
      {
        const gx = mx + nx * 0.5
        const gz = mz + nz * 0.5
        wallSegCollider(gx + dx * 1.6, gz + dz * 1.6, gx + dx * 4.6, gz + dz * 4.6)
        wallSegCollider(gx - dx * 4.6, gz - dz * 4.6, gx - dx * 1.6, gz - dz * 1.6)
      }
      box(10, 0.16, 3.4, M.concrete, mx + nx * 2.2, mz + nz * 2.2, 0.08).rotation.y = ang
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.5), new THREE.MeshLambertMaterial({ map: signTex('SIMSBURY HIGH SCHOOL', { w: 768, h: 128, size: 50 }) }))
      sign.position.set(mx + nx * 0.8, 4.7, mz + nz * 0.8)
      sign.rotation.y = Math.atan2(nx, nz)
      world.add(sign)
      // With the player out in the lot the inside of the school is not drawn,
      // so this opening would look through the building to the sky. One dark
      // panel behind the doors stands in for the lobby, and it goes away as
      // soon as the player walks in and the real hall is there.
      lobby = new THREE.Mesh(new THREE.PlaneGeometry(8.8, 4.3), new THREE.MeshLambertMaterial({ color: '#4b4941' }))
      lobby.position.set(mx - nx * 1.8, 2.15, mz - nz * 1.8)
      lobby.rotation.y = Math.atan2(nx, nz)
      world.add(lobby)
    }
  }

  /* ---------------- fence at the property line ---------------- */
  {
    const postGeo = new THREE.CylinderGeometry(0.07, 0.07, 2.4, 5)
    const postSpots = []
    const campus = DATA.campus
    for (let i = 0; i < campus.length; i++) {
      const [x1, z1] = campus[i]
      const [x2, z2] = campus[(i + 1) % campus.length]
      const len = Math.hypot(x2 - x1, z2 - z1)
      const n = Math.round(len / 9)
      for (let k = 0; k <= n; k++) postSpots.push([x1 + ((x2 - x1) * k) / n, z1 + ((z2 - z1) * k) / n])
      const m = new THREE.Mesh(planeGeo, M.chain)
      m.scale.set(len, 2.4, 1)
      m.position.set((x1 + x2) / 2, 1.2, (z1 + z2) / 2)
      m.rotation.y = Math.atan2(-(z2 - z1), x2 - x1)
      world.add(m)
    }
    const posts = new THREE.InstancedMesh(postGeo, M.metal, postSpots.length)
    postSpots.forEach(([x, z], i) => {
      tf.compose(new THREE.Vector3(x, 1.2, z), new THREE.Quaternion(), one)
      posts.setMatrixAt(i, tf)
    })
    posts.instanceMatrix.needsUpdate = true
    world.add(posts)
  }

  // sun shadows: only the big shapes throw one, so the shadow pass draws a few
  // dozen meshes and not four hundred small chairs
  world.traverse((o) => {
    if (!o.isMesh) return
    const m = o.material
    o.receiveShadow = true
    if (lite) {
      o.castShadow = false
      return
    }
    if (!o.isInstancedMesh) {
      const g = o.geometry
      if (g && !g.boundingSphere) g.computeBoundingSphere()
      const r = g && g.boundingSphere ? g.boundingSphere.radius : 0
      const s = Math.max(o.scale.x, o.scale.y, o.scale.z)
      if (r * s < 2.2) {
        o.castShadow = false
        return
      }
    }
    o.castShadow = !(m === M.glass || m === M.light || m === M.window || m === M.water)
  })

  return {
    world,
    indoor,
    lobby,
    entry,
    colliders,
    box: { ...SB, floor: FLOOR, wallH: WALL_H },
    stairs,
    // the grid the inside was laid out on, so the dressing pass can hang a
    // notice board in a corridor and stand a student in a room
    lightSpots,
    lockerSpots,
    rooms,
    doorways,
    zones: zones.map((z) => ({ id: z.id, label: z.label, floor: z.floor, x1: z.x1, x2: z.x2, z1: z.z1, z2: z.z2 })),
    campus: DATA.campus,
    campusBox: CB,
    school,
    holes: DATA.building.holes,
    inPoly,
    bboxOf,
  }
}
