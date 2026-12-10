import { adSrc } from '../../shared/ads'

/**
 * Points an ad script's own requests back at Ink, whatever URL it builds.
 *
 * A tag is not one file. It finishes by making more: a script, an image, an
 * iframe on the network's CDN. Both networks now hand that part over wrapped in
 * a string table — the address is put together at run time from encoded pieces —
 * so the Worker cannot see it in the text and a domain list still matches it on
 * the way out.
 *
 * What the Worker can never see, the browser can: the finished address lands in
 * an element's `src`, or in a `fetch`, an XHR or a beacon. All of them are caught
 * here, and an ad address becomes the same file under `/ad/` on this host. The
 * tag keeps working; only the host it talks to changes.
 *
 * Nothing is guessed. `adSrc` returns an address untouched unless its host is
 * one of the two networks', so every other image, frame and script on the page —
 * the shelf, the games, a proxied site — is left exactly as it was.
 */

let installed = false

/** The elements a tag draws itself with. A link is deliberately not here. */
function isAdElement(element: Element): boolean {
  return (
    element instanceof HTMLScriptElement ||
    element instanceof HTMLImageElement ||
    element instanceof HTMLIFrameElement ||
    element instanceof HTMLEmbedElement
  )
}

/**
 * Installs the shim once per document.
 *
 * It runs before the first tag is appended and stays for the life of the page: a
 * tag asks for a file when it feels like it, often seconds after it loaded, and a
 * shim that expired would miss exactly those requests.
 */
export function installAdHostShim(): void {
  if (typeof window === 'undefined' || installed) return
  installed = true

  for (const ctor of [HTMLScriptElement, HTMLImageElement, HTMLIFrameElement, HTMLEmbedElement]) {
    const descriptor = Object.getOwnPropertyDescriptor(ctor.prototype, 'src')
    if (!descriptor?.get || !descriptor.set) continue
    Object.defineProperty(ctor.prototype, 'src', {
      configurable: true,
      enumerable: descriptor.enumerable,
      get() {
        return descriptor.get?.call(this)
      },
      set(value: string) {
        descriptor.set?.call(this, adSrc(String(value)))
      },
    })
  }

  const setAttribute = Element.prototype.setAttribute
  Element.prototype.setAttribute = function (this: Element, name: string, value: string) {
    if (name.toLowerCase() === 'src' && isAdElement(this)) return setAttribute.call(this, name, adSrc(String(value)))
    return setAttribute.call(this, name, value)
  }

  // The rest of a tag's conversation with its network: the script it asks its
  // worker for, and the beacon that reports what the page did with it. A beacon
  // that never arrives is an impression the network never counts.
  const originalFetch = window.fetch.bind(window)
  window.fetch = function (input: RequestInfo | URL, init?: RequestInit) {
    if (typeof input === 'string' || input instanceof URL) return originalFetch(adSrc(String(input)), init)
    const next = adSrc(input.url)
    return originalFetch(next === input.url ? input : new Request(next, input), init)
  }

  const open = XMLHttpRequest.prototype.open
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    return (open as unknown as (...args: unknown[]) => void).call(this, method, adSrc(String(url)), ...rest)
  } as typeof XMLHttpRequest.prototype.open

  if (typeof navigator.sendBeacon === 'function') {
    const sendBeacon = navigator.sendBeacon.bind(navigator)
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null) => sendBeacon(adSrc(String(url)), data)
  }
}
