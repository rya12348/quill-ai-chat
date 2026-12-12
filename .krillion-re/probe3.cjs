
const BASE='https://krillion.io';
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const base={'content-type':'application/json','user-agent':UA,'accept':'application/json'};
async function post(p,body,h={}){const r=await fetch(BASE+p,{method:'POST',headers:{...base,...h},body:JSON.stringify(body)});return r.status+' '+JSON.stringify((await r.text()).slice(0,260));}
async function get(p,h={}){const r=await fetch(BASE+p,{headers:{...base,...h}});return r.status+' '+JSON.stringify((await r.text()).slice(0,260));}
(async()=>{
  const O={'origin':BASE};
  console.log('submit no origin      ', await post('/api/submit',{date:'2026-11-24',playerId:'p-noorigin',runId:'1234567890123456',promptId:'p1',answer:'soccer'},{}));
  console.log('submit bad origin     ', await post('/api/submit',{date:'2026-11-24',playerId:'p-badorigin',runId:'1234567890123456',promptId:'p1',answer:'soccer'},{'origin':'http://localhost:8787'}));
  console.log('submit wrong date     ', await post('/api/submit',{date:'2026-11-23',playerId:'p-d',runId:'1234567890123456',promptId:'p1',answer:'soccer'},O));
  console.log('submit bad promptId   ', await post('/api/submit',{date:'2026-11-24',playerId:'p-d',runId:'1234567890123456',promptId:'p8',answer:'soccer'},O));
  console.log('submit bad runId      ', await post('/api/submit',{date:'2026-11-24',playerId:'p-d',runId:'short',promptId:'p1',answer:'soccer'},O));
  console.log('submit no playerId    ', await post('/api/submit',{date:'2026-11-24',runId:'1234567890123456',promptId:'p1',answer:'soccer'},O));
  console.log('submit bad json       ', await (async()=>{const r=await fetch(BASE+'/api/submit',{method:'POST',headers:{...base,...O},body:'{'});return r.status+' '+JSON.stringify((await r.text()).slice(0,200));})());
  console.log('party rooms           ', await get('/api/party/rooms'));
  console.log('party rooms POST      ', await post('/api/party/rooms',{}));
  console.log('party token GET       ', await get('/api/party/token'));
  console.log('suggest empty         ', await post('/api/suggest',{playerId:'p1',text:''},O));
  console.log('feedback shape        ', await post('/api/feedback',{playerId:'p1',text:'x'},O));
  console.log('unlock shape          ', await post('/api/unlock',{sessionId:'cs_test',idToken:'x'},O));
  console.log('packs unlock shape    ', await post('/api/packs/movies/unlock',{sessionId:'cs_test',idToken:'x'},O));
  console.log('restore shape         ', await post('/api/restore',{idToken:'x'},O));
  console.log('announce vote shape   ', await post('/api/announcements/vote',{id:'a1',choice:'yes',playerId:'p1'},O));
})();
