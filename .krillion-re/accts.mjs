
const UA = { 'user-agent': 'Mozilla/5.0', accept: 'application/vnd.github+json' };
(async () => {
  const accounts = ['krillion-io', 'krilliongame', 'krillion-tech', 'KrillionSolutions', 'krillion', 'krillionioio', 'krillion2026', 'krilliongame'];
  for (const a of [...new Set(accounts)]) {
    try {
      const r = await fetch('https://api.github.com/users/' + a + '/repos?per_page=100&sort=updated', { headers: UA });
      const j = await r.json();
      if (!Array.isArray(j)) { console.log(a, '->', j.message); continue; }
      console.log(a + ' (' + j.length + '):', j.map(x => x.full_name + ' [' + x.language + ', ' + x.updated_at.slice(0, 10) + '] ' + (x.description || '').slice(0, 50)).join(' | ') || 'none');
    } catch (e) { console.log(a, 'ERR', e.message.slice(0, 40)); }
    await new Promise(r => setTimeout(r, 900));
  }
})();
