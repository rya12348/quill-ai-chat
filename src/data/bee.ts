/**
 * Spelling Bee boards: the center letter every word must use, the six around
 * it, chosen so the set has a pangram and enough words to climb the ranks.
 * Answers are checked against the word list the page loads, not stored.
 */
export type BeeBoard = {
  center: string
  others: string[]
}

export const BEE: BeeBoard[] = [
  {
    "center": "T",
    "others": [
      "A",
      "E",
      "G",
      "I",
      "N",
      "R"
    ]
  },
  {
    "center": "R",
    "others": [
      "A",
      "E",
      "G",
      "I",
      "N",
      "T"
    ]
  },
  {
    "center": "E",
    "others": [
      "A",
      "G",
      "I",
      "N",
      "R",
      "T"
    ]
  },
  {
    "center": "A",
    "others": [
      "E",
      "G",
      "I",
      "N",
      "R",
      "T"
    ]
  },
  {
    "center": "I",
    "others": [
      "A",
      "E",
      "G",
      "N",
      "R",
      "T"
    ]
  },
  {
    "center": "N",
    "others": [
      "A",
      "E",
      "G",
      "I",
      "R",
      "T"
    ]
  },
  {
    "center": "G",
    "others": [
      "A",
      "E",
      "I",
      "N",
      "R",
      "T"
    ]
  },
  {
    "center": "R",
    "others": [
      "A",
      "E",
      "I",
      "N",
      "S",
      "T"
    ]
  },
  {
    "center": "E",
    "others": [
      "A",
      "I",
      "N",
      "R",
      "S",
      "T"
    ]
  },
  {
    "center": "S",
    "others": [
      "A",
      "E",
      "I",
      "N",
      "R",
      "T"
    ]
  },
  {
    "center": "T",
    "others": [
      "A",
      "E",
      "I",
      "N",
      "R",
      "S"
    ]
  },
  {
    "center": "A",
    "others": [
      "E",
      "I",
      "N",
      "R",
      "S",
      "T"
    ]
  },
  {
    "center": "I",
    "others": [
      "A",
      "E",
      "N",
      "R",
      "S",
      "T"
    ]
  },
  {
    "center": "N",
    "others": [
      "A",
      "E",
      "I",
      "R",
      "S",
      "T"
    ]
  },
  {
    "center": "I",
    "others": [
      "E",
      "G",
      "N",
      "R",
      "S",
      "T"
    ]
  },
  {
    "center": "N",
    "others": [
      "E",
      "G",
      "I",
      "R",
      "S",
      "T"
    ]
  },
  {
    "center": "T",
    "others": [
      "E",
      "G",
      "I",
      "N",
      "R",
      "S"
    ]
  },
  {
    "center": "E",
    "others": [
      "G",
      "I",
      "N",
      "R",
      "S",
      "T"
    ]
  },
  {
    "center": "R",
    "others": [
      "E",
      "G",
      "I",
      "N",
      "S",
      "T"
    ]
  },
  {
    "center": "S",
    "others": [
      "E",
      "G",
      "I",
      "N",
      "R",
      "T"
    ]
  },
  {
    "center": "G",
    "others": [
      "E",
      "I",
      "N",
      "R",
      "S",
      "T"
    ]
  },
  {
    "center": "R",
    "others": [
      "A",
      "D",
      "E",
      "G",
      "I",
      "N"
    ]
  },
  {
    "center": "E",
    "others": [
      "A",
      "D",
      "G",
      "I",
      "N",
      "R"
    ]
  },
  {
    "center": "A",
    "others": [
      "D",
      "E",
      "G",
      "I",
      "N",
      "R"
    ]
  }
]
