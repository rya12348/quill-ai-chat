/** The 46k-word list as one lazy chunk: only the word games pay for it. */
let cache: Set<string> | undefined

export async function loadWordList(): Promise<Set<string>> {
  if (cache) return cache
  const raw = (await import('../../data/common-words.txt?raw')).default
  cache = new Set(
    raw
      .split('\n')
      .map((word) => word.trim().toUpperCase())
      .filter((word) => /^[A-Z]+$/.test(word)),
  )
  return cache
}
