
const fs=require('fs');
fs.mkdirSync('C:/Users/DELL/ai-chat/krillion-local/docs',{recursive:true});
const src='C:/Users/DELL/.deepai-code/userdata/browser-artifacts/';
const map={
 'browser-screenshot-127-0-0-1-mwvj82m5-313db786.png':'start.png',
 'browser-screenshot-127-0-0-1-mwvj8xfh-ef6556a6.png':'round-1-krillion.png',
 'browser-screenshot-127-0-0-1-mwvjaamh-30cfeea8.png':'surface-report.png'
};
for(const [from,to] of Object.entries(map)) fs.copyFileSync(src+from,'C:/Users/DELL/ai-chat/krillion-local/docs/'+to);
console.log(fs.readdirSync('C:/Users/DELL/ai-chat/krillion-local/docs').join('\n'));
