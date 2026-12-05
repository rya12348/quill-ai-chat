/**
 * One-time Instagram setup: turns a login into the two values the daily job
 * needs (`IG_USER_ID` and `IG_ACCESS_TOKEN`).
 *
 * Instagram's business login redirects to an https address, so this does not run
 * its own little server the way the YouTube helper does. Instead it prints the
 * consent URL, you approve it in the browser, and the `code` that lands back on
 * the redirect page is pasted into the terminal. Nothing is written to disk.
 *
 *   IG_APP_ID=... IG_APP_SECRET=... node scripts/post/instagram-auth.mjs
 *   IG_APP_ID=... IG_APP_SECRET=... node scripts/post/instagram-auth.mjs --code AQ...
 *
 * The token it prints lasts 60 days. Re-run with `--refresh` and today's
 * IG_ACCESS_TOKEN to push the expiry out another 60 without a new login:
 *
 *   IG_APP_SECRET=... IG_ACCESS_TOKEN=... node scripts/post/instagram-auth.mjs --refresh
 */
import { createInterface } from 'node:readline/promises'

const SCOPES = ['instagram_business_basic', 'instagram_business_content_publish']
const REDIRECT = process.env.IG_REDIRECT_URI ?? 'https://www.inkbrowser.dpdns.org/'
const GRAPH = 'https://graph.instagram.com'

const appId = process.env.IG_APP_ID
const appSecret = process.env.IG_APP_SECRET
const existing = process.env.IG_ACCESS_TOKEN

async function refresh(): Promise<void> {
  if (!existing) throw new Error('IG_ACCESS_TOKEN is not set')
  const response = await fetch(
    `${GRAPH}/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(existing)}`,
  )
  const body = (await response.json()) as { access_token?: string; expires_in?: number; error?: { message?: string } }
  if (!response.ok || !body.access_token) throw new Error(`refresh failed: ${body.error?.message ?? response.status}`)
  console.log(`\nIG_ACCESS_TOKEN=${body.access_token}`)
  console.log(`\nvalid for ${Math.round((body.expires_in ?? 0) / 86400)} more days`)
}

async function login(codeArg: string | null): Promise<void> {
  if (!appId || !appSecret) throw new Error('IG_APP_ID and IG_APP_SECRET must be set')
  const param = (name: string): string | null => new URL(codeArg ?? '', 'https://x/').searchParams.get(name)
  const code = param('code') ?? codeArg

  if (!code) {
    const url = new URL('https://www.instagram.com/oauth/authorize')
    url.searchParams.set('client_id', appId)
    url.searchParams.set('redirect_uri', REDIRECT)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('scope', SCOPES.join(','))
    url.searchParams.set('enable_fb_login', '0')
    url.searchParams.set('force_reauth', 'true')
    console.log(`\nOpen this, log in as the account that should post, and approve it:\n\n${url}\n`)
    console.log(`Then paste the whole address you land on (it carries ?code=...) and press Enter:\n`)
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    const pasted = (await rl.question('> ')).trim()
    rl.close()
    return login(pasted)
  }

  const short = await fetch('https://api.instagram.com/oauth/access_token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      grant_type: 'authorization_code',
      redirect_uri: REDIRECT,
      code,
    }),
  })
  const shortBody = (await short.json()) as {
    access_token?: string
    user_id?: string | number
    error_message?: string
    error?: { message?: string }
  }
  if (!short.ok || !shortBody.access_token) {
    throw new Error(`code exchange failed: ${shortBody.error_message ?? shortBody.error?.message ?? short.status}`)
  }

  const long = await fetch(
    `${GRAPH}/access_token?grant_type=ig_exchange_token&client_secret=${encodeURIComponent(appSecret)}&access_token=${encodeURIComponent(shortBody.access_token)}`,
  )
  const longBody = (await long.json()) as { access_token?: string; expires_in?: number; error?: { message?: string } }
  if (!long.ok || !longBody.access_token) {
    throw new Error(`long-lived exchange failed: ${longBody.error?.message ?? long.status}`)
  }

  console.log(`\nIG_USER_ID=${shortBody.user_id}`)
  console.log(`IG_ACCESS_TOKEN=${longBody.access_token}`)
  console.log(`\nvalid for ${Math.round((longBody.expires_in ?? 0) / 86400)} days`)
  console.log('Add both in GitHub: Settings -> Secrets and variables -> Actions.')
}

const args = process.argv.slice(2)
const codeIndex = args.indexOf('--code')
try {
  if (args.includes('--refresh')) await refresh()
  else await login(codeIndex > -1 ? (args[codeIndex + 1] ?? null) : null)
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
}
