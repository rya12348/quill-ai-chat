
import { readFileSync } from 'node:fs';
const t = readFileSync('C:/Users/DELL/ai-chat/krillion-local/site/pages/faq.html', 'utf8')
  .replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
console.log('FAQ length', t.length);
for (const m of t.matchAll(/.{80}\bkp\b.{120}/gi)) console.log('...', m[0]);
console.log('--- tail ---');
console.log(t.slice(-1200));
