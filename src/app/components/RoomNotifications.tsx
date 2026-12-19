import { useQueryClient } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'

import { ROOM_ID, ROOM_MESSAGE_TTL_MS } from '../../shared/config'
import type { RoomActivity, RoomActivityItem, RoomInvite, RoomMessage } from '../../shared/types'
import { api } from '../lib/api'
import { addAttention, clearAttention, setAttentionCount, setInviteAttention } from '../lib/attention'
import { cx } from '../lib/cx'
import { ensureBrowserNotificationPermission, getNotificationSettings, useNotificationSettings } from '../lib/notifications'
import { startNotificationTabs, waitForVisibleNotificationTab, withNotificationClaim } from '../lib/notification-tabs'
import { isRoomRealtimeConnected } from '../lib/realtime-status'

const INCOMING_EVENT = 'ink:room:incoming'
// One poll carries messages and invitations together. They used to be two
// requests, every ten and fifteen seconds, and the pair was 85% of the free
// daily request allowance.
const POLL_INTERVAL_MS = 120_000
/**
 * A hidden tab asks far less often. These two polls were the largest single
 * charge on the free daily request allowance: every open Ink tab, visible or
 * hidden, asked for activity every ten seconds and invites every fifteen, which
 * is 15,800 Worker requests a day for a tab nobody was looking at. Six of those
 * spent the whole 100,000 allowance. A hidden tab now asks every two minutes
 * for its first three minutes hidden, then stops.
 */
const HIDDEN_POLL_INTERVAL_MS = 120_000
/**
 * A hidden tab stops asking altogether.
 *
 * A minute was still 1,440 requests a day per tab left in a pocket, and the free
 * allowance is 100,000: overnight windows are where the whole month's headroom
 * went. Three minutes is longer than any in-app hand-off between two Ink pages,
 * so nothing that matters is missed, and returning to the tab polls at once.
 */
const HIDDEN_STOP_MS = 3 * 60_000
/**
 * How often a tab on any other page asks.
 *
 * The shelf is where most tabs spend their time, and a notice there arrives as
 * a toast that can wait several minutes without anyone noticing. A room or a
 * chat keeps the faster cadence, because that is where a message has to appear
 * while the person is looking at it.
 */
const AWAY_POLL_INTERVAL_MS = 600_000
/**
 * How often a room page asks while its own socket is connected.
 *
 * The socket already delivers every message in the open room, so this poll only
 * has to catch invitations and other rooms. A minute was 1,440 requests a day
 * for a tab whose messages were never waiting on it; ten minutes still brings
 * an invitation inside a room without a reload.
 */
const CONNECTED_ROOM_POLL_MS = 900_000
/**
 * A tab nobody has touched in this long is treated as hidden.
 *
 * A screen left open on a game, or a Chromebook closed without sleeping, still
 * reports itself visible, so the visibility rule alone never caught it. The
 * hidden cadence costs a quarter of the requests and still brings a notice
 * inside a minute; any key, tap or scroll restores the fast one.
 */
const IDLE_AFTER_MS = 10 * 60_000

/**
 * Run `task` on a timer that knows what a missed poll costs.
 *
 * The visible cadence is the product: notices arrive within seconds. The hidden
 * cadence and the failure backoff are the budget. A dropped poll used to be
 * retried on the next tick at full speed even while the server answered 504,
 * which spent requests on a server that was already failing; a run of failures
 * now doubles the gap up to five minutes, and coming back to the tab resets it.
 */
function pollOnDelay(
  task: () => Promise<void>,
  options: { visibleMs: number | (() => number); hiddenMs: number; firstMs: number },
): () => void {
  let cancelled = false
  let running = false
  let failures = 0
  let timer = 0
  // A tab that loaded in the background has no visibilitychange to learn from,
  // so the clock starts hidden in that case.
  let hiddenSince = document.visibilityState === 'visible' ? 0 : Date.now()
  let lastInput = Date.now()
  const quiet = () => document.visibilityState !== 'visible' || Date.now() - lastInput > IDLE_AFTER_MS
  const stopped = () => document.visibilityState !== 'visible' && hiddenSince > 0 && Date.now() - hiddenSince > HIDDEN_STOP_MS
  const visibleMs = () => (typeof options.visibleMs === 'function' ? options.visibleMs() : options.visibleMs)
  const delay = () =>
    Math.min(300_000, (quiet() ? options.hiddenMs : visibleMs()) * 2 ** Math.min(failures, 3))
  const schedule = (ms: number) => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => void run(), ms)
  }
  const run = async () => {
    if (cancelled || running) return
    running = true
    try {
      await task()
      failures = 0
    } catch {
      failures += 1
    } finally {
      running = false
      // A stopped tab keeps no timer at all: coming back to it runs the poll in
      // the visibility handler, so the first answer is as fresh as before.
      if (!cancelled && !stopped()) schedule(delay())
    }
  }
  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      hiddenSince = 0
      lastInput = Date.now()
      failures = 0
      void run()
      return
    }
    hiddenSince = Date.now()
  }
  const onInput = () => {
    lastInput = Date.now()
  }
  document.addEventListener('visibilitychange', onVisibility)
  const inputEvents = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
  for (const event of inputEvents) window.addEventListener(event, onInput, { passive: true })
  timer = window.setTimeout(() => void run(), options.firstMs)
  return () => {
    cancelled = true
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisibility)
    for (const event of inputEvents) window.removeEventListener(event, onInput)
  }
}

