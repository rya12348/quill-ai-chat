# krillion-worlds

The pack-world code, on localhost, as code. New project, new port (8790).
Nothing here touches Ink, Butter, or `krillion-local` / `krillion-server`.

## Run

```
cd C:\Users\DELL\ai-chat\krillion-worlds
node server.mjs        # http://127.0.0.1:8790  — the code
```

http://127.0.0.1:8790 is a source browser over `code/`. It serves text and
nothing else; no game runs here.

The pack API is code too. If you want to execute it:

```
$env:PORT=8791; node code/server/server.mjs   # PowerShell
```

## What is in code/

| file | lines | what it is |
| --- | --- | --- |
| `code/server/server.mjs` | 215 | pack decks, `/api/packs`, `/api/packs/:id`, `/api/submit`, `/api/run`, `/api/archive`, `/api/unlimited`, `/api/unlock`, `/api/restore` |
| `code/client/world.js` | 477 | `createMascotSpriteController(img)` (idle / walk / talk / celebrate, four 4-frame rows), `createGoldSpriteController(el)` (swap + shine), the tier ladder rungs, ambient lettering at 2× parallax, crowd + confetti, and the `ds-depth-num` / `ds-score-num` / `ds-prompt-count` / `ds-flash` counters |
| `code/client/world.css` | 47 | HUD, panel, flash overlay |
| `code/client/world.html` | 49 | the markup those files bind to |
| `code/server/package.json` | 10 | name, type, start script |

## The browser's own endpoints

`GET /api/tree` — every file under `code/`, with size and line count.
`GET /api/file?p=code/client/world.js` — one source file, as text.

## Notes

Pack prompts and the rarity fallback are authored here: Krillion decides those on
its own server (`/api/packs/*`) and does not ship them. The client code above is
the part that was recoverable from the shipped bundle; the controller bodies and
the four-layer sprite art were not in it, so the sprite sheet is generated in
`buildMascotSheet()` rather than loaded from `/krillion/gen/**`.
