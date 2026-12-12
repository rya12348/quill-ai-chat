
const UA = { 'user-agent': 'Mozilla/5.0' };
const hosts = ['www.krillion.io','app.krillion.io','dev.krillion.io','staging.krillion.io','beta.krillion.io','preview.krillion.io','admin.krillion.io','api.krillion.io','shop.krillion.io','krillion.vercel.app','krillion-io.vercel.app','krillion-daily.vercel.app','krillion-game.vercel.app'];
(async () => {
  for (const h of hosts) {
    try {
      const r = await fetch('https://' + h + '/', { headers: UA, redirect: 'manual' });
      const t = r.status === 200 ? await r.text() : '';
      console.log(String(r.status).padEnd(3), h.padEnd(26), (r.headers.get('server') || '').padEnd(12), t.length, (t.match(/<title>([^<]*)<\/title>/) || [])[1] || '');
    } catch (e) { console.log('ERR', h.padEnd(26), e.message.slice(0, 40)); }
  }
  // certificate transparency the current way
  for (const u of ['https://crt.sh/?q=krillion.io&output=json','https://crt.sh/json?q=krillion.io','https://api.certspotter.com/v1/issuances?domain=krillion.io&include_subdomains=true&expand=dns_names']) {
    try {
      const r = await fetch(u, { headers: UA });
      const t = await r.text();
      console.log('CT', r.status, u.slice(8, 40), t.slice(0, 300).replace(/\s+/g,' '));
    } catch (e) { console.log('CT ERR', u, e.message.slice(0,60)); }
  }
})();
