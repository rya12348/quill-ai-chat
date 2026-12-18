/**
 * A crawlable page for every game on the shelf.
 *
 * The arcade is one document: opening a tile never changes Ink's address, so a
 * search for a game's name has nothing of Ink's to offer. This writes a real
 * page per game — `/play/<slug>` — with the game's name in the title, a
 * paragraph about it, links to its neighbours and a Play button that only loads
 * the game when someone presses it. That is the surface a search engine can
 * rank and a stranger can land on.
 *
 * It is generated after `postbuild` on purpose, straight into `dist/client`:
 *
 * - These files are static, so Pages answers them without ever invoking the
 *   Worker. `/play/*` is excluded in `public/_routes.json`; if it were not, a
 *   crawler walking 1,500 pages would spend the daily request budget doing it.
 * - After `postbuild` they are outside the service worker's precache list and
 *   its version hash: 1,500 pages must not land in every visitor's cache, and a
 *   regenerated page must not rotate the shell's cache name.
 *
 * These pages carry the same network tags the shelf loads, and no pop unit: a
 * game page is where most visits land, so a unit that is on the shelf and not
 * here is a unit nobody sees. The paid elements are those tags and the sponsor
 * link to `/go/offer2` (Adsterra) on this origin, behind the Play press. That is
 * the smartlink, so a crawler and a bounced visit cost nothing. The static page
 * cannot rotate between the two networks, so it takes the one that pays more.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { AD_FREE_HOST, AD_NETWORK_TAGS, ADSTERRA_NATIVE_BANNER, ADSTERRA_OFFER_PATH, BANNER_ADS, networkTagOn } from '../src/shared/ads'
import { GAME_DESCRIPTIONS } from '../src/shared/game-descriptions'

/**
 * The one network tag that earns on a page view rather than a click.
 *
 * Every `/play/` page is a place a search sent somebody: they arrive, press
 * Play, and the visit is over. A native card is asked for once and a click is
 * never guaranteed, so the per-page-view tag is what those visits are worth —
 * and it is the network's own tag, unchanged, from the network's own host.
 */
const PAGE_VIEW_TAG = AD_NETWORK_TAGS.find((tag) => tag.perPageView && networkTagOn(tag))

/**
 * Every tag the shelf loads, on the pages a search sends people to.
 *
 * These pages used to carry the per-page-view tag alone. A game page is where
 * most visits land, so the unit that takes a click — the social bar — was on
 * the shelf and nowhere a visitor actually arrived: two days of impressions and
 * no clicks. The list is the same one `NETWORK_BANNER_IDS` turns on, so a unit
 * is on or off on every page Ink serves, not just the app shell.
 */
const TAG_SCRIPTS = (() => {
  const tags = AD_NETWORK_TAGS.filter(networkTagOn).map((tag) => ({ id: tag.id, src: tag.src, zone: tag.zone }))
  if (tags.length === 0) return ''
  // Added by script so the one ad-free host requests none of them. On every
  // other host each tag is the same external script, unchanged, in the page's
  // head with the same attributes as before.
  return `<script>
      (function () {
        if (location.hostname.toLowerCase() === ${JSON.stringify(AD_FREE_HOST)}) return
        ${JSON.stringify(tags)}.forEach(function (tag) {
          var s = document.createElement('script')
          s.async = true
          s.setAttribute('data-cfasync', 'false')
          s.setAttribute('data-ink-ad-tag', tag.id)
          s.src = tag.src
          if (tag.zone) s.setAttribute('data-zone', tag.zone)
          document.head.appendChild(s)
        })
      })()
    </script>`
})()

/**
 * The native card, only while the shelf shows one.
 *
 * These pages are static, so the switches in `src/shared/ads.ts` never reached
 * them: the shelf stopped loading the banner and every `/play/` page kept
 * loading it. One switch, one meaning, on every page Ink serves.
 */
const NATIVE_BANNER = BANNER_ADS
  ? `<div id="${ADSTERRA_NATIVE_BANNER.containerId}" style="min-height:120px"></div>`
  : ''
