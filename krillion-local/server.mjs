// Krillion local — the server side, rebuilt from the shipped client bundle and
// the live deployment's own responses. Zero dependencies: node:http only.
//
// Routes, status codes and error strings mirror https://krillion.io 1:1 for
// everything observable (see SERVER.md for the two local-only additions and
// the places the live service was unreachable).

import http from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHmac, createHash, randomBytes } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TIERS, TIER_IDS, SCORE_BANDS, ROUNDS_PER_DAY, MAX_DAY_SCORE,
  dayNumberFor, nextResetISO, isValidDateString, percentileOf, histogram,
} from './lib/core.mjs';
import { loadDeck } from './lib/bank.mjs';
import { mintReceipt, readReceipt, receiptRoundFor, RECEIPT_TTL_MS } from './lib/receipts.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DATA = join(ROOT, 'data');
const PUBLIC = join(ROOT, 'public');
const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const SECRET = process.env.KRILLION_SECRET || 'krillion-local-dev-secret';

const deck = loadDeck(DATA);
const OPEN_DATE = deck.date;              // the day this deck belongs to
const DAY_NUMBER = dayNumberFor(OPEN_DATE);
const RESETS_AT = nextResetISO(OPEN_DATE);

// ---------------------------------------------------------------- state ----

const stateFile = join(DATA, 'state.json');
const state = {
  completions: [],      // {date, playerId, score, at}
  suggestions: [],      // {playerId, text, at}
  votes: {},            // announcementId -> {choice, playerId, at}
  purchases: {},        // owner -> {classic?: token, movies?: token, ...}
  progress: {},         // owner -> [completion records]
  sessions: {},         // checkout sessionId -> {pack, owner, at}
  completionsByPlayer: {}, // playerId -> {date, count}
};
if (existsSync(stateFile)) {
  try { Object.assign(state, JSON.parse(readFileSync(stateFile, 'utf8'))); } catch {}
}
let saveTimer = null;
function saveState() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { writeFileSync(stateFile, JSON.stringify(state)); } catch {}
  }, 50);
}

// ---------------------------------------------------------------- helpers --

function json(res, status, body, extra = {}) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    ...extra,
  });
  res.end(text);
}

function html(res, status, text) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(text);
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}

async function readJson(req) {
  const raw = await readBody(req);
  if (!raw) return { ok: true, value: {} };
  try { return { ok: true, value: JSON.parse(raw) }; }
  catch { return { ok: false }; }
}

const isStr = (v, max = 128) => typeof v === 'string' && v.length > 0 && v.length <= max;
const RUN_ID_RE = /^[A-Za-z0-9_-]{16,128}$/;
const hmac = (data) => createHmac('sha256', SECRET).update(data).digest('base64url');

function ownerFromAuth(req) {
  const auth = String(req.headers.authorization || '');
  const m = /^Bearer (.+)$/.exec(auth);
  if (!m) return null;
  const token = m[1];
  const cut = token.lastIndexOf('.');
  if (cut <= 0) return null;
  const body = token.slice(0, cut);
  if (hmac(body) !== token.slice(cut + 1)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload || payload.kind !== 'identity' || !isStr(payload.owner)) return null;
    if (Date.now() - Number(payload.issuedAt) > 1000 * 60 * 60 * 24 * 30) return null;
    return payload.owner;
  } catch { return null; }
}

function packToken(pack, owner) {
  const body = Buffer.from(JSON.stringify({ v: 1, pack, owner, issuedAt: Date.now() })).toString('base64url');
  return 'cs_' + body + '.' + hmac('pack:' + body);
}

function todayStats() {
  const scores = state.completions.filter((c) => c.date === OPEN_DATE).map((c) => c.score);
  return scores;
}

// ---------------------------------------------------------------- routes ---

const routes = [];
const route = (method, pattern, handler) => routes.push({ method, pattern, handler, keys: [] });

route('GET', /^\/api\/today$/, (req, res) => {
  json(res, 200, {
    date: deck.date,
    dayNumber: DAY_NUMBER,
    resetsAt: RESETS_AT,
    prompts: deck.prompts().map((p) => ({ id: p.id, text: p.text })),
  });
});

