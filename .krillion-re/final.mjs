
const UA = { 'user-agent': 'Mozilla/5.0', accept: 'application/vnd.github+json' };
(async () => {
  const g = await fetch('https://api.github.com/users/krillionioio/gists', { headers: UA });
  const gt = await g.text();
  console.log('gists', g.status, gt.slice(0, 200));

  for (const repo of ['quxlzx/krillion-llm', 'StruggleYang/krillion-dataset']) {
    const r = await fetch('https://api.github.com/repos/' + repo + '/readme', { headers: { ...UA, accept: 'application/vnd.github.raw' } });
    const t = await r.text();
    console.log('\n=== ' + repo + ' ' + r.status + ' ===');
    console.log(t.slice(0, 900).replace(/\n{2,}/g, '\n'));
  }
})();
