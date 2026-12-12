// Record the live deployment's answers to the fixture list.
//   node capture.mjs            -> fixtures/live.json
// The day is pinned to the open dive; re-run only while that deck is live.

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeCases, normalise } from './fixtures.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const LIVE = process.env.LIVE || 'https://krillion.io';
const tag = Math.random().toString(36).slice(2, 8);

const HEADERS = {
  'content-type': 'application/json',
  origin: LIVE,
  referer: LIVE + '/',
  accept: 'application/json',
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
};

const cases = makeCases(tag);
const out = [];

for (const c of cases) {
  const started = Date.now();
  let status = 0;
  let parsed = null;
  try {
    const res = await fetch(LIVE + c.path, {
      method: c.method,
      headers: HEADERS,
      body: c.method === 'POST' ? JSON.stringify(c.body ?? {}) : undefined,
    });
    status = res.status;
    const text = await res.text();
    try { parsed = JSON.parse(text); } catch { parsed = { raw: text }; }
  } catch (err) {
    status = -1;
    parsed = { error: 'network: ' + err.message };
  }
  const ms = Date.now() - started;
  out.push({ name: c.name, path: c.path, status, fact: normalise(c.name, status, parsed), ms });
  console.log(String(status).padStart(4), ms + 'ms'.padEnd(7), c.name);
}

mkdirSync(join(ROOT, 'fixtures'), { recursive: true });
writeFileSync(join(ROOT, 'fixtures', 'live.json'), JSON.stringify({
  source: LIVE, tag, capturedAt: new Date().toISOString(), cases: out,
}, null, 2));
console.log('\nwrote fixtures/live.json (' + out.length + ' cases, tag ' + tag + ')');