route('POST', /^\/api\/submit$/, async (req, res) => {
  const parsed = await readJson(req);
  if (!parsed.ok) return json(res, 400, { error: 'Invalid JSON' });
  const b = parsed.value || {};

  if (!isStr(b.playerId)) return json(res, 400, { error: 'Bad request' });
  if (!RUN_ID_RE.test(String(b.runId || ''))) return json(res, 400, { error: 'Bad request' });
  if (b.date !== OPEN_DATE) return json(res, 403, { error: 'That puzzle is not open for play' });

  const prompt = deck.prompt(b.promptId);
  if (!prompt) return json(res, 404, { error: 'Unknown puzzle' });
  if (typeof b.answer !== 'string') return json(res, 400, { error: 'Bad request' });

  const hit = deck.resolve(b.promptId, b.answer);
  const accepted = !!hit.accepted;
  const score = accepted ? Number(hit.score) || 0 : 0;
  const receipt = mintReceipt({
    scope: 'daily',
    game: DAY_NUMBER,
    version: OPEN_DATE,
    round: receiptRoundFor(b.promptId),
    playerId: b.playerId,
    runId: b.runId,
    score,
  }, SECRET);

  if (!accepted) return json(res, 200, { accepted: false, receipt });

  const out = { accepted: true, answer: hit.answer, tier: hit.tier, score };
  if (hit.quip) out.quip = hit.quip;
  out.receipt = receipt;
  json(res, 200, out);
});

route('GET', /^\/api\/reveal$/, (req, res, url) => {
  const date = url.searchParams.get('date');
  if (!isValidDateString(date)) return json(res, 400, { error: 'Bad date' });
  if (date !== OPEN_DATE) return json(res, 403, { error: 'That answer sheet is not publicly available.' });
  json(res, 200, deck.reveal());
});

route('GET', /^\/api\/answer-popularity$/, (req, res, url) => {
  const date = url.searchParams.get('date');
  if (!isValidDateString(date)) return json(res, 400, { error: 'Bad date' });
  if (date !== OPEN_DATE) return json(res, 403, { error: 'Popularity is not available for this day' });
  const sheet = deck.popularitySheet();
  if (!sheet) return json(res, 503, { error: 'Popularity unavailable' });
  json(res, 200, sheet);
});

route('POST', /^\/api\/today\/complete$/, async (req, res) => {
  const parsed = await readJson(req);
  if (!parsed.ok) return json(res, 400, { error: 'Invalid JSON' });
  const b = parsed.value || {};

  if (!isStr(b.playerId)) return json(res, 400, { error: 'Bad request' });
  if (b.date !== OPEN_DATE) return json(res, 403, { error: 'That puzzle is not open for completion' });

  const scores = todayStats();
  const score = Number(b.score);
  const record = b.record === true;

  if (!record) {
    return json(res, 200, {
      sample: scores.length,
      betterThan: scores.length ? percentileOf(scores, score) : null,
      dist: scores.length ? histogram(scores) : null,
    });
  }

  if (!RUN_ID_RE.test(String(b.runId || ''))) return json(res, 400, { error: 'Invalid completion proof' });
  const receipts = Array.isArray(b.receipts) ? b.receipts : [];
  if (receipts.length !== ROUNDS_PER_DAY) return json(res, 400, { error: 'Invalid completion proof' });

  const seen = new Set();
  let total = 0;
  for (const token of receipts) {
    const got = readReceipt(token, SECRET);
    if (!got.ok) return json(res, 400, { error: 'Invalid completion proof' });
    const p = got.payload;
    if (p.scope !== 'daily') return json(res, 400, { error: 'Invalid completion proof' });
    if (p.version !== OPEN_DATE || p.game !== DAY_NUMBER) return json(res, 400, { error: 'Invalid completion proof' });
    if (p.playerId !== b.playerId || p.runId !== b.runId) return json(res, 400, { error: 'Invalid completion proof' });
    if (seen.has(p.round)) return json(res, 400, { error: 'Invalid completion proof' });
    seen.add(p.round);
    total += Number(p.score) || 0;
  }
  if (seen.size !== ROUNDS_PER_DAY) return json(res, 400, { error: 'Invalid completion proof' });
  if (total !== score) return json(res, 400, { error: 'Invalid completion proof' });

  const gate = state.completionsByPlayer[b.playerId];
  const used = gate && gate.date === OPEN_DATE ? gate.count : 0;
  if (used >= 3) return json(res, 429, { error: 'Too many completions' });

  // Replaying an already-recorded run is idempotent, not a second completion.
  const dupe = state.completions.find((c) => c.date === OPEN_DATE && c.playerId === b.playerId && c.runId === b.runId);
  if (dupe) {
    const scoresNow = todayStats();
    return json(res, 200, {
      sample: scoresNow.length,
      betterThan: percentileOf(scoresNow, score),
      dist: histogram(scoresNow),
    });
  }

  state.completionsByPlayer[b.playerId] = { date: OPEN_DATE, count: used + 1 };
  state.completions.push({ date: OPEN_DATE, playerId: b.playerId, score, runId: b.runId, at: Date.now() });
  saveState();

  const after = todayStats();
  json(res, 200, {
    sample: after.length,
    betterThan: percentileOf(after, score),
    dist: histogram(after),
  });
});

