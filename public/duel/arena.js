/**
 * Bounce fight: two tanks in one closed room.
 *
 * The host runs the room. It drives both tanks, moves the shots, bounces them
 * off the walls and keeps the score. The guest drives its own tank at once, so
 * its input feels immediate, and eases toward the host's copy of the world
 * whenever a snapshot arrives. Nothing here uses the network directly: the page
 * hands the inputs in and takes the snapshot out.
 */

import * as kit from './kit.js'

const { clamp, ease, turnTo } = kit

const WORLD_W = 1000
const WORLD_H = 620
/** The wall is this thick, and a tank stands this far off its inner face. */
const WALL = 10
const TANK_R = 15
const SHOT_R = 5
const SHOT_SPEED = 430
const SHOT_LIFE = 4
const MAX_BOUNCES = 4
const MAX_SHOTS = 8
/** A shot every this many seconds, so neither side can spray. */
const FIRE_GAP = 0.7
const TURN_SPEED = 2.6
const DRIVE_SPEED = 155
/** Time the tanks sit still after a hit, before they go back to their ends. */
const PAUSE = 1.1
const HITS_TO_WIN = 3
const GOLD = '#d8c07a'
const PAPER = '#f2efe3'

const n1 = (v) => Math.round(v * 10) / 10
const n2 = (v) => Math.round(v * 100) / 100

function newTank(x, angle) {
  return { x, y: WORLD_H / 2, a: angle, vx: 0, vy: 0, cool: 0, alive: true }
}

