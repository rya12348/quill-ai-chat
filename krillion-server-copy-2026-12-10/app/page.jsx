import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'
import Link from 'next/link'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const ROOT = process.cwd()

function walk(dir, out = []) {
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = join(dir, entry.name)
    if (entry.isDirectory()) walk(rel, out)
    else out.push(rel.replace(/\\/g, '/'))
  }
  return out
}

function sources() {
  const list = []
  if (existsSync(join(ROOT, 'app/api'))) list.push(...walk('app/api'))
  if (existsSync(join(ROOT, 'lib'))) list.push(...walk('lib'))
  for (const f of ['package.json', 'next.config.mjs', 'jsconfig.json', 'README.md']) {
    if (existsSync(join(ROOT, f))) list.push(f)
  }
  return list.sort()
}

const KIND = (p) => (p.endsWith('route.js') ? 'route' : p.startsWith('lib/') ? 'lib' : 'config')

export default async function CodePage({ searchParams }) {
  const params = await searchParams
  const files = sources()
  const wanted = typeof params?.f === 'string' ? params.f : 'app/api/submit/route.js'
  const file = files.includes(wanted) ? wanted : files[0]
  const code = readFileSync(join(ROOT, file), 'utf8')
  const lines = code.split('\n')
  const routes = files.filter((f) => f.endsWith('route.js'))

  return (
    <main className="code">
      <header className="bar">
        <div>
          <div className="kicker">krillion.io · server side</div>
          <h1>localhost source</h1>
          <p className="sub">
            {routes.length} route handlers · {files.length} files ·{' '}
            <Link href="/play">the game at /play</Link> · API at <code>/api/*</code>
          </p>
        </div>
      </header>

      <div className="split">
        <nav className="tree">
          {files.map((f) => (
            <Link
              key={f}
              href={`/?f=${encodeURIComponent(f)}`}
              className={`file${f === file ? ' on' : ''}`}
              prefetch={false}
            >
              <span className={`tag ${KIND(f)}`}>{KIND(f)}</span>
              <span className="path">{f.replace(/^app\/api\//, '').replace(/\/route\.js$/, '')}</span>
            </Link>
          ))}
        </nav>

        <section className="pane">
          <div className="pane-head">
            <span className="path">{file}</span>
            <span className="dim">{lines.length} lines · {statSync(join(ROOT, file)).size} B</span>
          </div>
          <pre className="codeblock">
            <code>
              {lines.map((line, i) => (
                <span className="ln" key={i}>
                  <span className="n">{String(i + 1).padStart(3, ' ')}</span>
                  {line}
                  {'\n'}
                </span>
              ))}
            </code>
          </pre>
        </section>
      </div>
    </main>
  )
}
