const fs=require('fs'),path=require('path');
const dir='.krillion-re/chunks';
const targets=['/api/today','/api/submit','/api/reveal','/api/answer-popularity','/api/today/complete','/api/calibration','/api/announcements/current','/api/packs/','/api/unlimited','/api/unlock','/api/restore','/api/account/','/api/suggest','/api/feedback'];
let out='';
for(const f of fs.readdirSync(dir)){const s=fs.readFileSync(path.join(dir,f),'utf8');
 for(const t of targets){let i=0;while((i=s.indexOf(t,i))!==-1){
   out+='\n\n===== '+f+' :: '+t+' @'+i+' =====\n'+s.slice(Math.max(0,i-700),i+900);
   i+=t.length;}}}
fs.writeFileSync('.krillion-re/callsites.txt',out);console.log('bytes',out.length);