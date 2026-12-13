/**
 * Strands, as the real game plays it.
 *
 * The board is six columns by eight rows of letters; every theme word and the
 * spangram together cover all forty-eight cells exactly once, and no theme word
 * overlaps another. A word is a path: each letter touches the one before it
 * (side or corner), and the same cell cannot be used twice in one word.
 *
 * The rules below are read from the real game rather than guessed at:
 *
 *   - A word shorter than four letters is "Too short"; longer than the board's
 *     letters is "Too long".
 *   - A word that is not in the game's list is "Not in word list"; one already
 *     found is "Already found".
 *   - A real word that is not a theme word still counts: it shows in beige and
 *     earns a hint every third one ("For every 3 non-theme words you find, you
 *     earn a hint").
 *   - A hint circles the letters of a theme word the player has not found. If a
 *     hint is already showing, the next one shows that word's letter order.
 *   - The spangram describes the theme and touches two opposite sides of the
 *     board; it is drawn in yellow, theme words in blue.
 *
 * Nothing here decides the day's puzzle: that comes from the source, the same
 * way Nordle's word does.
 */

export const STRANDS_COLS = 6
export const STRANDS_ROWS = 8
export const STRANDS_CELLS = STRANDS_COLS * STRANDS_ROWS
/** The shortest word the game accepts. */
export const STRANDS_MIN = 4
/** Non-theme words per hint. */
export const STRANDS_PER_HINT = 3

/** One day's Strands, in the shape the source publishes it. */
export type StrandsDay = {
  /** YYYY-MM-DD, the source's own print date. */
  day: string
  /** The source's puzzle number. */
  id: number
  /** The theme, e.g. "How thoughtless". */
  clue: string
  /** The spangram, upper case, without spaces. */
  spangram: string
  /** The theme words, upper case, without spaces. */
  themeWords: string[]
  /** Forty-eight letters, row by row, upper case. */
  board: string[]
  /** Every word the day accepts, upper case. */
  solutions: string[]
  /** Where each theme word sits, as [row, col] pairs in order. */
  themeCoords: Record<string, [number, number][]>
  /** Where the spangram sits. */
  spangramCoords: [number, number][]
  source: 'nyt'
}

export type StrandsCell = { row: number; col: number }

/** The cell's index in the flat board. */
export const cellIndex = (row: number, col: number): number => row * STRANDS_COLS + col

/** The cell at a flat index. */
export const cellAt = (index: number): StrandsCell => ({
  row: Math.floor(index / STRANDS_COLS),
  col: index % STRANDS_COLS,
})

/** True when two cells touch, side or corner. */
export function touches(a: StrandsCell, b: StrandsCell): boolean {
  return Math.abs(a.row - b.row) <= 1 && Math.abs(a.col - b.col) <= 1 && !(a.row === b.row && a.col === b.col)
}

/** True when a path is legal: touching steps, no cell used twice. */
export function isPath(path: StrandsCell[]): boolean {
  const seen = new Set<number>()
  for (let i = 0; i < path.length; i += 1) {
    const index = cellIndex(path[i].row, path[i].col)
    if (seen.has(index)) return false
    seen.add(index)
    if (i > 0 && !touches(path[i - 1], path[i])) return false
  }
  return true
}

/** The word a path spells, in the order the cells were picked. */
export function wordOf(board: string[], path: StrandsCell[]): string {
  return path.map((cell) => board[cellIndex(cell.row, cell.col)] ?? '').join('')
}

/** How many of the board's four sides a path touches. */
export function sidesTouched(path: StrandsCell[]): number {
  let sides = 0
  if (path.some((cell) => cell.row === 0)) sides += 1
  if (path.some((cell) => cell.row === STRANDS_ROWS - 1)) sides += 1
  if (path.some((cell) => cell.col === 0)) sides += 1
  if (path.some((cell) => cell.col === STRANDS_COLS - 1)) sides += 1
  return sides
}

/**
 * The source publishes coordinates as [row, col] pairs. A few puzzles have
 * been seen with them the other way round, so each list is checked against the
 * board: if the pair order does not spell the word, the other order is used.
 */
export function coordsFor(board: string[], word: string, pairs: [number, number][]): StrandsCell[] {
  const asIs = pairs.map(([row, col]) => ({ row, col }))
  if (wordOf(board, asIs) === word) return asIs
  const swapped = pairs.map(([row, col]) => ({ row: col, col: row }))
  if (wordOf(board, swapped) === word) return swapped
  return asIs
}

