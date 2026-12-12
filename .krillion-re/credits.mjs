
import { readFileSync } from 'node:fs';
const pages = ['faq', 'privacy', 'answer-count', 'account', 'restore'];
for (const p of pages) {
  try {
    const t = readFileSync('C:/Users/DELL/ai-chat/krillion-local/site/pages/' + p + '.html', 'utf8');
    const text = t.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ')
      .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    console.log('\n=== ' + p + ' ===');
    console.log(text.slice(0, 900));
  } catch (e) { console.log(p, 'missing'); }
}
