// Play one complete day through the local API, end to end, and print every
// request/response pair. This is the same sequence the browser client runs.
//
//   node dive.mjs            # a perfect run (7 krillion picks)
//   node dive.mjs --mixed    # a human-ish run

import { writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const BASE = process.env.BASE || 'http://127.0.0.1:8787';

const call = async (method, path, body) => {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = text.slice(0, 80); }
  return { status: res.status, body: parsed };
};

const today = (await call('GET', '/api/today')).body;
const playerId = 'dive-' + Math.random().toString(36).slice(2, 8);
const runId = randomUUID();

console.log('GET  /api/today -> ' + today.date + ' (day #' + today.dayNumber + '), resets ' + today.resetsAt);
console.log('player ' + playerId + '   run ' + runId);
console.log('');

// Pull one answer per prompt from the public sheet, so the picks are real
// bank entries rather than guesses.
const sheet = (await call('GET', '/api/reveal?date=' + today.date)).body;
const mixed = process.argv.includes('--mixed');

const picks = today.prompts.map((p, i) => {
  const answers = sheet.prompts[i].answers;
  const krillion = answers.find((a) => a.tier === 'krillion');
  const plankton = answers.find((a) => a.tier === 'plankton');
  const choice = mixed && i % 2 === 1 ? plankton : krillion;
  return { prompt: p, answer: choice.answer, tier: choice.tier };
});

const receipts = [];
let total = 0;

for (const pick of picks) {
  const res = await call('POST', '/api/submit', {
    date: today.date,
    playerId,
    runId,
    promptId: pick.prompt.id,
    answer: pick.answer.toLowerCase(),
  });
  const b = res.body;
  receipts.push(b.receipt);
  total += b.score || 0;
  const claim = JSON.parse(Buffer.from(b.receipt.slice(0, b.receipt.lastIndexOf('.')), 'base64url').toString('utf8'));
  console.log('POST /api/submit ' + pick.prompt.id + ' "' + pick.answer.toLowerCase() + '"');
  console.log('  -> ' + res.status + ' ' + JSON.stringify({
    accepted: b.accepted, answer: b.answer, tier: b.tier, score: b.score,
  }) + (b.quip ? '  quip: "' + b.quip + '"' : ''));
  console.log('  receipt ' + JSON.stringify(claim));
}

console.log('');
console.log('run total: ' + total + ' / 700');

const done = await call('POST', '/api/today/complete', {
  date: today.date, playerId, score: total, record: true, runId, receipts,
});
console.log('POST /api/today/complete -> ' + done.status + ' ' + JSON.stringify(done.body));

const replay = await call('POST', '/api/today/complete', {
  date: today.date, playerId, score: total, record: true, runId, receipts,
});
console.log('POST /api/today/complete (same run again) -> ' + replay.status + ' ' + JSON.stringify(replay.body));

const forged = JSON.parse(JSON.stringify(receipts));
forged[0] = forged[0].slice(0, -4) + 'AAAA';
const bad = await call('POST', '/api/today/complete', {
  date: today.date, playerId, score: total, record: true, runId, receipts: forged,
});
console.log('POST /api/today/complete (tampered receipt) -> ' + bad.status + ' ' + JSON.stringify(bad.body));

const short = await call('POST', '/api/today/complete', {
  date: today.date, playerId, score: total, record: true, runId, receipts: receipts.slice(0, 6),
});
console.log('POST /api/today/complete (6 receipts) -> ' + short.status + ' ' + JSON.stringify(short.body));

const look = await call('GET', '/api/answer-popularity?date=' + today.date);
console.log('');
console.log('popularity sample: prompt p1, top 5 by count');
const counts = look.body.prompts.p1;
Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5).forEach(([k, v]) => console.log('  ' + k.padEnd(28) + v));

writeFileSync(new URL('./fixtures/dive.json', import.meta.url), JSON.stringify({
  base: BASE, playerId, runId, date: today.date, total, receipts,
  completion: done.body, transcript: picks.map((p) => ({ id: p.prompt.id, text: p.prompt.text, answer: p.answer, tier: p.tier })),
}, null, 2));
