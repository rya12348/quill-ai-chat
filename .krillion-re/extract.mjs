
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = 'C:/Users/DELL/ai-chat/krillion-local/site';
const files = [];
const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(js|html)$/.test(e.name)) files.push(p); } };
walk(dir);

const patterns = {
  hosts: /https?:\/\/[a-zA-Z0-9.-]*krillion[a-zA-Z0-9./_?=&-]*/g,
  github: /github\.com\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)?/g,
  emails: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  party: /\/api\/party\/[a-zA-Z0-9/_-]+/g,
  vercel: /[a-z0-9-]+\.vercel\.app/g,
};
for (const [name, re] of Object.entries(patterns)) {
  const found = new Set();
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(re)) found.add(m[0]);
  }
  console.log('\n' + name + ' (' + found.size + '):');
  console.log([...found].slice(0, 25).join('\n'));
}
