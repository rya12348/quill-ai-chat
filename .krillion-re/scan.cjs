const fs=require('fs'),path=require('path');
const dir='.krillion-re/chunks';
const files=fs.readdirSync(dir);
const pats=[/\/api\/[A-Za-z0-9_\-\/\.${}]*/g];
const hits=new Map();
for(const f of files){const s=fs.readFileSync(path.join(dir,f),'utf8');
  for(const re of pats){let m;while((m=re.exec(s))){const k=m[0];if(!hits.has(k))hits.set(k,new Set());hits.get(k).add(f);} }}
console.log('API STRINGS:');
for(const [k,v] of [...hits].sort()) console.log(' ',k,'<-',[...v].join(','));
console.log('\nSENDBEACON/fetch hits:');
for(const f of files){const s=fs.readFileSync(path.join(dir,f),'utf8');
  for(const kw of ['sendBeacon','navigator.sendBeacon','keepalive','/api/']){
    let i=0;while((i=s.indexOf(kw,i))!==-1){if(kw!=='/api/'){console.log(' ',f,kw,'::',s.slice(Math.max(0,i-200),i+260).replace(/\s+/g,' '));}i+=kw.length;}}}