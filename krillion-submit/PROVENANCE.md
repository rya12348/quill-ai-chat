# Where every byte of this engine comes from

Written after a full attempt to obtain the original source instead of rebuilding
it. It is not obtainable. This file records the attempts so the conclusion can
be checked, and says exactly which parts here are copied and which are inferred.

## The doors, and what was behind each

| attempt | result |
| --- | --- |
| `/_next/static/chunks/*.js.map` (browser source maps) | **403** on every chunk, every variant: `?dpl=`, trailing slash, `%2e`, `//`, HEAD, Range, `Accept: application/javascript`. Vercel blocks `.map` at the edge |
| inline maps in the shipped chunks (`sourceMappingURL`, `data:application/json;base64`) | **none** — 41 chunks, zero matches |
| `/_next/server/**`, `app-paths-manifest`, `prerender-manifest`, `routes-manifest`, `pages-manifest`, build manifests, `.nft.json` | **404** — server artifacts are never addressed by URL |
| deployment hosts: `krillion.vercel.app`, `krillion-io.vercel.app`, `krillion-daily.vercel.app` | 307 → the same app, or 404 |
| subdomains from certificate transparency (`crt.sh`) | only `www`, `shop` (Shopify) and **`party.krillion.io`** — a Cloudflare Worker that answers `{"ok":false,"error":"Not found."}` to everything but its own routes |
| `party.krillion.io` routes `/`, `/api/health`, `/api/party/rooms`, `/api/today` | **404** JSON — API-only, no code |
| `robots.txt`, `humans.txt`, `.well-known/security.txt`, `sitemap.xml` | robots + sitemap only, no repository hint |
| Wayback Machine CDX over the whole domain | 238 archived chunk URLs across 20+ deployment ids, **0 `.map` files ever archived** |
| GitHub: user `krillionioio` | 0 public repos, 0 gists |
| GitHub: repositories mentioning `krillion.io` | 36, **all third-party** — clones, answer sheets, a Chrome extension, a time modifier, a dataset. None is the game |
| Sourcegraph public index for `"One in a Krillion"` | **0 matches** |
| npm registry | no package |

## Why it cannot be there

A Next.js app on Vercel is compiled twice: the browser bundle (served as
`/_next/static/**`) and a server bundle that runs inside a function. The server
bundle is never given a URL. There is no route that returns it, no directory
listing, and source maps are either not emitted or blocked. The only server code
that can exist on a machine is a rebuild.

## What is copied, not rebuilt

- **The answer sheet.** `data/bank-2026-11-24.json.gz` is `GET /api/reveal`'s
  response: 7 prompts, 383,479 accepted answers, each with its curated tier,
  score and quip. `data/popularity-2026-11-24.json.gz` is `/api/answer-popularity`.
- **The tier ladder.** 10 / 15 / 30 / 60 / 85 / 100 and the five score bands,
  read out of the shipped client bundle (`TIERS`, `SCORE_BANDS`).
- **The receipt.** Format, payload fields, TTL 7200000 ms and skew 300000 ms,
  from receipts the live server issued and the client's own constants.
- **The day math.** `2026-11-24` = dive #132, reset `2026-11-25T05:00:00.000Z`,
  from `/api/today` and the client's `nextResetISO()`.
- **Every status and error string**, captured from the live endpoints.

## What is inferred

- the matching order (canonical → alias → synonym → containment → fuzzy ≥ 0.72),
  re-derived from the alias groups inside the sheet itself;
- the HMAC secret, local (`KRILLION_SECRET`) — theirs is not knowable, so a
  receipt minted here verifies here and nowhere else;
- the completion limiter, which the live server answers with
  `503 {"error":"Completion limiter unavailable"}` when its backend is down, and
  which is not implemented here.
