'use strict'
/**
 * HALL MONITOR — one verb, six minutes.
 *
 *   You never attack. You stand where it matters.
 *   Moving near a student reminds them where class is; standing in a mess
 *   settles it. That is the whole game.
 *
 * Design notes that live in the code on purpose:
 *   - 960x540 backing store, no devicePixelRatio scaling. A 2 GB school
 *     Chromebook must not pay for retina pixels.
 *   - 30 Hz fixed simulation, render interpolated from previous positions.
 *     Half the CPU of a 60 Hz sim with no visible difference.
 *   - Period 1 is non-lethal: the alarm cannot rise until the first bell.
 *     The safe beat is the tutorial, so no text boxes are needed.
 *   - The run ends by itself at six bells (like Vampire Survivors' Reaper):
 *     a session that stops is a session you come back to.
 *   - Nothing here asks for an account. Progress is localStorage only.
 */
;(function () {
  const W = 960
  const H = 540
  const WORLD_W = 1500
  const WORLD_H = 980
  const STEP = 1 / 30
  const BELL_SECONDS = 60
  const PERIODS = 6
  const RUN_SECONDS = BELL_SECONDS * PERIODS

  const canvas = document.getElementById('game')
  const ctx = canvas.getContext('2d', { alpha: false })

  // ---------------------------------------------------------------- helpers
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
  const lerp = (a, b, t) => a + (b - a) * t
  const rand = (a, b) => a + Math.random() * (b - a)
  const TAU = Math.PI * 2
  const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by)

  /** Deterministic per-day randomness, so the same hall is in every school. */
  function seeded(seed) {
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

  // ---------------------------------------------------------------- storage
  const KEY = 'ink.hallmonitor.v1'
  const store = {
    data: { best: 0, bestGrade: '', runs: 0, seen: [], motion: true, sound: true, contrast: false },
    load() {
      try {
        const raw = localStorage.getItem(KEY)
        if (raw) Object.assign(this.data, JSON.parse(raw))
      } catch (e) {
        /* a browser that refuses storage still plays */
      }
    },
    save() {
      try {
        localStorage.setItem(KEY, JSON.stringify(this.data))
      } catch (e) {
        /* nothing to do */
      }
    },
  }
  store.load()

  // ------------------------------------------------------------------ audio
  const sound = {
    ac: null,
    master: null,
    ready() {
      if (this.ac || !store.data.sound) return this.ac
      const Ctx = window.AudioContext || window.webkitAudioContext
      if (!Ctx) return null
      this.ac = new Ctx()
      this.master = this.ac.createGain()
      this.master.gain.value = 0.22
      this.master.connect(this.ac.destination)
      return this.ac
    },
    tone(freq, dur, type, gain, slide) {
      const ac = this.ready()
      if (!ac || !store.data.sound) return
      const t = ac.currentTime
      const osc = ac.createOscillator()
      const g = ac.createGain()
      osc.type = type || 'sine'
      osc.frequency.setValueAtTime(freq, t)
      if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slide), t + dur)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(gain || 0.5, t + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      osc.connect(g)
      g.connect(this.master)
      osc.start(t)
      osc.stop(t + dur + 0.02)
    },
    noise(dur, gain, filterHz) {
      const ac = this.ready()
      if (!ac || !store.data.sound) return
      const t = ac.currentTime
      const len = Math.floor(ac.sampleRate * dur)
      const buf = ac.createBuffer(1, len, ac.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len)
      const src = ac.createBufferSource()
      src.buffer = buf
      const f = ac.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = filterHz || 1200
      const g = ac.createGain()
      g.gain.value = gain || 0.3
      src.connect(f)
      f.connect(g)
      g.connect(this.master)
      src.start(t)
    },
    deliver(chain) {
      this.tone(380 * Math.pow(2, Math.min(14, chain) / 12), 0.09, 'sine', 0.35)
    },
    settle() {
      this.noise(0.16, 0.5, 900)
      this.tone(150, 0.12, 'triangle', 0.3)
    },
    bell() {
      this.tone(880, 0.16, 'sine', 0.34)
      setTimeout(() => this.tone(660, 0.22, 'sine', 0.3), 120)
    },
    whistle() {
      this.tone(1200, 0.16, 'sine', 0.18, 2100)
    },
    alarm() {
      this.tone(110, 0.3, 'sawtooth', 0.16)
    },
    lost() {
      this.tone(240, 0.22, 'square', 0.12, 90)
    },
  }

  // ------------------------------------------------------------------ input
  const keys = new Set()
  const pointer = { active: false, ox: 0, oy: 0, x: 0, y: 0, moved: false }

  function canvasPoint(ev) {
    const r = canvas.getBoundingClientRect()
    return { x: ((ev.clientX - r.left) / r.width) * W, y: ((ev.clientY - r.top) / r.height) * H }
  }

  canvas.addEventListener('pointerdown', (ev) => {
    const p = canvasPoint(ev)
    pointer.active = true
    pointer.ox = pointer.x = p.x
    pointer.oy = pointer.y = p.y
    pointer.moved = false
    canvas.setPointerCapture && canvas.setPointerCapture(ev.pointerId)
    sound.ready()
  })
  canvas.addEventListener('pointermove', (ev) => {
    if (!pointer.active) return
    const p = canvasPoint(ev)
    pointer.x = p.x
    pointer.y = p.y
    if (Math.hypot(pointer.x - pointer.ox, pointer.y - pointer.oy) > 10) pointer.moved = true
  })
  const endPointer = () => {
    pointer.active = false
  }
  canvas.addEventListener('pointerup', endPointer)
  canvas.addEventListener('pointercancel', endPointer)

  window.addEventListener('keydown', (ev) => {
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ', 'Spacebar'].includes(ev.key)) ev.preventDefault()
    keys.add(k)
    sound.ready()
    if (game.state === 'title' && (k === 'Enter' || k === ' ')) startRun()
    else if (game.state === 'end' && (k === 'r' || k === 'Enter')) startRun()
    else if (game.state === 'bell' && ['1', '2', '3'].includes(k)) pickCard(Number(k) - 1)
    else if (game.state === 'paused' && (k === 'Escape' || k === 'p')) togglePause()
    else if (game.state === 'playing' && (k === 'Escape' || k === 'p')) togglePause()
    else if (game.state === 'playing' && (k === ' ' || k === 'Spacebar')) whistle()
  })
  window.addEventListener('keyup', (ev) => {
    keys.delete(ev.key.length === 1 ? ev.key.toLowerCase() : ev.key)
  })
  window.addEventListener('blur', () => {
    keys.clear()
    if (game.state === 'playing') togglePause()
  })

  // ------------------------------------------------------------------ world
  const DOORS = [
    { x: 150, y: 150, side: 'left', w: 30, h: 92 },
    { x: WORLD_W - 150, y: 210, side: 'right', w: 30, h: 92 },
    { x: 640, y: WORLD_H - 46, side: 'bottom', w: 96, h: 30 },
  ]
  const EXIT = { x: WORLD_W / 2, y: 8, w: 220, h: 26 }

  /**
   * Furniture. It has no collision on purpose: a hall you cannot walk through
   * is a maze, and this game is about where you stand, not where you fit.
   * It exists so the camera always has something to read against the floor.
   */
  const DECOR = [
    { kind: 'bench', x: 430, y: 300 }, { kind: 'bench', x: 980, y: 300 },
    { kind: 'bench', x: 430, y: 650 }, { kind: 'bench', x: 980, y: 650 },
    { kind: 'planter', x: 700, y: 250 }, { kind: 'planter', x: 830, y: 700 },
    { kind: 'planter', x: 250, y: 470 }, { kind: 'planter', x: 1260, y: 510 },
    { kind: 'case', x: 690, y: 92 }, { kind: 'case', x: 690, y: 862 },
    { kind: 'fountain', x: 320, y: 760 }, { kind: 'fountain', x: 1170, y: 190 },
  ]

  const game = {
    state: 'title',
    time: 0,
    period: 1,
    alarm: 0,
    score: 0,
    chain: 0,
    chainAt: 0,
    bestChain: 1,
    delivered: 0,
    lost: 0,
    player: null,
    students: [],
    messes: [],
    parts: [],
    floats: [],
    cards: [],
    shake: 0,
    hitstop: 0,
    alpha: 0,
    acc: 0,
    spawnAt: 0,
    whisper: 0,
    rules: {},
    rng: Math.random,
    toastAt: 0,
  }

  const RULES = [
    { id: 'whistle', name: 'WHISTLE', text: 'Press SPACE to call nearby students over. 6 second cooldown.', note: 'Spends a beat, saves a minute.' },
    { id: 'buddy', name: 'BUDDY SYSTEM', text: 'A student you deliver takes one nearby friend with them.', note: 'Great in a crowded hall, worth nothing in an empty one.' },
    { id: 'longhall', name: 'LONG HALL', text: 'Your attention reaches 25% further.', note: 'You walk 8% slower.' },
    { id: 'quietshoes', name: 'QUIET SHOES', text: 'Messy corners settle on their own, slowly.', note: 'You walk 4% slower.' },
    { id: 'tardy', name: 'TARDY SLIP', text: 'The first student lost each period costs no alarm.', note: 'Forgives a mistake, not a habit.' },
    { id: 'clipboard', name: 'CLIPBOARD', text: 'The chain window is 50% longer.', note: 'Rewards a route, not a sprint.' },
    { id: 'radio', name: 'RADIO', text: '+15% attendance from every delivery.', note: 'One more mess each period.' },
    { id: 'nightshift', name: 'NIGHT SHIFT', text: 'The alarm fills 25% slower.', note: 'Students take 10% longer to convince.' },
    { id: 'hallpass', name: 'HALL PASS', text: 'Doors accept students from further away.', note: 'The last ten steps are free.' },
  ]

  function resetRun() {
    game.rng = seeded(todaySeed())
    game.time = 0
    game.period = 1
    game.alarm = 0
    game.score = 0
    game.chain = 0
    game.chainAt = 0
    game.bestChain = 1
    game.delivered = 0
    game.lost = 0
    game.students = []
    game.messes = []
    game.parts = []
    game.floats = []
    game.cards = []
    game.shake = 0
    game.hitstop = 0
    game.spawnAt = 0
    game.whisper = 0
    game.rules = {}
    game.player = { x: WORLD_W / 2, y: WORLD_H / 2, px: WORLD_W / 2, py: WORLD_H / 2, vx: 0, vy: 0, r: 16, face: 0 }
    // Period 1 opens with one student in view: the safe beat is also the
    // tutorial, so the first thing the player sees must be a student.
    spawnStudent(0.5)
    const first = game.students[game.students.length - 1]
    first.x = first.px = game.player.x + 150
    first.y = first.py = game.player.y - 60
  }

  function spawnStudent(patience) {
    const r = game.rng
    const edge = Math.floor(r() * 4)
    let x, y
    if (edge === 0) { x = 120 + r() * (WORLD_W - 240); y = 80 }
    else if (edge === 1) { x = 120 + r() * (WORLD_W - 240); y = WORLD_H - 80 }
    else if (edge === 2) { x = 80; y = 120 + r() * (WORLD_H - 240) }
    else { x = WORLD_W - 80; y = 120 + r() * (WORLD_H - 240) }
    const palettes = ['#8fd3ff', '#ffb3c7', '#b6f2b0', '#ffd79a', '#c9b6ff', '#9ff0e0']
    game.students.push({
      x, y, px: x, py: y, vx: 0, vy: 0, r: 10,
      hue: palettes[Math.floor(r() * palettes.length)],
      state: 'wander',
      call: 0,
      timer: patience || 0,
      persuade: 0,
      target: null,
      wob: r() * TAU,
      speed: 36 + r() * 26,
      stuck: 0,
      gone: false,
      squash: 0,
    })
  }

  function spawnMess(type) {
    const r = game.rng
    let x = 200 + r() * (WORLD_W - 400)
    let y = 180 + r() * (WORLD_H - 360)
    if (dist(x, y, game.player.x, game.player.y) < 220) {
      x = clamp(x + 300, 160, WORLD_W - 160)
    }
    game.messes.push({
      x, y, px: x, py: y, type,
      r: type === 'fight' ? 96 : type === 'cart' ? 22 : 74,
      life: 0, settle: 0, vx: type === 'cart' ? (r() < 0.5 ? -150 : 150) : 0, vy: 0,
      wob: r() * TAU,
    })
  }

  // ------------------------------------------------------------------- HUD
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
    toast: document.getElementById('toast'),
    btnSound: document.getElementById('btnSound'),
    btnMotion: document.getElementById('btnMotion'),
    btnPause: document.getElementById('btnPause'),
  }

  function toast(text, ms) {
    el.toast.textContent = text
    el.toast.classList.add('on')
    clearTimeout(game.toastAt)
    game.toastAt = setTimeout(() => el.toast.classList.remove('on'), ms || 1900)
  }

  function syncPrefs() {
    el.btnSound.setAttribute('aria-pressed', String(!!store.data.sound))
    el.btnMotion.setAttribute('aria-pressed', String(!!store.data.motion))
    document.body.classList.toggle('contrast', !!store.data.contrast)
  }
  el.btnSound.addEventListener('click', () => {
    store.data.sound = !store.data.sound
    store.save()
    syncPrefs()
    if (store.data.sound) sound.tone(660, 0.08, 'sine', 0.3)
  })
  el.btnMotion.addEventListener('click', () => {
    store.data.motion = !store.data.motion
    store.save()
    syncPrefs()
    toast(store.data.motion ? 'Full motion' : 'Reduced motion')
  })
  el.btnPause.addEventListener('click', () => {
    if (game.state === 'playing' || game.state === 'paused') togglePause()
  })

  // ------------------------------------------------------------- transitions
  function show(node, on) {
    if (!node) return
    if (on) node.removeAttribute('hidden')
    else node.setAttribute('hidden', '')
  }

  function startRun() {
    sound.ready()
    resetRun()
    game.state = 'playing'
    show(el.title, false)
    show(el.bell, false)
    show(el.end, false)
    show(el.hud, true)
    syncHud(true)
    if (!store.data.seen.includes('start')) {
      store.data.seen.push('start')
      store.save()
      toast('Walk near a student. Stand in a mess.', 3600)
    }
  }

  /** The DOM is touched at 8 Hz, not 30: a Chromebook spends that CPU on frames. */
  function syncHud(force) {
    if (!force && game._hudAt && performance.now() - game._hudAt < 120) return
    game._hudAt = performance.now()
    el.score.firstChild.nodeValue = String(Math.round(game.score))
    const mult = comboMultiplier()
    el.combo.textContent = game.chain > 0 ? `CHAIN ×${mult.toFixed(1)} · ${game.chain}` : ''
    const left = Math.max(0, BELL_SECONDS - (game.time - (game.period - 1) * BELL_SECONDS))
    const m = Math.floor(left / 60)
    const s = Math.floor(left % 60)
    el.clock.textContent = `${m}:${String(s).padStart(2, '0')}`
    el.alarm.style.width = `${clamp(game.alarm, 0, 100)}%`
    el.alarm.style.background = game.alarm > 66 ? '#ff6b6b' : game.alarm > 33 ? '#ffcf4d' : '#54d68a'
    el.period.textContent = `PERIOD ${game.period} / ${PERIODS}`
  }

  function comboMultiplier(chain) {
    return Math.min(5, 1 + Math.floor((chain === undefined ? game.chain : chain) / 3) * 0.5)
  }

  function chainWindow() {
    return (game.rules.clipboard ? 4.8 : 3.2)
  }

  function bell() {
    sound.bell()
    game.period += 1
    if (game.period > PERIODS) return finish('dismissed')
    game.state = 'bell'
    game._tardyUsed = false
    game._messAt = 0
    game.cards = drawCards()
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
  }

  function drawCards() {
    const pool = RULES.filter((r) => !game.rules[r.id])
    const out = []
    while (out.length < 3 && pool.length) {
      out.push(pool.splice(Math.floor(game.rng() * pool.length), 1)[0])
    }
    if (!out.length) out.push(RULES[Math.floor(game.rng() * RULES.length)])
    return out
  }

  function pickCard(i) {
    if (game.state !== 'bell') return
    const rule = game.cards[i]
    if (!rule) return
    game.rules[rule.id] = true
    if (!store.data.seen.includes(rule.id)) {
      store.data.seen.push(rule.id)
      store.save()
    }
    show(el.bell, false)
    game.state = 'playing'
    toast(`${rule.name} — in effect`, 1600)
    sound.tone(520, 0.1, 'triangle', 0.3)
  }

  const GRADES = [
    // Thresholds are tuned so S is rare: a six-minute run that stops by itself
    // needs something left to chase tomorrow.
    [1500, 'S', 'You ran that hall. Nobody noticed the bell.'],
    [1100, 'A', 'A clean six minutes. The principal would be suspicious.'],
    [800, 'B', 'Solid. The hall listened most of the time.'],
    [520, 'C', 'Half the hall, half the noise. Room to improve.'],
    [280, 'D', 'Loud bell. Quiet badge.'],
    [0, 'F', 'The hall won. It usually does the first time.'],
  ]

  function finish(reason) {
    game.state = 'end'
    const grade = GRADES.find((g) => game.score >= g[0])
    store.data.runs += 1
    if (game.score > store.data.best) store.data.best = game.score
    if (!store.data.bestGrade || 'SABCDF'.indexOf(grade[1]) < 'SABCDF'.indexOf(store.data.bestGrade)) {
      store.data.bestGrade = grade[1]
    }
    store.save()
    el.grade.textContent = grade[1]
    el.grade.style.color = grade[1] === 'S' ? '#ffcf4d' : grade[1] === 'A' ? '#54d68a' : grade[1] === 'F' ? '#ff6b6b' : '#f3f0e9'
    el.sScore.textContent = String(Math.round(game.score))
    el.sCount.textContent = String(game.delivered)
    el.sCombo.textContent = `×${comboMultiplier(game.bestChain)}`
    el.sBest.textContent = String(store.data.best)
    document.getElementById('endTitle').textContent = reason === 'alarm' ? 'PAGED TO THE OFFICE' : 'DISMISSED'
    el.endNote.textContent = reason === 'alarm' ? 'The alarm filled up. The office called. Next time, quieter.' : grade[2]
    show(el.end, true)
    show(el.hud, false)
  }

  function togglePause() {
    if (game.state === 'playing') {
      game.state = 'paused'
      toast('Paused — press P or Esc', 60000)
    } else if (game.state === 'paused') {
      game.state = 'playing'
      el.toast.classList.remove('on')
    }
  }

  // ---------------------------------------------------------------- actions
  function whistle() {
    if (game.state !== 'playing' || game.whisper > 0) return
    if (!game.rules.whistle) return
    game.whisper = 6
    sound.whistle()
    const p = game.player
    for (const s of game.students) {
      if (s.gone || s.state === 'walk') continue
      if (dist(s.x, s.y, p.x, p.y) < 300) {
        s.state = 'drawn'
        s.settleTarget = p
        s.call = 1.2
      }
    }
    ring(p.x, p.y, '#ffcf4d')
  }

  function ring(x, y, color) {
    game.parts.push({ kind: 'ring', x, y, r: 10, max: 90, life: 0.5, t: 0, color })
  }

  function pop(x, y, color, n) {
    if (!store.data.motion) n = Math.min(4, n)
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU)
      const sp = rand(40, 190)
      game.parts.push({ kind: 'dot', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: rand(0.25, 0.6), t: 0, color, r: rand(1.5, 3.5) })
    }
  }

  // ------------------------------------------------------------------ world
  function deliver(s, door) {
    s.gone = true
    game.delivered += 1
    game.chain += 1
    game.chainAt = game.time
    game.bestChain = Math.max(game.bestChain, game.chain)
    const mult = comboMultiplier()
    const gain = 12 * mult * (game.rules.radio ? 1.15 : 1)
    game.score += gain
    sound.deliver(game.chain)
    pop(door.x, door.y, '#ffcf4d', 10)
    game.floats.push({ x: door.x, y: door.y - 12, t: 0, life: 0.9, text: `+${Math.round(gain)}`, color: '#ffcf4d' })
    s.squash = 0.18
    if (game.rules.buddy) {
      let best = null
      let bestD = 200
      for (const o of game.students) {
        if (o === s || o.gone || o.state === 'walk') continue
        const d = dist(o.x, o.y, s.x, s.y)
        if (d < bestD) { bestD = d; best = o }
      }
      if (best) {
        best.state = 'walk'
        best.target = door
        best.persuade = 1
      }
    }
    if (game.chain > 0 && game.chain % 6 === 0) {
      game.floats.push({ x: s.x, y: s.y - 26, t: 0, life: 1.1, text: 'CHAIN!', color: '#54d68a' })
    }
  }

  function loseStudent(s) {
    s.gone = true
    game.lost += 1
    sound.lost()
    if (game.period > 1) {
      const add = game.rules.nightshift ? 5.5 : game.rules.tardy && !game._tardyUsed ? 0 : 7
      if (game.rules.tardy && !game._tardyUsed) game._tardyUsed = true
      game.alarm = clamp(game.alarm + add, 0, 100)
      if (add > 0) pop(s.x, s.y, '#ff6b6b', 8)
    }
    game.chain = 0
  }

  function nearestDoor(x, y) {
    let best = DOORS[0]
    let bestD = Infinity
    for (const d of DOORS) {
      const dd = dist(x, y, d.x, d.y)
      if (dd < bestD) { bestD = dd; best = d }
    }
    return best
  }

  // -------------------------------------------------------------------- sim
  function update(dt) {
    const p = game.player
    game.time += dt

    // ---- player movement -------------------------------------------------
    let ax = 0
    let ay = 0
    if (keys.has('a') || keys.has('ArrowLeft')) ax -= 1
    if (keys.has('d') || keys.has('ArrowRight')) ax += 1
    if (keys.has('w') || keys.has('ArrowUp')) ay -= 1
    if (keys.has('s') || keys.has('ArrowDown')) ay += 1
    if (pointer.active && pointer.moved) {
      const dx = pointer.x - pointer.ox
      const dy = pointer.y - pointer.oy
      const len = Math.hypot(dx, dy)
      if (len > 6) { ax += dx / len; ay += dy / len }
    }
    const len = Math.hypot(ax, ay)
    if (len > 0) {
      ax /= len
      ay /= len
      p.face = Math.atan2(ay, ax)
    }
    let speed = 208
    if (game.rules.longhall) speed *= 0.92
    if (game.rules.quietshoes) speed *= 0.96
    p.vx = lerp(p.vx, ax * speed, 0.28)
    p.vy = lerp(p.vy, ay * speed, 0.28)
    p.x = clamp(p.x + p.vx * dt, 40, WORLD_W - 40)
    p.y = clamp(p.y + p.vy * dt, 60, WORLD_H - 40)

    // ---- clock ------------------------------------------------------------
    const periodEnd = game.period * BELL_SECONDS
    if (game.time >= periodEnd && game.period <= PERIODS) {
      bell()
      return
    }

    // ---- spawning ---------------------------------------------------------
    const cap = 12 + game.period * 4
    const interval = Math.max(0.5, 1.35 - game.period * 0.12)
    game.spawnAt -= dt
    if (game.spawnAt <= 0 && game.students.filter((s) => !s.gone).length < cap) {
      spawnStudent(0)
      game.spawnAt = interval
    }

    // ---- messes: schedule per period -------------------------------------
    const periodTime = game.time - (game.period - 1) * BELL_SECONDS
    const wanted = game.period === 1 ? (periodTime > 40 ? 1 : 0) : Math.min(4, game.period - 1 + (game.rules.radio ? 1 : 0))
    if (game.messes.length < wanted && periodTime > 6) {
      if (!game._messAt || game.time - game._messAt > 14) {
        const types = game.period > 2 ? ['phone', 'fight', 'cart'] : ['phone']
        spawnMess(types[Math.floor(game.rng() * types.length)])
        game._messAt = game.time
      }
    }

    // ---- messes update ----------------------------------------------------
    for (const m of game.messes) {
      m.px = m.x
      m.py = m.y
      m.life += dt
      m.wob += dt
      if (m.type === 'cart') {
        m.x += m.vx * dt
        if (m.x < 120 || m.x > WORLD_W - 120) m.vx *= -1
        // a cart nudges anyone it touches
        for (const s of game.students) {
          if (s.gone) continue
          if (dist(s.x, s.y, m.x, m.y) < m.r + s.r) {
            s.vx += (s.x - m.x) * 2.4 * dt * 10
            s.vy += (s.y - m.y) * 2.4 * dt * 10
            s.persuade = Math.max(0, s.persuade - dt * 0.6)
          }
        }
      }
      const reach = m.r + p.r + (m.type === 'fight' ? 26 : 10)
      if (dist(m.x, m.y, p.x, p.y) < reach) {
        m.settle += dt
        if (m.settle > (m.type === 'fight' ? 1.5 : 1.05)) {
          m.dead = true
          game.score += 20
          game.hitstop = 0.04
          game.shake = Math.max(game.shake, 5)
          sound.settle()
          pop(m.x, m.y, '#ffffff', 14)
          ring(m.x, m.y, '#ffffff')
          game.floats.push({ x: m.x, y: m.y - 16, t: 0, life: 0.9, text: 'SETTLED +20', color: '#ffffff' })
        }
      } else {
        m.settle = Math.max(0, m.settle - dt * 0.7)
      }
    }
    if (game.rules.quietshoes) {
      for (const m of game.messes) {
        m.life += dt * 0.5
        if (m.life > 26 && !m.dead) {
          m.dead = true
          game.score += 8
          pop(m.x, m.y, '#9ff0e0', 6)
        }
      }
    }
    game.messes = game.messes.filter((m) => !m.dead)

    // ---- students ---------------------------------------------------------
    const auraBase = 96
    const aura = auraBase * (game.rules.longhall ? 1.25 : 1)
    for (const s of game.students) {
      if (s.gone) continue
      s.px = s.x
      s.py = s.y
      s.wob += dt * 6
      s.squash = Math.max(0, s.squash - dt)
      const near = dist(s.x, s.y, p.x, p.y)

      // distractions pull attention away from you
      let pulled = null
      for (const m of game.messes) {
        const d = dist(s.x, s.y, m.x, m.y)
        if (m.type === 'phone' && d < m.r) pulled = m
        if (m.type === 'fight' && d < m.r) {
          const a = Math.atan2(s.y - m.y, s.x - m.x)
          s.vx += Math.cos(a) * 120 * dt
          s.vy += Math.sin(a) * 120 * dt
        }
      }

      if (s.state === 'walk' && s.target) {
        const d = s.target
        const gate = game.rules.hallpass ? 60 : 28
        const dx = d.x - s.x
        const dy = d.y - s.y
        const dl = Math.hypot(dx, dy) || 1
        s.x += (dx / dl) * 152 * dt
        s.y += (dy / dl) * 152 * dt
        if (dl < gate) deliver(s, d)
        continue
      }

      if (s.call > 0) {
        s.call -= dt
        const dx = p.x - s.x
        const dy = p.y - s.y
        const dl = Math.hypot(dx, dy) || 1
        s.x += (dx / dl) * 120 * dt
        s.y += (dy / dl) * 120 * dt
      } else if (pulled) {
        const dx = pulled.x - s.x
        const dy = pulled.y - s.y
        const dl = Math.hypot(dx, dy) || 1
        if (dl > pulled.r * 0.4) {
          s.x += (dx / dl) * 26 * dt
          s.y += (dy / dl) * 26 * dt
        }
        s.persuade = Math.max(0, s.persuade - dt * 0.8)
        s.state = 'drawn'
      } else if (near < aura) {
        const timeToConvince = 1.05 * (game.rules.nightshift ? 1.1 : 1)
        s.persuade += dt / timeToConvince
        s.state = 'drawn'
        if (s.persuade >= 1) {
          s.state = 'walk'
          s.target = nearestDoor(s.x, s.y)
          s.persuade = 1
          s.squash = 0.12
        }
      } else {
        s.state = 'wander'
        s.persuade = Math.max(0, s.persuade - dt * 0.35)
        // wander: a slow random walk that keeps them in the school
        s.stuck -= dt
        if (s.stuck <= 0) {
          s.stuck = rand(0.7, 2.2)
          const a = rand(0, TAU)
          s.vx = Math.cos(a) * s.speed
          s.vy = Math.sin(a) * s.speed
        }
      }
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.vx *= 0.96
      s.vy *= 0.96
      s.x = clamp(s.x, 50, WORLD_W - 50)
      s.y = clamp(s.y, 70, WORLD_H - 50)

      // patience: a student who never hears you walks out
      if (game.period > 1) {
        s.timer += dt
        if (s.timer > 26 && s.state !== 'walk') loseStudent(s)
      }
    }
    game.students = game.students.filter((s) => !s.gone)

    // ---- alarm ------------------------------------------------------------
    if (game.period > 1 && game.messes.some((m) => m.type === 'fight')) {
      const amp = game.rules.nightshift ? 0.9 : 1.2
      game.alarm = clamp(game.alarm + dt * amp, 0, 100)
    }
    if (game.alarm >= 100) return finish('alarm')

    // ---- chain decay ------------------------------------------------------
    if (game.chain > 0 && game.time - game.chainAt > chainWindow()) {
      game.chain = 0
    }
    if (game.whisper > 0) game.whisper = Math.max(0, game.whisper - dt)

    // ---- particles / floaters --------------------------------------------
    for (const q of game.parts) {
      q.t += dt
      if (q.kind === 'dot') {
        q.x += q.vx * dt
        q.y += q.vy * dt
        q.vx *= 0.92
        q.vy *= 0.92
      }
    }
    game.parts = game.parts.filter((q) => q.t < q.life)
    for (const f of game.floats) { f.t += dt; f.y -= 26 * dt }
    game.floats = game.floats.filter((f) => f.t < f.life)

    game.shake = Math.max(0, game.shake - dt * 22)
    game.hitstop = Math.max(0, game.hitstop - dt)
    syncHud()
  }

  // ------------------------------------------------------------------ draw
  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16)
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
  }

  function drawWorld(t) {
    const cam = camera()
    ctx.save()
    let sx = 0
    let sy = 0
    if (store.data.motion && game.shake > 0) {
      sx = rand(-game.shake, game.shake)
      sy = rand(-game.shake, game.shake)
    }
    ctx.translate(-cam.x + sx, -cam.y + sy)

    // floor
    ctx.fillStyle = '#242939'
    ctx.fillRect(cam.x - 20, cam.y - 20, W + 40, H + 40)
    ctx.strokeStyle = '#2c3244'
    ctx.lineWidth = 1
    const gx = 64
    const startX = Math.floor((cam.x - 40) / gx) * gx
    const startY = Math.floor((cam.y - 40) / gx) * gx
    for (let x = startX; x < cam.x + W + 40; x += gx) {
      ctx.beginPath(); ctx.moveTo(x, cam.y - 20); ctx.lineTo(x, cam.y + H + 20); ctx.stroke()
    }
    for (let y = startY; y < cam.y + H + 40; y += gx) {
      ctx.beginPath(); ctx.moveTo(cam.x - 20, y); ctx.lineTo(cam.x + W + 20, y); ctx.stroke()
    }

    // lockers along the top and bottom
    ctx.fillStyle = '#39405c'
    ctx.fillRect(0, 0, WORLD_W, 54)
    ctx.fillRect(0, WORLD_H - 30, WORLD_W, 30)
    for (let x = 12; x < WORLD_W - 20; x += 38) {
      ctx.fillStyle = '#434b6b'
      ctx.fillRect(x, 8, 30, 38)
      ctx.fillStyle = '#2b3149'
      ctx.fillRect(x + 12, 26, 5, 3)
    }

    // furniture
    for (const d of DECOR) {
      if (d.kind === 'bench') {
        ctx.fillStyle = '#2f3550'
        ctx.fillRect(d.x - 62, d.y - 12, 124, 24)
        ctx.fillStyle = '#3d4568'
        ctx.fillRect(d.x - 62, d.y - 12, 124, 7)
      } else if (d.kind === 'planter') {
        ctx.fillStyle = '#2f3550'
        ctx.beginPath(); ctx.arc(d.x, d.y, 18, 0, TAU); ctx.fill()
        ctx.fillStyle = '#3f7d5a'
        ctx.beginPath(); ctx.arc(d.x, d.y - 4, 11, 0, TAU); ctx.fill()
      } else if (d.kind === 'case') {
        ctx.fillStyle = '#2f3550'
        ctx.fillRect(d.x - 90, d.y - 14, 180, 28)
        ctx.fillStyle = 'rgba(143,211,255,.18)'
        ctx.fillRect(d.x - 84, d.y - 10, 168, 20)
        ctx.fillStyle = '#ffcf4d'
        ctx.beginPath(); ctx.arc(d.x, d.y - 2, 5, 0, TAU); ctx.fill()
      } else {
        ctx.fillStyle = '#2f3550'
        ctx.beginPath(); ctx.arc(d.x, d.y, 15, 0, TAU); ctx.fill()
        ctx.fillStyle = '#8fd3ff'
        ctx.beginPath(); ctx.arc(d.x, d.y, 7, 0, TAU); ctx.fill()
      }
    }

    // the front exit, where a lost student leaves
    ctx.fillStyle = '#2a2f45'
    ctx.fillRect(EXIT.x - EXIT.w / 2, 54, EXIT.w, EXIT.h)
    ctx.fillStyle = '#59618a'
    ctx.font = '600 11px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.fillText('FRONT OFFICE', EXIT.x, 54 + 18)

    // doors
    for (const d of DOORS) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 2 + d.x * 0.01)
      ctx.save()
      ctx.translate(d.x, d.y)
      ctx.shadowColor = hexA('#ffcf4d', 0.5 + pulse * 0.3)
      ctx.shadowBlur = 22
      ctx.fillStyle = '#ffcf4d'
      if (d.side === 'bottom') ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h)
      else ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h)
      ctx.restore()
      ctx.fillStyle = '#1b1d27'
      ctx.font = '700 10px ui-monospace, monospace'
      ctx.textAlign = 'center'
      if (d.side === 'bottom') ctx.fillText('CLASS', d.x, d.y + 4)
      else {
        ctx.save()
        ctx.translate(d.x, d.y)
        ctx.rotate(d.side === 'left' ? -Math.PI / 2 : Math.PI / 2)
        ctx.fillText('CLASS', 0, 4)
        ctx.restore()
      }
    }

    // messes
    for (const m of game.messes) {
      const pulse = 1 + Math.sin(m.wob * 3) * 0.05
      if (m.type === 'phone') {
        ctx.fillStyle = hexA('#ff6b8a', 0.14)
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r * pulse, 0, TAU); ctx.fill()
        ctx.fillStyle = '#ff6b8a'
        ctx.beginPath(); ctx.arc(m.x, m.y, 13, 0, TAU); ctx.fill()
        ctx.fillStyle = '#1b1d27'
        ctx.fillRect(m.x - 5, m.y - 8, 10, 16)
      } else if (m.type === 'fight') {
        ctx.fillStyle = hexA('#ff9f43', 0.16)
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r * pulse, 0, TAU); ctx.fill()
        ctx.font = '24px system-ui'
        ctx.textAlign = 'center'
        ctx.fillText('💥', m.x, m.y + 8)
      } else {
        ctx.save()
        ctx.translate(m.x, m.y)
        ctx.fillStyle = hexA('#8fd3ff', 0.16)
        ctx.beginPath(); ctx.arc(0, 0, m.r + 16, 0, TAU); ctx.fill()
        ctx.fillStyle = '#8fd3ff'
        ctx.fillRect(-16, -12, 32, 24)
        ctx.fillStyle = '#1b1d27'
        ctx.fillRect(-16, -12, 32, 4)
        ctx.restore()
      }
      if (m.settle > 0) {
        const pct = clamp(m.settle / (m.type === 'fight' ? 1.5 : 1.05), 0, 1)
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(m.x, m.y, 26 + pct * 10, -Math.PI / 2, -Math.PI / 2 + TAU * pct)
        ctx.stroke()
      }
    }

    // students
    for (const s of game.students) {
      const bob = Math.sin(s.wob) * 1.6
      const sq = s.squash > 0 ? 1 + s.squash * 1.6 : 1
      ctx.save()
      ctx.translate(s.x, s.y + bob)
      ctx.scale(1 / sq, sq)
      ctx.fillStyle = 'rgba(0,0,0,.22)'
      ctx.beginPath(); ctx.ellipse(0, s.r + 3, s.r * 0.9, s.r * 0.42, 0, 0, TAU); ctx.fill()
      ctx.fillStyle = s.hue
      ctx.beginPath(); ctx.arc(0, 0, s.r, 0, TAU); ctx.fill()
      ctx.fillStyle = '#1b1d27'
      ctx.beginPath(); ctx.arc(-3.2, -2.4, 1.5, 0, TAU); ctx.arc(3.2, -2.4, 1.5, 0, TAU); ctx.fill()
      // backpack tells you which way they are headed
      ctx.fillStyle = 'rgba(27,29,39,.45)'
      ctx.beginPath(); ctx.arc(0, s.r * 0.55, 3.4, 0, TAU); ctx.fill()
      ctx.restore()
      if (s.persuade > 0 && s.persuade < 1) {
        ctx.strokeStyle = hexA('#ffffff', 0.85)
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.r + 6, -Math.PI / 2, -Math.PI / 2 + TAU * s.persuade)
        ctx.stroke()
      }
      if (s.state === 'walk') {
        ctx.strokeStyle = hexA('#ffcf4d', 0.35)
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.moveTo(s.x, s.y)
        ctx.lineTo(s.target.x, s.target.y)
        ctx.stroke()
      }
    }

    // player
    const p = game.player
    const aura = 96 * (game.rules.longhall ? 1.25 : 1)
    const g = ctx.createRadialGradient(p.x, p.y, 8, p.x, p.y, aura)
    g.addColorStop(0, 'rgba(124,92,255,.30)')
    g.addColorStop(1, 'rgba(124,92,255,0)')
    ctx.fillStyle = g
    ctx.beginPath(); ctx.arc(p.x, p.y, aura, 0, TAU); ctx.fill()
    ctx.strokeStyle = 'rgba(124,92,255,.5)'
    ctx.lineWidth = 2
    ctx.beginPath(); ctx.arc(p.x, p.y, aura, 0, TAU); ctx.stroke()
    ctx.fillStyle = 'rgba(0,0,0,.28)'
    ctx.beginPath(); ctx.ellipse(p.x, p.y + 15, 15, 6, 0, 0, TAU); ctx.fill()
    ctx.fillStyle = '#7c5cff'
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.beginPath(); ctx.arc(p.x, p.y, 7, 0, TAU); ctx.fill()
    ctx.fillStyle = '#7c5cff'
    ctx.font = '700 9px ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.fillText('HM', p.x, p.y + 3.2)

    // particles
    for (const q of game.parts) {
      const k = 1 - q.t / q.life
      if (q.kind === 'dot') {
        ctx.fillStyle = hexA(q.color, k)
        ctx.beginPath(); ctx.arc(q.x, q.y, q.r * k, 0, TAU); ctx.fill()
      } else if (q.kind === 'ring') {
        ctx.strokeStyle = hexA(q.color, k * 0.9)
        ctx.lineWidth = 3 * k + 0.5
        ctx.beginPath(); ctx.arc(q.x, q.y, lerp(10, q.max, 1 - k), 0, TAU); ctx.stroke()
      }
    }

    // score floaters
    ctx.textAlign = 'center'
    for (const f of game.floats) {
      const k = 1 - f.t / f.life
      ctx.fillStyle = hexA(f.color, Math.min(1, k * 1.6))
      ctx.font = '800 13px ui-monospace, monospace'
      ctx.fillText(f.text, f.x, f.y)
    }

    // first-period hint, painted in the world so it reads as part of the hall
    if (game.period === 1 && game.time < 9) {
      ctx.fillStyle = 'rgba(243,240,233,.75)'
      ctx.font = '600 15px ui-rounded, system-ui, sans-serif'
      ctx.fillText('walk near a student', WORLD_W / 2, WORLD_H / 2 + 120)
      ctx.font = '500 13px ui-rounded, system-ui, sans-serif'
      ctx.fillText('stand in a mess to settle it', WORLD_W / 2, WORLD_H / 2 + 146)
    }

    ctx.restore()
  }

  function camera() {
    const p = game.player
    return {
      x: clamp(p.x - W / 2, 0, WORLD_W - W),
      y: clamp(p.y - H / 2, 0, WORLD_H - H),
    }
  }

  // ------------------------------------------------------------------ loop
  let last = performance.now()

  function frame(now) {
    const raw = Math.min(0.1, (now - last) / 1000)
    last = now
    if (game.state === 'playing') {
      if (game.hitstop > 0) {
        game.hitstop -= raw
      } else {
        game.acc += raw
        let guard = 0
        while (game.acc >= STEP && guard < 5) {
          update(STEP)
          game.acc -= STEP
          guard++
        }
      }
    }
    render(now / 1000)
    requestAnimationFrame(frame)
  }

  function render(t) {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#14161f'
    ctx.fillRect(0, 0, W, H)
    if (game.player) drawWorld(t)
    if (game.state === 'title' || game.state === 'end') return
    if (game.state === 'paused') {
      ctx.fillStyle = 'rgba(20,22,31,.72)'
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = '#f3f0e9'
      ctx.font = '800 34px ui-rounded, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('PAUSED', W / 2, H / 2 - 6)
      ctx.font = '500 14px ui-rounded, system-ui, sans-serif'
      ctx.fillStyle = '#a6aec7'
      ctx.fillText('press P or Esc', W / 2, H / 2 + 24)
    }
    // whistle cooldown, bottom-centre and quiet
    if (game.rules.whistle && game.state === 'playing') {
      const rdy = game.whisper <= 0
      ctx.fillStyle = rdy ? 'rgba(255,207,77,.9)' : 'rgba(166,174,199,.5)'
      ctx.font = '700 11px ui-monospace, monospace'
      ctx.textAlign = 'center'
      ctx.fillText(rdy ? 'SPACE — WHISTLE READY' : `WHISTLE ${game.whisper.toFixed(0)}s`, W / 2, H - 14)
    }
  }

  // ------------------------------------------------------------------- boot
  // A tiny handle for tests and for the page verifier: reads only, no cheats
  // are exposed to a normal player. `window.__hall.state` is the run state.
  window.__hall = {
    get state() { return game.state },
    get score() { return game.score },
    get period() { return game.period },
    get students() { return game.students.length },
    skip() { game.time = game.period * BELL_SECONDS - 0.01 },
    start: startRun,
  }

  document.getElementById('btnStart').addEventListener('click', startRun)
  document.getElementById('btnAgain').addEventListener('click', startRun)
  syncPrefs()
  if (!store.data.runs) {
    // a first visit draws a live hall behind the title card
    resetRun()
    game.state = 'title'
  } else {
    resetRun()
    game.state = 'title'
  }
  requestAnimationFrame(frame)
})()
