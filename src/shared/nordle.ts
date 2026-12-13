/**
 * Nordle — Ink's own Wordle.
 *
 * The rules, the board, the colours and the daily word are Wordle's; the site
 * under them is Ink's. Everything here is pure so the board can be tested
 * without a browser: scoring a guess, and deciding what a keyboard key should
 * claim about the letters so far.
 *
 * The word is not computed here any more. Nordle asks `/api/nordle/today` for
 * the day's real Wordle, which the Worker fetches from the source once a day,
 * so the board cannot drift from the game it copies. This module only knows
 * which words may be typed.
 */
import { ANSWERS, GUESSES } from './nordle-words'

export const WORD_LENGTH = 5
export const MAX_GUESSES = 6
export type Mark = 'absent' | 'present' | 'correct'
/** One scored guess: the letters typed and what each one earned. */
export interface ScoredGuess {
  /** Upper-case, so the board and the keyboard never disagree on a key. */
  word: string
  marks: Mark[]
}

/** One day of the real game, as `/api/nordle/today` answers. */
export interface WordleDay {
  /** YYYY-MM-DD, the date NyTimes prints above the board. */
  day: string
  /** The answer, lower-case. */
  solution: string
  /** The number in Wordle's "No. 2002" line. */
  edition: number
  /** The source's own id, for deduping cached copies. */
  id: number
  /** Always the source: the board refuses a word that was not read. */
  source: 'nyt'
}

const GUESS_SET = new Set(GUESSES)
const ANSWER_SET = new Set(ANSWERS)

/** The date Wordle shows above the board: YYYY-MM-DD in local time. */
export function dateKey(date: Date): string {
  const m = `${date.getMonth() + 1}`.padStart(2, '0')
  const d = `${date.getDate()}`.padStart(2, '0')
  return `${date.getFullYear()}-${m}-${d}`
}

/** True when a word is a real five-letter word Nordle will score. */
export function isAcceptable(word: string): boolean {
  return GUESS_SET.has(word.toLowerCase())
}

export function isAnswer(word: string): boolean {
  return ANSWER_SET.has(word.toLowerCase())
}

/**
 * Score a guess against the answer.
 *
 * Green first, then yellow, and every letter can only be counted once: with
 * the answer "abbey" and the guess "bobby", only the answer's two Bs can go
 * green or yellow, so the guess's third B stays grey. Matching that
 * exactly is the whole game; the naive "does the answer contain this letter"
 * version gives players phantom yellows and makes the game unfairly hard.
 */
export function scoreGuess(guess: string, answer: string): Mark[] {
  const g = guess.toLowerCase().split('')
  const a = answer.toLowerCase().split('')
  const marks: Mark[] = new Array(g.length).fill('absent')
  // Letters of the answer still available to a yellow.
  const spare = new Map<string, number>()

  g.forEach((ch, i) => {
    if (ch === a[i]) marks[i] = 'correct'
    else spare.set(a[i], (spare.get(a[i]) ?? 0) + 1)
  })
  g.forEach((ch, i) => {
    if (marks[i] === 'correct') return
    const left = spare.get(ch) ?? 0
    if (left > 0) {
      marks[i] = 'present'
      spare.set(ch, left - 1)
    }
  })
  return marks
}

/**
 * Score a guess for the board: marks plus the word upper-cased, which is the
 * only form anything downstream (tiles, keyboard, share text) should see.
 */
export function scoreForBoard(guess: string, answer: string): ScoredGuess {
  return { word: guess.toUpperCase(), marks: scoreGuess(guess, answer) }
}

/**
 * What the on-screen keyboard should show for each letter after a set of
 * scored guesses: the best result a letter has earned, so a green never drops
 * back to yellow because a later guess placed it badly.
 */
export function keyboardState(guesses: ScoredGuess[]): Record<string, Mark> {
  const rank: Record<Mark, number> = { absent: 0, present: 1, correct: 2 }
  const state: Record<string, Mark> = {}
  for (const { word, marks } of guesses) {
    ;[...word].forEach((ch, i) => {
      const next = marks[i]
      const current = state[ch]
      if (!current || rank[next] > rank[current]) state[ch] = next
    })
  }
  return state
}

/**
 * Hard mode: every revealed hint has to be reused. A green letter must stay in
 * its place and a yellow letter must appear somewhere else, counted as many
 * times as it was revealed. Returns the reason a guess is refused, or null.
 */
export function hardModeProblem(guess: string, previous: ScoredGuess[]): string | null {
  const g = guess.toLowerCase().split('')
  // Green: the letter is known to be in that exact place, now and for good.
  for (const { word, marks } of previous) {
    const letters = [...word.toLowerCase()]
    for (let i = 0; i < letters.length; i += 1) {
      const ch = letters[i]
      if (marks[i] === 'correct' && g[i] !== ch) {
        return `${ordinal(i + 1)} letter must be ${ch.toUpperCase()}`
      }
    }
  }
  // Yellow: the letter is in the answer elsewhere, and a later guess still has
  // to contain it. Counts add up across guesses, so a word with two revealed
  // copies of a letter needs two in the next guess.
  const need = new Map<string, number>()
  for (const { word, marks } of previous) {
    // A green already proves the letter is there, so it is not an extra need.
    ;[...word.toLowerCase()].forEach((ch, i) => {
      if (marks[i] === 'present') need.set(ch, (need.get(ch) ?? 0) + 1)
    })
  }
  for (const [ch, count] of need) {
    const have = g.filter((c) => c === ch).length
    if (have < count) return `Guess must contain ${ch.toUpperCase()}`
  }
  return null
}

function ordinal(n: number): string {
  const suffix = n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'
  return `${n}${suffix}`
}

/** Wordle's share text: a square per cell, rows of five, and the way back in. */
export function shareText(
  guesses: ScoredGuess[],
  edition: number,
  opts: { hard?: boolean; url: string },
): string {
  const squares: Record<Mark, string> = { correct: '🟩', present: '🟨', absent: '⬛' }
  const grid = guesses.map((g) => g.marks.map((m) => squares[m]).join('')).join('\n')
  const header = `Nordle ${edition} ${guesses.length}/${MAX_GUESSES}${opts.hard ? '*' : ''}`
  return `${header}\n\n${grid}\n\n${opts.url}`
}

/** The first day Wordle existed, for reference and for the archive's far edge. */
export const FIRST_DATE = '2021-06-19'