/** Routes that fill the window, where a room notice has nowhere to appear. */
const BROWSING_ROUTES = new Set(['/browser/live', '/math', '/proxy'])
/**
 * The shelf, where a tab costs nothing at all.
 *
 * Almost every open Ink tab sits on this page, and a notice has no room to
 * appear over a game anyway. Every request here was spent on a popup nobody was
 * going to see, so the shelf asks nothing until the person opens a room or a
 * chat, where the poll starts again straight away.
 */
const SHELF_ROUTES = new Set(['/', '/arcade', '/games'])
const CHAT_SURFACE = (path: string) => path === '/room' || path === '/chat' || path.startsWith('/c/')
const NOTICE_LIFETIME_MS = 7_000

type IncomingDetail = {
  messages: RoomMessage[]
  roomName?: string
}

/** Lets the open room deliver a live message to the app-wide notifier. */
export function announceRoomMessages(messages: RoomMessage[], roomName?: string): void {
  if (!messages.length) return
  window.dispatchEvent(new CustomEvent<IncomingDetail>(INCOMING_EVENT, { detail: { messages, roomName } }))
}

type Notice = {
  messageId: string
  kind?: 'message' | 'invite'
  room: string
  roomName: string
  authorName: string
  body: string
  createdAt: number
}

function roomFromLocation(location: { pathname: string; search: string }): string | null {
  if (location.pathname !== '/room') return null
  return new URLSearchParams(location.search).get('room')?.trim() || ROOM_ID
}

function messagePreview(message: RoomMessage): string {
  const body = message.body.replace(/\s+/g, ' ').trim()
  if (body) return body.length > 140 ? `${body.slice(0, 139)}…` : body
  return message.attachments?.length ? 'Sent an attachment' : 'New message'
}

function latestPerRoom(items: { message: RoomMessage; roomName?: string }[]): { message: RoomMessage; roomName?: string }[] {
  const latest = new Map<string, { message: RoomMessage; roomName?: string }>()
  for (const item of items) {
    const current = latest.get(item.message.room)
    if (!current || item.message.createdAt >= current.message.createdAt) latest.set(item.message.room, item)
  }
  return [...latest.values()]
}

