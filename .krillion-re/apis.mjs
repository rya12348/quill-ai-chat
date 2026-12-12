
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const dir = 'C:/Users/DELL/ai-chat/krillion-local/site';
const files = [];
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(js|html)$/.test(e.name)) files.push(p); } };
walk(dir);
const found = new Set();
for (const f of files) {
  const t = readFileSync(f, 'utf8');
  for (const m of t.matchAll(/"\/api\/[a-zA-Z0-9/_?=&.-]*"|'\/api\/[a-zA-Z0-9/_?=&.-]*'|\`\/api\/[a-zA-Z0-9/_?=&$%{}.-]*\`/g)) {
    found.add(m[0].slice(1, -1));
  }
}
console.log([...found].sort().join('\n'));
console.log('\ncount', found.size);
