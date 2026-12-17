import { ArrowLeft, ChevronRight, Play } from 'lucide-react'
import { useState } from 'react'

import { ADCASH_VIDEO, adsOffHere, REWARDED_VIDEO_OFFER, sponsoredOfferPair } from '../../shared/ads'
import { siteIconFallback, siteIconPath, type InkSite } from '../../shared/sites'
import { openSponsoredWindow } from '../lib/sponsored-tab'
import { RewardedVideo, rewardedVideoReady } from './RewardedVideo'

/**
 * The sheet an app opens on.
 *
 * A tile is somebody deciding they want one particular thing, which is the one
 * click on Ink worth selling. It is sold twice and neither press is a fake: the
 * first opens a sponsored page in a new tab, the second opens the other one and
 * the app itself, so the app is reached by the same press that was going to open
 * it anyway.
 *
 * Both presses are buttons, not links: an anchor here was intercepted by the
 * page's own ad script and sent Ink's tab to the offer instead of opening a new
 * one. `openSponsoredWindow` is the helper written for that — the tab is asked
 * for from the click handler, and if the browser refuses it the gate simply
 * moves on. The app's page is not requested at all until the second press: a
 * proxy session is a Worker request, and there is no point spending it on a tile
 * nobody went on to open.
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
  // One pair per opened sheet, so the two networks split the clicks and the links
  // do not change under a finger already moving towards them.
  const [offers] = useState(() => sponsoredOfferPair())
  // On the one ad-free host one press opens the app: no sponsor tab at all.
  const off = adsOffHere()
  const [step, setStep] = useState<0 | 1>(0)
  // Zero asks for the built file (static, so the CDN answers it), one asks the
  // Worker for a host the build did not bake, two gives up and shows a monogram.
  const [iconTry, setIconTry] = useState(0)
  // The video is the second way in: it pays per view and opens the app when it
  // ends, so a person can reach the app without two sponsored tabs.
  const [watching, setWatching] = useState(false)
  const video = !off && REWARDED_VIDEO_OFFER && rewardedVideoReady()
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
            {!off && (
              <p className="mb-3 text-center text-[12px] font-medium text-muted">
                {step === 0 ? 'Open a sponsor to continue' : 'One more, then it opens'}
              </p>
            )}

            {off ? (
              <button
                type="button"
                onClick={() => onOpen()}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-fg text-[14px] font-semibold text-bg transition-opacity hover:opacity-90"
              >
                <Play className="size-4" />
                Open
              </button>
            ) : step === 0 ? (
              <button
                type="button"
                onClick={() => {
                  openSponsoredWindow(offers[0])
                  setStep(1)
                }}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-fg text-[14px] font-semibold text-bg transition-opacity hover:opacity-90"
              >
                Continue
                <ChevronRight className="size-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  openSponsoredWindow(offers[1])
                  onOpen()
                }}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-fg text-[14px] font-semibold text-bg transition-opacity hover:opacity-90"
              >
                <Play className="size-4" />
                Play
              </button>
            )}

            {video && !off && step === 0 && (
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
