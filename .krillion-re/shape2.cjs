
const fs=require('fs');
const pp=JSON.parse(fs.readFileSync('.krillion-re/api/pop_today.json','utf8'));
console.log('pop keys:',Object.keys(pp));
console.log('date',pp.date,'asOf',pp.asOf);
const P=pp.prompts;
console.log('prompts type',Array.isArray(P)?'array':typeof P);
if(P&&!Array.isArray(P)){for(const [k,v] of Object.entries(P)){console.log(' ',k,typeof v, Array.isArray(v)?'len '+v.length:Object.keys(v||{}).length, JSON.stringify(v).slice(0,300));}}
else {for(const it of P.slice(0,3)) console.log(' item',JSON.stringify(it).slice(0,300));}
