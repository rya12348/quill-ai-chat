
const paths = [
  '/_next/prerender-manifest.json',
  '/_next/routes-manifest.json',
  '/_next/server/pages-manifest.json',
  '/_next/server/middleware-manifest.json',
  '/_next/server/app-paths-manifest.json',
  '/_next/static/chunks/pages/_app.js',
  '/_next/server/chunks/1.js',
  '/_next/app-build-manifest.json',
  '/_next/build-manifest.json',
  '/_next/server/app/page.js',
  '/_next/server/app/api/submit/route.js',
  '/_next/server/app/api/submit/route.js.nft.json',
];
(async () => {
  for (const p of paths) {
    try {
      const r = await fetch('https://krillion.io' + p, { headers: { 'user-agent': 'Mozilla/5.0' } });
      const t = await r.text();
      console.log(String(r.status).padEnd(4), p.padEnd(44), String(t.length).padStart(6), t.slice(0, 50).replace(/\s+/g, ' '));
    } catch (e) { console.log('ERR', p, e.message.slice(0, 40)); }
  }
})();
