// Exercise the endpoints that are not part of the daily dive: identity,
// progress sync, purchases, party gate, suggestions, the completion limiter.

import { randomUUID } from 'node:crypto';

const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const call = async (method, path, body, headers = {}) => {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed; try { parsed = JSON.parse(text); } catch { parsed = text.slice(0, 60); }
  return { status: res.status, body: parsed };
};
const show = (label, r, keep = 160) =>
  console.log(label.padEnd(42) + r.status + '  ' + JSON.stringify(r.body).slice(0, keep));

const token = (await call('POST', '/api/account/token', { id: 'demo-player' })).body.token;
const auth = { authorization: 'Bearer ' + token };
console.log('identity token minted: ' + token.slice(0, 28) + '...   signed, 30-day validity\n');

show('GET  progress  (no auth)', await call('GET', '/api/account/progress'));
show('GET  progress  (auth)', await call('GET', '/api/account/progress', null, auth));
show('POST progress  save a run', await call('POST', '/api/account/progress', {
  records: [{ kind: 'daily', scope: 'daily', game: 132, score: 640, tiers: ['krillion', 'rare'], prompts: ['p1', 'p2'] }],
}, auth));
const prog = await call('GET', '/api/account/progress', null, auth);
console.log('     stored: ' + JSON.stringify(prog.body.records));

show('GET  purchases (auth, empty)', await call('GET', '/api/account/purchases', null, auth));
const checkout = await call('POST', '/api/checkout', { pack: 'classic' }, auth);
show('POST checkout (local-only route)', checkout);
show('POST unlock  (unknown session)', await call('POST', '/api/unlock', { sessionId: 'cs_nope' }, auth));
const unlocked = await call('POST', '/api/unlock', { sessionId: checkout.body.sessionId }, auth);
show('POST unlock  (real session)', unlocked, 90);
console.log('     token prefix is cs_: ' + /^cs_[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(unlocked.body.token));
show('GET  purchases after unlock', await call('GET', '/api/account/purchases', null, auth), 90);
show('POST restore (bad identity)', await call('POST', '/api/restore', { idToken: 'not-a-token' }));
show('POST restore (good identity)', await call('POST', '/api/restore', { idToken: token }), 90);

console.log('');
show('GET  party token (no challenge)', await call('GET', '/api/party/token'), 140);
show('GET  party token (challenge solved)', await call('GET', '/api/party/token', null, { 'x-party-guest': 'guest-1' }), 90);
show('POST party rooms', await call('POST', '/api/party/rooms', {}));
show('GET  party activity', await call('GET', '/api/party/activity'));

console.log('');
show('POST suggest', await call('POST', '/api/suggest', { playerId: 'demo-player', text: 'name a country with no rivers' }));
show('POST feedback', await call('POST', '/api/feedback', { playerId: 'demo-player', text: 'the local build is identical' }));
show('GET  announcements/current', await call('GET', '/api/announcements/current'));
show('POST announcements/vote', await call('POST', '/api/announcements/vote', { id: 'a1', choice: 'yes', playerId: 'demo-player' }));

// The completion limiter: three recorded runs per player per day, then 429.
console.log('\ncompletion limiter (3 per player per day):');
const day = (await call('GET', '/api/today')).body;
const sheet = (await call('GET', '/api/reveal?date=' + day.date)).body;
const playerId = 'limiter-' + Math.random().toString(36).slice(2, 7);
for (let n = 1; n <= 4; n++) {
  const runId = randomUUID();
  const receipts = [];
  let total = 0;
  for (let i = 0; i < 7; i++) {
    const answer = sheet.prompts[i].answers.find((a) => a.tier === 'krillion').answer;
    const s = await call('POST', '/api/submit', { date: day.date, playerId, runId, promptId: 'p' + (i + 1), answer });
    receipts.push(s.body.receipt);
    total += s.body.score;
  }
  const done = await call('POST', '/api/today/complete', { date: day.date, playerId, score: total, record: true, runId, receipts });
  console.log('  run ' + n + '  ' + done.status + '  ' + JSON.stringify(done.body).slice(0, 120));
}