/** The native script, only while the shelf shows one; the page script adds it. */
const NATIVE_BANNER_SRC = BANNER_ADS ? ADSTERRA_NATIVE_BANNER.src : ''
/**
 * The ad box for the A–Z and genre pages.
 *
 * Those pages carried the network tags and no native card and no offer link.
 * They are the pages a search sends somebody to when they do not know a game's
 * name yet, so the units sit under the heading where the first screen sees them.
 */
const LISTING_AD = BANNER_ADS
  ? `<div class="ad"><span>Sponsored</span>${NATIVE_BANNER}<a class="offer" href="${ADSTERRA_OFFER_PATH}" target="_blank" rel="noopener noreferrer sponsored">Sponsored offer →</a></div>`
  : ''
/** Loads the native script on a listing page; the ad-free host removes the box instead. */
const LISTING_AD_SCRIPT = BANNER_ADS
  ? `<script>(function () {
      if (location.hostname.toLowerCase() === ${JSON.stringify(AD_FREE_HOST)}) {
        var box = document.querySelector('.ad')
        if (box) box.remove()
        return
      }
      var nativeTag = document.createElement('script')
      nativeTag.async = true
      nativeTag.setAttribute('data-cfasync', 'false')
      nativeTag.src = ${JSON.stringify(NATIVE_BANNER_SRC)}
      document.body.appendChild(nativeTag)
    })()</script>`
  : ''
/** The per-page-view tag's id, so the Play press asks that one for a card. */
const PAGE_VIEW_TAG_ID = PAGE_VIEW_TAG ? PAGE_VIEW_TAG.id : ''

import { CATALOG, gameFrameUrl, gameThumbUrl, gameSourceUrl, type CatalogGame } from '../src/shared/games'

const ORIGIN = 'https://www.inkbrowser.dpdns.org'
const OUT = fileURLToPath(new URL('../dist/client', import.meta.url))

/**
 * A game's name as a page heading.
 *
 * Most shelf titles are names ("Retro Bowl"). A few come from Poki as a line of
 * marketing ("Play Geometry Dash Inspired games for Free on Poki"), which reads
 * as spam in a title tag, so the trailing clause is dropped and what is left is
 * trimmed of the stray "Play"/"-" it leaves behind.
 */
