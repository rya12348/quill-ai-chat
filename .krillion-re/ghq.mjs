
const UA = { 'user-agent': 'Mozilla/5.0', accept: 'application/vnd.github+json' };
const queries = [
  'krillion.io',
  '"krillion" daily dive',
  'krillion in:readme',
  '"krillion.io" in:readme',
  'daily dive in:name,description',
  'puffer party',
];
(async () => {
  for (const q of queries) {
    try {
      const r = await fetch('https://api.github.com/search/repositories?q=' + encodeURIComponent(q) + '&per_page=10&sort=updated', { headers: UA });
      const j = await r.json();
      console.log('\n' + q + '  ->', j.total_count ?? j.message);
      for (const it of (j.items || []).slice(0, 8)) console.log('   ', it.full_name, '|', (it.description || '').slice(0, 60), '|', it.language, '|', it.updated_at.slice(0, 10));
    } catch (e) { console.log('ERR', q, e.message.slice(0, 60)); }
    await new Promise(r => setTimeout(r, 1200));
  }
})();
