/**
 * BACK — the rules.
 *
 * One rule, in three parts, and the game never says it out loud:
 *   1. `flags`   are the page's memory. Back restores them.
 *   2. `world`   is what left the browser: a cancelled order, a closed
 *                household. Back never touches it.
 *   3. `known`   is what the player saw. Nothing takes it back.
 *
 * Chapter 2 makes 1 and 2 disagree. Chapter 4 makes 1 and 3 disagree.
 * Chapter 8 asks which of the three you would rather lose.
 *
 * Pure functions only: no DOM, no storage, no timers. The UI is a view of this
 * state, and scripts/back-engine.test.ts drives it directly.
 */
import {
  CHAPTERS,
  chapterAt,
  pageIn,
  type Block,
  type Chapter,
  type Choice,
  type Ending,
  type Page,
  type Trace,
} from './script'

export type { Ending }

export type Flags = Record<string, true>

/** One rung of the history stack: a page, and what it remembered at the time. */
export type Entry = { page: string; flags: Flags }

export type State = {
  chapter: number
  page: string
  flags: Flags
  known: string[]
  world: Trace[]
  history: Entry[]
  backs: number
  ending: Ending | null
  /** The page on screen right now answers 404. Decided when it was opened. */
  gone: boolean
}

export function chapterOf(state: State): Chapter {
  return chapterAt(state.chapter)
}

export function currentPage(state: State): Page {
  const page = pageIn(chapterOf(state), state.page)
  // A state can only name a page in its own chapter; anything else is a bug in
  // the script, and a blank page beats a crash in front of a player.
  if (!page) {
    return { id: state.page, title: 'Not found', url: '', blocks: [{ k: 'p', text: 'This page is not here.' }] }
  }
  return page
}

/**
 * A page the present lost. This visit answers 404 or it does not, and the answer
 * was fixed when the page was opened: seeing the 404 is what brings it back, and
 * it comes back on the next visit, not this one.
 */
export function isMissing(state: State): boolean {
  return state.gone
}

export function has(state: State, token: string | undefined): boolean {
  if (!token) return true
  return Boolean(state.flags[token]) || state.known.includes(token)
}

/** `when` is a space-separated list where every token must hold; `not` where none may. */
export function holds(state: State, when: string | undefined, not: string | undefined): boolean {
  if (when && !when.split(/\s+/).every((token) => has(state, token))) return false
  if (not && not.split(/\s+/).some((token) => has(state, token))) return false
  return true
}

export function blocksOf(state: State, page: Page): Block[] {
  return page.blocks.filter((block) => ('when' in block || 'not' in block ? holds(state, block.when, block.not) : true))
}

export function choicesOf(state: State, page: Page): Choice[] {
  return (page.choices ?? []).filter((choice) => holds(state, choice.when, choice.not))
}

function withEnter(state: State, page: Page | undefined): State {
  if (!page) return state
  const known = new Set(state.known)
  // A page that is gone teaches only that it is gone. It must not also hand over
  // what it will say once it is back, or chapter 3 teaches itself.
  const gone = page.missing && !(page.restoredBy && known.has(page.restoredBy))
  if (gone && page.restoredBy) known.add('saw-404')
  if (!gone && page.onEnter && holds({ ...state, known: [...known] }, page.onEnter.when, undefined)) {
    for (const token of page.onEnter.know) known.add(token)
  }
  if (known.size === state.known.length) return state
  return { ...state, known: [...known] }
}

/** The place Back goes when the history holds nothing useful, or undefined. */
export function overrideFor(state: State): string | undefined {
  const entry = chapterOf(state).backOverride?.[state.page]
  if (!entry) return undefined
  return holds(state, entry.when, undefined) ? entry.to : undefined
}

/**
 * A fresh chapter. `seed` carries what earlier chapters taught and did, so a
 * player who closes the tab and comes back finds a house that remembers them —
 * the save is not allowed to promise a continuity the story then breaks.
 */
export function freshState(chapter = 0, seed?: { known?: string[]; world?: Trace[] }): State {
  const safe = Math.max(0, Math.min(chapter, CHAPTERS.length - 1))
  const current = chapterAt(safe)
  const page = current.start
  const known = new Set([...(seed?.known ?? []), ...(current.assume?.know ?? [])])
  const world = [...(seed?.world ?? [])]
  for (const trace of current.assume?.world ?? []) {
    if (!world.some((item) => item.id === trace.id)) world.push(trace)
  }
  const base: State = {
    chapter: safe,
    page,
    flags: {},
    known: [...known],
    world,
    history: [],
    backs: 0,
    ending: null,
    gone: false,
  }
  return withEnter(base, pageIn(current, page))
}

type OpenOptions = { set?: string[]; know?: string[]; trace?: Trace }

/** A receipt is written once. Pressing the same button again does not add one. */
function addTrace(world: Trace[], trace: Trace | undefined): Trace[] {
  if (!trace || world.some((item) => item.id === trace.id)) return world
  return [...world, trace]
}