function displayTitle(title: string): string {
  // One shelf title is a Poki tagline rather than a name: "Play Geometry Dash
  // Inspired games for Free on Poki". The name is the part before the pitch.
  const pitched = title.match(/^play\s+(.+?)\s+(?:inspired\s+)?games?\s+(?:for\s+free\s+)?on\s+poki\s*$/i)
  if (pitched?.[1]) return pitched[1].trim()

  const cleaned = title
    .replace(/\s*[|–-]\s*play .*?on poki.*$/i, '')
    .replace(/\s*[|–-]\s*poki.*$/i, '')
    .replace(/\s*\bplay\b\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.length >= 2 ? cleaned : title
}

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The sentence that makes a page about this game rather than about the shelf. */
function about(game: CatalogGame, name: string): string {
  const category = game.category.toLowerCase()
  const genre: Record<string, string> = {
    sports: 'You pick a team, call the plays and take the shot clock down with you.',
    action: 'Short rounds, fast reflexes and a reason to hit restart one more time.',
    racing: 'Tracks are short, crashes are expected, and the timer never stops.',
    arcade: 'One button to start, no story to sit through, and a score to beat.',
    shooting: 'Aim, fire, reload — the whole loop fits in a browser tab.',
    puzzle: 'Scores come from thinking a move ahead rather than tapping faster.',
    simulation: 'Small decisions stack up: stock the shelves, serve the next customer, grow the place.',
    adventure: 'There is a map to work through and something waiting at the end of it.',
    horror: 'It is played for the jump, so headphones make it what it is.',
    clicker: 'Numbers go up, and the game is in choosing what to spend them on.',
  }
  const line = genre[category] ?? 'It runs in the tab, so there is nothing to install to start.'
  return `${name} is a ${category} game you can play in this browser tab, with no download and no account. ${line} Progress is kept by the game itself, so closing the tab does not send you back to the first level.`
}

/**
 * A genre's address, and the words people use for it.
 *
 * Nobody searches "sports game"; they search "unblocked shooting games" — the
 * adjective is how the whole shelf is found at school, so it goes in the title,
 * the heading and the description of every genre hub and game page.
 */
function genreSlug(category: string): string {
  return category.toLowerCase().replace(/[^a-z0-9]+/g, '-')
}

/** Every game in one category, A→Z. */
function inGenre(category: string): CatalogGame[] {
  return CATALOG.filter((game) => game.category === category).sort((a, b) =>
    displayTitle(a.title).localeCompare(displayTitle(b.title)),
  )
}

/** The categories on the shelf, largest first. */
function genres(): { category: string; games: CatalogGame[] }[] {
  const seen = new Map<string, CatalogGame[]>()
  for (const game of CATALOG) {
    const list = seen.get(game.category) ?? []
    list.push(game)
    seen.set(game.category, list)
  }
  return [...seen.entries()]
    .map(([category, games]) => ({ category, games }))
    .sort((a, b) => b.games.length - a.games.length)
}

/** Six neighbours in the same category, so a page is not a dead end. */
function neighbours(game: CatalogGame, count = 6): CatalogGame[] {
  const same = CATALOG.filter((other) => other !== game && other.category === game.category)
  const start = Math.max(0, same.findIndex((other) => other.slug > game.slug))
  const picked: CatalogGame[] = []
  for (let step = 0; picked.length < count && step < same.length; step += 1) {
    const candidate = same[(start + step) % same.length]
    if (candidate && !picked.includes(candidate)) picked.push(candidate)
  }
  return picked
}

const CSS = `
:root{color-scheme:light dark}
*{box-sizing:border-box}
body{margin:0;background:#f4efe4;color:#151310;font:16px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:#151310}
header{display:flex;align-items:center;gap:14px;padding:12px 18px;border-bottom:1px solid #ded7c8}
header .brand{font-weight:650;letter-spacing:-.02em;text-decoration:none}
header a{font-size:14px;text-decoration:none;color:#5d574c}
main{max-width:880px;margin:0 auto;padding:22px 18px 56px}
main.game{max-width:1220px}
main.game>*:not(.hero){max-width:844px}
h1{font-size:clamp(26px,5vw,38px);letter-spacing:-.03em;margin:0 0 6px}
.byline{margin:0 0 10px;color:#5d574c;font-size:14px}
.share{display:inline-flex;align-items:center;gap:6px;margin:0 0 16px;padding:8px 14px;border:1px solid #ded7c8;border-radius:10px;background:#fffdf8;color:#151310;font:600 13px/1 inherit;cursor:pointer}
.share:hover{opacity:.9}
.hero .ad{margin:20px 0 8px}
@media(min-width:860px){.hero{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:20px;align-items:start}.hero .ad{margin:0}}
#stage{position:relative;display:grid;place-items:center;aspect-ratio:16/9;border-radius:16px;overflow:hidden;background:#151310;border:1px solid #ded7c8}
#stage img{width:100%;height:100%;object-fit:cover;opacity:.55}
#play{position:absolute;display:inline-flex;align-items:center;gap:8px;padding:12px 22px;border:0;border-radius:12px;background:#f4efe4;color:#151310;font:600 16px/1 inherit;cursor:pointer}
#play:hover{opacity:.92}
#play[disabled]{opacity:.6;cursor:default}
.frame{width:100%;height:100%;border:0;background:#000}
h2{font-size:19px;letter-spacing:-.02em;margin:30px 0 8px}
p{margin:0 0 12px}
ol,ul{margin:0 0 12px;padding-left:20px}
li{margin:4px 0}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:8px;list-style:none;padding:0}
.grid a{display:block;padding:10px 12px;border:1px solid #ded7c8;border-radius:12px;text-decoration:none;font-size:14px;background:#fffdf8}
.ad{display:flex;flex-direction:column;align-items:center;margin:32px 0 8px}
.ad span{font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#7c7568;align-self:flex-start}
.ad iframe{border:0}
.offer{font-size:12px;color:#7c7568}
footer{border-top:1px solid #ded7c8;padding:16px 18px;font-size:12.5px;color:#7c7568}
@media (prefers-color-scheme:dark){.share{background:#1e1b17;border-color:#332f28;color:#f4efe3}body{background:#151310;color:#f4efe4}header{border-color:#332f28}header a{color:#b3aa9a}h1,.byline{color:inherit}.byline{color:#b3aa9a}#stage{border-color:#332f28}.grid a{background:#1e1b17;border-color:#332f28;color:#f4efe3}.ad span,.offer,footer{color:#a49b8b}footer{border-color:#332f28}}
`

function page(game: CatalogGame): string {
  const name = displayTitle(game.title)
  // Pages serves a directory as `/play/<slug>/` and redirects the bare form to
  // it, so the canonical and every link use the address that answers 200.
  const url = `${ORIGIN}/play/${game.slug}/`
  const cover = gameThumbUrl(game).startsWith('http') ? gameThumbUrl(game) : `${ORIGIN}${gameThumbUrl(game)}`
  const classic = Boolean(game.url)
  // "A arcade game" is what these pages said before they were crawlable, and a
  // search result is the one place a visitor reads the description. Pick the
  // article from the genre's first letter instead of hard-coding "A".
  const genre = game.category.toLowerCase()
  const article = /^[aeiou]/.test(genre) ? 'An' : 'A'
  // The publisher's own description when there is one: 465 pages sharing one
  // template sentence are thin duplicates, and a search engine answers those by
  // indexing none of them. `scripts/build-game-descriptions.ts` keeps the real
  // text; a game it could not read keeps the sentence below.
  const own = GAME_DESCRIPTIONS[game.slug]
  const description =
    own ??
    `Play ${name} free in your browser tab — no download, no account. ${article} ${genre} game on Ink, where ${CATALOG.length} games run in one tab.`
  // The title and the lead sentence carry the words a search actually uses:
  // "<game> unblocked" and "free online". The publisher's copy follows it, so
  // the snippet leads with the query instead of with a marketing sentence.
  const pageTitle = `${name} Unblocked — Play Free Online`
  const lead = `Play ${name} unblocked — free, in the tab you already have, with no download and no sign-in.`
  const snippet = `${lead} ${own ?? ''}`.replace(/\s+/g, ' ').trim().slice(0, 300)
  const genreHref = `/play/genre/${genreSlug(game.category)}/`
  const genreHrefCount = inGenre(game.category).length
  const frame = classic ? '' : gameFrameUrl(game)
  const links = neighbours(game)
    .map((other) => `<li><a href="/play/${other.slug}/">${escapeHtml(displayTitle(other.title))}</a></li>`)
    .join('')

  const structured = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'VideoGame',
    name,
    url,
    image: cover,
    genre: game.category,
    applicationCategory: 'Game',
    operatingSystem: 'Any (browser)',
    playMode: 'SinglePlayer',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  })

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(pageTitle)}</title>
    <meta name="description" content="${escapeHtml(snippet || description)}" />
    <meta name="robots" content="max-image-preview:large" />
    <meta name="ink-app" content="1" />
    <link rel="canonical" href="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Ink" />
    <meta property="og:title" content="${escapeHtml(pageTitle)}" />
    <meta property="og:description" content="${escapeHtml(snippet || description)}" />
    <meta property="og:image" content="${cover}" />
    <meta property="og:url" content="${url}" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <script type="application/ld+json">${structured}</script>
    <style>${CSS}</style>
  </head>
  <body>
    <header>
      <a class="brand" href="/">Ink</a>
      <a href="/">All games</a>
      <a href="/play/">A–Z</a>
    </header>
    <main class="game">
      <h1>${escapeHtml(name)}</h1>
      <p class="byline">${escapeHtml(game.category)} · unblocked · plays in your browser tab</p>
      <button class="share" id="share" type="button">Share this game</button>

      {/* Game and native ad share the first screen on desktop: under the 16:9
          stage the card sat at 736px of an 800px window, so nearly every
          desktop visitor never saw it. Beside the stage it is fully in view
          and the Play button stays where it was. On a phone it stays under
          the stage. */}
      <div class="hero">
        <div id="stage">
          <img src="${cover}" alt="${escapeHtml(name)}" width="640" height="360" />
          <button id="play" type="button">Play ${escapeHtml(name)}</button>
        </div>

        <div class="ad">
          <span>Sponsored</span>
          ${NATIVE_BANNER}
          <a class="offer" href="${ADSTERRA_OFFER_PATH}" target="_blank" rel="noopener noreferrer sponsored">Sponsored offer →</a>
        </div>
      </div>
    ${TAG_SCRIPTS}

      <h2>About ${escapeHtml(name)}</h2>
      <p>${escapeHtml(own ?? about(game, name))}</p>

      <h2>How to play</h2>
      <ol>
        <li>Press Play — the game loads in this page, no install and no sign-in.</li>
        <li>Use the arrow keys, WASD or the on-screen controls the game shows.</li>
        <li>Press fullscreen for the larger view; the game keeps its own progress.</li>
      </ol>

      <h2>More ${escapeHtml(game.category.toLowerCase())} games</h2>
      <ul class="grid">${links}</ul>
      <p><a href="${genreHref}">All ${genreHrefCount} unblocked ${escapeHtml(game.category.toLowerCase())} games →</a></p>

    </main>
    <footer>Ink · <a href="/">every app and game</a> · ${CATALOG.length.toLocaleString()} games in one tab</footer>
    <script>
      (function () {
        var AD_FREE = location.hostname.toLowerCase() === ${JSON.stringify(AD_FREE_HOST)}
        if (AD_FREE) {
          // The one ad-free host: no ad box, no offer link, no native script.
          var adBox = document.querySelector('.ad')
          if (adBox) adBox.remove()
        } else {
          var nativeSrc = ${JSON.stringify(NATIVE_BANNER_SRC)}
          if (nativeSrc) {
            var nativeTag = document.createElement('script')
            nativeTag.async = true
            nativeTag.setAttribute('data-cfasync', 'false')
            nativeTag.src = nativeSrc
            document.body.appendChild(nativeTag)
          }
        }
        var button = document.getElementById('play')
        var stage = document.getElementById('stage')
        if (!button || !stage) return
        var askedForCard = false
        // The way this page spreads is one person sending it to another, so the
        // phone's own share sheet comes first and a copied link is the fallback.
        var share = document.getElementById('share')
        if (share) share.addEventListener('click', function () {
          var url = location.href.split('?')[0].split('#')[0]
          if (navigator.share) {
            navigator.share({ title: document.title, url: url }).catch(function () {})
            return
          }
          if (!navigator.clipboard) return
          navigator.clipboard.writeText(url).then(function () { share.textContent = 'Link copied' }).catch(function () {})
        })
        button.addEventListener('click', function () {
          // The Play press is the one click a visitor already decided to make,
          // so it opens the sponsor in a new tab exactly as the arcade's game
          // gate does. Asking for the tab inside the click handler keeps the
          // browser's user gesture; a refused popup leaves the page as it was.
          if (!AD_FREE) {
            try {
              window.open(${JSON.stringify(ADSTERRA_OFFER_PATH)}, '_blank', 'noopener,noreferrer')
            } catch (error) {
              // The browser refused the tab: the game still loads below.
            }
          }
          // Pressing Play is this document's second page view: the visit
          // arrived on the game's own page, and Play hands the screen over to
          // the game. Monetag's in-page push spends one card per script load,
          // so the tag the document arrived with is attached again here — the
          // network's own element, unchanged, once per document, and never
          // while the tab is hidden.
          if (!AD_FREE && !askedForCard && document.visibilityState === 'visible') {
            askedForCard = true
            var first = document.querySelector('script[data-ink-ad-tag="' + ${JSON.stringify(PAGE_VIEW_TAG_ID)} + '"]')
            if (first) {
              var again = document.createElement('script')
              again.async = true
              again.setAttribute('data-cfasync', 'false')
              again.setAttribute('data-ink-ad-tag', first.getAttribute('data-ink-ad-tag'))
              again.src = first.src
              var zone = first.getAttribute('data-zone')
              if (zone) again.setAttribute('data-zone', zone)
              first.remove()
              document.head.appendChild(again)
            }
          }
          var frame = document.createElement('iframe')
          frame.className = 'frame'
          frame.title = ${JSON.stringify(name)}
          frame.allow = 'camera; microphone; fullscreen; autoplay; clipboard-read; clipboard-write; gamepad'
          frame.allowFullscreen = true
          // The frame loads from one of Ink's games hosts: the Poki route and a
          // classic's proxy session both run on that origin, so every game on
          // the shelf is served from one host. On Ink's own origin the document
          // is sandboxed to an opaque origin, and a sandbox has no caches, no
          // storage and no fullscreen: GTA's engine blocks to "Loading" on
          // caches.open() and never starts. The hosts are probed because a
          // filter blocks a name, and the first name it blocks must not stop
          // the game.
          var FRAME_HOSTS = [
            'https://fff.inkbrowser.dpdns.org',
            'https://i.inkbrowser.dpdns.org',
            'https://h.inkbrowser.dpdns.org',
            'https://g.inkbrowser.dpdns.org',
          ]
          function reachable(host) {
            return new Promise(function (resolve) {
              var timer = setTimeout(function () { resolve(false) }, 2500)
              fetch(host + '/api/frame-host', { mode: 'cors', cache: 'no-store', credentials: 'omit' })
                .then(function (response) { clearTimeout(timer); resolve(response.ok) })
                .catch(function () { clearTimeout(timer); resolve(false) })
            })
          }
          function pickHost(index) {
            if (index >= FRAME_HOSTS.length) return Promise.resolve('')
            return reachable(FRAME_HOSTS[index]).then(function (ok) {
              return ok ? FRAME_HOSTS[index] : pickHost(index + 1)
            })
          }
          ${
            classic
              ? `// A hand-listed classic is a real website: the frame needs a proxy
          // session first, exactly as the arcade opens it.
          //
          // This page is a static file, so a visitor who arrived from a search
          // has no session of any kind. The session route answers 401 to that
          // visitor, and the catch used to send them to the home page — Play
          // did nothing at all for GTA 3 and every other classic here. Take a
          // guest identity first (the same cookie the arcade's guest gate
          // sets, once a year, not once a visit), then ask for the session
          // again.
          button.disabled = true
          var entered = false
          function guest() {
            entered = true
            return fetch('/api/auth/guest', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/x-www-form-urlencoded' },
              body: 'returnTo=' + encodeURIComponent(location.pathname),
            })
          }
          function session() {
            return fetch('/api/proxy/session', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ url: ${JSON.stringify(gameSourceUrl(game))} }),
            }).then(function (response) {
              if (response.status === 401 && !entered) return guest().then(session)
              return response.json().catch(function () { return null })
            })
          }
          // The frame loads from one of Ink's frame hosts, exactly as the
          // arcade frames a classic. On Ink's own origin the proxy document is
          // sandboxed to an opaque origin, and a sandbox has no caches, no
          // storage and no fullscreen: GTA's engine blocks to "Loading" on
          // caches.open() and never starts. The hosts are probed because a
          // filter blocks a name, and the first name it blocks must not stop
          // the game.
          session()
            .then(function (body) {
              var path = body && body.session && body.session.proxyPath
              if (!path) throw new Error('no session')
              return pickHost(0).then(function (host) {
                frame.src = host + path
                stage.replaceChildren(frame)
              })
            })
            .catch(function () {
              // Sending the visitor to the home page loses the game they came
              // for. Leave the page where it is and say what happened.
              button.disabled = false
              button.textContent = 'Press Play again'
            })`
              : `// A Poki game's document is served by Ink itself, so it needs no
          // session: move the route onto the same games host and play it there.
          pickHost(0).then(function (host) {
            frame.src = host + ${JSON.stringify(frame)}
            stage.replaceChildren(frame)
          })`
          }
        })
      })()
    </script>
  </body>
