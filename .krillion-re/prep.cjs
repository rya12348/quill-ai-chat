
const fs=require('fs'),zlib=require('zlib'),path=require('path');
const root='C:/Users/DELL/ai-chat/krillion-local';
for(const d of ['lib','public','data','fixtures']) fs.mkdirSync(path.join(root,d),{recursive:true});
function gz(src,dst){
  const raw=fs.readFileSync(src);
  const out=zlib.gzipSync(raw,{level:9});
  fs.writeFileSync(dst,out);
  console.log(path.basename(dst), raw.length+' -> '+out.length);
}
gz('C:/Users/DELL/ai-chat/.krillion-re/api/reveal_today.json', path.join(root,'data/bank-2026-11-24.json.gz'));
gz('C:/Users/DELL/ai-chat/.krillion-re/api/pop_today.json', path.join(root,'data/popularity-2026-11-24.json.gz'));
