
const H={'user-agent':'recon','accept':'application/vnd.github+json'};
const j=async(u)=>{const r=await fetch(u,{headers:H});return {s:r.status,b:await r.json().catch(()=>null)};};
(async()=>{
  const s=await j('https://api.github.com/search/repositories?q=krillion+in:name,description,readme&per_page=15');
  console.log('search:',s.s, s.b?.total_count);
  if(s.b?.items) for(const it of s.b.items) console.log(' -',it.full_name,'|',(it.description||'').slice(0,70));
  // look through the user's repos for any krillion path
  const repos=await j('https://api.github.com/users/rya12348/repos?per_page=100');
  for(const r of (repos.b||[])){
    const t=await j('https://api.github.com/repos/'+r.full_name+'/git/trees/'+(r.default_branch||'main')+'?recursive=1');
    const hits=(t.b?.tree||[]).filter(x=>/krillion/i.test(x.path)).map(x=>x.path);
    if(hits.length) console.log(r.full_name,'->',hits.slice(0,8).join(', '));
  }
  console.log('repo scan done');
})();