</html>
`
}

/** Every game, A→Z, with a door into each genre: the hub the pages link back from. */
function indexPage(): string {
  const sorted = [...CATALOG].sort((a, b) => displayTitle(a.title).localeCompare(displayTitle(b.title)))
  const items = sorted
    .map((game) => `<li><a href="/play/${game.slug}/">${escapeHtml(displayTitle(game.title))}</a></li>`)
    .join('')
  const genreLinks = genres()
    .map(
      ({ category, games }) =>
        `<li><a href="/play/genre/${genreSlug(category)}/">${escapeHtml(category)} (${games.length})</a></li>`,
    )
    .join('')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Unblocked Games — All ${sorted.length.toLocaleString()} Free Browser Games</title>
    <meta name="description" content="Play ${sorted.length.toLocaleString()} unblocked games free in your browser tab — no download, no account, nothing to install. Every game on Ink, A to Z, grouped by genre." />
    <meta name="robots" content="max-image-preview:large" />
    <meta name="ink-app" content="1" />
    <link rel="canonical" href="${ORIGIN}/play/" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <style>${CSS}</style>
  </head>
  <body>
    <header>
      <a class="brand" href="/">Ink</a>
      <a href="/">All games</a>
    </header>
    <main>
      <h1>Unblocked games</h1>
      <p class="byline">Every game on Ink, ${sorted.length.toLocaleString()} of them, A to Z — each one opens in the tab you already have.</p>
      ${LISTING_AD}
      ${LISTING_AD_SCRIPT}
      <h2>By genre</h2>
      <ul class="grid">${genreLinks}</ul>
      <h2>All ${sorted.length.toLocaleString()} games</h2>
      <ul class="grid">${items}</ul>
    </main>
    <footer>Ink · <a href="/">every app and game</a></footer>
    ${TAG_SCRIPTS}
  </body>
</html>
`
}

