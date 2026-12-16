/**
 * Recent changes to Ink, newest first.
 *
 * The home page shows this list behind its "What's new" button. Each entry is
 * one thing a visitor can see, in plain words, with the day it shipped.
 */
export type SiteUpdate = {
  /** ISO day the change went live. */
  date: string
  title: string
  body: string
}

export const SITE_UPDATES: SiteUpdate[] = [
  {
    date: '2026-12-16',
    title: 'Pluto TV movies play again',
    body: 'The Movies app now plays the film you pick. The live mini player that covered the page and held the player is off.',
  },
  {
    date: '2026-12-16',
    title: 'Ask for a game or a change',
    body: 'A request box now sits at the top of the Arcade. Type what you want and press Send.',
  },
  {
    date: '2026-12-16',
    title: 'New front row',
    body: 'Chess Pro and Soccer League moved up to the top row.',
  },
  {
    date: '2026-12-15',
    title: 'Game saves stay',
    body: 'Games keep your progress on this device between visits.',
  },
  {
    date: '2026-12-14',
    title: 'Pluto TV Movies',
    body: 'The Movies app opened in the Apps row.',
  },
]
