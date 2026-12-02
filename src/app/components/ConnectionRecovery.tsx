import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'

import { checkConnection, setOffline, useOffline } from '../lib/offline'

const PROBE_INTERVAL = 5_000
const PROBE_MAX_INTERVAL = 60_000

/**
 * Chromebooks can briefly report a page as offline around sleep, resume or a
 * Wi-Fi handoff. The browser's online event is not guaranteed in those cases,
 * so while the app is offline, probe the small health route and refetch what is
 * on screen as soon as the server answers.
 */
export function ConnectionRecovery() {
  const offline = useOffline()
  const client = useQueryClient()

  // A tab resuming with a failed query should not stay on the offline error
  // until the person reloads. These events are cheap and only retry failures
  // outside the offline polling loop.
  useEffect(() => {
    const retryFailed = () => {
      void client.refetchQueries({
        type: 'active',
        predicate: (query) => query.state.status === 'error',
      })
    }
    const onOnline = () => {
      setOffline(false)
      retryFailed()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') retryFailed()
    }
    window.addEventListener('online', onOnline)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [client])

  useEffect(() => {
    if (!offline) return
    let stopped = false
    let probing = false
    let failures = 0
    let timer = 0
    const probe = async () => {
      if (stopped || probing) return
      probing = true
      try {
        const reachable = await checkConnection()
        if (stopped) return
        if (!reachable) {
          // A server that is down answers every probe with a failed request,
          // and on the free plan those are a scarce daily budget: back off
          // while it keeps failing instead of probing every five seconds in
          // every open tab. The visibility and online handlers still probe the
          // moment there is something new to try, so recovery stays instant.
          failures += 1
          schedule()
          return
        }
        failures = 0
        await client.refetchQueries({ type: 'active' })
        if (!stopped) schedule()
      } finally {
        probing = false
      }
    }

    const schedule = () => {
      window.clearTimeout(timer)
      if (stopped || document.visibilityState !== 'visible') return
      const wait = Math.min(PROBE_MAX_INTERVAL, PROBE_INTERVAL * 2 ** Math.min(failures, 4))
      timer = window.setTimeout(() => void probe(), wait)
    }

    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      failures = 0
      void probe()
    }
    document.addEventListener('visibilitychange', onVisible)
    void probe()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [client, offline])

  return null
}
