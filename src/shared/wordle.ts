import answersRaw from '../data/wordle-answers.txt?raw'
import guessesRaw from '../data/wordle-guesses.txt?raw'

export const WORD_LENGTH = 5
export const MAX_GUESSES = 6

export type Grade = 'correct' | 'present' | 'absent'

const parse = (raw: string): string[] =>
  raw
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter((line) => /^[a-z]{5}$/.test(line))

/** The words a day can be drawn from. Fixed order, so the walk below is repeatable. */
const ANSWERS: string[] = parse(answersRaw)

/** Everything accepted as a guess: the answers plus the wider dictionary. */
const DICTIONARY = new Set<string>([...parse(guessesRaw), ...ANSWERS])

const DAY = 86_400_000

/** 2026-12-06 is word #1. */
const EPOCH = Date.UTC(2026, 11, 6)

/** 2309 answers, and 2309 is prime, so stepping by 383 visits every word before repeating. */
const STRIDE = 383

/**
 * Days since the first word, by the reader's own calendar. Computed from local
 * date parts so the word turns over at the reader's midnight, not the server's.
 */
export function dayIndex(now = new Date()): number {
  const midnight = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.max(0, Math.floor((midnight - EPOCH) / DAY))
}

export const dayNumber = (now = new Date()): number => dayIndex(now) + 1

/** The reader's local date, as a storage key. */
export function dayKey(now = new Date()): string {
  const month = `${now.getMonth() + 1}`.padStart(2, '0')
  const day = `${now.getDate()}`.padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export function answerFor(index = dayIndex()): string {
  return ANSWERS[(index * STRIDE) % ANSWERS.length] ?? ANSWERS[0] ?? 'crane'
}

export function isWord(word: string): boolean {
  return DICTIONARY.has(word.toLowerCase())
}

/**
 * Wordle's scoring, including the repeated-letter case: a green is taken first,
 * then yellows are handed out only for letters the answer still has spare.
 */
export function gradeGuess(answer: string, guess: string): Grade[] {
  const target = answer.toLowerCase().split('')
  const letters = guess.toLowerCase().split('')
  const grades: Grade[] = letters.map(() => 'absent')
  const spare: Record<string, number> = {}

  target.forEach((letter, index) => {
    if (letters[index] === letter) grades[index] = 'correct'
    else spare[letter] = (spare[letter] ?? 0) + 1
  })

  letters.forEach((letter, index) => {
    if (grades[index] === 'correct') return
    const count = spare[letter] ?? 0
    if (count > 0) {
      grades[index] = 'present'
      spare[letter] = count - 1
    }
  })

  return grades
}

/**
 * Ink's rule: the positions a guess holds onto from the row above it. The board
 * refuses a row that keeps none, which turns six loose pokes into a chain.
 */
export function carriedPositions(previous: string, next: string): number[] {
  const kept: number[] = []
  for (let index = 0; index < Math.min(previous.length, next.length); index += 1) {
    if (previous[index] === next[index]) kept.push(index)
  }
  return kept
}

const SQUARE: Record<Grade, string> = { correct: '🟩', present: '🟨', absent: '⬛' }

/** Squares only: posting a score cannot give the word away. */
export function shareText(day: number, guesses: string[], answer: string, solved: boolean): string {
  const score = solved ? `${guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`
  const rows = guesses.map((guess) =>
    gradeGuess(answer, guess)
      .map((grade) => SQUARE[grade])
      .join(''),
  )
  return [`Ink word #${day} ${score}`, ...rows].join('\n')
}
