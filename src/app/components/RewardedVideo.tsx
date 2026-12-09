import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { ADSTERRA_VIDEO, rewardedVideoOn } from '../../shared/ads'

/**
 * The rewarded video: an ad a person asked for, and the seconds that pay for it.
 *
 * Adsterra's Video pre-roll fills the container when its tag is set. The tag
 * itself reports nothing back to the page, so the reward is counted here: the
 * seconds in `ADSTERRA_VIDEO.minSeconds` start when the video opens, and the
 * person is told how many are left. Closing early keeps the reward.
 *
 * Nothing renders on the site while `tag` is empty — no button, no empty frame.
 * A local run can pass `?reward=demo` to watch a stand-in and check the flow.
 */

/** A stand-in for a local run, so the flow is testable before a tag exists. */
const DEMO = (() => {
  try {
    return Boolean(import.meta.env?.DEV) && new URLSearchParams(window.location.search).get('reward') === 'demo'
  } catch {
    return false
  }
})()

/** True when a reward may be offered: a real video unit, or a local stand-in. */
export function rewardedVideoReady(): boolean {
  return rewardedVideoOn() || DEMO
}

export function RewardedVideo({
  onReward,
  onCancel,
  title = 'Your reward',
}: {
  onReward: () => void
  onCancel: () => void
  title?: string
}) {
  const holder = useRef<HTMLDivElement | null>(null)
  // The callback is read through a ref: the countdown must not restart when a
  // parent re-renders and hands over a new function.
  const reward = useRef(onReward)
  reward.current = onReward
  const [left, setLeft] = useState(ADSTERRA_VIDEO.minSeconds)

  useEffect(() => {
    if (DEMO) return
    const node = holder.current
    if (!node) return
    const script = document.createElement('script')
    script.async = true
    // Adsterra's own attribute, as on the native card: it keeps their tag out
    // of other libraries' deferred passes. Copied, not added to.
    script.dataset.cfasync = 'false'
    script.src = ADSTERRA_VIDEO.tag
    node.appendChild(script)
    return () => {
      node.replaceChildren()
    }
  }, [])

  useEffect(() => {
    const started = Date.now()
    const timer = window.setInterval(() => {
      const rest = Math.max(0, ADSTERRA_VIDEO.minSeconds - Math.floor((Date.now() - started) / 1_000))
      setLeft(rest)
      if (rest === 0) {
        window.clearInterval(timer)
        reward.current()
      }
    }, 250)
    return () => window.clearInterval(timer)
  }, [])

  // Into the document, not into the page: the dive's own root carries a CSS
  // transform, and a `position: fixed` child of a transformed box is placed
  // against that box. The overlay came up off-centre and clipped its label.
  if (typeof document === 'undefined') return null

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex flex-col bg-black/90 p-3"
      role="dialog"
      aria-modal="true"
      aria-label="Sponsored video"
    >
      <div className="flex shrink-0 items-center justify-between gap-3 px-1 pb-2 text-[12.5px] font-medium text-white/80">
        <span>
          {title} in {left}s
        </span>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1 rounded-control px-2 py-1 text-white/70 transition-colors hover:text-white"
        >
          <X className="size-3.5" />
          Close
        </button>
      </div>
      <div
        ref={holder}
        id={ADSTERRA_VIDEO.containerId}
        className="grid min-h-0 flex-1 place-items-center overflow-hidden rounded-card bg-black text-center"
      >
        {DEMO && (
          <p className="max-w-[320px] px-6 text-[13px] leading-relaxed text-white/60">
            Test video, {left}s left. A local run loads no real ad; the same dialog shows Adsterra's pre-roll on the site.
          </p>
        )}
      </div>
    </div>,
    document.body,
  )
}
