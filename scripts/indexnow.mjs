#!/usr/bin/env node
/**
 * Push the site's URLs to IndexNow (Bing, Yandex, Seznam, Naver).
 *
 * Google ignores IndexNow, but Bing and Yandex are a real slice of school
 * traffic and this costs nothing. The key file lives at
 * public/9f2c7ab41d6e53c08b7a2f4e6d1c9b30.txt and must be deployed before
 * this will be accepted.
 *
 *   node scripts/indexnow.mjs          submit everything in both sitemaps
 *   node scripts/indexnow.mjs --dry    print the count, send nothing
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const ORIGIN = 'https://www.inkbrowser.dpdns.org';
const KEY = '9f2c7ab41d6e53c08b7a2f4e6d1c9b30';
const KEY_LOCATION = `${ORIGIN}/${KEY}.txt`;
const SITEMAPS = ['sitemap.xml', 'sitemap-games.xml'];
const ENDPOINT = 'https://api.indexnow.org/indexnow';
const LIMIT = 10_000; // protocol cap per request

const dry = process.argv.includes('--dry');

async function loadSitemap(name) {
  try {
    const res = await fetch(`${ORIGIN}/${name}`, { redirect: 'follow' });
    if (res.ok) return await res.text();
  } catch {
    /* fall through to the local copy */
  }
  try {
    return await readFile(join(process.cwd(), 'public', name), 'utf8');
  } catch {
    return '';
  }
}

const urls = new Set();
for (const name of SITEMAPS) {
  const xml = await loadSitemap(name);
  for (const match of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) urls.add(match[1]);
}

const list = [...urls].slice(0, LIMIT);
console.log(`${list.length} URLs from ${SITEMAPS.length} sitemaps (key ${KEY})`);
if (!list.length) {
  console.error('No URLs found — nothing to submit.');
  process.exit(1);
}
if (dry) {
  console.log('--dry: first 3 would be', list.slice(0, 3).join(' '));
  process.exit(0);
}

const res = await fetch(ENDPOINT, {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify({
    host: new URL(ORIGIN).host,
    key: KEY,
    keyLocation: KEY_LOCATION,
    urlList: list,
  }),
});

// 200 = accepted, 202 = accepted but key still being validated.
const body = await res.text().catch(() => '');
console.log(`IndexNow responded ${res.status} ${res.statusText}${body ? `: ${body.slice(0, 200)}` : ''}`);
if (res.status !== 200 && res.status !== 202) {
  console.error('Submission was not accepted. Check the key file is live at', KEY_LOCATION);
  process.exit(1);
}
