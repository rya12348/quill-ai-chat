
// krillion-worlds client: the pack world, the mascot state machine, the gold
// car swap, the tier ladder, ambient lettering, crowd + confetti, HUD counters.

const stage = document.getElementById('stage');
const ctx = stage.getContext('2d');
let W = 0, H = 0, DPR = 1;

function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  stage.width = Math.floor(W * DPR);
  stage.height = Math.floor(H * DPR);
  stage.style.width = W + 'px';
  stage.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize);
resize();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

function hexToRgb(h) {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return 'rgb(' + Math.round(lerp(A[0], B[0], t)) + ',' + Math.round(lerp(A[1], B[1], t)) + ',' + Math.round(lerp(A[2], B[2], t)) + ')';
}

/* ---------------------------------------------------- mascot sprite sheet -- */

// Four layers, like the shipped set: sprite, twin (ghost), aura, sheen.
function buildMascotSheet() {
  const FRAME = 48, COLS = 4, ROWS = 4;
  const sheet = document.createElement('canvas');
  sheet.width = FRAME * COLS;
  sheet.height = FRAME * ROWS;
  const g = sheet.getContext('2d');

  const STATES = ['idle', 'walk', 'talk', 'celebrate'];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      const x = col * FRAME, y = row * FRAME, cx = x + FRAME / 2, cy = y + FRAME / 2;
      const bob = row === 1 ? Math.sin((col / COLS) * Math.PI * 2) * 2 : 0;

      // aura
      const aura = g.createRadialGradient(cx, cy + bob, 2, cx, cy + bob, 20);
      aura.addColorStop(0, 'rgba(126,220,255,0.35)');
      aura.addColorStop(1, 'rgba(126,220,255,0)');
      g.fillStyle = aura;
      g.beginPath(); g.arc(cx, cy + bob, 20, 0, Math.PI * 2); g.fill();

      // body
      g.fillStyle = '#8fe3ff';
      g.beginPath(); g.ellipse(cx, cy + bob, 11, 14, 0, 0, Math.PI * 2); g.fill();

      // belly
      g.fillStyle = '#d8f6ff';
      g.beginPath(); g.ellipse(cx, cy + 4 + bob, 7, 8, 0, 0, Math.PI * 2); g.fill();

      // eyes
      g.fillStyle = '#06202e';
      g.beginPath(); g.arc(cx - 4, cy - 3 + bob, 1.8, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(cx + 4, cy - 3 + bob, 1.8, 0, Math.PI * 2); g.fill();

      // antennae
      g.strokeStyle = '#8fe3ff'; g.lineWidth = 1.4;
      const wig = Math.sin((col / COLS) * Math.PI * 2) * 2;
      g.beginPath(); g.moveTo(cx - 4, cy - 12 + bob); g.quadraticCurveTo(cx - 8, cy - 20 + bob, cx - 5 + wig, cy - 23 + bob); g.stroke();
      g.beginPath(); g.moveTo(cx + 4, cy - 12 + bob); g.quadraticCurveTo(cx + 8, cy - 20 + bob, cx + 5 - wig, cy - 23 + bob); g.stroke();

      // tail
      g.beginPath(); g.moveTo(cx, cy + 12 + bob); g.lineTo(cx - 5, cy + 18 + bob); g.lineTo(cx + 5, cy + 18 + bob); g.closePath();
      g.fillStyle = '#6fd2f5'; g.fill();

      // legs
      if (row === 1) {
        const stride = Math.sin((col / COLS) * Math.PI * 2) * 3;
        g.strokeStyle = '#6fd2f5'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(cx - 4, cy + 12 + bob); g.lineTo(cx - 4 - stride, cy + 18 + bob); g.stroke();
        g.beginPath(); g.moveTo(cx + 4, cy + 12 + bob); g.lineTo(cx + 4 + stride, cy + 18 + bob); g.stroke();
      }

      // arms
      if (row === 3) {
        g.strokeStyle = '#8fe3ff'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(cx - 9, cy + bob); g.lineTo(cx - 16, cy - 6 + bob); g.stroke();
        g.beginPath(); g.moveTo(cx + 9, cy + bob); g.lineTo(cx + 16, cy - 6 + bob); g.stroke();
        g.fillStyle = '#ffd166';
        g.beginPath(); g.arc(cx - 17, cy - 8 + bob, 2, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(cx + 17, cy - 8 + bob, 2, 0, Math.PI * 2); g.fill();
      }

      // talk: mouth
      if (row === 2) {
        g.fillStyle = '#06202e';
        const open = 1.5 + (col % 2) * 1.6;
        g.beginPath(); g.ellipse(cx, cy + 4 + bob, 3, open, 0, 0, Math.PI * 2); g.fill();
      }
    }
  }
  return { sheet, FRAME, COLS, ROWS, STATES };
}

