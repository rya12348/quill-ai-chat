
const UA = { 'user-agent': 'Mozilla/5.0' };
const B = 'https://krillion.io';
const tests = [
  '/_next/static/chunks/06ei2ouz7padc.js',
  '/_next/static/chunks/06ei2ouz7padc.js.map',
  '/_next/static/chunks/zzz-nope-does-not-exist.js.map',
  '/_next/static/chunks/zzz-nope-does-not-exist.js',
  '/_next/static/chunks/random.map',
  '/_next/static/media/nope.map',
];
(async () => {
  for (const p of tests) {
    const r = await fetch(B + p, { headers: UA });
    const t = await r.text();
    console.log(String(r.status).padEnd(4), p.padEnd(52), String(t.length).padStart(6), '|', (r.headers.get('x-vercel-error') || r.headers.get('x-vercel-id') || '-'), '|', t.slice(0, 40).replace(/\s+/g, ' '));
  }
})();
