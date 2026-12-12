import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

import { isVisitorId, trafficPath } from '../../shared/traffic'

const VISITOR_KEY = 'ink:traffic-visitor:v1'
const BEACON_KEY = 'ink:traffic-beacon:v2'

/** Today, in the same shape the Worker stores a day in. */
function beaconDay(): string {
  return new Date().toISOString().slice(0, 10)
}
let memoryVisitorId: string | undefined

/**
 * One random browser id shared by every beacon from this tab. It is created
 * before the first request, so two effects firing together cannot claim two
 * different visitors before the server's cookie comes back. The server also
 * sets a cookie; either one keeps the visitor stable if the other is cleared.
 */
function trafficVisitorId(): string {
  if (memoryVisitorId) return memoryVisitorId
  try {
    const stored = window.localStorage.getItem(VISITOR_KEY)
    if (isVisitorId(stored)) {
      memoryVisitorId = stored
      return stored
    }
  } catch {
    // Storage can be unavailable in private or restricted contexts.
  }
  const created = crypto.randomUUID()
  memoryVisitorId = created
  try {
    window.localStorage.setItem(VISITOR_KEY, created)
  } catch {
    // The in-memory id still keeps this page stable.
  }
  return created
}

/**
 * Records page views as the SPA changes route. Static pages are served by the
 * assets binding without entering the Worker, so the Worker cannot count them
 * on its own. This sends one beacon per new normalized path and never includes
 * the query string, conversation id or share token.
 */
export function usePageTraffic() {
  const location = useLocation()
  const last = useRef<string | null>(null)

  useEffect(() => {
    const path = trafficPath(location.pathname)
    if (!path || path === last.current) return
    last.current = path
    // One beacon per person per day, not one per tab. The count that matters is
    // how many people arrive; every extra page a visitor opens used to cost
    // another Worker request for a row in a panel, and a visitor who reads three
    // pages cost three. A second tab used to cost one more as well, because
    // sessionStorage starts empty in each one. localStorage is shared by every
    // tab, so a returning visitor's second tab, and every reload after it, costs
    // nothing until tomorrow. The first path still names where they landed.
    try {
      const day = beaconDay()
      if (window.localStorage.getItem(BEACON_KEY) === day) return
      window.localStorage.setItem(BEACON_KEY, day)
    } catch {
      // Storage can be unavailable in private or restricted contexts.
    }
    void fetch('/api/traffic', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path, visitorId: trafficVisitorId() }),
      keepalive: true,
    }).catch(() => {
      // Traffic is best-effort; a failed count must never interrupt the page.
    })
  }, [location.pathname])
}
