
async function j(url){const r=await fetch(url,{headers:{'user-agent':'krillion-local-recon','accept':'application/vnd.github+json'}});return {s:r.status,b:await r.json().catch(()=>null)};}
(async()=>{
  const u=await j('https://api.github.com/users/rya12348/repos?per_page=100&sort=updated');
  console.log('user repos status', u.s);
  if(Array.isArray(u.b)) console.log(u.b.map(r=>r.name+'  ('+(r.language||'?')+', '+r.updated_at.slice(0,10)+')').join('\n'));
  else console.log(JSON.stringify(u.b).slice(0,300));
  const s=await j('https://api.github.com/search/repositories?q=krillion&per_page=20');
  console.log('\nsearch krillion status', s.s, 'total', s.b?.total_count);
  if(s.b?.items) console.log(s.b.items.map(r=>r.full_name+'  stars='+r.stargazers_count+'  '+(r.description||'').slice(0,60)).join('\n'));
})();