export function create({ ctx, view, you }) {
  /** Which tank this player drives: the host is on the left. */
  const me = you === 'host' ? 0 : 1
  const them = 1 - me

  let tanks = [newTank(110, 0), newTank(WORLD_W - 110, Math.PI)]
  let shots = []
  /** Hits scored by each tank: `score[0]` is the host's. */
  let score = [0, 0]
  let pause = 0
  let over = false
  /** 'host', 'guest' or null. */
  let winner = null
  let flash = 0
  let muzzle = [0, 0]

  // What the screen shows. The simulation is separate, so a correction from the
  // host can be eased in over a few frames instead of jumping.
  let shown = [
    { x: 110, y: WORLD_H / 2, a: 0 },
    { x: WORLD_W - 110, y: WORLD_H / 2, a: Math.PI },
  ]
  /** The host's copy of the far tank, kept from the last snapshot. */
  let target = null

  const grid = new Path2D()
  for (let x = 100; x < WORLD_W; x += 100) {
    grid.moveTo(x, WALL)
    grid.lineTo(x, WORLD_H - WALL)
  }
  for (let y = 100; y < WORLD_H; y += 100) {
    grid.moveTo(WALL, y)
    grid.lineTo(WORLD_W - WALL, y)
  }

  function reset() {
    tanks = [newTank(110, 0), newTank(WORLD_W - 110, Math.PI)]
    shots = []
    score = [0, 0]
    pause = 0
    over = false
    winner = null
    flash = 0
    muzzle = [0, 0]
    target = null
    shown = [
      { x: 110, y: WORLD_H / 2, a: 0 },
      { x: WORLD_W - 110, y: WORLD_H / 2, a: Math.PI },
    ]
  }

  /* ---------------------------------------------------------------- */
  /* simulation                                                        */
  /* ---------------------------------------------------------------- */

  function drive(tank, input, dt) {
    const turn = clamp(Number(input?.turn) || 0, -1, 1)
    const move = clamp(Number(input?.move) || 0, -1, 1)
    tank.a += turn * TURN_SPEED * dt
    // a heavy tank slides up to speed and stops sliding on its own
    tank.vx = ease(tank.vx, Math.cos(tank.a) * move * DRIVE_SPEED, 9, dt)
    tank.vy = ease(tank.vy, Math.sin(tank.a) * move * DRIVE_SPEED, 9, dt)
    tank.x += tank.vx * dt
    tank.y += tank.vy * dt
    const lo = WALL + TANK_R
    const hiX = WORLD_W - WALL - TANK_R
    const hiY = WORLD_H - WALL - TANK_R
    if (tank.x < lo) {
      tank.x = lo
      tank.vx *= -0.35
    }
    if (tank.x > hiX) {
      tank.x = hiX
      tank.vx *= -0.35
    }
    if (tank.y < lo) {
      tank.y = lo
      tank.vy *= -0.35
    }
    if (tank.y > hiY) {
      tank.y = hiY
      tank.vy *= -0.35
    }
    tank.cool = Math.max(0, tank.cool - dt)
  }

  function fire(who) {
    const tank = tanks[who]
    if (tank.cool > 0 || shots.length >= MAX_SHOTS) return
    tank.cool = FIRE_GAP
    muzzle[who] = 0.09
    const r = tank.a
    shots.push({
      x: tank.x + Math.cos(r) * (TANK_R + 8),
      y: tank.y + Math.sin(r) * (TANK_R + 8),
      vx: Math.cos(r) * SHOT_SPEED,
      vy: Math.sin(r) * SHOT_SPEED,
      b: MAX_BOUNCES,
      life: SHOT_LIFE,
      by: who,
    })
  }

  function moveShots(dt) {
    const kept = []
    for (const shot of shots) {
      shot.life -= dt
      if (shot.life <= 0) continue
      shot.x += shot.vx * dt
      shot.y += shot.vy * dt
      const lo = WALL + SHOT_R
      const hiX = WORLD_W - WALL - SHOT_R
      const hiY = WORLD_H - WALL - SHOT_R
      let bounced = false
      if (shot.x < lo) {
        shot.x = lo
        shot.vx = -shot.vx
        bounced = true
      } else if (shot.x > hiX) {
        shot.x = hiX
        shot.vx = -shot.vx
        bounced = true
      }
      if (shot.y < lo) {
        shot.y = lo
        shot.vy = -shot.vy
        bounced = true
      } else if (shot.y > hiY) {
        shot.y = hiY
        shot.vy = -shot.vy
        bounced = true
      }
      if (bounced) {
        shot.b -= 1
        if (shot.b < 0) continue
      }
      kept.push(shot)
    }
    shots = kept
  }

  /** `index` is the tank that was hit, so the other one scores. */
  function hit(index) {
    score[1 - index] += 1
    flash = 1
    pause = PAUSE
    shots = []
    if (score[1 - index] >= HITS_TO_WIN) {
      over = true
      winner = index === 0 ? 'guest' : 'host'
    }
  }

  function checkHits() {
    for (const shot of shots) {
      const tank = tanks[1 - shot.by]
      if (Math.hypot(shot.x - tank.x, shot.y - tank.y) < TANK_R + SHOT_R) {
        hit(1 - shot.by)
        return
      }
    }
  }

  /** Put the tanks back on their marks, facing each other. */
  function lineUp() {
    tanks[0].x = 110
    tanks[0].y = WORLD_H / 2
    tanks[0].a = 0
    tanks[1].x = WORLD_W - 110
    tanks[1].y = WORLD_H / 2
    tanks[1].a = Math.PI
    for (const tank of tanks) {
      tank.vx = 0
      tank.vy = 0
    }
    shots = []
  }

  /* ---------------------------------------------------------------- */
  /* the page's calls                                                  */
  /* ---------------------------------------------------------------- */

  function input() {
    const held = kit.keys.held
    let turn = 0
    let move = 0
    if (held.has('KeyA') || held.has('ArrowLeft')) turn -= 1
    if (held.has('KeyD') || held.has('ArrowRight')) turn += 1
    if (held.has('KeyW') || held.has('ArrowUp')) move += 1
    if (held.has('KeyS') || held.has('ArrowDown')) move -= 1
    return { turn, move, fire: kit.keys.take('Space') }
  }

  function step(dt, myInput, theirInput) {
    if (!(dt > 0) || over) return
    muzzle[0] = Math.max(0, muzzle[0] - dt)
    muzzle[1] = Math.max(0, muzzle[1] - dt)
    flash = Math.max(0, flash - dt * 2.4)
    if (pause > 0) {
      pause -= dt
      if (pause <= 0) {
        pause = 0
        if (!over) lineUp()
      }
      return
    }
    if (you === 'host') {
      drive(tanks[0], myInput, dt)
      drive(tanks[1], theirInput, dt)
      if (myInput?.fire) fire(0)
      if (theirInput?.fire) fire(1)
      moveShots(dt)
      checkHits()
    } else {
      // the guest drives its own tank at once; the host corrects it later.
      // It shows its own shot as a flash only: the shells it sees are the
      // host's, which arrive with the next snapshot.
      const tank = tanks[me]
      drive(tank, myInput, dt)
      if (myInput?.fire && tank.cool <= 0) {
        tank.cool = FIRE_GAP
        muzzle[me] = 0.09
      }
      moveShots(dt)
    }
  }

  function snapshot() {
    return {
      t: tanks.map((tank) => ({ x: n1(tank.x), y: n1(tank.y), a: n2(tank.a) })),
      s: shots.map((shot) => ({ x: n1(shot.x), y: n1(shot.y), vx: Math.round(shot.vx), vy: Math.round(shot.vy), b: shot.b, by: shot.by })),
      c: score,
      p: n2(pause),
      o: over ? 1 : 0,
      w: winner === 'host' ? 1 : winner === 'guest' ? 2 : 0,
    }
  }

  function apply(state) {
    if (!state || !Array.isArray(state.t) || state.t.length < 2) return
    target = state.t
    if (Array.isArray(state.c) && state.c.length === 2) score = [Number(state.c[0]) || 0, Number(state.c[1]) || 0]
    if (Array.isArray(state.s)) {
      // the host's shots are the truth; the guest only moves them between
      // snapshots so a fast shell does not stutter
      shots = state.s.map((shot) => ({
        x: Number(shot.x) || 0,
        y: Number(shot.y) || 0,
        vx: Number(shot.vx) || 0,
        vy: Number(shot.vy) || 0,
        b: Number(shot.b) || 0,
        life: SHOT_LIFE,
        by: Number(shot.by) || 0,
      }))
    }
    pause = Number(state.p) || 0
    over = Number(state.o) === 1
    winner = Number(state.w) === 1 ? 'host' : Number(state.w) === 2 ? 'guest' : null
    // the far tank takes the host's mark outright; this one keeps its own
    // prediction and is pulled back a little, so a guess never runs away
    const otherMark = state.t[them]
    if (otherMark) {
      tanks[them].x = Number(otherMark.x) || tanks[them].x
      tanks[them].y = Number(otherMark.y) || tanks[them].y
      tanks[them].a = Number(otherMark.a) || 0
      tanks[them].vx = 0
      tanks[them].vy = 0
    }
    const myMark = state.t[me]
    if (myMark) {
      const dx = (Number(myMark.x) || 0) - tanks[me].x
      const dy = (Number(myMark.y) || 0) - tanks[me].y
      if (Math.hypot(dx, dy) > 3) {
        tanks[me].x += dx * 0.35
        tanks[me].y += dy * 0.35
      }
      tanks[me].a += turnTo(tanks[me].a, Number(myMark.a) || 0) * 0.25
    }
    if (over) shots = []
  }

  /* ---------------------------------------------------------------- */
  /* drawing                                                           */
  /* ---------------------------------------------------------------- */

  function drawTank(tank, color, other, slot) {
    ctx.save()
    ctx.translate(tank.x, tank.y)
    ctx.rotate(tank.a)
    // tracks
    ctx.fillStyle = '#1b2420'
    kit.roundRect(ctx, -TANK_R, -TANK_R - 3, TANK_R * 2, 7, 3)
    ctx.fill()
    kit.roundRect(ctx, -TANK_R, TANK_R - 4, TANK_R * 2, 7, 3)
    ctx.fill()
    // hull
    ctx.fillStyle = color
    ctx.globalAlpha = other ? 0.55 : 1
    kit.roundRect(ctx, -TANK_R, -TANK_R + 3, TANK_R * 2 - 4, TANK_R * 2 - 6, 5)
    ctx.fill()
    // barrel
    ctx.fillStyle = other ? color : '#0e1714'
    ctx.fillRect(2, -3.5, TANK_R + 14, 7)
    ctx.fillStyle = color
    ctx.fillRect(TANK_R + 8, -4.5, 5, 9)
    // turret
    ctx.beginPath()
    ctx.arc(0, 0, 7, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
    // a muzzle flash, drawn outside the rotation so it fades in place
    if (muzzle[slot] > 0) {
      ctx.fillStyle = 'rgba(255,238,190,.85)'
      ctx.beginPath()
      ctx.arc(tank.x + Math.cos(tank.a) * (TANK_R + 12), tank.y + Math.sin(tank.a) * (TANK_R + 12), 6, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  function draw(dt) {
    kit.beginFrame(ctx, view, WORLD_W, WORLD_H)

    // floor and the bounce wall
    ctx.fillStyle = '#0b1411'
    ctx.fillRect(0, 0, WORLD_W, WORLD_H)
    ctx.strokeStyle = 'rgba(255,255,255,.05)'
    ctx.lineWidth = 1
    ctx.stroke(grid)
    ctx.strokeStyle = '#26332c'
    ctx.lineWidth = WALL
    ctx.strokeRect(WALL / 2, WALL / 2, WORLD_W - WALL, WORLD_H - WALL)
    ctx.strokeStyle = 'rgba(216,192,122,.22)'
    ctx.lineWidth = 2
    ctx.strokeRect(WALL + 1, WALL + 1, WORLD_W - WALL * 2 - 2, WORLD_H - WALL * 2 - 2)

    // ease what the screen shows toward the truth
    for (let i = 0; i < 2; i += 1) {
      const go = i === me ? 30 : 13
      const mark = i === them && target ? target[i] : tanks[i]
      shown[i].x = ease(shown[i].x, mark.x, go, dt)
      shown[i].y = ease(shown[i].y, mark.y, go, dt)
      shown[i].a += turnTo(shown[i].a, mark.a) * (1 - Math.exp(-go * dt))
    }

    // shots, with a short tail so a fast shell reads
    for (const shot of shots) {
      ctx.strokeStyle = 'rgba(255,246,214,.55)'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(shot.x - shot.vx * 0.035, shot.y - shot.vy * 0.035)
      ctx.lineTo(shot.x, shot.y)
      ctx.stroke()
      ctx.fillStyle = '#fff6d6'
      ctx.beginPath()
      ctx.arc(shot.x, shot.y, SHOT_R, 0, Math.PI * 2)
      ctx.fill()
      kit.ring(ctx, shot.x, shot.y, SHOT_R + 3, 'rgba(255,246,214,.25)', 2)
    }

    drawTank(shown[0], GOLD, false, 0)
    drawTank(shown[1], PAPER, true, 1)

    // score strip, mine on the left
    const mineScore = you === 'host' ? score[0] : score[1]
    const theirScore = you === 'host' ? score[1] : score[0]
    kit.text(ctx, `${mineScore}`, WORLD_W / 2 - 34, 58, { size: 40, align: 'right', color: GOLD })
    kit.text(ctx, '–', WORLD_W / 2, 58, { size: 32, align: 'center', color: '#7f8d86' })
    kit.text(ctx, `${theirScore}`, WORLD_W / 2 + 34, 58, { size: 40, align: 'left', color: PAPER })
    kit.text(ctx, `first to ${HITS_TO_WIN}`, WORLD_W / 2, 78, { size: 11, align: 'center', color: '#7f8d86', weight: 600 })

    // hit pips, one row per side
    for (let i = 0; i < HITS_TO_WIN; i += 1) {
      const got = mineScore > i
      ctx.fillStyle = got ? GOLD : 'rgba(255,255,255,.18)'
      ctx.beginPath()
      ctx.arc(28 + i * 16, WORLD_H - 24, 5, 0, Math.PI * 2)
      ctx.fill()
      const otherGot = theirScore > i
      ctx.fillStyle = otherGot ? PAPER : 'rgba(255,255,255,.18)'
      ctx.beginPath()
      ctx.arc(WORLD_W - 28 - i * 16, WORLD_H - 24, 5, 0, Math.PI * 2)
      ctx.fill()
    }

    // the hit flash sits on top of everything
    if (flash > 0.01) {
      ctx.fillStyle = `rgba(255,214,170,${flash * 0.22})`
      ctx.fillRect(0, 0, WORLD_W, WORLD_H)
    }
    if (pause > 0 && !over) {
      kit.text(ctx, 'GET READY', WORLD_W / 2, WORLD_H / 2 + 120, { size: 20, align: 'center', color: '#9faea6' })
    }
    ctx.restore()
  }

  function status() {
    const mineScore = you === 'host' ? score[0] : score[1]
    const theirScore = you === 'host' ? score[1] : score[0]
    if (!over) return { over: false, winner: null, line: `${mineScore} – ${theirScore} · first to ${HITS_TO_WIN}` }
    // `winner` is a side of the room; this line speaks for the local player
    const win = winner === (you === 'host' ? 'host' : 'guest') ? 'you' : winner ? 'them' : 'draw'
    return {
      over: true,
      winner: win,
      line: win === 'you' ? `You won ${mineScore} – ${theirScore}` : `You lost ${mineScore} – ${theirScore}`,
    }
  }

  reset(1)

  return {
    key: 'arena',
    title: 'Bounce fight',
    how: 'A / D turn · W / S drive · Space shoots — shells bounce off the walls',
    reset,
    input,
    step,
    snapshot,
    apply,
    draw,
    status,
  }
}
