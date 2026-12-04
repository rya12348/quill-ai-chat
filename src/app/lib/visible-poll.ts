/**
 * An interval that only spends Worker requests while the tab is on screen.
 *
 * A party table polled once a second from a tab left open overnight is 86,000
 * requests nobody ever saw. Polling only while the page is visible turns that
 * into nothing, costs a watching player exactly what it cost before, and runs
 * once the moment the tab comes back so nothing looks stale on return.
 */
export function visibleInterval(run: () => void, ms: number): () => void {
  function tick() {
    if (document.visibilityState === 'visible') run()
  }

  let timer = window.setInterval(tick, ms)

  function onVisibility() {
    if (document.visibilityState !== 'visible') return
    window.clearInterval(timer)
    run()
    timer = window.setInterval(tick, ms)
  }

  document.addEventListener('visibilitychange', onVisibility)

  return () => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
