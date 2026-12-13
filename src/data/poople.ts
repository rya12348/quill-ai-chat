/**
 * Poople boards: a starting word a day, and the fewest steps it takes to walk
 * it to POOP one letter at a time. The counts come from a search over Ink's
 * own word list, so "best" is the true shortest path for every start.
 */
export type PoopleStart = {
  word: string
  best: number
}

export const STARTS: PoopleStart[] = [
  {
    "word": "YOUR",
    "best": 3
  },
  {
    "word": "COME",
    "best": 3
  },
  {
    "word": "FROM",
    "best": 3
  },
  {
    "word": "HERE",
    "best": 4
  },
  {
    "word": "WELL",
    "best": 4
  },
  {
    "word": "WILL",
    "best": 4
  },
  {
    "word": "THAT",
    "best": 5
  },
  {
    "word": "WHAT",
    "best": 5
  },
  {
    "word": "KNOW",
    "best": 5
  },
  {
    "word": "THIS",
    "best": 6
  },
  {
    "word": "HAVE",
    "best": 6
  },
  {
    "word": "YEAH",
    "best": 6
  },
  {
    "word": "ONLY",
    "best": 7
  },
  {
    "word": "OVER",
    "best": 7
  },
  {
    "word": "EVER",
    "best": 7
  },
  {
    "word": "INTO",
    "best": 8
  },
  {
    "word": "IDEA",
    "best": 8
  },
  {
    "word": "ONTO",
    "best": 8
  },
  {
    "word": "EXIT",
    "best": 9
  },
  {
    "word": "OWNS",
    "best": 9
  },
  {
    "word": "JAZZ",
    "best": 9
  },
  {
    "word": "ACHE",
    "best": 10
  },
  {
    "word": "ACRE",
    "best": 10
  },
  {
    "word": "INCA",
    "best": 10
  },
  {
    "word": "ISLE",
    "best": 11
  },
  {
    "word": "OLYA",
    "best": 11
  },
  {
    "word": "ORBS",
    "best": 11
  },
  {
    "word": "OLGA",
    "best": 12
  },
  {
    "word": "IDLE",
    "best": 12
  }
]
