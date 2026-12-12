// One canonical request list, run against both servers, with a normaliser per
// endpoint so the comparison talks about facts (tiers, errors, receipt claims)
// and never about bytes that are allowed to differ (signatures, timestamps).

export const RUN_ID = 'verify-run-0123456789';
export const PLAYER_ID = 'verify-player';

const sub = (promptId, answer) => ({ date: '2026-11-24', playerId: PLAYER_ID, runId: RUN_ID, promptId, answer });

export const CASES = [
  { name: 'today', method: 'GET', path: '/api/today' },
  { name: 'today?date ignored', method: 'GET', path: '/api/today?date=2026-11-01' },

  { name: 'submit canonical', method: 'POST', path: '/api/submit', body: sub('p1', 'soccer') },
  { name: 'submit krillion', method: 'POST', path: '/api/submit', body: sub('p1', 'eton wall game') },
  { name: 'submit alias', method: 'POST', path: '/api/submit', body: sub('p1', 'eton college wall game') },
  { name: 'submit punctuation+case', method: 'POST', path: '/api/submit', body: sub('p1', '  SOCCER!!  ') },
  { name: 'submit typo -> soccer', method: 'POST', path: '/api/submit', body: sub('p1', 'socccer') },
  { name: 'submit synonym -> soccer', method: 'POST', path: '/api/submit', body: sub('p1', 'futbol') },
  { name: 'submit semantic -> quadball', method: 'POST', path: '/api/submit', body: sub('p1', 'quidditch') },
  { name: 'submit football -> american football', method: 'POST', path: '/api/submit', body: sub('p1', 'football') },
  { name: 'submit reject short', method: 'POST', path: '/api/submit', body: sub('p1', 'x') },
  { name: 'submit reject empty', method: 'POST', path: '/api/submit', body: sub('p1', '') },
  { name: 'submit wrong day', method: 'POST', path: '/api/submit', body: { ...sub('p1', 'soccer'), date: '2026-11-23' } },
  { name: 'submit unknown prompt', method: 'POST', path: '/api/submit', body: sub('p9', 'soccer') },
  { name: 'submit bad runId', method: 'POST', path: '/api/submit', body: { ...sub('p1', 'soccer'), runId: 'short' } },
  { name: 'submit no playerId', method: 'POST', path: '/api/submit', body: { ...sub('p1', 'soccer'), playerId: undefined } },

  { name: 'reveal today', method: 'GET', path: '/api/reveal?date=2026-11-24' },
  { name: 'reveal past', method: 'GET', path: '/api/reveal?date=2026-11-23' },
  { name: 'reveal no date', method: 'GET', path: '/api/reveal' },
  { name: 'popularity today', method: 'GET', path: '/api/answer-popularity?date=2026-11-24' },
  { name: 'popularity past', method: 'GET', path: '/api/answer-popularity?date=2026-11-23' },

  { name: 'complete no proof', method: 'POST', path: '/api/today/complete', body: { date: '2026-11-24', playerId: PLAYER_ID, score: 120, record: true } },
  { name: 'complete wrong day', method: 'POST', path: '/api/today/complete', body: { date: '2026-11-23', playerId: PLAYER_ID, score: 120, record: false } },
  { name: 'complete bad runId', method: 'POST', path: '/api/today/complete', body: { date: '2026-11-24', playerId: PLAYER_ID, score: 120, record: true, runId: 'short', receipts: [] } },

  { name: 'suggest ok', method: 'POST', path: '/api/suggest', body: { playerId: PLAYER_ID, text: 'name a fish that is not a fish' } },
  { name: 'suggest empty', method: 'POST', path: '/api/suggest', body: { playerId: PLAYER_ID, text: '' } },
  { name: 'announcement vote', method: 'POST', path: '/api/announcements/vote', body: { id: 'a1', choice: 'yes', playerId: PLAYER_ID } },
  { name: 'announcement current', method: 'GET', path: '/api/announcements/current' },
  { name: 'calibration closed', method: 'POST', path: '/api/calibration', body: {} },
  { name: 'party rooms gone', method: 'POST', path: '/api/party/rooms', body: {} },
  { name: 'party activity', method: 'GET', path: '/api/party/activity' },
  { name: 'party token unverified', method: 'GET', path: '/api/party/token' },
  { name: 'unlock unknown session', method: 'POST', path: '/api/unlock', body: { sessionId: 'cs_nope', idToken: 'x' } },
  { name: 'restore no identity', method: 'POST', path: '/api/restore', body: {} },
  { name: 'purchases no auth', method: 'GET', path: '/api/account/purchases' },
  { name: 'progress no auth', method: 'GET', path: '/api/account/progress' },
  { name: 'feedback bad', method: 'POST', path: '/api/feedback', body: { playerId: PLAYER_ID, text: 'x' } },
];

