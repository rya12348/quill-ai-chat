# BACK

A nine-chapter story played inside a fake browser with one working control.
Live at `/back`. About forty minutes. Silent, keyboard and mouse, no account.

## The rule the game never says

Three sets, and the whole game is the difference between them:

| In the engine | Means | Back |
| --- | --- | --- |
| `flags` | what the page remembers | restores it |
| `world` (traces) | what left the browser: an order cancelled, a household closed | never touches it |
| `known` | what the player saw and now knows | never touches it |

Chapter 2 makes the first two disagree. Chapter 4 makes the first and third
disagree. Chapter 7 is the one where the record is the room.

## The chapters

| # | Name | Teaches |
| --- | --- | --- |
| 1 | The house | Back is the only way out of a page with no links |
| 2 | The order | Back restores the page, not the order |
| 3 | The seats | Back keeps the copy the present deleted |
| 4 | The messages | Back undoes the message, not the person |
| 5 | The form | Sending is a receipt; a page cannot unsend it |
| 6 | The page she made | Back gives the page, not the site |
| 7 | The house again | The record is the room; the only way out is to put the house out |
| 8 | The drafts | Back goes to a mailbox before the draft existed |
| 9 | The last back | Two exits: the arrow (unsee it) and the tab's × (keep it) |

## Files

- `src/shared/back/script.ts` — every page, choice and line. Data only. A
  chapter is a list of pages; a page is a list of blocks plus optional choices.
- `src/shared/back/engine.ts` — the rules. Pure functions, no DOM, no storage.
- `src/app/pages/BackGame.tsx` — the fake browser, the room, the chapter list.
- `src/back.css` — the dark room and the cream page. No images, no sounds.
- `scripts/back-engine.test.ts` — twelve tests, including a walk of every
  chapter that proves it can be finished and every page in it can be reached.

## Adding a page

1. Add a `Page` to a chapter in `script.ts`. `id` is local to the chapter.
2. Condition a block with `when: 'token'` (all must hold) or `not: 'token'`
   (none may hold).
3. A `Choice` can `set` a flag, `know` a token, add a `trace`, `to` a page, or
   `next` a chapter. A link is a block: `{ k: 'link', label, to }`.
4. Run `npx tsx --test scripts/back-engine.test.ts`. The walk fails on a dead
   end, an unlinked page, or a link that points at nothing.

## Rules for writing a chapter

- One new consequence of Back per chapter. Never a new button.
- Do not explain the device. If a note tells the player what the mechanic just
  did, cut the note and fix the page.
- The trace strip is the truth. Anything the player does that leaves the
  browser must appear there, with a time.
- The recurring object is the hall light. It starts on, and the ending reports
  what the player did to it.
- The ending is assembled, not written once: `src/shared/back/ending.ts` reads
  the strip and returns the night in order (the draft, the order, the form, the
  light). Add a trace and the last screen changes.
- Never explain the button. If a note tells the player what Back just did, cut
  the note and fix the page.
- The header is a clock, not a progress bar. The night runs 01.02 to 03.20.

## Known limits

- `/back` has no tile on the games shelf yet; it is reachable from the sidebar
  and by URL.
- The chapter list restarts a chapter without the knowledge that chapter would
  have carried (`Continue` does carry it).
- `npm test` has four known pre-existing failures; the BACK tests pass on their
  own: `npx tsx --test scripts/back-engine.test.ts`.
