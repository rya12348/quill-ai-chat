import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { loadDeck } from './bank.js'
import { dayNumberFor, nextResetISO } from './core.js'

const DATA = join(process.cwd(), 'data')

/** The deck for the open day — the same file /api/reveal hands out. */
export const deck = loadDeck(DATA)
export const OPEN_DATE = deck.date
export const DAY_NUMBER = dayNumberFor(OPEN_DATE)
export const RESETS_AT = nextResetISO(OPEN_DATE)

const STATE_FILE = join(DATA, 'state.json')

function blank() {
  return {
    completions: [],
    suggestions: [],
    votes: {},
    purchases: {},
    progress: {},
    sessions: {},
    completionsByPlayer: {},
  }
}

function boot() {
  if (!existsSync(STATE_FILE)) return blank()
  try {
    return { ...blank(), ...JSON.parse(readFileSync(STATE_FILE, 'utf8')) }
  } catch {
    return blank()
  }
}

// One store per server process, kept across HMR reloads in dev.
const g = globalThis
export const state = (g.__krillionState ||= boot())

let timer = null
export function save() {
  clearTimeout(timer)
  timer = setTimeout(() => {
    try {
      writeFileSync(STATE_FILE, JSON.stringify(state))
    } catch {}
  }, 50)
}
