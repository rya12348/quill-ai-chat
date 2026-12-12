// krillion-worlds — localhost for the pack-world code.
// This server does one thing: it lists the code in ./code and hands it back as
// text. Nothing here runs the game; the client files are sources to read.

import http from 'node:http'
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs'
import { join, dirname, relative, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = dirname(fileURLToPath(import.meta.url))
const PUBLIC = join(ROOT, 'public')
const CODE = join(ROOT, 'code')
const PORT = Number(process.env.PORT || 8790)

const TEXT = new Set(['.js', '.mjs', '.css', '.html', '.json', '.md', '.txt'])
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' }

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (TEXT.has(extname(entry.name))) out.push(full)
  }
  return out
}

function listing() {
  return walk(CODE)
    .map((full) => {
      const rel = relative(ROOT, full).replace(/\\/g, '/')
      return { path: rel, bytes: statSync(full).size, lines: readFileSync(full, 'utf8').split('\n').length }
    })
    .sort((a, b) => a.path.localeCompare(b.path))
}

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')

  if (url.pathname === '/api/tree') return json(res, 200, { files: listing() })

  if (url.pathname === '/api/file') {
    const wanted = url.searchParams.get('p') || ''
    const target = join(ROOT, wanted)
    if (!target.startsWith(CODE) || !existsSync(target) || !TEXT.has(extname(target))) {
      return json(res, 404, { error: 'Not found' })
    }
    res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
    return res.end(readFileSync(target))
  }

  const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
  const target = join(PUBLIC, file)
  if (target.startsWith(PUBLIC) && existsSync(target)) {
    res.writeHead(200, { 'content-type': MIME[extname(target)] || 'application/octet-stream' })
    return res.end(readFileSync(target))
  }

  json(res, 404, { error: 'Not found' })
})

server.listen(PORT, '127.0.0.1', () => console.log('krillion code  http://127.0.0.1:' + PORT))
