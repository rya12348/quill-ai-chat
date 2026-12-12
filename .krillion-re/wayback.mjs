
(async () => {
  const tries = [
    'http://web.archive.org/cdx/search/cdx?url=krillion.io&matchType=domain&filter=original:.*\\.map.*&limit=50&output=json',
    'http://web.archive.org/cdx/search/cdx?url=krillion.io/_next/static/chunks/&matchType=prefix&limit=2000&output=json&collapse=urlkey',
    'http://web.archive.org/cdx/search/cdx?url=krillion.io&matchType=domain&filter=urlkey:.*map.*&limit=50&output=json',
  ];
  for (const u of tries) {
    try {
      const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' } });
      const t = await r.text();
      console.log('\n', u.slice(60, 120), r.status, t.length);
      console.log(t.slice(0, 700).replace(/\s+/g, ' '));
    } catch (e) { console.log('ERR', e.message.slice(0, 80)); }
  }
})();
