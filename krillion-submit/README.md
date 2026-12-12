# krillion-submit

The engine behind `POST /api/submit`, alone on its own localhost: port **8792**.
Separate project — it does not touch Ink, Butter, `krillion-local`,
`krillion-server` or `krillion-worlds`.

```
cd C:\Users\DELL\ai-chat\krillion-submit
node server.mjs      # http://127.0.0.1:8792
node test.mjs        # 29/29
```

## What it does

One request in, one graded answer and one signed receipt out:

1. body must be JSON — otherwise `400 {"error":"Invalid JSON"}`
2. `playerId` non-empty string, `runId` matching `^[A-Za-z0-9_-]{16,128}$` — else `400 {"error":"Bad request"}`
3. `date` must equal the open day — else `403 {"error":"That puzzle is not open for play"}`
4. `promptId` must exist in the deck — else `404 {"error":"Unknown puzzle"}`
5. `answer` must be a string — else `400 {"error":"Bad request"}`
6. the answer is resolved against the day's sheet: canonical → alias → synonym → containment → bucketed fuzzy (≥ 0.72)
7. the hit carries its curated tier and score; tiers are 10 / 15 / 30 / 60 / 85 / 100
8. a receipt is minted for every accepted answer — `base64url(payload).base64url(HMAC-SHA256(payload))`
9. payload is `{v:2, scope:"daily", game, version, round:"rN", playerId, runId, score, issuedAt}`
10. a miss is still `200`, with `{"accepted":false, "receipt":…}` and score 0

## Endpoints

| | |
| --- | --- |
| `POST /api/submit` | grade one answer, mint one receipt |
| `POST /api/submit/verify` | check a receipt this engine issued |
| `GET /api/tiers` | six tiers, five score bands, 700-point day |
| `GET /api/stats` | requests / accepted / missed, per tier |
| `GET /api/health` | deck, day number, reset time, uptime |
| `GET /` | the engine's own status page |

`?trace=1` on a submission returns the decision path (`matched`, `via`,
`tier`, `round`, `micros`).

```
curl -s -X POST http://127.0.0.1:8792/api/submit \
  -H 'content-type: application/json' \
  -d '{"playerId":"local","runId":"run_0123456789abcdef","date":"2026-11-24",
       "promptId":"p1","answer":"Eton wall game"}'
```

## The deck

`data/bank-2026-11-24.json.gz` is the deployment's own answer sheet, captured
from `GET /api/reveal`: 7 prompts, **383,479 accepted answers**, each with its
curated tier, score and quip. `data/popularity-2026-11-24.json.gz` is the
matching `/api/answer-popularity` sheet. Nothing is invented — the answers,
tiers and quips are theirs.

## What is real and what is inferred

Real, byte for byte: the statuses and error strings, the tier ladder, the score
bands, the receipt format, the receipt TTL (2 h) and future-skew (5 min), the
day arithmetic (2026-11-24 = dive #132, resets `2026-11-25T05:00:00.000Z`) and
the answer sheet itself.

Inferred: the matching order (canonical → alias → synonym → containment →
fuzzy) is re-derived from the sheet's own alias groups, not read from their
code; the HMAC secret is local (`KRILLION_SECRET`, default
`krillion-local-dev-secret`) because theirs is not knowable; and there is no
completion limiter here — the live one answers
`503 {"error":"Completion limiter unavailable"}` when its backend is down.

## Files

```
server.mjs          215  routes, the submit pipeline, the status page
lib/core.mjs        176  tiers, score bands, ET day math, answer matching
lib/bank.mjs         71  the deck: load, resolve, reveal, popularity sheet
lib/receipts.mjs     52  mint / read, TTL, skew, round names
data/*.json.gz           the captured sheets
test.mjs             29 checks, all passing
```
