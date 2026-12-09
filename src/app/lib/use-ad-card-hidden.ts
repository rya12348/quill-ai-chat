import { useEffect } from 'react'

/**
 * Hides Ink's in-page ad card while a story surface is open.
 *
 * The card is a fixed iframe the network injects beside `<body>` with a
 * z-index in the billions, so it sits over a full-screen game no matter what
 * the game renders. Nothing here removes, rewrites or reloads it: one node is
 * hidden for the length of the visit and its own `display` is put back on the
 * way out. Only a fixed iframe above z 1,000,000 is ever touched, which is only
 * ever the injected card — never the proxied page, which is not fixed.
 *
 * The card rewrites its own inline style every so often, which puts it back, so
 * a light interval re-applies the hide; the observer catches a fresh node.
 */
export function useAdCardHidden(): void {
  useEffect(() => {
    const hidden = new Map<HTMLIFrameElement, string>()
    const hide = (frame: HTMLIFrameElement) => frame.style.setProperty('display', 'none', 'important')

    const sweep = () => {
      for (const frame of document.querySelectorAll('iframe')) {
        if (!hidden.has(frame)) {
          const style = window.getComputedStyle(frame)
          if (style.position !== 'fixed' || Number(style.zIndex) < 1_000_000) continue
          hidden.set(frame, frame.style.display)
        }
        if (frame.style.display !== 'none') hide(frame)
      }
    }

    sweep()
    const observer = new MutationObserver(sweep)
    observer.observe(document.documentElement, { childList: true })
    const timer = window.setInterval(sweep, 1200)

    return () => {
      observer.disconnect()
      window.clearInterval(timer)
      for (const [frame, display] of hidden) frame.style.setProperty('display', display || 'block', 'important')
    }
  }, [])
}
