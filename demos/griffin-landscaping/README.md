# Griffin Landscaping, Inc. — demo site

A one-page site for Griffin Landscaping, 106 Windmill Hill, Wethersfield, CT (mailing: P.O. Box 126, Rocky Hill, CT 06067), built from the company's own photographs, wording and colours.

## Run it

```sh
node demos/serve.mjs demos/griffin-landscaping 5201
# http://127.0.0.1:5201
```

## Where everything came from

- **Photographs:** all 28 project photos are the originals from the current site (`griffinlandscaping.com`, served from `johnmorrisconsulting.com/GriffinLandscaping/`). The live pages point at `*_mod_330_236` thumbnails; dropping that suffix returns the full-size file, which is what `img/` contains. Nothing was generated, replaced or AI-edited. `demos/_tools/griffin-images.mjs` re-downloads them, and `demos/_tools/contact-sheet.ps1` builds a labelled index sheet.
- **Logo:** the only logo file on the current site is `img/home-01.gif` — a 250×104 photo of the truck tailgate. `img/logo.png` is that file cropped to the panel above the "250" badge (`demos/_tools/retouch-logo.ps1`). The tailgate handle stays in frame: it sits above the LANDSCAPING lettering, so removing it would clip the wordmark. It is the real logo, not a redrawing; 178px in the header, 208px in the footer.
- **Copy:** services and claims come from his own pages — "over 20 years", CAD design, residential and commercial, the six service categories, both association memberships, and the 2002/2005 awards (shown with their years, low in the About block).

## What is deliberately not on the page

- **No prices.** None are published.
- **No opening hours.** Listings disagree (Google/Birdeye say 9–6 weekdays), so the page says to call ahead.
- **No review stars.** Google shows 3.3 from 4 reviews and Angi 3.0 from 2; a review block would work against him.
- **No "licensed and insured"**, no "family owned", no "free estimates" — none of those are verified. The CTA is "Call for an estimate".
- **No street address in the footer.** The Windmill Hill address is on Google, but it looks like a home address; the site publishes the P.O. Box instead and the map is centred on Wethersfield, not on the house.

## Structure

Header with the recreated brand panel and phone → full-bleed hero (`home-02.gif`) → dark fact bar → six service cards → filterable photo gallery with lightbox (17 photos, All/Walls/Patios/Walkways/Poolscapes/Lawns) → dark About with credentials → three-step process → contact panel with map → footer. Mobile gets a fixed Call/Email bar.

Type is Archivo (400–800). Colours: forest `#0e2117`, red `#c11f22` (sampled from the logo panel), stone `#f3f1ea`, white.

## Checks

- No console errors; no horizontal overflow at 320, 390, 768, 1280, 1440.
- Filter, lightbox (Esc / arrows / click-outside), reveal-on-scroll and map fallback all exercised in Chrome.
- All photographs carry descriptive alt text. No analytics, no tracking; only Google Fonts and the OpenStreetMap embed are third-party.

## Before it goes anywhere public

1. He has to say yes first — the domain and the email come after that.
2. Replace my placeholder contact wording with whatever he confirms (hours, estimate policy, service towns).
3. If he sends photos of newer work, add them; the newest image in the set is from the mid-2000s.
4. Deploy is `npx wrangler pages deploy demos/griffin-landscaping --project-name griffin-landscaping`, ideally to a `pages.dev` address until he buys the domain.