/** Follow a link. The page we leave keeps its memory on the stack. */
export function open(state: State, pageId: string, options: OpenOptions = {}): State {
  if (state.ending) return state
  const flags: Flags = { ...state.flags, ...toFlags(options.set) }
  const known = new Set(state.known)
  for (const token of options.know ?? []) known.add(token)
  const world = addTrace(state.world, options.trace)
  const target = pageIn(chapterOf(state), pageId)
  // Fixed before the visit teaches anything: the copy you have just seen missing
  // is the copy that comes back next time.
  const gone = Boolean(target?.missing && !(target.restoredBy && known.has(target.restoredBy)))
  const moved: State = {
    ...state,
    flags,
    known: [...known],
    world,
    gone,
    history: [...state.history, { page: state.page, flags: state.flags }],
  }
  const next = withEnter(moved, target)
  return { ...next, page: pageId }
}

export function canGoBack(state: State): boolean {
  if (state.ending) return false
  return Boolean(overrideFor(state)) || state.history.length > 0
}

/**
 * Press Back.
 *
 * Two things can happen, and the second one is the game: normally the last
 * entry is restored, page and memory together. But a chapter may name a place
 * the history never went — the version of a page from before it had this on it.
 */
export function goBack(state: State): State {
  if (!canGoBack(state)) return state
  const chapter = chapterOf(state)
  const override = overrideFor(state)
  if (override) {
    const target = pageIn(chapter, override)
    const moved: State = { ...state, page: override, flags: {}, gone: false, backs: state.backs + 1 }
    return withEnter(moved, target)
  }
  const history = state.history.slice(0, -1)
  const last = state.history[state.history.length - 1]
  const moved: State = { ...state, page: last.page, flags: last.flags, history, gone: false, backs: state.backs + 1 }
  return withEnter(moved, pageIn(chapter, last.page))
}

export function choose(state: State, choice: Choice): State {
  if (state.ending) return state
  if (choice.next) return advance(state)
  const flags: Flags = { ...state.flags, ...toFlags(choice.set) }
  const known = new Set(state.known)
  for (const token of choice.know ?? []) known.add(token)
  const world = addTrace(state.world, choice.trace)
  const moved: State = { ...state, flags, known: [...known], world }
  if (choice.to) return open(moved, choice.to)
  // A choice can finish the page's own lesson without leaving it (sending the
  // form, cancelling an order), so the page is entered once more.
  return withEnter(moved, pageIn(chapterOf(moved), moved.page))
}

export function advance(state: State): State {
  const next = state.chapter + 1
  if (next >= CHAPTERS.length) return state
  const chapter = chapterAt(next)
  const fresh: State = { ...state, chapter: next, page: chapter.start, flags: {}, gone: false, history: [] }
  return withEnter(fresh, pageIn(chapter, chapter.start))
}

/** The tab's ×. Live only in the last chapter. */
export function closeTab(state: State): State {
  if (!chapterOf(state).closing || state.ending) return state
  return { ...state, ending: state.known.includes('unread') ? 'unread' : 'kept' }
}

/** Does the tab close at all yet? Before the last chapter it does nothing. */
export function canCloseTab(state: State): boolean {
  return Boolean(chapterOf(state).closing) && !state.ending
}

function toFlags(tokens: string[] | undefined): Flags {
  const flags: Flags = {}
  for (const token of tokens ?? []) flags[token] = true
  return flags
}

/* ------------------------------------------------------------------ saving */

export type Save = { furthest: number; endings: Ending[]; known: string[]; world: Trace[] }

export const SAVE_KEY = 'ink-back:v2'

export const EMPTY_SAVE: Save = { furthest: 0, endings: [], known: [], world: [] }

export function readSave(raw: string | null): Save {
  if (!raw) return { ...EMPTY_SAVE }
  try {
    const parsed = JSON.parse(raw) as Partial<Save>
    const furthest =
      typeof parsed.furthest === 'number' ? Math.max(0, Math.min(parsed.furthest, CHAPTERS.length - 1)) : 0
    const endings = Array.isArray(parsed.endings)
      ? parsed.endings.filter((ending): ending is Ending => ending === 'kept' || ending === 'unread')
      : []
    const known = Array.isArray(parsed.known) ? parsed.known.filter((token): token is string => typeof token === 'string') : []
    const world = Array.isArray(parsed.world)
      ? parsed.world.filter(
          (trace): trace is Trace =>
            Boolean(trace) && typeof trace.id === 'string' && typeof trace.text === 'string',
        )
      : []
    return { furthest, endings, known, world }
  } catch {
    return { ...EMPTY_SAVE }
  }
}

/** What the player has learned and done survives; a trace never repeats. */
export function mergeSave(save: Save, state: State): Save {
  const endings = new Set<Ending>(save.endings)
  if (state.ending) endings.add(state.ending)
  const known = new Set([...save.known, ...state.known])
  const world = [...save.world]
  const seen = new Set(world.map((trace) => trace.id))
  for (const trace of state.world) {
    if (seen.has(trace.id)) continue
    seen.add(trace.id)
    world.push(trace)
  }
  return {
    furthest: Math.max(save.furthest, state.chapter),
    endings: [...endings],
    known: [...known],
    world,
  }
}
