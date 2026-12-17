import { ArrowLeft, Play } from 'lucide-react'
import { useState } from 'react'

import { ADCASH_VIDEO, adsOffHere, REWARDED_VIDEO_OFFER, sponsoredOfferPath } from '../../shared/ads'
import { gameThumbUrl, type CatalogGame } from '../../shared/games'
import { RewardedVideo, rewardedVideoReady } from './RewardedVideo'


/**
 * The sheet a game opens on.
 *
 * This is the only place on Ink where somebody has already decided they want to
 * play something, which makes it the one click worth selling. It is a real
 * anchor: the browser opens the sponsored tab because a person pressed Play, so
 * no popup blocker refuses it and no network has to guess.
 *
 * It is also the reason the game's iframe is mounted only after this: a proxy
 * session costs the Worker a request, and there is no point spending one on a
 * game nobody started.
 *
 * There is one way in. "Play" opens the sponsored tab and starts the game in the
 * same press, so the click that pays for the game is the click that wanted it. A
 * separate skip made that choice free, and everyone took it.
 */
export function GameGate({
  game,
  onStart,
  onExit,
}: {
  game: CatalogGame
  onStart: () => void
  onExit: () => void
}) {
  // One coin toss per open sheet, so the two networks split the clicks and the
  // link does not change under a finger already moving towards it.
  const [offer] = useState(() => sponsoredOfferPath())
  // On the one ad-free host the sheet carries no sponsor link and no video.
  const off = adsOffHere()
  // A second way in that costs no click: the video pays per view, and the game
  // starts when it ends. Offered only when a video unit exists.
  const [watching, setWatching] = useState(false)
  const video = !off && REWARDED_VIDEO_OFFER && rewardedVideoReady()

  return (
    <main className="fixed inset-0 z-50 flex flex-col bg-bg" aria-label="Game">
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-2">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex h-8 items-center gap-1.5 rounded-control px-2 text-[13px] font-medium text-muted transition-colors hover:bg-surface hover:text-fg"
        >
          <ArrowLeft className="size-4" />
          Games
        </button>
        <span className="min-w-0 truncate text-[13.5px] font-medium text-fg">{game.title}</span>
      </div>

      <div className="grid min-h-0 flex-1 place-items-center overflow-y-auto px-4 py-6">
        <div className="w-full max-w-[380px] overflow-hidden rounded-card border border-line bg-surface shadow-card">
          <div className="relative aspect-[16/9] bg-bg">
            <img
              src={gameThumbUrl(game)}
              alt=""
              loading="eager"
              decoding="async"
              referrerPolicy="no-referrer"
              className="size-full object-cover"
            />
            <span className="absolute inset-x-0 bottom-0 block bg-gradient-to-t from-black/85 via-black/35 to-transparent p-3 pt-10">
              <span className="block truncate text-[15px] font-semibold text-white">{game.title}</span>
              <span className="mt-0.5 block text-[10.5px] font-medium uppercase tracking-[0.12em] text-white/70">
                {game.category}
              </span>
            </span>
          </div>

          <div className="p-4">
            {/*
              A plain `target="_blank"` link, with no script in the way. The tab is
              the browser's own decision, so Ink is never navigated to the offer and
              a refused tab costs the visitor nothing: the click handler starts the
              game either way.
            */}
            {off ? (
              <button
                type="button"
                onClick={() => onStart()}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-fg text-[14px] font-semibold text-bg transition-opacity hover:opacity-90"
              >
                <Play className="size-4" />
                Play
              </button>
            ) : (
              <a
                href={offer}
                target="_blank"
                rel="noopener noreferrer sponsored"
                onClick={() => onStart()}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-fg text-[14px] font-semibold text-bg transition-opacity hover:opacity-90"
              >
                <Play className="size-4" />
                Play
              </a>
            )}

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
            onStart()
          }}
          onCancel={() => setWatching(false)}
        />
      )}
    </main>
  )
}
