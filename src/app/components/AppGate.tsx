import { ArrowLeft, Play } from 'lucide-react'
import { useState } from 'react'

import { ADCASH_VIDEO, REWARDED_VIDEO_OFFER } from '../../shared/ads'
import { siteIconFallback, siteIconPath, type InkSite } from '../../shared/sites'
import { RewardedVideo, rewardedVideoReady } from './RewardedVideo'

/**
 * The sheet an app opens on.
 *
 * A tile is somebody deciding they want one particular thing. One press opens
 * the app: no sponsor page opens beside it.
 *
 * It is a button, not a link, so nothing can navigate Ink itself. The app's page
 * is not requested until the press: a proxy session is a Worker request, and
 * there is no point spending it on a tile nobody went on to open.
 */
export function AppGate({
  site,
  onOpen,
  onExit,
}: {
  site: InkSite
  onOpen: () => void
  onExit: () => void
}) {
  // Zero asks for the built file (static, so the CDN answers it), one asks the
  // Worker for a host the build did not bake, two gives up and shows a monogram.
  const [iconTry, setIconTry] = useState(0)
  // The video is the second way in: it pays per view and opens the app when it
  // ends, so a person can reach the app without two sponsored tabs.
  const [watching, setWatching] = useState(false)
  const video = REWARDED_VIDEO_OFFER && rewardedVideoReady()
  const icon = site.icon ?? (iconTry === 0 ? siteIconPath(site.url) : siteIconFallback(site.url))

  return (
    <main className="fixed inset-0 z-50 flex flex-col bg-bg" aria-label={site.name}>
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-2">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-[13px] font-medium text-muted transition-colors hover:bg-surface hover:text-fg"
        >
          <ArrowLeft className="size-4" />
          Apps
        </button>
        <span className="min-w-0 truncate text-[13.5px] font-medium text-fg">{site.name}</span>
      </div>

      <div className="grid min-h-0 flex-1 place-items-center overflow-y-auto px-4 py-6">
        <div className="w-full max-w-[380px] overflow-hidden rounded-card border border-line bg-surface shadow-card">
          <div className="grid aspect-[16/9] place-items-center bg-bg">
            {icon && iconTry < 2 ? (
              <img
                src={icon}
                alt=""
                loading="eager"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setIconTry((n) => n + 1)}
                className="size-16 object-contain"
              />
            ) : (
              <span className="grid size-16 place-items-center rounded-[16px] text-[26px] font-semibold text-white/95" style={{ backgroundColor: site.color }}>
                {site.name.slice(0, 1).toUpperCase()}
              </span>
            )}
          </div>

          <div className="p-4">
            <button
              type="button"
              onClick={onOpen}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-fg text-[14px] font-semibold text-bg transition-opacity hover:opacity-90"
            >
              <Play className="size-4" />
              Play
            </button>

            {video && (
              <button
                type="button"
                onClick={() => setWatching(true)}
                className="mt-2 inline-flex h-10 w-full items-center justify-center rounded-control border border-line text-[12.5px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                Watch a {ADCASH_VIDEO.minSeconds}-second video instead
              </button>
            )}
          </div>
        </div>
      </div>

      {watching && (
        <RewardedVideo
          onReward={() => {
            setWatching(false)
            onOpen()
          }}
          onCancel={() => setWatching(false)}
        />
      )}
    </main>
  )
}
