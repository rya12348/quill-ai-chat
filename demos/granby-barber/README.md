# Granby Barber & Style Shop — demo site

A single-page site for the barber shop at 10 Hartford Ave, Granby, CT. Static HTML, CSS and one script; no build step, no framework, no tracking.

**Photography:** the three photos (`img/chair.jpg`, `img/tools.jpg`, `img/shelf.jpg`) are generated placeholders, not pictures of this shop. They are there to prove the layout; before this goes live they must be replaced with Susan's own photos of the room, the chair and the counter. Nothing on the page claims a photo shows the actual shop.

## Run it

```sh
node demos/serve.mjs demos/granby-barber 5199
# http://127.0.0.1:5199
```

## The page

1. Masthead bar (place, hours, phone) and a photographic hero with the walk-in note on the image.
2. Oxblood fascia strip: village shops, parking, wheelchair access, all ages.
3. Services as a printed list — three rows, numbered, with `call/ask` meta instead of invented prices.
4. Dark split section: the shop's story beside a full-height photo.
5. Full-bleed quote band over the shelf photo.
6. Three review columns, each attributed to Google or Yelp.
7. Visit: address, live open/closed line, today highlighted in the hours table, directions and copy-address buttons, live OpenStreetMap panel.
8. Two-column question list (plain `<dl>`, no accordion) and a large wordmark footer.

Type: Instrument Serif (display), Archivo (body), IBM Plex Mono (labels). Colours: ink `#12100e`, paper `#faf6ef`, bone `#f2ece1`, oxblood `#7b2a23`, brass `#b98b4c`. No webfont files are bundled — Google Fonts is the only third-party request apart from the map.

## What is verified (sources: Yelp, Yellow Pages, Superpages, Google listing snapshot 2026-10-18)

- Name, address (10 Hartford Ave, Granby, CT 06035), phone (860) 653-4947
- Hours: Tue–Sat 8:30–5:30, closed Sunday and Monday
- Services: haircut, haircut and shave, shave only
- 5.0 rating from 15 Google reviews
- Owner Susan, stylist Kathy; hot drinks; antique barber chair; hot foam and straight razor on the neck (from customer reviews)
- Wheelchair-accessible parking and entrance (Google listing)
- Shop sits in Granby Village Shops
- No website of their own: the only links attached to the listing are a scraper page (`ushair.top`) and a Yext placeholder (`granbybarberstyleshop.localsearch.com`), and neither of the two obvious domains resolves

## What to confirm with the owner before publishing

1. **Prices** — deliberately not printed; the page tells people to call for them.
2. **Cards** — the FAQ says to ask on the phone, because it is not known.
3. **"Since the eighties"** — from a customer review; change if Susan prefers different wording.
4. **Photos** — replace the three generated placeholders with the shop's own photographs, and delete the line in the hero plate if walk-ins change.
5. **Booking** — the site sends people to the phone on purpose. Do not add a booking widget they did not ask for.

## Folder hygiene

Screenshots live in `../_shots/`, not here, so a deploy cannot publish them. `.assetsignore` keeps this README off the live site.

## Deploy (when they say yes)

```sh
npx wrangler pages deploy demos/granby-barber --project-name granby-barber
```

Then point a domain at it. Until then this folder is a demo and is not part of the Ink build.