route('POST', /^\/api\/suggest$/, async (req, res) => {
  const parsed = await readJson(req);
  if (!parsed.ok) return json(res, 400, { error: 'Invalid JSON' });
  const b = parsed.value || {};
  if (!isStr(b.playerId) || typeof b.text !== 'string') return json(res, 400, { error: 'Bad request' });
  const text = b.text.trim();
  if (text.length < 3 || text.length > 500) return json(res, 400, { error: 'Bad request' });

  const today = new Date().toISOString().slice(0, 10);
  const mine = state.suggestions.filter((s) => s.playerId === b.playerId && s.day === today);
  if (mine.length >= 5) return json(res, 200, { ok: false, reason: 'throttled' });
  state.suggestions.push({ playerId: b.playerId, text, day: today, at: Date.now() });
  saveState();
  json(res, 200, { ok: true });
});

route('POST', /^\/api\/feedback$/, async (req, res) => {
  const parsed = await readJson(req);
  if (!parsed.ok) return json(res, 400, { error: 'Invalid JSON' });
  const b = parsed.value || {};
  const text = b.text ?? b.message;
  if (!isStr(b.playerId) || typeof text !== 'string' || text.trim().length < 2) {
    return json(res, 400, { error: 'Bad request' });
  }
  json(res, 200, { ok: true });
});

route('GET', /^\/api\/announcements\/current$/, (req, res) => {
  json(res, 200, { announcement: null, expiresAt: new Date(Date.now() + 86400000).toISOString() });
});

route('POST', /^\/api\/announcements\/vote$/, async (req, res) => {
  const parsed = await readJson(req);
  if (!parsed.ok) return json(res, 400, { error: 'Invalid JSON' });
  const b = parsed.value || {};
  if (!isStr(b.id) || !isStr(b.playerId) || !isStr(b.choice)) return json(res, 400, { error: 'Bad request' });
  return json(res, 404, { error: 'No open poll' });
});

route('POST', /^\/api\/calibration$/, (req, res) => {
  json(res, 404, { accepting: false, closesAt: 1789559700000, serverNow: Date.now(), enabled: false });
});

route('GET', /^\/api\/calibration$/, (req, res) => {
  json(res, 404, { accepting: false, closesAt: 1789559700000, serverNow: Date.now(), enabled: false });
});

async function unlockHandler(req, res, pack) {
  const parsed = await readJson(req);
  if (!parsed.ok) return json(res, 400, { error: 'Invalid JSON' });
  const b = parsed.value || {};
  if (!isStr(b.sessionId, 200)) return json(res, 400, { error: 'Bad request' });
  const session = state.sessions[b.sessionId];
  if (!session || session.pack !== pack) return json(res, 402, { error: 'Unknown session' });
  const owner = ownerFromAuth(req) || session.owner || 'guest';
  const token = packToken(pack, owner);
  state.purchases[owner] = { ...(state.purchases[owner] || {}), [pack]: token };
  saveState();
  json(res, 200, { token, pack });
}

route('POST', /^\/api\/unlock$/, (req, res) => unlockHandler(req, res, 'classic'));

route('POST', /^\/api\/packs\/([A-Za-z0-9_-]+)\/unlock$/, (req, res, url) => {
  const pack = url.pathname.split('/')[3];
  return unlockHandler(req, res, pack);
});

// Local-only: mints a checkout session so the unlock path can be exercised
// without Stripe. Live equivalent is a real Stripe session created elsewhere.
route('POST', /^\/api\/checkout$/, async (req, res) => {
  const parsed = await readJson(req);
  if (!parsed.ok) return json(res, 400, { error: 'Invalid JSON' });
  const b = parsed.value || {};
  const pack = isStr(b.pack) ? b.pack : 'classic';
  const sessionId = 'cs_local_' + randomBytes(9).toString('hex');
  state.sessions[sessionId] = { pack, owner: ownerFromAuth(req) || b.owner || null, at: Date.now() };
  saveState();
  json(res, 200, { sessionId, pack });
});

