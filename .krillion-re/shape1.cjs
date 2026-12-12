
const fs=require('fs');
const rv=JSON.parse(fs.readFileSync('.krillion-re/api/reveal_today.json','utf8'));
console.log('reveal top keys:', Object.keys(rv));
for(const k of Object.keys(rv)){
  const v=rv[k];
  if(Array.isArray(v)) console.log(' ',k,'array len',v.length,'sample',JSON.stringify(v.slice(0,2)).slice(0,300));
  else if(v&&typeof v==='object') { const ks=Object.keys(v); console.log(' ',k,'object keys',ks.length,ks.slice(0,10)); }
  else console.log(' ',k,'=',String(v).slice(0,200));
}
const pp=rv.prompts;
if(pp){
  for(const [pid,p] of Object.entries(pp)){
    const ks = Array.isArray(p)? 'array:'+p.length : (p&&typeof p==='object'? 'obj keys '+Object.keys(p).length : typeof p);
    console.log('PROMPT',pid,ks, JSON.stringify(p).slice(0,400));
  }
}