function createMascotSpriteController(img) {
  const { sheet, FRAME, COLS, STATES } = img;
  let state = 'idle';
  let frame = 0;
  let clock = 0;

  return {
    get state() { return state },
    setState(next) { if (next !== state) { state = next; frame = 0; clock = 0; } },
    update(dt) {
      clock += dt;
      const speed = state === 'walk' ? 0.12 : state === 'celebrate' ? 0.16 : 0.06;
      if (clock > speed) { clock = 0; frame = (frame + 1) % COLS; }
    },
    draw(g, x, y, scale, facing) {
      const row = Math.max(0, STATES.indexOf(state));
      g.save();
      g.translate(x, y);
      if (facing < 0) g.scale(-1, 1);
      g.imageSmoothingEnabled = false;
      g.drawImage(sheet, frame * FRAME, row * FRAME, FRAME, FRAME,
        -FRAME * scale / 2, -FRAME * scale, FRAME * scale, FRAME * scale);
      g.restore();
    },
  };
}

/* --------------------------------------------------------- the gold car --- */

function createGoldSpriteController(el) {
  let gold = false;
  let shine = 0;

  function paint(canvas) {
    const g = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    g.clearRect(0, 0, w, h);
    const body = gold ? '#ffd166' : '#2f6f8f';
    const dark = gold ? '#b8862a' : '#1d4a61';
    g.fillStyle = body;
    g.beginPath();
    g.moveTo(6, h - 8); g.lineTo(10, h - 16); g.lineTo(w * 0.3, h - 20);
    g.lineTo(w * 0.42, h - 26); g.lineTo(w * 0.68, h - 26); g.lineTo(w * 0.8, h - 20);
    g.lineTo(w - 8, h - 16); g.lineTo(w - 6, h - 8); g.closePath(); g.fill();
    g.fillStyle = dark;
    g.beginPath(); g.arc(w * 0.26, h - 7, 6, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(w * 0.75, h - 7, 6, 0, Math.PI * 2); g.fill();
    g.fillStyle = gold ? '#fff3c4' : '#9fd8ef';
    g.beginPath(); g.moveTo(w * 0.44, h - 26); g.lineTo(w * 0.47, h - 34); g.lineTo(w * 0.63, h - 34); g.lineTo(w * 0.66, h - 26); g.closePath(); g.fill();
    if (gold) {
      g.fillStyle = 'rgba(255,255,255,' + (0.25 + 0.25 * Math.sin(shine)) + ')';
      g.fillRect(8, h - 22, w - 16, 3);
    }
  }

  return {
    swap(next) { gold = next; paint(el); },
    isGold: () => gold,
    update(t) { shine = t; if (gold) paint(el); },
  };
}

/* ------------------------------------------------------------ the world --- */

const state = {
  pack: null,
  prompts: [],
  index: 0,
  score: 0,
  depth: 0,
  targetDepth: 0,
  time: 0,
  crowd: [],
  confetti: [],
  snow: [],
  labels: [],
  running: false,
};

const car = document.createElement('canvas');
car.width = 120; car.height = 48;
const goldCar = createGoldSpriteController(car);

const mascot = createMascotSpriteController(buildMascotSheet());

function seedWorld(deck) {
  state.pack = deck;
  state.prompts = deck.prompts;
  state.index = 0;
  state.score = 0;
  state.depth = 0;
  state.targetDepth = 0;
  state.running = true;
  state.confetti = [];
  state.crowd = Array.from({ length: 26 }, (_, i) => ({
    x: Math.random(), h: 18 + Math.random() * 26, phase: Math.random() * Math.PI * 2, speed: 0.6 + Math.random(),
  }));
  state.snow = Array.from({ length: 90 }, () => ({
    x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7, r: 0.6 + Math.random() * 1.8,
  }));
  state.labels = deck.labels.map((text, i) => ({ text, x: Math.random(), y: 0.15 + i * 0.17 }));
  goldCar.swap(false);
}

function burst(count) {
  for (let i = 0; i < count; i++) {
    state.confetti.push({
      x: W / 2 + (Math.random() - 0.5) * 120,
      y: H * 0.45,
      vx: (Math.random() - 0.5) * 260,
      vy: -120 - Math.random() * 220,
      life: 1.4 + Math.random() * 0.8,
      color: ['#ffd166', '#7fd4ff', '#ff8fb1', '#c6ff9a'][i % 4],
      spin: Math.random() * 6,
    });
  }
}

function paint(deck, t) {
  const palette = deck ? deck.palette : ['#050b14', '#0a1c2f', '#123a52', '#1f6382'];
  const d = clamp(state.depth / 1120, 0, 1);
  const seg = d < 0.33 ? 0 : d < 0.66 ? 1 : 2;
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, mix(palette[seg], palette[seg + 1], (d % 0.33) / 0.33));
  bg.addColorStop(1, palette[0]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // ambient lettering, laid at 2x distance
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '700 64px ui-monospace, monospace';
  for (const l of state.labels) {
    const x = ((l.x * W) - t * 8 * 0.5) % (W + 600);
    const px = x < -300 ? x + W + 600 : x;
    ctx.fillStyle = 'rgba(180, 230, 255, 0.05)';
    ctx.fillText(l.text, px, l.y * H + state.depth * 0.06);
  }
  ctx.restore();

  // marine snow, three parallax planes
  for (const s of state.snow) {
    const y = ((s.y * H + t * 12 * s.z + state.depth * 0.2) % H);
    ctx.fillStyle = 'rgba(180, 230, 255,' + (0.06 + s.z * 0.22) + ')';
    ctx.beginPath();
    ctx.arc(s.x * W, y, s.r * s.z, 0, Math.PI * 2);
    ctx.fill();
  }

  // segment line + name as the mascot passes it
  ctx.font = '600 11px ui-monospace, monospace';
  ctx.textAlign = 'left';
  for (let i = 0; i < deck.world.segments.length; i++) {
    const s = deck.world.segments[i];
    const y = H * 0.72 - (s.at - state.depth) * 0.5;
    if (y < -40 || y > H + 40) continue;
    ctx.strokeStyle = 'rgba(150, 220, 255, 0.18)';
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    ctx.fillStyle = 'rgba(150, 220, 255, 0.5)';
    ctx.fillText(s.label, 16, y - 8);
  }

  // crowd at the surface
  for (const c of state.crowd) {
    const y = H * 0.78 - state.depth * 0.35;
    if (y > H + 60) continue;
    const bob = Math.sin(t * c.speed + c.phase) * 3;
    ctx.fillStyle = 'rgba(6, 16, 26, 0.85)';
    ctx.beginPath(); ctx.arc(c.x * W, y - c.h + bob, c.h * 0.34, 0, Math.PI * 2); ctx.fill();
    ctx.fillRect(c.x * W - c.h * 0.3, y - c.h + bob + 4, c.h * 0.6, c.h * 0.8);
  }

  // tier ladder: the in-world rungs, right edge
  const top = H * 0.2, bottom = H * 0.86;
  const yFor = (depth) => lerp(top, bottom, clamp((depth - state.depth + 620) / 1120, 0, 1));
  ctx.strokeStyle = 'rgba(120, 200, 255, 0.22)';
  ctx.beginPath(); ctx.moveTo(W - 46, top); ctx.lineTo(W - 46, bottom); ctx.stroke();
  for (const tier of deck.world.tiers) {
    const y = yFor(tier.at);
    if (y < top - 4 || y > bottom + 4) continue;
    const reached = state.depth >= tier.at - 4;
    ctx.fillStyle = reached ? '#ffd166' : 'rgba(120, 200, 255, 0.35)';
    ctx.fillRect(W - 54, y - 1, 16, 2);
    ctx.font = '600 9px ui-monospace, monospace';
    ctx.textAlign = 'right';
    ctx.fillStyle = reached ? '#ffd166' : 'rgba(140, 180, 210, 0.6)';
    ctx.fillText(tier.name.toUpperCase(), W - 60, y + 3);
  }

  // the car, once a krillion lands
  if (goldCar.isGold()) {
    ctx.drawImage(car, 18, H * 0.66 - 10, car.width, car.height);
  }

  // mascot: walk while a prompt is open, celebrate on a hit
  const mx = W * 0.5 + Math.sin(t * 0.35) * W * 0.18;
  const my = H * 0.72 + Math.sin(t * 1.4) * 3;
  mascot.draw(ctx, mx, my, 1.5, Math.cos(t * 0.35) > 0 ? 1 : -1);

  // confetti
  for (let i = state.confetti.length - 1; i >= 0; i--) {
    const p = state.confetti[i];
    p.vy += 520 * (1 / 60);
    p.x += p.vx * (1 / 60);
    p.y += p.vy * (1 / 60);
    p.life -= 1 / 60;
    if (p.life <= 0 || p.y > H + 30) { state.confetti.splice(i, 1); continue; }
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.spin + p.life * 6);
    ctx.globalAlpha = clamp(p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.fillRect(-3, -6, 6, 12);
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ loop -- */

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  state.time += dt;

  state.depth += (state.targetDepth - state.depth) * Math.min(1, dt * 2.4);
  mascot.update(dt);
  goldCar.update(state.time);

  if (state.pack) paint(state.pack, state.time);

  document.getElementById('ds-depth-num').textContent = Math.round(state.depth) + ' m';
  document.getElementById('ds-score-num').textContent = String(state.score);

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/* -------------------------------------------------------------- the game -- */

const $ = (id) => document.getElementById(id);
const api = (p, o) => fetch(p, o).then((r) => r.json());

const TIER_LABEL = {
  plankton: 'Plankton', schooler: 'Schooler', rare: 'Rare', deepcut: 'Deep Cut', krillion: 'One in a Krillion',
};

function flash(tier) {
  const el = $('ds-flash');
  el.className = 'flash on';
  el.style.background = tier === 'krillion' ? '#ffd166' : tier === 'deepcut' ? '#7fd4ff' : '#ffffff';
  setTimeout(() => { el.className = 'flash'; }, 140);
}

async function loadPacks() {
  const data = await api('/api/packs');
  const host = $('packs');
  host.innerHTML = '';
  for (const p of data.packs) {
    const b = document.createElement('button');
    b.className = 'pack';
    b.innerHTML = '<b>' + p.title + '</b><span>' + p.blurb + '</span>';
    b.onclick = () => startPack(p.id);
    host.appendChild(b);
  }
}

async function startPack(id) {
  const deck = await api('/api/packs/' + id);
  seedWorld(deck);
  $('picker').hidden = true;
  $('play').hidden = false;
  $('done').hidden = true;
  $('pack-name').textContent = deck.title;
  mascot.setState('walk');
  showPrompt();
}

function showPrompt() {
  const p = state.prompts[state.index];
  $('prompt-n').textContent = 'PROMPT ' + (state.index + 1) + ' / ' + state.prompts.length;
  $('ds-prompt-count').textContent = (state.index + 1) + ' / ' + state.prompts.length;
  $('prompt-text').textContent = p.text;
  $('answer').value = '';
  $('answer').disabled = false;
  $('go').disabled = false;
  $('verdict').hidden = true;
  mascot.setState('walk');
  $('answer').focus();
}

async function submit(e) {
  e.preventDefault();
  const text = $('answer').value.trim();
  if (!text) return;
  $('go').disabled = true;
  $('answer').disabled = true;

  const hit = await api('/api/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pack: state.pack.pack, promptId: state.prompts[state.index].id, answer: text }),
  });

  const v = $('verdict');
  v.hidden = false;

  if (!hit.accepted) {
    v.innerHTML = '<span class="tier">Not in the answer set</span><span class="score">+0</span>'
      + '<div class="quip">That one is not counted. Try the next prompt.</div>';
    mascot.setState('talk');
  } else {
    state.score += hit.score;
    state.targetDepth = Math.min(1120, state.score * 1.6);
    v.innerHTML = '<span class="tier">' + TIER_LABEL[hit.tier] + '</span><span class="score">+' + hit.score + '</span>'
      + (hit.quip ? '<div class="quip">' + hit.quip + '</div>' : '');
    flash(hit.tier);
    if (hit.tier === 'krillion') {
      goldCar.swap(true);
      mascot.setState('celebrate');
      burst(140);
    } else if (hit.tier === 'deepcut') {
      mascot.setState('celebrate');
      burst(60);
    } else {
      mascot.setState('talk');
    }
  }

  const btn = document.createElement('button');
  btn.className = 'btn';
  btn.style.marginTop = '10px';
  btn.textContent = state.index + 1 < state.prompts.length ? 'Next prompt' : 'Surface';
  btn.onclick = () => {
    if (state.index + 1 < state.prompts.length) {
      state.index += 1;
      showPrompt();
    } else {
      finish();
    }
  };
  v.appendChild(btn);
}

function finish() {
  state.running = false;
  $('play').hidden = true;
  $('done').hidden = false;
  $('total').textContent = String(state.score);
  const tier = state.score >= 450 ? 'One in a krillion. Trench dweller.'
    : state.score >= 351 ? 'Deep cut. Seriously deep dive.'
    : state.score >= 251 ? 'Rare. Below the thermocline.'
    : state.score >= 151 ? 'Schooler. Swimming with the school.'
    : 'Plankton. Plenty of ocean left down there.';
  $('bandline').textContent = tier;
  mascot.setState('celebrate');
  burst(90);
}

$('answer-form').addEventListener('submit', submit);
$('again').addEventListener('click', () => {
  $('done').hidden = true;
  $('picker').hidden = false;
  state.pack = null;
  state.confetti = [];
  goldCar.swap(false);
});

loadPacks();
