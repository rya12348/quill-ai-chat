
const UA = { 'user-agent': 'Mozilla/5.0' };
const get = async (u, o = {}) => { try { const r = await fetch(u, { headers: UA, ...o }); return { s: r.status, t: await r.text() }; } catch (e) { return { s: 0, t: 'ERR ' + e.message }; } };

(async () => {
  // 1. certificate transparency: every hostname under krillion.io
  const ct = await get('https://crt.sh/?q=%25.krillion.io&output=json');
  const names = new Set();
  try { for (const row of JSON.parse(ct.t)) for (const n of String(row.name_value).split('\n')) names.add(n.trim()); } catch {}
  console.log('crtsh', ct.s, '| hosts:', [...names].join(', ') || '(none)');

  // 2. wayback: any archived asset that looks like source
  const cdx = await get('http://web.archive.org/cdx/search/cdx?url=krillion.io*&output=json&collapse=urlkey&limit=400&filter=statuscode:200');
  let rows = [];
  try { rows = JSON.parse(cdx.t); } catch {}
  const urls = rows.slice(1).map(r => r[2]);
  console.log('wayback rows', urls.length);
  console.log('  .map:', urls.filter(u => u.includes('.map')).slice(0, 10).join(' ') || 'none');
  console.log('  src/:', urls.filter(u => /\/src\/|\/build\/|\.tsx?($|\?)/.test(u)).slice(0, 10).join(' ') || 'none');
  console.log('  chunks:', urls.filter(u => u.includes('/_next/static/chunks/')).length);

  // 3. homepage outbound links (developer identity)
  const home = await get('https://krillion.io');
  const links = [...home.t.matchAll(/href="(https?:\/\/[^"]+)"/g)].map(m => m[1]);
  console.log('outbound:', [...new Set(links)].filter(l => !l.includes('krillion.io')).slice(0, 12).join(' '));
  const social = [...new Set(home.t.match(/https?:\/\/(?:x|twitter|github|instagram|tiktok)\.com\/[A-Za-z0-9_.-]+/g) || [])];
  console.log('social:', social.join(' ') || 'none');

  // 4. DNS TXT
  try {
    const dns = await fetch('https://dns.google/resolve?name=krillion.io&type=TXT');
    const d = await dns.json();
    console.log('txt:', (d.Answer || []).map(a => a.data).join(' | ').slice(0, 300));
  } catch (e) { console.log('dns err', e.message); }
})();
