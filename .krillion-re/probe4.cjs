
const BASE='https://krillion.io';
const H={'content-type':'application/json','origin':BASE,'user-agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36','accept':'application/json'};
const run='1234567890abcdef';
async function s(answer,pid='p1'){const r=await fetch(BASE+'/api/submit',{method:'POST',headers:H,body:JSON.stringify({date:'2026-11-24',playerId:'probe-raw',runId:run,promptId:pid,answer})});const t=await r.text();console.log(JSON.stringify(answer).padEnd(24),r.status,t.slice(0,240));}
(async()=>{
  await s('x');
  await s('zzzzzz');
  await s('quidditch');
  await s('soccer');
  await s('eton wall game');   // same prompt, better answer
  await s('tablet','p7');
  await s('');
})();
