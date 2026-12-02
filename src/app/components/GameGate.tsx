import { ArrowLeft, ChevronRight, Play } from 'lucide-react'
import { useState } from 'react'

import { sponsoredOfferPath } from '../../shared/ads'
import { gameThumbUrl, type CatalogGame } from '../../shared/games'
import { openSponsoredTab } from '../lib/sponsored-tab'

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
 * Nothing is withheld. "Play" loads the game, and "Skip to the game" does the
 * same without the tab — a gate that hides the game until an ad is clicked earns
 * once and loses the visitor.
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
            <a
              href={offer}
              target="_blank"
              rel="noopener noreferrer sponsored"
              onClick={(event) => {
                openSponsoredTab(event, offer)
                onStart()
              }}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-control bg-fg text-[14px] font-semibold text-bg transition-opacity hover:opacity-90"
            >
              <Play className="size-4" />
              Play
            </a>
            <p className="mt-2 text-center text-[11px] leading-snug text-faint">
              Play opens a sponsored tab. It is what pays for the games.
            </p>
            <button
              type="button"
              onClick={onStart}
              className="mt-3 inline-flex h-9 w-full items-center justify-center gap-1 rounded-control border border-line text-[12.5px] font-medium text-muted transition-colors hover:bg-bg hover:text-fg"
            >
              Skip to the game
              <ChevronRight className="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </main>
  )
}
