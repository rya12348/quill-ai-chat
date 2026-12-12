# Krillion — the server side, rebuilt and running locally

`https://krillion.io` is a Next.js app on Vercel. Its server code is never sent
to a browser, so this is not the original source. It is a **behavioural
reconstruction**: everything the shipped client bundles call, plus every
response the live deployment gives back, rebuilt as one dependency-free Node
server that answers with the same shapes, the same status codes and the same
error strings.

Then it is checked mechanically. `node verify.mjs` fires 37 requests at
krillion.io, stores the answers, fires the identical requests at the local
server and diffs the facts: **37/37 match**.

```
cd krillion-local
node server.mjs          # http://127.0.0.1:8787  — playable
node verify.mjs          # 37/37 facts match krillion.io
node verify.mjs --live   # re-capture from krillion.io first
node dive.mjs            # a full 7-round day through the API, with receipts
node flows.mjs           # identity, progress sync, purchases, party gate, limiter
```

## What is actually served

| endpoint | method | auth | behaviour |
|---|---|---|---|
| `/api/today` | GET | – | today's deck: `date`, `dayNumber`, `resetsAt`, 7 prompts. Ignores `?date=`. |
| `/api/submit` | POST | – | resolves one answer, returns tier + score + HMAC receipt |
| `/api/reveal?date=` | GET | – | the whole answer bank for the open day (33 MB live) |
| `/api/answer-popularity?date=` | GET | – | answer → pick-count for the open day (2.5 MB live) |
| `/api/today/complete` | POST | – | verifies 7 receipts, returns `sample` / `betterThan` / `dist` |
| `/api/suggest` | POST | – | prompt suggestion, 5/day throttle per player |
| `/api/feedback` | POST | – | free-text feedback |
| `/api/announcements/current` | GET | – | today's announcement (`null` when none) |
| `/api/announcements/vote` | POST | – | `404 No open poll` when nothing is open |
| `/api/calibration` | GET/POST | – | `404 {accepting:false, enabled:false}` |
| `/api/unlock` | POST | – | `402 Unknown session` for a session it did not mint |
| `/api/packs/:id/unlock` | POST | – | same, per pack |
| `/api/restore` | POST | idToken | `400 Bad request` with no identity, `401 Identity check failed` with a bad one |
| `/api/account/progress` | GET/POST | Bearer | `401 Sign in with Google to sync your progress.` |
| `/api/account/purchases` | GET | Bearer | `401 Sign in with Google.` |
| `/api/party/token` | GET/POST | – | `403 party-verification` until the challenge is solved |
| `/api/party/activity` | GET | – | `{players:n}` |
| `/api/party/rooms`, `/api/party/:room/act` | POST | – | `410 This page is out of date. Reload to keep playing.` |
| `/api/unlimited` | any | – | `404` — dead on live too |
| `/api/account/token` | POST | – | *local only*: mints the HMAC identity that stands in for Firebase |
| `/api/checkout` | POST | – | *local only*: mints a `cs_local_*` session so unlock can be exercised |
| `/docs/proof.html` | GET | – | *local only*: the parity report + screenshots |
| `/health` | GET | – | local only: deck size, day, recorded runs |

## Receipts

`/api/submit` issues the completion proof as `base64url(payload).base64url(HMAC-SHA256(payload))`:

```json
{"v":2,"scope":"daily","game":132,"version":"2026-11-24","round":"r1",
 "playerId":"…","runId":"…","score":10,"issuedAt":1795574549075}
```

A rejected answer still gets a receipt — with `score: 0` — so a round always
ends in a token. `/api/today/complete` requires seven of them, all signed, all
for the open day, all for the same `playerId` + `runId`, one per round, and
their scores must add up to the claimed total. Anything else is
`400 Invalid completion proof`. The TTL is 2 h with a 5 min future-skew window,
matching the client's `COMPLETION_RECEIPT_TTL_MS` / `FUTURE_SKEW_MS`.

## Day math

`EPOCH_DATE` is 2026-07-16 = day 1, the deck rolls at midnight `America/New_York`.
2026-11-24 is day **132** and resets at `2026-11-25T05:00:00.000Z`. The local
clock is pinned to the deck's own day, so the dive stays playable tomorrow;
`/api/today` reports that day's date and reset time, exactly as live did.

## Answer resolution

The bank is curated, not computed: tier and score live on each answer, and two
answers with identical pick counts can carry different tiers. So the server
replays the real bank (383,479 answers across 7 prompts: 536 / 49 / 83,808 /
195,234 / 8,014 / 94,708 / 1,130) instead of guessing from popularity.

Resolution order, matching what live actually accepts:

1. exact canonical — `soccer`, `  SOCCER!!  `
2. exact alias — `eton college wall game`, `burger king corporation`
3. explicit synonym — `futbol` → Soccer
4. containment — `soccer ball` → Soccer
5. typo tolerance — `socccer`, `socker`, `Nintedo` (bucketed Levenshtein, first two characters, ≥ 0.72)

Two characters is the floor: `x` and 400 characters of junk are rejected with
`{accepted:false, receipt}`.

## Files

```
server.mjs            all routes, node:http, no dependencies
lib/core.mjs          tiers, ET day math, normaliser, matcher, percentile
lib/receipts.mjs      mint / verify v2 receipts
lib/bank.mjs          loads the gzipped deck, builds per-prompt indexes
data/bank-*.json.gz   the answer bank, captured from /api/reveal
data/popularity-*.json.gz
public/index.html     the playable page
fixtures/live.json    recorded live responses (37 cases)
capture.mjs           re-records them
verify.mjs            the parity diff
dive.mjs              scripted full day
docs/*.png            screenshots of the local page
```

## Where this deliberately differs

| live | here | why |
|---|---|---|
| Firebase anonymous + Google sign-in | HMAC bearer tokens from `/api/account/token` (local-only route) | no Firebase project, no network |
| Cloudflare Turnstile | `x-party-guest` header stands in for the challenge; same 403 shape without it | same reason |
| Vercel/`todas` completion limiter | in-process limiter, 3 recorded completions per player per day | the live limiter is currently returning `503 Completion limiter unavailable`, so its success path could not be observed |
| Stripe checkout | `/api/checkout` mints a `cs_local_*` session (local-only) | `/api/unlock` still answers `402 Unknown session` for anything it did not mint |
| `betterThan` / `dist` | percentile of strictly-lower recorded scores + 71-bin histogram (10 pts each) | live returned `sample:0, betterThan:null, dist:null` for `record:false` and 503 for `record:true`; the populated shape is inferred |
| party backend at `party.krillion.io` | `/api/party/rooms` and `/act` replay the live `410` | that endpoint is gone from the deployment |

Popularity counts are the captured snapshot; live numbers drift as people play,
so `verify.mjs` allows 2% on those counters and compares everything else exactly.

## Evidence

- `fixtures/live.json` — what krillion.io answered, verbatim, per case
- `fixtures/last-report.json` — the pass/fail diff for every case
- `fixtures/dive.json` — a full 700-point day: 7 receipts + the completion
- `docs/start.png`, `docs/round-1-krillion.png`, `docs/surface-report.png`
