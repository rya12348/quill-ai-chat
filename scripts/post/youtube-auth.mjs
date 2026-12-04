/**
 * One-time YouTube login. Run this on your own computer, once.
 *
 * It prints a URL, you approve it in the browser, and it prints the three values
 * the workflow needs. Put them into the repository's Settings -> Secrets and
 * variables -> Actions as YT_CLIENT_ID, YT_CLIENT_SECRET and YT_REFRESH_TOKEN.
 * Nothing is written to disk and nothing is uploaded.
 *
 * Before running it, in https://console.cloud.google.com:
 *   1. Create a project (or pick one) and enable "YouTube Data API v3".
 *   2. Credentials -> Create credentials -> OAuth client ID -> Desktop app.
 *   3. Copy the client ID and secret into YT_CLIENT_ID / YT_CLIENT_SECRET.
 *
 *   YT_CLIENT_ID=... YT_CLIENT_SECRET=... node scripts/post/youtube-auth.mjs
 *
 * The redirect lands on http://localhost:53682/callback, which a Desktop app
 * client accepts without any further configuration.
 */
import { createServer } from 'node:http'

const clientId = process.env.YT_CLIENT_ID
const clientSecret = process.env.YT_CLIENT_SECRET
const PORT = 53682
const REDIRECT = `http://localhost:${PORT}/callback`
const SCOPE = 'https://www.googleapis.com/auth/youtube.upload'

if (!clientId || !clientSecret) {
  console.error('Set YT_CLIENT_ID and YT_CLIENT_SECRET first (see the comment at the top of this file).')
  process.exit(1)
}

const url = new URL('https://accounts.google.com/o/oauth2/v2/auth')
url.searchParams.set('client_id', clientId)
url.searchParams.set('redirect_uri', REDIRECT)
url.searchParams.set('response_type', 'code')
url.searchParams.set('scope', SCOPE)
url.searchParams.set('access_type', 'offline')
url.searchParams.set('prompt', 'consent')

console.log('\nOpen this, sign in as the channel you want to post to, and approve:\n')
console.log(url.toString())
console.log('\nWaiting for the redirect...')

const server = createServer(async (request, response) => {
  if (!request.url?.startsWith('/callback')) {
    response.writeHead(404).end()
    return
  }
  const code = new URL(request.url, REDIRECT).searchParams.get('code')
  if (!code) {
    response.writeHead(400, { 'content-type': 'text/plain' }).end('No code in the redirect.')
    return
  }
  try {
    const exchange = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: REDIRECT,
        grant_type: 'authorization_code',
      }),
    })
    const body = await exchange.json()
    if (!exchange.ok || !body.refresh_token) {
      response.writeHead(500, { 'content-type': 'text/plain' }).end('Exchange failed. See the terminal.')
      console.error('Exchange failed:', body)
      server.close()
      return
    }
    response.writeHead(200, { 'content-type': 'text/plain' }).end('Done. Close this tab and go back to the terminal.')
    console.log('\nAdd these three as repository secrets (Settings -> Secrets and variables -> Actions):\n')
    console.log(`YT_CLIENT_ID=${clientId}`)
    console.log(`YT_CLIENT_SECRET=${clientSecret}`)
    console.log(`YT_REFRESH_TOKEN=${body.refresh_token}`)
    console.log('\nThe refresh token is the password to your channel. Do not paste it into a chat or a commit.\n')
  } catch (error) {
    response.writeHead(500).end('Exchange failed.')
    console.error(error)
  } finally {
    server.close()
  }
})

server.listen(PORT, '127.0.0.1')
