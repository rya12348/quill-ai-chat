
(async () => {
  const r = await fetch('https://crt.sh/?q=%25.krillion.io&output=json');
  const rows = await r.json();
  const names = new Set();
  for (const row of rows) for (const n of String(row.name_value).split('\n')) names.add(n.trim().toLowerCase());
  console.log('cert names:', [...names].sort().join(', '));
  console.log('count', names.size);
})();
