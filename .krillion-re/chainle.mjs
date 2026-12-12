
(async () => {
  for (const u of ['https://chainle.io/', 'https://chainle.io/faq', 'https://chainle.io/privacy']) {
    try {
      const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0' } });
      const t = await r.text();
      const social = [...new Set(t.match(/https?:\/\/(?:x|twitter|github|instagram|tiktok|bsky)\.com\/[A-Za-z0-9_.@-]+/g) || [])];
      const mails = [...new Set(t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [])];
      const ext = [...new Set([...t.matchAll(/href="(https?:\/\/[^"]+)"/g)].map(m => m[1]))].filter(l => !l.includes('chainle.io')).slice(0, 10);
      console.log('\n' + u, r.status, t.length);
      console.log('  social:', social.join(' ') || 'none');
      console.log('  mail:', mails.join(' ') || 'none');
      console.log('  links:', ext.join(' '));
    } catch (e) { console.log('ERR', u, e.message.slice(0, 60)); }
  }
})();
