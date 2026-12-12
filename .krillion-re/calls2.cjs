
const fs=require('fs'),path=require('path');
const dir='.krillion-re/chunks';
const want=['/api/unlock','/api/restore','/api/packs/','/api/announcements/vote','/api/feedback','/api/account/progress','/api/account/purchases','/api/unlimited','/api/party/token','/api/party/activity','/api/announcements/current'];
for(const f of fs.readdirSync(dir)){
  const s=fs.readFileSync(path.join(dir,f),'utf8');
  for(const w of want){
    let i=s.indexOf(w);
    if(i<0) continue;
    const win=s.slice(Math.max(0,i-380),i+520).replace(/\s+/g,' ');
    console.log('\n### '+w+'  ['+f+']');
    console.log(win);
  }
}
