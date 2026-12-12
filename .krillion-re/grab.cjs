
const base='https://krillion.io';
const paths=[
 '/_next/static/chunks/turbopack-15ml26dbdhvdy.js.map',
 '/_next/static/chunks/06ei2ouz7padc.js.map',
 '/_next/server/app/page.js',
 '/_next/server/middleware-manifest.json',
 '/vercel.json',
 '/.vercel/project.json',
 '/package.json',
 '/next.config.js',
];
(async()=>{
  for(const p of paths){
    try{
      const r=await fetch(base+p,{headers:{'user-agent':'Mozilla/5.0'}});
      const ct=r.headers.get('content-type')||'';
      const body=(await r.text()).slice(0,80).replace(/\s+/g,' ');
      console.log(String(r.status).padEnd(4), p.padEnd(48), ct.split(';')[0].padEnd(24), body);
    }catch(e){ console.log('ERR ', p, e.message); }
  }
  const reqs=[
    ['/api/submit',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({playerId:'x',runId:'aaaaaaaaaaaaaaaaaaaa',date:'2026-11-24',promptId:'p1',answer:{$gt:1}})}],
    ['/api/today/complete',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({playerId:'x',date:'2026-11-24',score:1,record:true,runId:'aaaaaaaaaaaaaaaaaaaa',receipts:[]})}],
  ];
  for(const [u,o] of reqs){
    const r=await fetch(base+u,o);
    console.log(String(r.status).padEnd(4), u.padEnd(30), (await r.text()).slice(0,110).replace(/\s+/g,' '));
  }
})();
