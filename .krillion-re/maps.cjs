
const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36' };
const CHUNK = '/_next/static/chunks/06ei2ouz7padc.js';
const DPL = 'dpl_6VihiPCXNKV941VNtLNKp7niRG3e';

async function probe(label, url, opts = {}) {
  try {
    const r = await fetch(url, { ...opts, headers: { ...UA, ...(opts.headers || {}) } });
    const t = await r.text();
    console.log(String(r.status).padEnd(4), label.padEnd(34), r.headers.get('content-type') || '', String(t.length).padStart(7), t.slice(0, 60).replace(/\s+/g, ' '));
  } catch (e) { console.log('ERR ', label, e.message); }
}

(async () => {
  const base = 'https://krillion.io';
  const map = base + CHUNK + '.map';
  await probe('plain', map);
  await probe('with dpl', map + '?dpl=' + DPL);
  await probe('trailing slash', map + '/');
  await probe('encoded dot', base + CHUNK + '%2emap');
  await probe('double slash', base + '/_next//static/chunks/06ei2ouz7padc.js.map');
  await probe('HEAD', map, { method: 'HEAD' });
  await probe('range', map, { headers: { range: 'bytes=0-100' } });
  await probe('accept js', map, { headers: { accept: 'application/javascript' } });
  await probe('no _next', base + '/static/chunks/06ei2ouz7padc.js.map');
  await probe('map of css', base + '/_next/static/chunks/05rzx4yxjp9lo.css.map');

  const home = await fetch(base, { headers: UA }).then(r => r.text());
  console.log('\nhome bytes', home.length);
  for (const re of [/<meta[^>]+(?:author|twitter|og:site_name)[^>]*>/gi, /humans\.txt/gi, /rel="canonical"[^>]*/gi]) {
    const m = home.match(re);
    if (m) console.log('meta:', m.slice(0, 4).join(' | ').slice(0, 300));
  }
  const build = home.match(/"buildId":"([^"]+)"/);
  console.log('buildId', build ? build[1] : 'none');

  for (const p of ['/robots.txt', '/humans.txt', '/sitemap.xml', '/.well-known/security.txt']) {
    const r = await fetch(base + p, { headers: UA });
    const t = await r.text();
    console.log(String(r.status).padEnd(4), p.padEnd(26), t.slice(0, 220).replace(/\s+/g, ' '));
  }
})();
