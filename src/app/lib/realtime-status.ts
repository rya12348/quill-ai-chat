/**
 * Whether the open room's socket is connected, for the app-wide notifier.
 *
 * The room page owns the socket. The notifier is a separate component and has
 * to know when a live socket already carries the messages, so it can stop
 * asking the Worker for them on a short timer.
 */
let connectedRoom = ''

export function setRoomRealtimeConnected(roomId: string, connected: boolean): void {
  if (connected) {
    connectedRoom = roomId
    return
  }
  if (connectedRoom === roomId) connectedRoom = ''
}

export function isRoomRealtimeConnected(roomId: string): boolean {
  return Boolean(roomId) && connectedRoom === roomId
}
