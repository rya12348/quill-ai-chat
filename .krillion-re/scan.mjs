
const UA = { 'user-agent': 'Mozilla/5.0', accept: 'application/vnd.github+json' };
(async () => {
  const all = [];
  for (let p = 1; p <= 4; p++) {
    const r = await fetch('https://api.github.com/search/repositories?q=krillion+in:name&per_page=100&page=' + p, { headers: UA });
    const j = await r.json();
    if (!j.items) { console.log('page', p, j.message); break; }
    all.push(...j.items);
    await new Promise(r => setTimeout(r, 1500));
  }
  console.log('total scanned', all.length);
  const interesting = all.filter(it => /dive|trivia|ocean|daily|next|rarity|guess|answer/i.test((it.description || '') + ' ' + it.name));
  for (const it of interesting) console.log('  ', it.full_name.padEnd(40), '|', (it.description || '').slice(0, 70), '|', it.language, '|', it.updated_at.slice(0, 10));
  console.log('interesting', interesting.length);
})();
