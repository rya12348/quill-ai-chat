/**
 * One-time curation of the tangle word pool: the 4-7 letter words from the
 * thousand-ish most frequent English words that a dictionary also recognises,
 * with the words a daily puzzle should never put on screen removed.
 *
 * Run: node scripts/curate-tangle-words.mjs /tmp/words_alpha.txt
 */
import { readFileSync, writeFileSync } from 'node:fs'

const dictionaryPath = process.argv[2] ?? '/tmp/words_alpha.txt'

const COMMON = readFileSync('src/data/common-words.txt', 'utf8')
  .split(/\r?\n/)
  .map((line) => line.trim().toLowerCase())
  .filter(Boolean)
  .slice(0, 5000)

const dictionary = new Set(
  readFileSync(dictionaryPath, 'utf8')
    .split(/\r?\n/)
    .map((line) => line.trim().toLowerCase())
    .filter(Boolean),
)

/** Sexual, crude or slurs — and the brands and abbreviations a dictionary lets through. */
const BLOCK = new Set(
  `  anal anus asses babes bitch boob boobs booty breasts busty butt butts cams cock cocks
  cum cumshot dick dicks dildo dildos erotic fetish fisting fuck fucked fucking
  horny incest latinas lesbian naked nipples nude orgy panties piss pissing porn
  porno pussy rape shaved shemale shit slut sluts sexy sexcam tits topless tranny
  upskirt viagra cialis levitra xanax whore voyeur
  aol asin bizrate blvd cialis comp devel diff faqs goto hdtv html ieee isbn
  kijiji lycos midi misc mpeg mysql ncaa oclc osx perl php phpbb pmid prev scsi
  spec specs struct twiki univ utils voip wiki xhtml zdnet jose`
    .split(/\s+/)
    .filter(Boolean),
)

const lettersOnly = (word) => /^[a-z]{4,7}$/.test(word)
const candidates = [...new Set(COMMON)].filter(
  (word) => lettersOnly(word) && dictionary.has(word) && !BLOCK.has(word),
)

/** Keep only words whose letters spell nothing else in this pool. */
const groups = new Map()
for (const word of candidates) {
  const key = [...word].sort().join('')
  const list = groups.get(key)
  if (list) list.push(word)
  else groups.set(key, [word])
}

const pool = candidates.filter((word) => (groups.get([...word].sort().join('')) ?? []).length === 1)

writeFileSync('src/data/tangle-words.txt', `${pool.join('\n')}\n`)

const byLength = [4, 5, 6, 7].map((length) => [length, pool.filter((word) => word.length === length).length])
console.log('kept', pool.length, 'words:', byLength.map(([length, count]) => `${count} of ${length}`).join(', '))
console.log('dropped by dictionary', [...new Set(COMMON)].filter((word) => lettersOnly(word) && !dictionary.has(word)).slice(0, 40).join(' '))
