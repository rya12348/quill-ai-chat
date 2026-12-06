/**
 * One command instead of the GitHub flow.
 *
 *   node scripts/post/youtube-once.mjs
 *
 * It opens Google's consent page in your browser once, catches the redirect on
 * `localhost`, stores the refresh token in `.secrets/youtube.json` (gitignored),
 * then hands straight over to `scripts/post/youtube.ts` so every clip in the
 * day's folder is uploaded and scheduled. No GitHub secrets, no Actions tab, no
 * manual upload.
 *
 * Run it again on any later day and it skips the browser entirely: the stored
 * refresh token is reused, and only the clips that have not gone out yet are
 * uploaded (`ops/shorts-uploaded.json` is the record).
 *
 * About the client secret: Google's Desktop clients are not confidential, so
 * this uses PKCE and never asks for one. If Google refuses the exchange without
 * a secret, set YT_CLIENT_SECRET and run the same command again — nothing else
 * changes.
 *
 * The consent screen will say the app is unverified. That is expected for an app
 * in your own Cloud project: click Advanced -> Go to <project> (unsafe). If the
 * project's OAuth screen is still in "Testing", Google expires the refresh token
 * after 7 days, so you would be asked to approve again next week; switching the
 * audience to "External / In production" stops that.
 */
import { createHash, randomBytes } from 'node:crypto'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const SECRETS = join(ROOT, '.secrets', 'youtube.json')
const PORT = 53682
const REDIRECT = `http://localhost:${PORT}/callback`
const SCOPE = 'https://www.googleapis.com/auth/youtube.upload'
const TOKEN = 'https://oauth2.googleapis.com/token'

/**
 * The Desktop client already created in the project (4 Dec 2026). A client ID is
 * public, so keeping it here is what makes the command a single command; a
 * different project can still override it with YT_CLIENT_ID.
 */
const DEFAULT_CLIENT_ID = '987052029865-478d2b3uqcsf1hpjhp2pqlacebqgv8od.apps.googleusercontent.com'

/**
 * The id and secret a login left in `.secrets/yt-client.txt`: two lines, id
 * first. Reading them means a second run needs no browser and no environment.
 */
async function storedClient() {
  try {
    const lines = (await readFile(join(ROOT, '.secrets', 'yt-client.txt'), 'utf8'))
      .split(/\r?\n/)
      .map((value) => value.trim())
      .filter(Boolean)
    if (lines.length >= 2) return { id: lines[0], secret: lines[1] }
  } catch {
    /* no stored client: fall through to the default */
  }
  return null
}

/** A refresh token from an earlier login, so the consent page is not shown again. */
async function storedRefresh() {
  try {
    const value = (await readFile(join(ROOT, '.secrets', 'yt-refresh.txt'), 'utf8')).trim()
    return value || null
  } catch {
    return null
  }
}

async function stored() {
  try {
    const value = JSON.parse(await readFile(SECRETS, 'utf8'))
    return value.refresh_token ? value : null
  } catch {
    return null
  }
}

async function save(refreshToken) {
  await mkdir(join(ROOT, '.secrets'), { recursive: true })
  await writeFile(SECRETS, JSON.stringify({ refresh_token: refreshToken, client_id: CLIENT_ID }, null, 2))
}

/** PKCE: the verifier never leaves this process; only its hash goes to Google. */
function pkce() {
  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  return { verifier, challenge }
}

async function login() {
  const { verifier, challenge } = pkce()
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
  url.searchParams.set('client_id', CLIENT_ID)
  url.searchParams.set('redirect_uri', REDIRECT)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', SCOPE)
  url.searchParams.set('access_type', 'offline')
  url.searchParams.set('prompt', 'consent')
  url.searchParams.set('code_challenge', challenge)
  url.searchParams.set('code_challenge_method', 'S256')

  console.log('\nOpen this and approve (sign in as the channel you post to):\n')
  console.log(url.toString())
  console.log('\nWaiting for Google to redirect back...\n')
  // Best effort: open the default browser so the URL does not have to be copied.
  execFile(process.platform === 'win32' ? 'cmd' : 'xdg-open', process.platform === 'win32' ? ['/c', 'start', '', url.toString()] : [url.toString()], () => {})

  const code = await new Promise((resolve, reject) => {
    const server = createServer((request, response) => {
      const target = new URL(request.url ?? '/', REDIRECT)
      if (target.pathname !== '/callback') {
        response.writeHead(404).end()
        return
      }
      const error = target.searchParams.get('error')
      const value = target.searchParams.get('code')
      response.writeHead(200, { 'content-type': 'text/html' }).end(
        `<body style="font:16px system-ui;padding:40px">${error ? `Google said: ${error}` : 'Approved. You can close this tab.'}</body>`,
      )
      server.close()
      if (error) reject(new Error(error))
      else if (value) resolve(value)
      else reject(new Error('no code in the redirect'))
    })
    server.on('error', reject)
    server.listen(PORT, '127.0.0.1')
  })

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT,
    code_verifier: verifier,
  })
  if (CLIENT_SECRET) body.set('client_secret', CLIENT_SECRET)

  const response = await fetch(TOKEN, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  })
  const payload = await response.json().catch(() => ({}))
  if (!payload.refresh_token) {
    const hint =
      payload.error === 'invalid_client'
        ? '\nGoogle wants the client secret for this client. Set YT_CLIENT_SECRET (from the console page for "Desktop client 1") and run the same command again.'
        : ''
    throw new Error(`no refresh token: ${payload.error ?? response.status} ${payload.error_description ?? ''}${hint}`)
  }
  await save(payload.refresh_token)
  console.log('Saved the refresh token to .secrets/youtube.json (gitignored).')
  return payload.refresh_token
}

const client = await storedClient()
const CLIENT_ID = process.env.YT_CLIENT_ID || client?.id || DEFAULT_CLIENT_ID
const CLIENT_SECRET = process.env.YT_CLIENT_SECRET || client?.secret || ''

const already = await stored()
const refreshToken =
  process.env.YT_REFRESH_TOKEN?.trim() ||
  already?.refresh_token ||
  (await storedRefresh()) ||
  (await login())

// The uploader takes the token as an environment variable and does the rest:
// titles from upload.csv, publish times spread through the day, and the record in
// ops/shorts-uploaded.json so a second run never re-uploads the same clip.
const count = process.argv.includes('--count') ? process.argv[process.argv.indexOf('--count') + 1] : '12'
console.log('\nUploading...\n')
try {
  const { stdout, stderr } = await run(
    process.platform === 'win32' ? 'npx.cmd' : 'npx',
    ['tsx', 'scripts/post/youtube.ts', '--count', count],
    {
      cwd: ROOT,
      env: { ...process.env, YT_CLIENT_ID: CLIENT_ID, YT_REFRESH_TOKEN: refreshToken, YT_CLIENT_SECRET: CLIENT_SECRET },
      maxBuffer: 1024 * 1024 * 16,
      // `npx.cmd` is a batch file on Windows, and running one through execFile
      // without a shell fails with EINVAL. Nothing passed here has a space in it.
      shell: process.platform === 'win32',
    },
  )
  if (stdout) console.log(stdout)
  if (stderr) console.error(stderr)
} catch (error) {
  console.error(String(error.stdout ?? ''))
  console.error(String(error.stderr ?? error.message))
  process.exitCode = 1
}
