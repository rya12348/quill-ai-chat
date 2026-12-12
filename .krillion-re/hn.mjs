
const UA = { 'user-agent': 'Mozilla/5.0' };
(async () => {
  // every HN story pointing at krillion.io, plus its comments
  const s = await fetch('https://hn.algolia.com/api/v1/search?query=krillion.io&restrictSearchableAttributes=url&hitsPerPage=20', { headers: UA });
  const sj = await s.json();
  console.log('stories', sj.nbHits);
  for (const h of sj.hits) console.log(' ', h.objectID, h.created_at.slice(0, 10), (h.title || '').slice(0, 60), '| comments', h.num_comments, '| by', h.author);

  const ids = sj.hits.slice(0, 3).map(h => h.objectID);
  for (const id of ids) {
    const r = await fetch('https://hn.algolia.com/api/v1/items/' + id, { headers: UA });
    const j = await r.json();
    const walk = (n, d = 0) => {
      if (n.text) console.log('   '.repeat(d) + '- ' + n.author + ': ' + n.text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 220));
      for (const c of n.children || []) walk(c, d + 1);
    };
    console.log('\n== item', id, j.title || '');
    walk(j);
  }

  const orgs = await fetch('https://api.github.com/search/users?q=krillion&per_page=20', { headers: { ...UA, accept: 'application/vnd.github+json' } });
  const oj = await orgs.json();
  console.log('\ngh users/orgs', oj.total_count, (oj.items || []).map(u => u.login + ':' + u.type).join(', ').slice(0, 400));
})();
