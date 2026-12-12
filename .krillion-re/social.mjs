
const UA = { 'user-agent': 'Mozilla/5.0' };
(async () => {
  const hn = await fetch('https://hn.algolia.com/api/v1/search?query=krillion&hitsPerPage=20', { headers: UA });
  const hj = await hn.json();
  console.log('HN hits', hj.nbHits);
  for (const h of hj.hits.slice(0, 12)) {
    console.log('  ', (h.title || h.story_title || h.comment_text || '').slice(0, 90).replace(/\s+/g, ' '), '|', h.url || '', '| by', h.author, h.created_at?.slice(0, 10));
  }

  const rd = await fetch('https://www.reddit.com/search.json?q=krillion&limit=25&sort=relevance', { headers: UA });
  console.log('\nreddit', rd.status);
  if (rd.ok) {
    const rj = await rd.json();
    for (const c of rj.data.children.slice(0, 12)) {
      console.log('  ', c.data.subreddit, '|', c.data.title.slice(0, 80), '|', c.data.url_overridden_by_dest || '');
    }
  }

  for (const u of ['https://api.github.com/search/repositories?q=krillion+topic:game&per_page=5']) {
    const r = await fetch(u, { headers: { ...UA, accept: 'application/vnd.github+json' } });
    const j = await r.json();
    console.log('\ngh topic', j.total_count);
    for (const it of (j.items || [])) console.log('  ', it.full_name, '|', (it.description || '').slice(0, 60));
  }
})();