export type StrandsResult =
  | 'theme'
  | 'spangram'
  | 'non-theme'
  | 'too-short'
  | 'too-long'
  | 'not-a-word'
  | 'already-found'
  | 'limit-reached'

export type StrandsFound = {
  word: string
  path: StrandsCell[]
  result: 'theme' | 'spangram' | 'non-theme'
}

/**
 * What the game says about a submitted path. `found` is everything already
 * played, theme words and non-theme words alike.
 */
export function judge(day: StrandsDay, path: StrandsCell[], found: StrandsFound[]): StrandsResult {
  const word = wordOf(day.board, path)
  if (path.length < STRANDS_MIN) return 'too-short'
  if (path.length > STRANDS_CELLS) return 'too-long'
  if (found.some((entry) => entry.word === word)) return 'already-found'
  if (word === day.spangram) return 'spangram'
  if (day.themeWords.includes(word)) return 'theme'
  // The list is the day's own, so a word the game accepts is accepted here.
  if (!day.solutions.includes(word)) return 'not-a-word'
  return 'non-theme'
}

/** The message the game shows when a word is refused or lands. */
export function messageFor(result: StrandsResult, word: string): string {
  switch (result) {
    case 'too-short':
      return 'Too short'
    case 'too-long':
      return 'Too long'
    case 'not-a-word':
      return 'Not in word list'
    case 'already-found':
      return 'Already found'
    case 'limit-reached':
      return 'Word limit reached'
    case 'spangram':
      return 'SPANGRAM!'
    case 'theme':
      return word
    case 'non-theme':
      return word
  }
}

/** True when the game shakes the word it was given. */
export function shakes(result: StrandsResult): boolean {
  return result === 'too-short' || result === 'too-long' || result === 'not-a-word' || result === 'already-found' || result === 'limit-reached'
}

/** Hints earned so far: one for every three non-theme words found. */
export function hintsEarned(found: StrandsFound[]): number {
  return Math.floor(found.filter((entry) => entry.result === 'non-theme').length / STRANDS_PER_HINT)
}

/** Hints spent so far. */
export function hintsSpent(found: StrandsFound[]): number {
  return found.filter((entry) => entry.result === 'non-theme').length % STRANDS_PER_HINT
}

/** Theme words found, counting the spangram, out of every theme word there is. */
export function themeProgress(day: StrandsDay, found: StrandsFound[]): { got: number; total: number } {
  const total = day.themeWords.length + 1
  const got = found.filter((entry) => entry.result === 'theme' || entry.result === 'spangram').length
  return { got, total }
}

/** True when every theme word and the spangram have been found. */
export function isSolved(day: StrandsDay, found: StrandsFound[]): boolean {
  const { got, total } = themeProgress(day, found)
  return got >= total
}

/**
 * The word a hint should circle: the first theme word (or the spangram) the
 * player has not found yet, in the order the source lists them.
 */
export function hintTarget(day: StrandsDay, found: StrandsFound[]): { word: string; path: StrandsCell[] } | null {
  const taken = new Set(found.filter((entry) => entry.result === 'theme' || entry.result === 'spangram').map((entry) => entry.word))
  for (const word of day.themeWords) {
    if (taken.has(word)) continue
    const pairs = day.themeCoords[word]
    if (!pairs) continue
    return { word, path: coordsFor(day.board, word, pairs) }
  }
  if (!taken.has(day.spangram)) {
    return { word: day.spangram, path: coordsFor(day.board, day.spangram, day.spangramCoords) }
  }
  return null
}

/** The emoji a found word shares as: blue for theme words, yellow for the spangram. */
export function emojiFor(result: StrandsFound['result']): string {
  return result === 'spangram' ? '\u{1F7E1}' : '\u{1F535}'
}

/**
 * The share text, in the shape the real game uses: the puzzle number and the
 * clue, then one line per theme word in the order it was found, then the
 * non-theme words as a count.
 */
export function shareText(day: StrandsDay, found: StrandsFound[], url: string): string {
  const theme = found.filter((entry) => entry.result === 'theme' || entry.result === 'spangram')
  const extra = found.filter((entry) => entry.result === 'non-theme').length
  const lines = theme.map((entry) => emojiFor(entry.result).repeat(entry.word.length))
  return [
    `Strands #${day.id}`,
    `\u201C${day.clue}\u201D`,
    ...lines,
    extra > 0 ? `${extra} extra word${extra === 1 ? '' : 's'}` : '',
    url,
  ]
    .filter(Boolean)
    .join('\n')
}