export function RoomNotifications() {
  const location = useLocation()
  const client = useQueryClient()
  const settings = useNotificationSettings()
  const [notices, setNotices] = useState<Notice[]>([])
  const seen = useRef(new Set<string>())
  const timers = useRef(new Map<string, number>())
  const locationRef = useRef(location)

  useEffect(() => {
    startNotificationTabs()
  }, [])

  useEffect(() => {
    locationRef.current = location
  }, [location])

  const dismiss = useCallback((messageId: string) => {
    setNotices((current) => current.filter((notice) => notice.messageId !== messageId))
    const timer = timers.current.get(messageId)
    if (timer) window.clearTimeout(timer)
    timers.current.delete(messageId)
  }, [])

  const deliver = useCallback(
    async (messages: RoomMessage[], fallbackRoomName?: string) => {
      const fresh = messages.filter((message) => {
        if (!message || typeof message.id !== 'string' || !message.room) return false
        // The server already applies the room retention cutoff. Do not compare
        // against the browser clock here: a clock ahead of the server would
        // otherwise discard every valid message as expired.
        if (seen.current.has(message.id)) return false
        seen.current.add(message.id)
        window.setTimeout(() => seen.current.delete(message.id), ROOM_MESSAGE_TTL_MS + 60_000)
        return true
      })
      if (!fresh.length) return

      const currentRoom = roomFromLocation(locationRef.current)
      const visible = document.visibilityState === 'visible'
      const preferences = getNotificationSettings()
      // The tab title and app badge are the built-in fallback. Count every
      // room here when website notifications are enabled.
      if (!visible && preferences.inApp) {
        const unreadByRoom = new Map<string, number>()
        for (const message of fresh) {
          unreadByRoom.set(message.room, (unreadByRoom.get(message.room) ?? 0) + 1)
        }
        for (const [room, unread] of unreadByRoom) addAttention(unread, room)
      }

      for (const { message, roomName } of latestPerRoom(
        fresh.map((message) => ({
          message,
          roomName: (message as RoomActivityItem).roomName ?? fallbackRoomName,
        })),
      )) {
        const name = roomName || (message.room === ROOM_ID ? 'General' : 'Chat')
        if (visible) {
          // A visible tab gets the in-app notice only. Do not also fire a
          // browser notification for the same message.
          if (!preferences.inApp) continue
          if (currentRoom === message.room) continue
          const notice: Notice = {
            messageId: message.id,
            room: message.room,
            roomName: name,
            authorName: message.authorName,
            body: messagePreview(message),
            createdAt: message.createdAt,
          }
          // Several visible Ink tabs may all see this message. One wins the
          // shared claim and shows the notice; the rest stay silent.
          await withNotificationClaim(message.id, () => {
            setNotices((current) => [...current.filter((item) => item.room !== notice.room), notice].slice(-3))
            const existing = timers.current.get(notice.messageId)
            if (existing) window.clearTimeout(existing)
            timers.current.set(
              notice.messageId,
              window.setTimeout(() => {
                setNotices((current) => current.filter((item) => item.messageId !== notice.messageId))
                timers.current.delete(notice.messageId)
              }, NOTICE_LIFETIME_MS),
            )
          })
          continue
        }

        // A hidden tab uses the browser notification, if the person enabled it
        // and the browser has granted permission. Defer when any Ink tab is
        // visible so the alert is the in-app notice, not a native one.
        if (!preferences.browser) continue
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') continue
        if (await waitForVisibleNotificationTab()) continue
        await withNotificationClaim(message.id, () => {
          try {
            const native = new Notification(`New message in ${name}`, {
              body: `${message.authorName}: ${messagePreview(message)}`.slice(0, 180),
              tag: `ink-room-${message.room}`,
              icon: '/icons/icon-192.png',
            })
            native.onclick = () => {
              window.focus()
              native.close()
              window.location.assign(`/room?room=${encodeURIComponent(message.room)}`)
            }
          } catch {
            /* permission and platform support can change at runtime */
          }
        })
      }
    },
    [],
  )

  const deliverInvites = useCallback(async (invites: RoomInvite[]) => {
    if (!invites.length) return
    const visible = document.visibilityState === 'visible'
    const preferences = getNotificationSettings()
    const shown: string[] = []
    for (const invite of invites) {
      const key = `invite:${invite.roomId}:${invite.invitedAt}`
      if (seen.current.has(key)) continue
      if (visible) {
        if (!preferences.inApp) continue
        const notice: Notice = {
          messageId: key,
          kind: 'invite',
          room: invite.roomId,
          roomName: invite.roomName,
          authorName: invite.inviterName,
          body: 'Open the room to join.',
          createdAt: invite.invitedAt,
        }
        await withNotificationClaim(key, () => {
          seen.current.add(key)
          window.setTimeout(() => seen.current.delete(key), 5 * 60_000)
          setNotices((current) => [...current.filter((item) => item.room !== notice.room), notice].slice(-3))
          const existing = timers.current.get(notice.messageId)
          if (existing) window.clearTimeout(existing)
          timers.current.set(
            notice.messageId,
            window.setTimeout(() => {
              setNotices((current) => current.filter((item) => item.messageId !== notice.messageId))
              timers.current.delete(notice.messageId)
            }, NOTICE_LIFETIME_MS),
          )
        })
        shown.push(invite.roomId)
        continue
      }

      if (!preferences.browser) continue
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') continue
      if (await waitForVisibleNotificationTab()) continue
      await withNotificationClaim(key, () => {
        seen.current.add(key)
        window.setTimeout(() => seen.current.delete(key), 5 * 60_000)
        try {
          const native = new Notification(`Invited to ${invite.roomName}`, {
            body: `${invite.inviterName} invited you to a private room.`,
            tag: `ink-invite-${invite.roomId}`,
            icon: '/icons/icon-192.png',
          })
          native.onclick = () => {
            window.focus()
            native.close()
            window.location.assign(`/room?room=${encodeURIComponent(invite.roomId)}`)
          }
        } catch {
          /* permission and platform support can change at runtime */
        }
      })
      shown.push(invite.roomId)
    }
    if (shown.length) {
      await api('/rooms/invites/seen', { method: 'POST', json: { roomIds: shown } }).catch(() => undefined)
    }
  }, [])

  useEffect(() => {
    const incoming = (event: Event) => {
      const detail = (event as CustomEvent<IncomingDetail>).detail
      if (!detail?.messages?.length) return
      void deliver(detail.messages, detail.roomName)
    }
    window.addEventListener(INCOMING_EVENT, incoming)
    return () => window.removeEventListener(INCOMING_EVENT, incoming)
  }, [deliver])

  useEffect(() => {
    // Settings owns the switch; do not interrupt turning it off with a prompt.
    if (location.pathname === '/settings') return
    return ensureBrowserNotificationPermission()
  }, [location.pathname])

  useEffect(() => {
    if (!settings.inApp) clearAttention()
  }, [settings.inApp])

  // Which kind of page owns the poll, not the exact path: moving from chat to
  // another chat must not restart the timer and spend a fresh request. The
  // shelf and a full-window browser ask nothing at all.
  const pollScene =
    BROWSING_ROUTES.has(location.pathname) || SHELF_ROUTES.has(location.pathname)
      ? 'none'
      : CHAT_SURFACE(location.pathname)
        ? 'chat'
        : 'away'

  useEffect(() => {
    if (!settings.inApp && !settings.browser) return
    if (pollScene === 'none') return
    // The browser clock may be ahead of or behind the Worker. Leave the cursor
    // unset until the first response establishes it from the server's asOf.
    let cursor: number | null = null
    let baseline = false

    return pollOnDelay(
      async () => {
        const activity = await api<RoomActivity>(`/rooms/activity?after=${cursor ?? Date.now()}`)
        // Invitations arrive on this same answer. The title and app badge are
        // the fallback that works with browser notifications blocked, so count
        // them only while the tab is hidden; once the person returns, the
        // in-app notice or the room list takes over.
        const invites = activity.invites ?? []
        const hidden = document.visibilityState !== 'visible'
        const preferences = getNotificationSettings()
        setInviteAttention(hidden && preferences.inApp ? invites.map((invite) => invite.roomId) : [])
        if (invites.length) {
          void client.invalidateQueries({ queryKey: ['rooms'] })
          await deliverInvites(invites)
        }
        if (!baseline) {
          // The first answer is only a clock baseline. Ignore its messages so
          // old room history is not replayed, then continue from server time.
          baseline = true
          cursor = activity.asOf
          return
        }
        const last = activity.items.at(-1)
        // If the server returned a full page, continue from its newest message;
        // otherwise use the server timestamp for the next poll.
        cursor = activity.items.length >= 50 && last ? last.createdAt : activity.asOf
        await deliver(activity.items)
      },
      {
        // A room or an open chat is where a notice is the product; everywhere
        // else it is a toast, and a minute late costs nothing.
        visibleMs: () => {
          // An open room with a live socket needs nothing from this poll but its
          // invitations, and the room page says when that socket is up.
          if (CHAT_SURFACE(locationRef.current.pathname)) {
            const openRoom = roomFromLocation(locationRef.current) ?? ROOM_ID
            if (isRoomRealtimeConnected(openRoom)) return CONNECTED_ROOM_POLL_MS
            return POLL_INTERVAL_MS
          }
          return AWAY_POLL_INTERVAL_MS
        },
        hiddenMs: HIDDEN_POLL_INTERVAL_MS,
        // A page that closes or moves on before the first poll costs nothing.
        // Realtime already paints an open room's messages; this poll only
        // catches invitations and other rooms, which can wait a moment.
        firstMs: pollScene === 'chat' ? 60_000 : AWAY_POLL_INTERVAL_MS,
      },
    )
  }, [client, deliver, deliverInvites, settings.browser, settings.inApp, pollScene])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') setAttentionCount(0)
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [])

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) window.clearTimeout(timer)
      timers.current.clear()
      clearAttention()
    },
    [],
  )

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed bottom-4 right-4 z-[70] flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2"
    >
      <AnimatePresence initial={false}>
        {notices.map((notice) => (
          <motion.div
            key={notice.messageId}
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className={cx(
              'pointer-events-auto relative overflow-hidden rounded-card border border-line bg-surface shadow-pop',
              'before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-accent',
            )}
          >
            <Link
              to={`/room?room=${encodeURIComponent(notice.room)}`}
              onClick={() => dismiss(notice.messageId)}
              className="block py-3 pl-4 pr-10 transition-colors hover:bg-surface-2/70"
            >
              <span className="block text-[12.5px] font-semibold text-accent">
                {notice.kind === 'invite' ? `Invited to ${notice.roomName}` : `New message in ${notice.roomName}`}
              </span>
              <span className="mt-0.5 block truncate text-[13.5px] font-medium text-fg">
                {notice.kind === 'invite' ? `${notice.authorName} invited you` : notice.authorName}
              </span>
              <span className="mt-0.5 line-clamp-2 block text-[13px] leading-relaxed text-muted">{notice.body}</span>
            </Link>
            <button
              type="button"
              onClick={() => dismiss(notice.messageId)}
              aria-label="Dismiss notification"
              className="absolute right-2 top-2 grid size-7 place-items-center rounded-tile text-faint transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <X className="size-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
