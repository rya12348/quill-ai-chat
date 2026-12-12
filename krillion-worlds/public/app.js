const $ = (id) => document.getElementById(id);
let files = [];
let current = '';

const tagFor = (p) => (p.endsWith('.css') ? ['CSS', 'css'] : p.endsWith('.html') ? ['HTML', 'html'] : p.endsWith('.json') ? ['JSON', 'json'] : ['MJS', '']);

function paintTree() {
  const tree = $('tree');
  tree.innerHTML = '';
  for (const f of files) {
    const [label, cls] = tagFor(f.path);
    const b = document.createElement('button');
    b.className = 'file' + (f.path === current ? ' on' : '');
    b.innerHTML = '<span class="tag ' + cls + '">' + label + '</span><span class="path">' + f.path.replace(/^code\//, '') + '</span>';
    b.onclick = () => open(f.path);
    tree.appendChild(b);
  }
}

async function open(path) {
  current = path;
  paintTree();
  $('path').textContent = path;
  const text = await fetch('/api/file?p=' + encodeURIComponent(path)).then((r) => r.text());
  const lines = text.split('\n');
  const f = files.find((x) => x.path === path);
  $('meta').textContent = lines.length + ' lines · ' + (f ? f.bytes : text.length) + ' B';
  const code = $('code');
  code.textContent = '';
  const frag = document.createDocumentFragment();
  lines.forEach((line, i) => {
    const span = document.createElement('span');
    span.className = 'ln';
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = String(i + 1);
    span.appendChild(n);
    span.appendChild(document.createTextNode(line));
    frag.appendChild(span);
  });
  code.appendChild(frag);
  code.parentElement.scrollTop = 0;
}

async function boot() {
  const data = await fetch('/api/tree').then((r) => r.json());
  files = data.files;
  const total = files.reduce((a, f) => a + f.lines, 0);
  $('sub').textContent = files.length + ' files · ' + total.toLocaleString() + ' lines · server at /api/packs, client in code/client';
  const first = files.find((f) => f.path.endsWith('server.mjs')) || files[0];
  open(first.path);
}

boot();
