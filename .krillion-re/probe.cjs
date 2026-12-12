
const BASE='https://krillion.io';
const H={'content-type':'application/json','origin':BASE,'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36','accept':'application/json'};
const crypto=require('crypto');
async function post(p,body){const r=await fetch(BASE+p,{method:'POST',headers:H,body:JSON.stringify(body)});const t=await r.text();return {status:r.status,body:t};}
async function get(p){const r=await fetch(BASE+p,{headers:H});return {status:r.status,body:await r.text()};}
(async()=>{
  const run=crypto.randomUUID();
  const player='probe-node-'+Math.floor(Math.random()*1e6);
  const A={p1:'eton wall game',p2:'san marino',p3:'llanfairpwllgwyngyll',p4:'the irs tapes',p5:'proboscis monkey',p6:'burger king',p7:'medicated cigarette'};
  const receipts=[];let total=0;
  for(let k=1;k<=7;k++){
    const r=await post('/api/submit',{date:'2026-11-24',playerId:player,runId:run,promptId:'p'+k,answer:A['p'+k]});
    const j=JSON.parse(r.body);
    receipts.push(j.receipt);total+=j.score||0;
    console.log('p'+k,r.status,j.accepted,j.tier,j.score,JSON.stringify(j.answer));
  }
  console.log('total',total);
  const full={date:'2026-11-24',playerId:player,score:total,record:true,runId:run,receipts};
  let r=await post('/api/today/complete',full);console.log('complete record=true',r.status,r.body.slice(0,600));
  r=await post('/api/today/complete',full);console.log('complete replay',r.status,r.body.slice(0,300));
  r=await post('/api/today/complete',{...full,receipts:receipts.slice(0,4)});console.log('complete short',r.status,r.body.slice(0,300));
  r=await post('/api/today/complete',{date:'2026-11-24',playerId:player,score:total,record:false});console.log('complete record=false',r.status,r.body.slice(0,300));
  r=await post('/api/today/complete',{...full,runId:'short'});console.log('complete bad runId',r.status,r.body.slice(0,300));
  r=await post('/api/today/complete',{...full,date:'2026-11-23'});console.log('complete wrong date',r.status,r.body.slice(0,300));
  r=await get('/api/reveal?date=2026-11-24');console.log('reveal',r.status,r.body.length);
  r=await get('/api/answer-popularity?date=2026-11-23');console.log('pop yesterday',r.status,r.body.slice(0,150));
  r=await get('/api/answer-popularity?date=2026-11-30');console.log('pop future',r.status,r.body.slice(0,150));
})();
