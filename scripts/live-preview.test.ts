import assert from 'node:assert/strict'
import test from 'node:test'

import { installPokiGameBridge, isPokiAssetHost, isPokiGameWrapperUrl, rewritePokiUrls, rewriteWrapperGameUri } from '../src/worker/poki-game'
import { assetProxyPath, fetchSitePage, findSiteTarget, googleSearchQuery, installFrameBridge, normalizeSiteUrl, parseGoogleLuckyRedirect, renderProxyErrorPage, renderProxyPage, renderSearchResults, resolveProxyTarget, rewriteAssetContent, rewriteGameDocument, searchQueryFor, SiteError } from '../src/worker/site-proxy'

const TOKEN = '0123456789abcdef0123456789abcdef0123456789abcdef'
const ORIGIN = 'https://stet-5180.app.github.dev'
const PROXY_URL = `${ORIGIN}/api/web-proxy/${TOKEN}`
const PAGE = '<!doctype html><html><head><title>Poki</title></head><body><a href="/game">Game</a></body></html>'

test('live proxy delegates navigation to the parent when Codespaces needs it', () => {
  const html = renderProxyPage(PAGE, 'https://poki.com/', PROXY_URL, true)
  assert.match(html, /window\.parent!==window/)
  assert.match(html, /stet:preview-navigate/)
  assert.match(html, /go\(proxy\+'\?url='\+encodeURIComponent\(target\.href\)\)/)
})

test('live proxy keeps direct navigation outside Codespaces', () => {
  const html = renderProxyPage(PAGE, 'https://poki.com/', PROXY_URL)
  assert.match(html, /function go\(url\)\{window\.location\.href=url\}/)
  assert.doesNotMatch(html, /stet:preview-navigate/)
})

test('live proxy follows cross-origin links and scripted location changes', () => {
  const html = renderProxyPage(PAGE, 'https://poki.com/', PROXY_URL)
  assert.match(html, /protocol==='http:'/)
  assert.doesNotMatch(html, /url\.origin!==origin/)
  assert.match(html, /window\.navigation/)
  assert.match(html, /event\.destination\.sameDocument/)
})

test('live proxy turns GET forms into proxied navigation and leaves POST forms blocked', () => {
  const html = renderProxyPage('<form action="/search" method="get"><input name="q"></form>', 'https://www.google.com/', PROXY_URL)
  assert.match(html, /new FormData/)
  assert.match(html, /method!=='get'/)
  assert.match(html, /HTMLFormElement\.prototype\.submit/)
  assert.match(html, /searchParams\.append/)
  assert.match(html, /event\.key!=='Enter'/)
  assert.match(html, /node\.closest\('form'\)/)
  assert.match(html, /input\[type="submit"\]/)
  assert.match(html, /button\.value/)
  assert.match(html, /input\[name="q"\],textarea\[name="q"\]/)
})

test('standalone proxy sessions only accept public HTTP addresses', () => {
  assert.equal(normalizeSiteUrl('example.com'), 'https://example.com/')
  assert.equal(normalizeSiteUrl('https://www.example.com/docs?q=1'), 'https://www.example.com/docs?q=1')
  assert.equal(normalizeSiteUrl('http://127.0.0.1:5180/'), undefined)
  assert.equal(normalizeSiteUrl('https://user:password@example.com/'), undefined)
  assert.equal(normalizeSiteUrl('file:///etc/passwd'), undefined)
})

test('the proxy refuses every private and special-use address family', () => {
  // Metadata endpoints, private, CGNAT, link local, multicast and the test nets.
  assert.equal(normalizeSiteUrl('http://169.254.169.254/latest/meta-data/'), undefined)
  assert.equal(normalizeSiteUrl('http://100.64.0.1/'), undefined)
  assert.equal(normalizeSiteUrl('http://192.168.1.1/'), undefined)
  assert.equal(normalizeSiteUrl('http://172.16.0.1/'), undefined)
  assert.equal(normalizeSiteUrl('http://10.0.0.1/'), undefined)
  assert.equal(normalizeSiteUrl('http://198.18.0.1/'), undefined)
  assert.equal(normalizeSiteUrl('http://203.0.113.9/'), undefined)
  assert.equal(normalizeSiteUrl('http://224.0.0.1/'), undefined)
  assert.equal(normalizeSiteUrl('http://255.255.255.255/'), undefined)
  // A decimal or hex address is normalised by the URL parser, then refused.
  assert.equal(normalizeSiteUrl('http://2130706433/'), undefined)
  assert.equal(normalizeSiteUrl('http://0x7f.0.0.1/'), undefined)
  // IPv6 loopback, unique local, link local, multicast, mapped and NAT64.
  assert.equal(normalizeSiteUrl('http://[::1]/'), undefined)
  assert.equal(normalizeSiteUrl('http://[fd00::1]/'), undefined)
  assert.equal(normalizeSiteUrl('http://[fe80::1]/'), undefined)
  assert.equal(normalizeSiteUrl('http://[ff02::1]/'), undefined)
  assert.equal(normalizeSiteUrl('http://[::ffff:127.0.0.1]/'), undefined)
  assert.equal(normalizeSiteUrl('http://[64:ff9b::7f00:1]/'), undefined)
  // Public addresses still pass.
  assert.equal(normalizeSiteUrl('https://example.com/'), 'https://example.com/')
  assert.equal(normalizeSiteUrl('http://8.8.8.8/'), 'http://8.8.8.8/')
})