/** Same cases, with a per-run tag on the player id so throttles never leak
 *  between captures. The tag is stored with the fixture and reused locally. */
export function makeCases(tag = '') {
  const suffix = tag ? '-' + tag : '';
  return CASES.map((c) => {
    if (!c.body || !c.body.playerId) return c;
    return { ...c, body: { ...c.body, playerId: c.body.playerId + suffix } };
  });
}

function receiptClaims(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const body = token.slice(0, token.lastIndexOf('.'));
  let payload = null;
  try { payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); } catch { return { malformed: true }; }
  const { issuedAt, ...claims } = payload;
  // issuedAt is a clock value, not a fact: keep its type and drop the value.
  return { ...claims, issuedAtIsNumber: typeof issuedAt === 'number', sigBytes: Buffer.from(token.slice(token.lastIndexOf('.') + 1), 'base64url').length };
}

const tierHistogram = (answers) => {
  const h = {};
  for (const a of answers) h[a.tier] = (h[a.tier] || 0) + 1;
  return h;
};

/** Reduce a response to the facts that must match on both deployments. */
export function normalise(name, status, body) {
  const out = { status };
  if (!body || typeof body !== 'object') return { ...out, raw: String(body).slice(0, 40) };

  if (status >= 400) {
    if (body.error) out.error = body.error;
    if (body.code) out.code = body.code;
    if (name.startsWith('calibration')) {
      out.enabled = body.enabled;
      out.accepting = body.accepting;
    }
    return out;
  }

  if (name === 'today' || name === 'today?date ignored') {
    out.date = body.date;
    out.dayNumber = body.dayNumber;
    out.resetsAt = body.resetsAt;
    out.prompts = (body.prompts || []).map((p) => p.id + ':' + p.text);
    return out;
  }

  if (name.startsWith('submit ')) {
    out.accepted = body.accepted;
    if (body.answer !== undefined) out.answer = body.answer;
    if (body.tier !== undefined) out.tier = body.tier;
    if (body.score !== undefined) out.score = body.score;
    if (body.quip !== undefined) out.quip = body.quip;
    out.receipt = receiptClaims(body.receipt);
    return out;
  }

  if (name === 'reveal today') {
    out.date = body.date;
    out.prompts = (body.prompts || []).map((p) => ({
      id: p.id,
      text: p.text,
      answers: p.answers.length,
      tiers: tierHistogram(p.answers),
      top: p.answers.slice(0, 3).map((a) => a.answer + '|' + a.tier + '|' + a.score),
    }));
    return out;
  }

  if (name === 'popularity today') {
    out.date = body.date;
    out.prompts = Object.entries(body.prompts || {}).map(([id, counts]) => ({
      id,
      answers: Object.keys(counts).length,
      total: Object.values(counts).reduce((a, b) => a + b, 0),
    }));
    return out;
  }

  if (name.startsWith('complete ')) {
    out.sample = body.sample;
    out.betterThan = body.betterThan;
    out.dist = Array.isArray(body.dist) ? 'histogram:' + body.dist.length : body.dist;
    return out;
  }

  if (name === 'announcement current') {
    out.announcement = body.announcement;
    out.hasExpiry = typeof body.expiresAt === 'string';
    return out;
  }

  if (name === 'party activity') { out.players = body.players; return out; }
  if (name === 'party token unverified') { out.error = body.error; out.code = body.code; return out; }
  if (name === 'suggest ok' || name === 'suggest empty') { out.ok = body.ok; if (body.reason) out.reason = body.reason; return out; }
  if (name === 'feedback bad') { out.error = body.error; return out; }

  return out;
}
