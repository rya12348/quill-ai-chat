
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const SRC = 'C:/Users/DELL/ai-chat/krillion-local';
const DST = 'C:/Users/DELL/ai-chat/krillion-next';
for (const d of ['app/api','lib','data','app/components']) fs.mkdirSync(path.join(DST,d), {recursive:true});

// --- lib: same engines, ESM .js, imports rewritten ---
for (const name of ['core','receipts','bank']) {
  let code = fs.readFileSync(path.join(SRC,'lib',name+'.mjs'),'utf8');
  if (name === 'bank') code = code.replace("from './core.mjs'", "from './core.js'");
  fs.writeFileSync(path.join(DST,'lib',name+'.js'), code);
  console.log('lib/'+name+'.js', code.length);
}

// --- data: reuse the captured decks ---
for (const f of fs.readdirSync(path.join(SRC,'data')).filter(f=>f.endsWith('.json.gz'))) {
  fs.copyFileSync(path.join(SRC,'data',f), path.join(DST,'data',f));
  console.log('data/'+f, fs.statSync(path.join(DST,'data',f)).size);
}
console.log('done');
