
const B='http://127.0.0.1:8787';
async function g(p,h={}){const r=await fetch(B+p,{headers:h});return r.status+' '+JSON.stringify(await r.text()).slice(0,220);}
async function s(p,b,h={}){const r=await fetch(B+p,{method:'POST',headers:{'content-type':'application/json',...h},body:JSON.stringify(b)});return r.status+' '+JSON.stringify(await r.text()).slice(0,220);}
(async()=>{
  console.log('health      ', await g('/health'));
  console.log('today       ', await g('/api/today'));
  console.log('submit soccer', await s('/api/submit',{date:'2026-11-24',playerId:'p1',runId:'1234567890abcdef',promptId:'p1',answer:'soccer'}));
  console.log('submit eton  ', await s('/api/submit',{date:'2026-11-24',playerId:'p1',runId:'1234567890abcdef',promptId:'p1',answer:'eton wall game'}));
  console.log('submit typo  ', await s('/api/submit',{date:'2026-11-24',playerId:'p1',runId:'1234567890abcdef',promptId:'p1',answer:'socccer'}));
  console.log('submit junk  ', await s('/api/submit',{date:'2026-11-24',playerId:'p1',runId:'1234567890abcdef',promptId:'p1',answer:'x'}));
  console.log('submit futbol', await s('/api/submit',{date:'2026-11-24',playerId:'p1',runId:'1234567890abcdef',promptId:'p1',answer:'futbol'}));
  console.log('reveal bad   ', await g('/api/reveal?date=2026-11-23'));
  console.log('reveal ok    ', (await g('/api/reveal?date=2026-11-24')).slice(0,120));
  console.log('complete rec ', await s('/api/today/complete',{date:'2026-11-24',playerId:'p1',score:120,record:false}));
})();
