import { Database } from 'lucide-react'

import { BRAND } from '../../shared/config'

/**
 * The only screen left from the old auth page.
 *
 * Ink has no sign-in wall: a visitor gets a guest identity on the first request
 * and goes straight to the shelf. An account form only ever appeared when that
 * hand-out failed, which is exactly when a form cannot work either — so the
 * remaining case is telling the person the server could not be reached, and
 * letting them retry.
 */
export function SetupNeeded({ message, onRetry, database }: { message: string; onRetry?: () => void; database?: boolean }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6">
      <div className="max-w-md text-center">
        <div className="mx-auto grid size-12 place-items-center rounded-card bg-surface shadow-card">
          <Database className="size-5 text-muted" />
        </div>
        <h1 className="mt-4 font-display text-[24px] font-semibold tracking-[-0.02em]">{onRetry ? 'Connection problem' : 'Almost there'}</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">
          {onRetry ? `${BRAND} could not reach the server. Check your connection and try again.` : message}
        </p>
        {onRetry ? (
          <button type="button" onClick={onRetry} className="mt-4 inline-flex h-10 items-center justify-center rounded-control border border-line-strong bg-surface px-4 text-[14px] font-medium text-fg transition-colors hover:bg-surface-2">Try again</button>
        ) : database ? (
          // Only claim the database is missing when the server said so. Any
          // other failure used to land on this line, which told people to
          // redeploy instead of letting them retry.
          <p className="mt-4 text-[13px] text-faint">The site is missing its database binding. Ask the site owner to attach D1 storage named DB and redeploy.</p>
        ) : null}
      </div>
    </div>
  )
}