/**
 * One page per genre — "unblocked shooting games" and its nine siblings.
 *
 * The genre name is how a stranger looks for a game they do not know the name
 * of, so the shelf needs a page whose title is that phrase rather than only one
 * page per title. Each hub lists every game in the genre, so it is a real index
 * of the category and not a doorway.
 */
function genrePage(category: string, games: CatalogGame[]): string {
  const slug = genreSlug(category)
  const lower = category.toLowerCase()
  const url = `${ORIGIN}/play/genre/${slug}/`
  const items = games
    .map((game) => `<li><a href="/play/${game.slug}/">${escapeHtml(displayTitle(game.title))}</a></li>`)
    .join('')
  const others = genres()
    .filter((entry) => entry.category !== category)
    .map(
      (entry) =>
        `<li><a href="/play/genre/${genreSlug(entry.category)}/">${escapeHtml(entry.category)} (${entry.games.length})</a></li>`,
    )
    .join('')
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Unblocked ${escapeHtml(category)} Games — ${games.length} Free to Play Online</title>
    <meta name="description" content="${games.length} unblocked ${escapeHtml(lower)} games you can play free in your browser tab — no download, no account. ${escapeHtml(games.slice(0, 4).map((game) => displayTitle(game.title)).join(', '))} and the rest of Ink's ${escapeHtml(lower)} shelf." />
    <meta name="robots" content="max-image-preview:large" />
    <meta name="ink-app" content="1" />
    <link rel="canonical" href="${url}" />
    <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
    <style>${CSS}</style>
  </head>
  <body>
    <header>
      <a class="brand" href="/">Ink</a>
      <a href="/">All games</a>
      <a href="/play/">A–Z</a>
    </header>
    <main>
      <h1>Unblocked ${escapeHtml(lower)} games</h1>
      <p class="byline">${games.length} ${escapeHtml(lower)} games that open in the tab you already have.</p>
      <p>Every ${escapeHtml(lower)} game on Ink, A to Z. Press one and it loads in this page: no download, no account, no install.</p>
      ${LISTING_AD}
      ${LISTING_AD_SCRIPT}
      <ul class="grid">${items}</ul>
      <h2>Other genres</h2>
      <ul class="grid">${others}</ul>
    </main>
    <footer>Ink · <a href="/">every app and game</a> · <a href="/play/">all ${CATALOG.length.toLocaleString()} games</a></footer>
    ${TAG_SCRIPTS}
  </body>
</html>
`
}

/**
 * `/l/` — every Ink link on one plain white page.
 *
 * No stylesheet, no image, no script: default black on white with default
 * blue links. It is the address a Short can show, because a school filter that
 * blocks the shelf by category or by name has nothing here to match on, and it
 * still works when the shortcut a person saved has been blocked.
 *
 * Nothing links to it from the site; it is typed from a video, so it has to be
 * short and it has to stay readable on a phone at arm's length.
 */
function plainIndex(): string {
  const sorted = [...CATALOG].sort((a, b) => displayTitle(a.title).localeCompare(displayTitle(b.title)))
  const pages = [
    ['/', 'All apps and games'],
    ['/play/', 'Games A to Z'],
    ['/butter', 'Butterfly Catch'],
    ['/butter/packs', 'Butter packs'],
    ['/chat', 'Chat'],
    ['/math', 'Browser'],
    ['/tools/pdf', 'PDF tools'],
    ['/humanizer', 'Humanizer'],
    ['/library', 'Library'],
    ['/room', 'Rooms'],
  ] as const
  const pageLinks = pages.map(([href, label]) => `<li><a href="${href}">${escapeHtml(label)}</a></li>`).join('\n')
  const gameLinks = sorted
    .map((game) => `<li><a href="/play/${game.slug}/">${escapeHtml(displayTitle(game.title))}</a></li>`)
    .join('\n')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ink</title>
<meta name="ink-app" content="1">
</head>
<body>
<h1>Ink</h1>
<p>Every page, as a plain link.</p>
<h2>Pages</h2>
<ul>
${pageLinks}
</ul>
<h2>Games</h2>
<ul>
${gameLinks}
</ul>
</body>
</html>
`
}