test('a token can browse to another public site but never a private host', () => {
  assert.equal(
    resolveProxyTarget('https://www.google.com/', 'https://www.google.com/search?q=stet'),
    'https://www.google.com/search?q=stet',
  )
  assert.equal(resolveProxyTarget('https://www.google.com/', 'https://example.com/'), 'https://example.com/')
  assert.equal(resolveProxyTarget('https://www.google.com/', 'http://127.0.0.1:5180/'), undefined)
  assert.equal(resolveProxyTarget('https://www.google.com/', 'file:///etc/passwd'), undefined)
})

test('show google.com is detected as a live site', () => {
  assert.equal(findSiteTarget('show google.com'), 'https://google.com/')
})

test('Google landing pages use a local preview instead of failing with 429', async () => {
  // Google's response from a Worker egress range varies by network. Pin the
  // upstream status this fallback exists for instead of making CI depend on a
  // live request to Google.
  const originalFetch = globalThis.fetch
  globalThis.fetch = (async () => new Response('', { status: 429 })) as typeof fetch
  try {
    const page = await fetchSitePage('https://www.google.com/')
    assert.equal(page.title, 'Google')
    // The form posts back to the capability URL the route fills in, so a search
    // opens the preview's own result list instead of leaving for google.com.
    assert.match(page.html, /action="__ink_proxy_search__"/)
    assert.doesNotMatch(page.html, /action="https:\/\/www\.google\.com\/search"/)
    assert.match(page.html, /name="q"/)
    // A clean Google page: no development note about where it came from.
    assert.doesNotMatch(page.html, /Live preview/i)

    const country = await fetchSitePage('https://www.google.co.uk/webhp?igu=1')
    assert.equal(country.title, 'Google')
    // Every country domain posts back to the same capability placeholder.
    assert.match(country.html, /action="__ink_proxy_search__"/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('proxy block diagnostics show the HTTP status, target and filter reason', () => {
  const html = renderProxyErrorPage(
    new SiteError(451, 'Securly redirected the proxy to its block page. The network filter is blocking this site.'),
    'https://poki.com/',
  )
  assert.match(html, /Preview blocked/)
  assert.match(html, /HTTP status/)
  assert.match(html, /451/)
  assert.match(html, /poki\.com/)
  assert.match(html, /Securly/)
  assert.match(html, /network filter/)
  assert.match(html, /does not bypass network filters/)
})

test('runtime same-site requests go through the network proxy', () => {
  const html = renderProxyPage(PAGE, 'https://freezenova.com/game', PROXY_URL)
  assert.match(html, /\/net\?url=/)
  assert.match(html, /XMLHttpRequest\.prototype\.open/)
  assert.match(html, /navigator\.sendBeacon/)
})

test('an isolated preview origin keeps native storage and cookies', () => {
  const html = renderProxyPage(PAGE, 'https://poki.com/', PROXY_URL, false, true)
  assert.doesNotMatch(html, /Object\.defineProperty\(window,'localStorage'/)
  assert.match(html, /history\.replaceState/)
})

test('the opaque sandbox keeps memory storage shims', () => {
  const html = renderProxyPage(PAGE, 'https://poki.com/', PROXY_URL)
  assert.match(html, /Object\.defineProperty\(window,'localStorage'/)
})

test('the opaque sandbox provides the storage Unity games request before loading', () => {
  const html = renderProxyPage(PAGE, 'https://freezenova.com/game', PROXY_URL)
  assert.match(html, /Object\.defineProperty\(window,'caches'/)
  assert.match(html, /Object\.defineProperty\(window,'indexedDB'/)
  assert.match(html, /function memoryCacheStorage/)
  assert.match(html, /function memoryIndexedDB/)
})

test('live proxy serves scripts, styles and images through the asset proxy', () => {
  const html = renderProxyPage(
    '<script type="module" crossorigin src="/assets/index.js"></script><link rel="stylesheet" href="/assets/site.css"><img src="/cover.png"><a href="/game">Game</a>',
    'https://freezenova.com/',
    PROXY_URL,
  )
  assert.ok(html.includes(`${PROXY_URL}/p/https/freezenova.com/assets/index.js`))
  assert.ok(html.includes(`${PROXY_URL}/p/https/freezenova.com/assets/site.css`))
  assert.ok(html.includes(`${PROXY_URL}/p/https/freezenova.com/cover.png`))
  assert.ok(html.includes('href="https://freezenova.com/game"'))
})

test('Unity build assets stay direct so large game data can load', () => {
  const html = renderProxyPage(
    '<script src="/2024/unity2/fps-strike/Build/game.loader.js"></script>',
    'https://cdn.example/game/index.html',
    PROXY_URL,
  )
  assert.ok(html.includes('https://cdn.example/2024/unity2/fps-strike/Build/game.loader.js'))
  assert.doesNotMatch(html, /\/p\/https\/cdn\.example\/2024\/unity2\/fps-strike\/Build\//)
})

test('runtime third-party requests go through the network proxy too', () => {
  const html = renderProxyPage(PAGE, 'https://poki.com/', PROXY_URL)
  assert.doesNotMatch(html, /url\.origin!==siteOrigin&&url\.origin!==appOrigin/)
  assert.match(html, /return proxy\+'\/net\?url='\+encodeURIComponent\(url\.href\)/)
})

test('asset proxy paths preserve the source directory and query', () => {
  assert.equal(
    assetProxyPath(PROXY_URL, 'https://freezenova.com/assets/app.js?v=1'),
    `${PROXY_URL}/p/https/freezenova.com/assets/app.js?q=v%3D1`,
  )
})

test('asset content rewrites root CSS and Vite preload paths', () => {
  const css = new TextEncoder().encode('body{background:url(/imgs/emeralds.svg)}')
  const rewrittenCss = new TextDecoder().decode(
    rewriteAssetContent(css.buffer as ArrayBuffer, 'text/css', 'https://freezenova.com/assets/site.css', PROXY_URL),
  )
  assert.ok(rewrittenCss.includes(`${PROXY_URL}/p/https/freezenova.com/imgs/emeralds.svg`))

  const js = new TextEncoder().encode('const deps=["assets/page.js"];Vb=function(a){return"/"+a}')
  const rewrittenJs = new TextDecoder().decode(
    rewriteAssetContent(js.buffer as ArrayBuffer, 'text/javascript', 'https://freezenova.com/assets/index.js', PROXY_URL),
  )
  assert.ok(rewrittenJs.includes(`function(a){return"${PROXY_URL}/p/https/freezenova.com/" + a}`))
})

test('any public domain is detected as a live site, not just a fixed list', () => {
  assert.equal(findSiteTarget('open neal.fun'), 'https://neal.fun/')
  assert.equal(findSiteTarget('show example.games/play'), 'https://example.games/play')
})

test('Google searches stay inside the live preview', () => {
  const html = renderProxyPage(PAGE, 'https://www.google.com/', PROXY_URL)
  assert.doesNotMatch(html, /nativeOpen\(target\.href,'_blank','noopener,noreferrer'\)/)
  assert.doesNotMatch(html, /isGoogleSearch/)
  assert.doesNotMatch(html, /markGoogleSearchForms/)
  assert.doesNotMatch(html, /target="_blank"/)
  assert.match(html, /go\(proxy\+'\?url='\+encodeURIComponent\(target\.href\)\)/)
})

test('Google search and lucky-redirect detection stays specific', () => {
  assert.equal(googleSearchQuery('https://www.google.com/search?q=poki'), 'poki')
  assert.equal(googleSearchQuery('https://www.google.co.uk/search?q=stet'), 'stet')
  assert.equal(googleSearchQuery('https://www.bing.com/search?q=poki'), undefined)
  assert.equal(googleSearchQuery('https://www.google.com/'), undefined)
  assert.equal(
    parseGoogleLuckyRedirect('https://www.google.com/url?q=https%3A%2F%2Fpoki.com%2F'),
    'https://poki.com/',
  )
  assert.equal(parseGoogleLuckyRedirect('https://poki.com/'), 'https://poki.com/')
  assert.equal(parseGoogleLuckyRedirect('https://www.google.com/search?q=poki'), undefined)
  assert.equal(parseGoogleLuckyRedirect('http://127.0.0.1:5180/'), undefined)
  assert.equal(parseGoogleLuckyRedirect(null), undefined)
})

test('scripted popups stay in the live proxy', () => {
  const html = renderProxyPage(PAGE, 'https://poki.com/', PROXY_URL)
  assert.match(html, /window\.open=function/)
  assert.match(html, /nativeOpen\.apply/)
})

test('Google pages keep the search form but drop Google scripts', () => {
  const html = renderProxyPage(
    '<html><head></head><body><form action="/search" method="get"><input name="q"></form><script>googleNoise()</script></body></html>',
    'https://www.google.com/',
    'http://localhost/api/web-proxy/token',
  )
  assert.match(html, /<form action="https:\/\/www\.google\.com\/search"/)
  assert.doesNotMatch(html, /target="_blank"/)
  assert.doesNotMatch(html, /googleNoise/)
})

test('search query extraction recognises search engines only', () => {
  assert.equal(searchQueryFor('https://www.google.com/search?q=poki'), 'poki')
  assert.equal(searchQueryFor('https://www.google.co.uk/search?q=stet%20docs'), 'stet docs')
  assert.equal(searchQueryFor('https://www.bing.com/search?q=snake'), 'snake')
  assert.equal(searchQueryFor('https://html.duckduckgo.com/html/?q=games'), 'games')
  assert.equal(searchQueryFor('https://www.google.com/'), undefined)
  assert.equal(searchQueryFor('https://example.com/search?q=poki'), undefined)
})

test('search results escape markup and provide a search-again form', () => {
  const html = renderSearchResults('poki <script>', 'https://www.google.com/search?q=poki', [
    { title: 'Poki <b>', url: 'https://poki.com/', snippet: 'Free games & fun' },
  ])
  // The page is the result list itself: no development note above it.
  assert.match(html, /<ol>/)
  assert.match(html, /Poki &lt;b&gt;/)
  assert.match(html, /href="https:\/\/poki\.com\/"/)
  assert.match(html, /action="https:\/\/www\.google\.com\/search"/)
  assert.match(html, /name="q"/)
  assert.match(html, /Free games &amp; fun/)
  assert.doesNotMatch(html, /data-stet-external/)
  assert.doesNotMatch(html, /target="_blank"/)
  assert.doesNotMatch(html, /<script>/i)
})

test('Poki asset hosts are rewritten to the scoped CDN route', () => {
  // Absolute URLs in a game bundle, a stylesheet or the page shell.
  assert.equal(rewritePokiUrls('https://game-cdn.poki.com/v3/x.js'), '/api/poki-cdn/game-cdn.poki.com/v3/x.js')
  assert.equal(rewritePokiUrls('//a.poki.com/fonts/x.woff2'), '/api/poki-cdn/a.poki.com/fonts/x.woff2')
  assert.equal(rewritePokiUrls('https://leveldata.poki.io/animations'), '/api/poki-cdn/leveldata.poki.io/animations')
  assert.equal(rewritePokiUrls('https://poki.com/sitelock'), '/api/poki-cdn/poki.com/sitelock')
  // The image and font CDN is a separate Poki domain.
  assert.equal(rewritePokiUrls('https://img.poki-cdn.com/cdn-cgi/image/x.jpg'), '/api/poki-cdn/img.poki-cdn.com/cdn-cgi/image/x.jpg')
  assert.equal(isPokiAssetHost('img.poki-cdn.com'), true)
  assert.equal(isPokiAssetHost('poki-cdn.com'), true)
  // A page with its own <base> needs an absolute route on the app origin.
  assert.equal(
    rewritePokiUrls('url(https://a.poki-cdn.com/f.woff2)', 'https://ink.example'),
    'url(https://ink.example/api/poki-cdn/a.poki-cdn.com/f.woff2)',
  )
  // Anything that only looks like Poki keeps its address.
  assert.equal(rewritePokiUrls('https://example.com/poki.com'), 'https://example.com/poki.com')
  assert.equal(rewritePokiUrls('https://poki.com.evil.example/x'), 'https://poki.com.evil.example/x')
  // Hosts the route accepts are Poki's own, nothing else.
  assert.equal(isPokiAssetHost('poki.com'), true)
  assert.equal(isPokiAssetHost('games.poki.com'), true)
  assert.equal(isPokiAssetHost('poki.io'), true)
  assert.equal(isPokiAssetHost('poki.com.evil.example'), false)
  assert.equal(isPokiAssetHost('evilpoki.com'), false)
})

test('the Poki wrapper loads its game through this origin', () => {
  const token = 'a'.repeat(48)
  const html = rewriteWrapperGameUri(
    '{"gameUri":"https://5dd312fa-015f-11ea-ad56-9cb6d0d995f7.gdn.poki.com/ec5c789a-69d7-476d-aa4e-1a0064850d79/index.html?country=US"}',
    token,
    'https://ink.example',
  )
  assert.equal(
    html,
    `{"gameUri":"https://ink.example/api/poki-game/${token}/5dd312fa-015f-11ea-ad56-9cb6d0d995f7/ec5c789a-69d7-476d-aa4e-1a0064850d79/index.html?country=US"}`,
  )
  // Anything that is not a Poki game address is left alone.
  assert.equal(rewriteWrapperGameUri('{"gameUri":"https://evil.example/x"}', token, 'https://ink.example'), '{"gameUri":"https://evil.example/x"}')
})

test('Poki wrapper URLs accept current and legacy shapes', () => {
  assert.equal(
    isPokiGameWrapperUrl('https://games.poki.com/5dd312fa-015f-11ea-ad56-9cb6d0d995f7?tag=x'),
    true,
  )
  assert.equal(isPokiGameWrapperUrl('https://games.poki.com/123/5dd312fa-015f-11ea-ad56-9cb6d0d995f7'), true)
  assert.equal(isPokiGameWrapperUrl('https://games.poki.com/458768/2048'), true)
  assert.equal(isPokiGameWrapperUrl('https://evil.example/5dd312fa-015f-11ea-ad56-9cb6d0d995f7'), false)
})

test('the frame bridge proxies ordinary iframes and reserves the game wrapper for game hosts', () => {
  const html = installFrameBridge(
    '<!doctype html><html><head></head><body><iframe src="https://example.com/embed"></iframe></body></html>',
    {
      proxyUrl: PROXY_URL,
      gameStartUrl: `${ORIGIN}/api/poki-game/start/${TOKEN}`,
      gameHosts: ['games.poki.com'],
    },
  )
  assert.match(html, /querySelectorAll\('iframe'\)/)
  assert.match(html, /indexOf\('\/api\/web-proxy\/'\)/)
  assert.match(html, /gameHosts/)
  assert.match(html, /poki-game\/start/)
  assert.match(html, /frame\.setAttribute\('src',target\)/)
  assert.doesNotMatch(html, /closest\('#game-player'\)/)
})

test('the frame bridge lets site frames use fullscreen and pointer lock', () => {
  const html = installFrameBridge('<iframe src="about:blank"></iframe>', { proxyUrl: PROXY_URL })
  assert.match(html, /frame\.setAttribute\('allowfullscreen',''\)/)
  assert.match(html, /fullscreen/)
  assert.match(html, /allowParts\.push\('pointer-lock'\)/)
  assert.match(html, /pointer-lock/)
  assert.match(html, /allowFrame\(frame\);\s*var raw=/)
  assert.match(html, /if\(frame\.getAttribute\('sandbox'\)!==nextSandbox\)frame\.setAttribute\('sandbox',nextSandbox\)/)
})

test('a proxied page has an in-preview fallback when fullscreen stalls', () => {
  const html = renderProxyPage(PAGE, 'https://poki.com/', PROXY_URL)
  assert.match(html, /__stetFullscreenFallback/)
  assert.match(html, /Exit fullscreen/)
  assert.match(html, /Element\.prototype\.requestFullscreen/)
})

test('the frame bridge delegates a game navigation to the parent in Codespaces', () => {
  const html = installFrameBridge(PAGE, { proxyUrl: PROXY_URL, parentNavigation: true })
  assert.match(html, /var parentNav=true;/)
  assert.match(html, /stet:preview-navigate/)
})

test('a deferred game iframe starts after a stalled ad wrapper', () => {
  const html = installFrameBridge('<iframe data-src="./index.html"></iframe>', { proxyUrl: PROXY_URL })
  assert.match(html, /iframe\[data-src\]/)
  assert.match(html, /frame\.getAttribute\('data-src'\)/)
  assert.match(html, /frame\.style\.pointerEvents='auto'/)
  assert.match(html, /\},4500\)/)
})

test('a pre.html ad wrapper is replaced by its sibling game document', () => {
  const html = installFrameBridge('<iframe src="https://cdn.example/game/pre.html"></iframe>', { proxyUrl: PROXY_URL })
  assert.match(html, /url\.pathname\.slice\(-9\)/)
  assert.match(html, /'\/index\.html'/)
  // The game document goes through the capability proxy. The service worker
  // route answered 404 there, and a frame left holding the portal's own copy
  // then fetched the engine's build files straight from the site's CDN.
  assert.match(html, /target=\(game&&gameStart\?gameStart:proxy\)\+'\?url='/)
  assert.doesNotMatch(html, /\/service\/'\+/)
  assert.doesNotMatch(html, /servicePath/)
})

test('a page a portal copies into a frame is fetched through the proxy too', () => {
  const html = rewriteGameDocument(
    '<html><head><script src="/assets/promo/promo.js"></script><base href="https://d1b8.cloudfront.net/2026/unity/game/"><script src="Build/game.loader.js"></script><script src="/assets/scripts/game.js"></script></head><body><canvas id="unity-canvas"></canvas></body></html>',
    'https://d1b8.cloudfront.net/2026/unity/game/index.html',
    PROXY_URL,
  )
  assert.doesNotMatch(html, /assets\/promo\/promo\.js/)
  assert.ok(html.includes(`${PROXY_URL}/p/https/d1b8.cloudfront.net/2026/unity/game/Build/game.loader.js`))
  assert.ok(html.includes(`${PROXY_URL}/p/https/d1b8.cloudfront.net/assets/scripts/game.js`))
  assert.ok(html.includes('unity-canvas'))
  // The engine resolves its data and Wasm files against the page's own base, so
  // the page also needs the runtime shim that sends those requests through the
  // proxy.
  assert.ok(html.includes("/net?url='"))
})

test('a copied game document is reopened at its own page, not its loader', () => {
  const html = installFrameBridge('<iframe src="https://cdn.example/game/index.html"></iframe>', { proxyUrl: PROXY_URL })
  // The base names the game's directory; the loader lives a level below it and
  // is a script, so loading that address as a page handed the frame JavaScript.
  assert.match(html, /var path=proxy\+'\?url='\+encodeURIComponent\(href\)/)
  assert.doesNotMatch(html, /game\\.loader\\.js/)
})

test('embedded game ad loaders are stripped without touching Unity', () => {
  const page = renderProxyPage(
    '<html><head><script src="/assets/promo/promo.js"></script><script>!function(e,t){a.src="https://universal.wgplayer.com/tag/"}(document);</script></head><body><script src="Build/game.loader.js"></script><canvas id="unity-canvas"></canvas></body></html>',
    'https://db2.duckmath.org/2024/unity2/fps-strike/index.html',
    PROXY_URL,
  )
  assert.doesNotMatch(page, /assets\/promo\/promo\.js/)
  assert.doesNotMatch(page, /universal\.wgplayer\.com/)
  assert.match(page, /Build\/game\.loader\.js/)
  assert.match(page, /unity-canvas/)
})

test('the promo ad asset is emptied inside a live preview', () => {
  const bytes = new TextEncoder().encode('class AdManager { constructor() { this.overlay = 1 } }')
  const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const out = rewriteAssetContent(body, 'application/javascript', 'https://db2.duckmath.org/assets/promo/promo.js', PROXY_URL)
  assert.equal(new TextDecoder().decode(out), '')
})

test('game.js cannot send an embedded preview to the ad wrapper', () => {
  const source = "console.log('pre');window.location.href = './pre.html';function InitApi(){}"
  const bytes = new TextEncoder().encode(source)
  const body = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const out = new TextDecoder().decode(
    rewriteAssetContent(body, 'application/javascript', 'https://db2.duckmath.org/assets/scripts/game.js', PROXY_URL),
  )
  assert.doesNotMatch(out, /window\.location\.href\s*=\s*['"]\.\/pre\.html['"]/)
  assert.match(out, /void 0/)
  assert.match(out, /function InitApi/)
})

test('Poki game bridge hands off to the parent only in Codespaces', () => {
  const direct = installPokiGameBridge(PAGE, TOKEN, ORIGIN)
  assert.match(direct, /var parentNav=false;/)
  const delegated = installPokiGameBridge(PAGE, TOKEN, ORIGIN, true)
  assert.match(delegated, /var parentNav=true;/)
  assert.match(delegated, /stet:preview-navigate/)
})