route('POST', /^\/api\/restore$/, async (req, res) => {
  const parsed = await readJson(req);
  if (!parsed.ok) return json(res, 400, { error: 'Invalid JSON' });
  const b = parsed.value || {};
  const auth = String(req.headers.authorization || '');
  const raw = isStr(b.idToken, 4000) ? b.idToken : (/^Bearer (.+)$/.exec(auth)?.[1] ?? null);
  if (!raw) return json(res, 400, { error: 'Bad request' });
  const fake = { headers: { authorization: 'Bearer ' + raw } };
  const owner = ownerFromAuth(fake);
  if (!owner) return json(res, 401, { error: 'Identity check failed' });
  const packs = state.purchases[owner] || {};
  if (!Object.keys(packs).length) return json(res, 404, { error: 'No purchases found' });
  json(res, 200, { token: packs.classic || null, packs });
});

route('POST', /^\/api\/account\/token$/, async (req, res) => {
  const parsed = await readJson(req);
  if (!parsed.ok) return json(res, 400, { error: 'Invalid JSON' });
  const b = parsed.value || {};
  const owner = isStr(b.id || b.owner, 120) ? (b.id || b.owner) : 'local-' + randomBytes(4).toString('hex');
  const body = Buffer.from(JSON.stringify({ kind: 'identity', owner, issuedAt: Date.now() })).toString('base64url');
  json(res, 200, { token: body + '.' + hmac(body), owner });
});

route('GET', /^\/api\/account\/progress$/, (req, res, url) => {
  const owner = ownerFromAuth(req);
  if (!owner) return json(res, 401, { error: 'Sign in with Google to sync your progress.' });
  const after = url.searchParams.get('after') || '';
  const all = state.progress[owner] || [];
  const pageSize = 50;
  const start = after ? all.findIndex((r) => (r.key || '') > after) : 0;
  const from = start < 0 ? all.length : start;
  const records = all.slice(from, from + pageSize);
  const next = from + pageSize < all.length ? (records[records.length - 1]?.key ?? null) : null;
  json(res, 200, { records, next });
});

route('POST', /^\/api\/account\/progress$/, async (req, res) => {
  const owner = ownerFromAuth(req);
  if (!owner) return json(res, 401, { error: 'Sign in with Google to sync your progress.' });
  const parsed = await readJson(req);
  if (!parsed.ok) return json(res, 400, { error: 'Invalid JSON' });
  const b = parsed.value || {};
  if (!Array.isArray(b.records)) return json(res, 400, { error: 'Bad request' });
  const list = (state.progress[owner] ||= []);
  let saved = 0;
  for (const record of b.records) {
    if (!record || typeof record !== 'object') continue;
    const key = [record.kind, record.scope, String(record.game).padStart(10, '0')].join(':');
    const item = { ...record, key };
    const at = list.findIndex((r) => r.key === key);
    if (at < 0) { list.push(item); saved++; }
    else if (Number(item.score) > Number(list[at].score)) { list[at] = item; saved++; }
  }
  saveState();
  json(res, 200, { ok: true, saved });
});

route('GET', /^\/api\/account\/purchases$/, (req, res) => {
  const owner = ownerFromAuth(req);
  if (!owner) return json(res, 401, { error: 'Sign in with Google.' });
  json(res, 200, { packs: state.purchases[owner] || {} });
});

const partyToken = async (req, res) => {
  const guest = String(req.headers['x-party-guest'] || '');
  const guestId = createHash('sha256').update(String(req.socket.remoteAddress || 'local') + ':' + new Date().toISOString().slice(0, 10)).digest('hex');
  if (!guest) {
    return json(res, 403, {
      code: 'party-verification',
      siteKey: 'local-dev-site-key',
      guestId,
      error: 'Complete the verification to join Puffer Party.',
    });
  }
  const body = Buffer.from(JSON.stringify({ kind: 'party', guest, guestId, issuedAt: Date.now() })).toString('base64url');
  json(res, 200, { token: body + '.' + hmac(body), guestId, expiresAt: Date.now() + RECEIPT_TTL_MS });
};
route('GET', /^\/api\/party\/token$/, partyToken);
route('POST', /^\/api\/party\/token$/, partyToken);

route('GET', /^\/api\/party\/activity$/, (req, res) => {
  json(res, 200, { players: 0 });
});

const GONE = { ok: false, error: 'This page is out of date. Reload to keep playing.' };
route('POST', /^\/api\/party\/rooms$/, (req, res) => json(res, 410, GONE));
route('GET', /^\/api\/party\/rooms$/, (req, res) => json(res, 410, GONE));
route('POST', /^\/api\/party\/[A-Za-z0-9_-]+\/act$/, (req, res) => json(res, 410, GONE));

