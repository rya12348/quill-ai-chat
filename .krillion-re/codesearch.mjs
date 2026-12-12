
const q = encodeURIComponent('"One in a Krillion" count:100');
const urls = [
  'https://sourcegraph.com/.api/search/stream?q=' + q + '&v=V3&t=literal',
  'https://sourcegraph.com/search/stream?q=' + q + '&v=V3&t=literal',
];
(async () => {
  for (const u of urls) {
    try {
      const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0', accept: 'text/event-stream' } });
      const t = await r.text();
      console.log(u.slice(0, 60), r.status, t.slice(0, 500).replace(/\s+/g, ' '));
    } catch (e) { console.log('ERR', u.slice(0, 40), e.message.slice(0, 80)); }
  }
  for (const u of ['https://github.com/search?q=%22One+in+a+Krillion%22&type=code', 'https://api.github.com/search/code?q=krillion+in:file']) {
    try {
      const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0', accept: 'application/vnd.github+json' } });
      const t = await r.text();
      console.log('\n' + u.slice(0, 55), r.status, t.slice(0, 260).replace(/\s+/g, ' '));
    } catch (e) { console.log('ERR gh', e.message.slice(0, 80)); }
  }
})();
