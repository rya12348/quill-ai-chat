# What is live

Production is <https://www.inkbrowser.dpdns.org> — Cloudflare Pages project
`ink-jo3`, branch `main`.

## The site states its own commit

```sh
curl -s https://www.inkbrowser.dpdns.org/api/version
# {"ok":true,"site":"ink","commit":"d2f5e5c…","builtAt":"2026-11-23T…Z"}
```

Compare that `commit` with `git rev-parse origin/main`. Equal means the site is
the repository. This is the one check to run before believing anything about what
is deployed — especially from an editor or agent that can only see GitHub.

## Last snapshot

`node scripts/record-deploy.mjs` copies the site's own answer into the block
below, and nothing commits it automatically. Treat it as a dated snapshot, not a
promise: **`/api/version` is the truth**, and a docs-only commit may sit on top of
what is live.

<!-- deploy:begin -->
<<<<<<< HEAD
- live commit: `d71e170a00e46beb56d5cd61498162452ee86c75`
- built: 2026-12-13T05:05:00.183Z
- checked: 2026-12-13T05:05:46.845Z
=======
- live commit: `311407947986cf53ed68c2f4c0c8768ca9648352`
- built: 2026-12-13T04:46:38.787Z
- checked: 2026-12-13T04:50:02.309Z
>>>>>>> origin/main
- site: https://www.inkbrowser.dpdns.org
<!-- deploy:end -->