route('GET', /^\/api\/unlimited$/, (req, res) => json(res, 404, { error: 'Not found' }));
route('POST', /^\/api\/unlimited$/, (req, res) => json(res, 404, { error: 'Not found' }));

route('GET', /^\/health$/, (req, res) => {
  json(res, 200, {
    ok: true,
    date: deck.date,
    dayNumber: DAY_NUMBER,
    receipts: state.completions.length,
    answers: deck.prompts().reduce((n, p) => n + p.answers.length, 0),
    rounds: deck.prompts().length,
  });
});

// Proof artifacts (docs/) — the HTML references screenshots by absolute path so
// the same file renders standalone; over HTTP those become relative.
const DOCS = join(ROOT, 'docs');
const DOCS_URL = DOCS.replace(/\\/g, '/') + '/';
route('GET', /^\/docs\/[A-Za-z0-9._-]+$/, (req, res, url) => {
  const name = url.pathname.split('/')[2];
  const file = join(DOCS, name);
  if (!existsSync(file)) return json(res, 404, { error: 'Not found' });
  const raw = readFileSync(file);
  if (/\.html$/.test(name)) return html(res, 200, raw.toString('utf8').split(DOCS_URL).join(''));
  res.writeHead(200, { 'content-type': name.endsWith('.png') ? 'image/png' : 'application/octet-stream' });
  res.end(raw);
});

// ------------------------------------------------------- the site itself ---
// The deployment's own pages, chunks and art, served from site/. Everything
// they ask for at runtime is answered by the API routes above, so this is the
// real client running against the rebuilt server.
const SITE = join(ROOT, 'site');
const PAGES = {
  '/': 'index.html',
  '/party': 'party.html',
  '/archive': 'archive.html',
  '/archive/2026-11-24': 'archive_2026-11-24.html',
  '/archive/2026-11-23': 'archive_2026-11-23.html',
  '/archive/130': 'archive_130.html',
  '/archive/131': 'archive_131.html',
  '/packs': 'packs.html',
  '/unlimited': 'unlimited.html',
  '/unlimited/classic': 'unlimited_classic.html',
  '/unlimited/movies': 'unlimited_movies.html',
  '/geography': 'geography.html',
  '/lexicon': 'lexicon.html',
  '/movies': 'movies.html',
  '/sports': 'sports.html',
  '/account': 'account.html',
  '/faq': 'faq.html',
  '/friends': 'friends.html',
  '/restore': 'restore.html',
  '/privacy': 'privacy.html',
  '/answer-count': 'answer-count.html',
};
const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

route('GET', /^\/(?!api\/)[A-Za-z0-9._\/-]*$/, (req, res, url) => {
  const page = PAGES[url.pathname];
  if (page) return html(res, 200, readFileSync(join(SITE, 'pages', page), 'utf8'));

  if (url.pathname.startsWith('/_next/') || url.pathname.startsWith('/assets/')) {
    const target = join(SITE, url.pathname);
    if (target.startsWith(SITE) && existsSync(target)) {
      const ext = target.slice(target.lastIndexOf('.'));
      try {
        const raw = readFileSync(target);
        res.writeHead(200, {
          'content-type': MIME[ext] || 'application/octet-stream',
          'cache-control': 'no-store',
        });
        return res.end(raw);
      } catch {}
    }
    return json(res, 404, { error: 'Not found' });
  }

  json(res, 404, { error: 'Not found' });
});

// ---------------------------------------------------------------- server ---

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + (req.headers.host || 'localhost'));

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'content-type,authorization,x-party-guest',
    });
    return res.end();
  }

  for (const r of routes) {
    if (r.method !== req.method) continue;
    if (!r.pattern.test(url.pathname)) continue;
    try { return await r.handler(req, res, url); }
    catch (err) {
      console.error('[krillion-local]', req.method, url.pathname, err);
      if (!res.headersSent) json(res, 500, { error: 'Server error' });
      return;
    }
  }

  json(res, 404, { error: 'Not found' });
});

server.listen(PORT, HOST, () => {
  console.log('krillion-local  http://' + HOST + ':' + PORT);
  console.log('  deck        ' + deck.date + '  (day #' + DAY_NUMBER + ')');
  console.log('  rounds      ' + deck.prompts().length + ', ' + deck.prompts().reduce((n, p) => n + p.answers.length, 0) + ' answers');
  console.log('  resetsAt    ' + RESETS_AT);
});
