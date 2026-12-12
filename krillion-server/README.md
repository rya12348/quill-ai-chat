# krillion-next

krillion.io's server side as a **Next.js 15 App Router** project: 23 route
handlers under `app/api/*`, zero runtime dependencies beyond Next and React.

It is a behavioural reconstruction, not the original repo. The next.js source
never leaves Vercel, the creator's account publishes no repos, and the shipped
chunks carry no source maps, so the contract below was measured from the live
deployment and rebuilt here in the same framework the game actually uses.

## Run it

```bash
npm install
npm run dev        # http://127.0.0.1:3001
npm run build && npm start
```

## Where the data comes from

`/api/reveal` on the live deployment hands out the whole answer sheet for the
open day (canonical answers, every accepted alias and typo, the curated tier,
score and quip), and `/api/answer-popularity` hands out pick counts. Both were
captured and are replayed verbatim from `data/`:

| file | contents |
|---|---|
| `data/bank-2026-11-24.json.gz` | 7 prompts, 383,479 answers + aliases, tiers, quips |
| `data/popularity-2026-11-24.json.gz` | pick counts per prompt |

`lib/store.js` pins the deck to the day it belongs to (2026-11-24, day #132),
so the dive stays playable however long this sits on disk.

## Layout

```
app/api/today/route.js                GET   day, prompts, reset time
app/api/submit/route.js               POST  answer -> tier/score/receipt
app/api/reveal/route.js               GET   open day's answer sheet
app/api/answer-popularity/route.js    GET   pick counts
app/api/today/complete/route.js       POST  receipts -> sample/percentile/dist
app/api/suggest/route.js              POST  five suggestions a day
app/api/feedback/route.js             POST  feedback
app/api/announcements/{current,vote}  GET/POST
app/api/calibration/route.js          GET/POST  404, accepting:false
app/api/unlock/route.js               POST  session -> pack token
app/api/packs/[id]/unlock/route.js    POST  same, per pack
app/api/restore/route.js              POST  identity -> purchases
app/api/account/{token,progress,purchases}
app/api/party/{token,activity,rooms}
app/api/party/[room]/act/route.js     POST  410, like the live party service
app/api/unlimited/route.js            GET/POST 404, like the live deployment
app/api/health/route.js               GET   local only
app/api/checkout/route.js             POST  local only (Stripe stand-in)
```

`lib/core.js` holds the scoring tables, date math, normalisation and fuzzy
matching; `lib/receipts.js` the HMAC run receipts; `lib/bank.js` the deck index;
`lib/store.js` the in-process state.

## Verified against live

```bash
BASE=http://127.0.0.1:3001 node ../krillion-local/verify.mjs
# 37/37 facts match https://krillion.io

BASE=http://127.0.0.1:3001 node ../krillion-local/dive.mjs
# 700/700, seven receipts, replay is idempotent, tampered or short = 400
```

## Deliberate differences

Firebase sign-in becomes a signed identity from `/api/account/token`; Cloudflare
Turnstile becomes the `x-party-guest` header; Stripe becomes `/api/checkout`,
which mints `cs_local_*` sessions so the unlock path is reachable; the live
completion limiter is currently down (`503`) so the 3-runs-a-day gate is
in-process here. The success shape of `/api/today/complete` (`sample`,
`betterThan`, `dist`) is the one part that could not be observed directly.

Set `KRILLION_SECRET` to change the signing key for receipts and identities.
State lives in `data/state.json` and is per server process.
