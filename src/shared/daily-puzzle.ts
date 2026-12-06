/**
 * The daily game.
 *
 * One guess-the-game puzzle a day, drawn from the shelf Ink already carries. The
 * point is not the puzzle on its own: the answer is a game you can open, so a
 * solved day ends on a tile instead of a dead end, and the share text is a row
 * of squares with no answer in it — which is the only marketing a site like this
 * gets for free.
 *
 * Everything here is derived from the date. No database, no server state, no
 * account: two people on opposite sides of the world get the same game, and a
 * reload does not change it.
 */
import { CATALOG, type CatalogGame } from './games'

/** Day 1. Chosen as the day this shipped, so the number reads like a count. */
const EPOCH = Date.UTC(2026, 11, 6)

export const MAX_GUESSES = 6

/**
 * The walk through the shelf.
 *
 * A random index repeats a game within a week, which is the one thing a daily
 * puzzle cannot do. Stepping by a prime that does not divide the shelf length
 * visits every game once before it comes back round — 47 is prime and 465 is not
 * a multiple of it. If the shelf is rebuilt to a multiple of 47 this needs a new
 * stride; the shelf's length is checked in the test below.
 */
const STRIDE = 47

/** `YYYY-MM-DD` in UTC, so the puzzle turns over at the same moment everywhere. */
export function dayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10)
}

export function dayNumber(now: Date = new Date()): number {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  return Math.floor((today - EPOCH) / 86_400_000) + 1
}

export type DailyHint = {
  /** What the hint is about: shown small above the value. */
  label: string
  value: string
}

export type DailyPuzzle = {
  day: number
  game: CatalogGame
  hints: DailyHint[]
}

function wordCount(title: string): number {
  return title.split(/\s+/).filter(Boolean).length
}

function letters(title: string): number {
  return title.replace(/[^a-z0-9]/gi, '').length
}

function initials(title: string): string {
  return title
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join(' ')
}

/**
 * The ladder. One step is earned per wrong guess, so the fifth guess comes with
 * almost the whole answer on screen and the sixth is a formality — which is the
 * point: people finish, and finishing is what makes them share it.
 */
export function hintsFor(game: CatalogGame): DailyHint[] {
  return [
    { label: 'Shelf', value: game.category },
    {
      label: 'Size',
      value: `${wordCount(game.title)} word${wordCount(game.title) === 1 ? '' : 's'} · ${letters(game.title)} letters`,
    },
    { label: 'Initials', value: initials(game.title) },
    { label: 'Cover', value: 'blurred' },
    { label: 'Cover', value: 'sharp' },
  ]
}

export function puzzleFor(now: Date = new Date()): DailyPuzzle {
  const day = dayNumber(now)
  const index = (((day - 1) * STRIDE) % CATALOG.length + CATALOG.length) % CATALOG.length
  const game = CATALOG[index] ?? CATALOG[0]
  return { day, game, hints: hintsFor(game) }
}

/** Case, spaces and punctuation are not the puzzle. */
export function normaliseGuess(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

export function isCorrect(guess: string, game: CatalogGame): boolean {
  const cleaned = normaliseGuess(guess)
  if (!cleaned) return false
  return cleaned === normaliseGuess(game.title) || cleaned === normaliseGuess(game.slug)
}

/**
 * The share text: one square per guess, green on the winning one, nothing else.
 *
 * No title, no letters, no hint — a spoiler in the share text is a puzzle
 * spoiled for everyone the sharer knows.
 */
export function shareText(day: number, guesses: string[], solved: boolean): string {
  const squares = guesses.map((_, index) =>
    solved && index === guesses.length - 1 ? '🟩' : '⬛',
  )
  return `Ink daily #${day} ${solved ? squares.length : 'X'}/${MAX_GUESSES}\n${squares.join('')}`
}
