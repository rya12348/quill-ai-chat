// Prove the local server answers like the live one.
//
//   node verify.mjs        # compares against fixtures/live.json
//   node verify.mjs --live # re-captures from krillion.io first
//
// Exits non-zero if any fact differs.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { makeCases, normalise } from './fixtures.mjs';

const ROOT = dirname(fileURLToPath(import.meta.url));
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const fixtureFile = join(ROOT, 'fixtures', 'live.json');

if (process.argv.includes('--live')) {
  console.log('re-capturing from live...\n');
  execFileSync(process.execPath, [join(ROOT, 'capture.mjs')], { stdio: 'inherit' });
  console.log('');
}

const fixture = JSON.parse(readFileSync(fixtureFile, 'utf8'));
const cases = makeCases(fixture.tag);

const HEADERS = { 'content-type': 'application/json', accept: 'application/json' };

function diff(expected, actual, path = '') {
  const out = [];
  const t = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
  if (t(expected) !== t(actual)) return [{ path: path || '.', expected, actual }];
  if (Array.isArray(expected)) {
    if (expected.length !== actual.length) out.push({ path: path + '.length', expected: expected.length, actual: actual.length });
    const n = Math.min(expected.length, actual.length);
    for (let i = 0; i < n; i++) out.push(...diff(expected[i], actual[i], path + '[' + i + ']'));
    return out;
  }
  if (expected && typeof expected === 'object') {
    const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
    for (const k of keys) out.push(...diff(expected[k], actual[k], path ? path + '.' + k : k));
    return out;
  }
  if (expected !== actual) {
    // Live popularity counts keep moving while people play. A 2% band keeps the
    // check meaningful without failing on a moving snapshot.
    const tolerant = /^popularity/.test(currentName) && typeof expected === 'number' && typeof actual === 'number';
    if (tolerant && expected > 0 && Math.abs(actual - expected) / expected <= 0.02) return out;
    return [{ path: path || '.', expected, actual }];
  }
  return out;
}

const rows = [];
let failures = 0;
let currentName = '';

for (let i = 0; i < cases.length; i++) {
  const c = cases[i];
  const expected = fixture.cases[i];
  let status = 0;
  let parsed = null;
  try {
    const res = await fetch(BASE + c.path, {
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

  currentName = c.name;
  const actual = normalise(c.name, status, parsed);
  const differences = diff(expected.fact, actual);
  const ok = differences.length === 0;
  if (!ok) failures++;
  rows.push({ name: c.name, path: c.path, status, live: expected.status, ok, differences });

  const mark = ok ? 'PASS' : 'FAIL';
  console.log(mark.padEnd(5), String(status).padEnd(4), c.name);
  if (!ok) {
    for (const d of differences.slice(0, 6)) {
      console.log('       ' + d.path);
      console.log('         live : ' + JSON.stringify(d.expected));
      console.log('         local: ' + JSON.stringify(d.actual));
    }
  }
}

writeFileSync(join(ROOT, 'fixtures', 'last-report.json'), JSON.stringify({
  base: BASE, live: fixture.source, capturedAt: fixture.capturedAt, tag: fixture.tag,
  checkedAt: new Date().toISOString(), total: rows.length, passed: rows.length - failures, failures, rows,
}, null, 2));

console.log('');
console.log((rows.length - failures) + '/' + rows.length + ' facts match ' + fixture.source);
process.exit(failures ? 1 : 0);
