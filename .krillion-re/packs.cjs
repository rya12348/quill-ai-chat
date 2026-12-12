
const b='https://krillion.io';
(async()=>{
  for(const p of ['/api/packs','/api/packs/movies','/api/packs/sports','/api/archive','/api/unlimited','/api/unlimited?pack=movies','/api/restore']){
    const r=await fetch(b+p,{headers:{'user-agent':'Mozilla/5.0'}});
    const ct=(r.headers.get('content-type')||'').split(';')[0];
    const t=await r.text();
    console.log(String(r.status).padEnd(4), p.padEnd(24), ct.padEnd(18), t.slice(0,100).replace(/\s+/g,' '));
  }
})();
