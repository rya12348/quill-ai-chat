
const BASE='https://krillion.io';
const H={'content-type':'application/json','origin':BASE,'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36','accept':'application/json'};
async function post(p,body){try{const r=await fetch(BASE+p,{method:'POST',headers:H,body:JSON.stringify(body)});return r.status+' '+JSON.stringify(await r.text()).slice(0,300);}catch(e){return 'ERR '+e.message;}}
async function get(p){try{const r=await fetch(BASE+p,{headers:H});return r.status+' '+JSON.stringify(await r.text()).slice(0,300);}catch(e){return 'ERR '+e.message;}}
(async()=>{
  const tests=[
    ['POST','/api/unlimited',{}],
    ['POST','/api/unlimited',{date:'2026-11-24',playerId:'x'}],
    ['POST','/api/unlock',{}],
    ['POST','/api/unlock',{packId:'geography'}],
    ['POST','/api/restore',{}],
    ['POST','/api/packs/geography/unlock',{}],
    ['POST','/api/packs/movies/unlock',{playerId:'x',packId:'movies'}],
    ['POST','/api/announcements/vote',{}],
    ['POST','/api/announcements/vote',{vote:'up'}],
    ['POST','/api/feedback',{}],
    ['POST','/api/feedback',{text:'hi'}],
    ['POST','/api/suggest',{playerId:'x',text:'a question?'}],
    ['POST','/api/calibration',{}],
    ['POST','/api/calibration',{date:'2026-11-24',playerId:'x',stage:'start'}],
    ['POST','/api/account/progress',{}],
    ['GET','/api/account/progress',null],
    ['GET','/api/account/purchases',null],
    ['POST','/api/party/token',{}],
    ['GET','/api/party/activity',null],
    ['GET','/api/reveal?date=2026-11-23',null],
    ['GET','/api/reveal?date=2026-11-25',null],
    ['GET','/api/reveal',null],
    ['GET','/api/today?date=2026-11-23',null],
  ];
  for(const [m,p,b] of tests){
    const out = m==='POST'? await post(p,b) : await get(p);
    console.log(m.padEnd(4),p.padEnd(34),'->',out);
  }
})();
