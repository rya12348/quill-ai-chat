# Putting Ink behind a free subdomain

A school filter decides by **domain**. Ink's addresses are all free subdomains
(`dpdns.org`, `pages.dev`, `runs-at.dev`, `weblet.tech`), and those are exactly
the families filters block once a site is popular. The only links that survive
are on suffixes a district has a *reason* to allow — a big CDN it needs for
edtech, or a platform it uses for classwork.

Two free, card-free routes exist. Neither is guaranteed; both are better than
another name on a family that is already blocked.

## Option A — Hugging Face Spaces (`*.hf.space`)

Free, no card, and Hugging Face is a platform districts sometimes allow for
AI/CS coursework, which is the closest a free suffix gets to "already allowed".

Two Spaces are needed: one for the app, one for the games frame host.

1. Create an account: <https://huggingface.co/join> (email + password, no card).
2. **New → Space**: name `ink`, License any, SDK **Docker**, hardware **CPU
   basic**, visibility **Public**. Create.
3. In the Space: **Files → Add file → Upload files**, and upload
   `Dockerfile` and `server.mjs` from this folder. Commit.
4. Repeat steps 2–3 with the name `ink-games`.
5. In `ink-games`: **Settings → Variables and secrets → New variable**,
   `UPSTREAM` = `https://pxy.inkbrowser.dpdns.org`. Restart the Space.
6. Send both Space URLs (`https://<user>-ink.hf.space` and
   `https://<user>-ink-games.hf.space`) to whoever maintains Ink. The Worker
   must be told those origins exist before the mirror serves a working app.

Notes: a free Space sleeps when nobody has used it for a while, so the first
visit after a quiet night waits ~30s while it wakes. Hugging Face removes Spaces
that are pure site proxies, so this is a mirror to fall back on, not the site's
only door.

## Option B — Netlify (`*.netlify.app`)

Free, no card, one account for both sites, no sleep, and it can proxy with
configuration alone — no server, no function invocations.

1. Sign in at <https://app.netlify.com> with GitHub.
2. **Add new site → Deploy manually**, drop a folder containing only a
   `_redirects` file.
3. `_redirects` for the app site:

   ```
   /*  https://www.inkbrowser.dpdns.org/:splat  200
   ```

4. A second site with the frame host:

   ```
   /*  https://pxy.inkbrowser.dpdns.org/:splat  200
   ```

5. Send both site URLs on for the same origin wiring.

`netlify.app` is one of the suffixes filters most often block outright, because
so many game sites use it. It is worth having, not worth counting on.

## What the owner has to do afterwards

Neither mirror is usable until the Worker trusts it. In `src/worker/auth.ts` the
app host goes into `PUBLIC_ORIGINS`; in `src/shared/proxy-origin.ts` the app host
maps to the frame host in `CONTENT_ORIGINS`, and the frame host is added to
`isContentHost()`. Then both Pages projects are deployed and the site is checked
on the new address: `/api/version`, guest sign-in, and one game that actually
opens.