function sitemap(): string {
  const urls = [
    `${ORIGIN}/play/`,
    ...genres().map(({ category }) => `${ORIGIN}/play/genre/${genreSlug(category)}/`),
    ...CATALOG.map((game) => `${ORIGIN}/play/${game.slug}/`),
  ]
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (url) =>
      `  <url><loc>${url}</loc><changefreq>weekly</changefreq><priority>${url.includes('/genre/') || url === `${ORIGIN}/play/` ? '0.8' : '0.7'}</priority></url>`,
  )
  .join('\n')}
</urlset>
`
}

const started = Date.now()
await mkdir(join(OUT, 'play'), { recursive: true })
for (const game of CATALOG) {
  const directory = join(OUT, 'play', game.slug)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'index.html'), page(game))
}
await writeFile(join(OUT, 'play', 'index.html'), indexPage())
for (const { category, games } of genres()) {
  const directory = join(OUT, 'play', 'genre', genreSlug(category))
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, 'index.html'), genrePage(category, games))
}
await mkdir(join(OUT, 'l'), { recursive: true })
await writeFile(join(OUT, 'l', 'index.html'), plainIndex())
await writeFile(join(OUT, 'sitemap-games.xml'), sitemap())
console.log(`game pages: ${CATALOG.length + 1 + genres().length} written, sitemap with ${CATALOG.length + 1 + genres().length} URLs (${Date.now() - started}ms)`)
