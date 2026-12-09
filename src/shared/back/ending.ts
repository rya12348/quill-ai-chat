/**
 * BACK — the ending, assembled from the record.
 *
 * The last screen is not a moral, it is the night's receipts read back in
 * order: what happened to the order, to the household, to the light. A player
 * who cancelled nothing and left the porch burning gets a different last page
 * from one who did, and neither of them is told which is right.
 *
 * Pure, so the test can read every ending without a browser.
 */
import type { Ending, Trace } from './script'

/** Three facts the strip can hold, and one that only matters when it repeats. */
export type Acts = {
  light: 'on' | 'off' | 'never'
  order: 'cancelled' | 'kept' | 'none'
  twice: boolean
}

export function readActs(world: Trace[]): Acts {
  const ids = new Set(world.map((trace) => trace.id))
  return {
    light: ids.has('porch-off') ? 'off' : ids.has('porch') ? 'on' : 'never',
    order: ids.has('cancel') ? 'cancelled' : ids.has('keep') ? 'kept' : 'none',
    twice: ids.has('closed2'),
  }
}

const FIRST: Record<Ending, string> = {
  kept: 'You closed the tab with the draft still in it.',
  unread: 'You went back to before you read it. The page is empty. You are not.',
}

const ORDER: Record<Acts['order'], string> = {
  cancelled: 'Saturday: nothing comes. No milk, no bread, no butter, no jam.',
  kept: 'Saturday: the van from Northgate comes at eight, to a house with nobody in it.',
  none: 'Saturday: the order is still packed and paid for. Nobody cancelled it.',
}

const FORM = 'The council closed the household at 02.14.'
const FORM_TWICE = 'You told the council again at 02.31, and it thanked you again.'

const LIGHT: Record<Acts['light'], string> = {
  on: 'The porch light is on. It has been on since yesterday at 21.31. It is on for the van.',
  off: 'You turned the porch light off on the way past. The step is the same colour as the yard.',
  never: 'The porch light is on. You never touched it.',
}

const LAST: Record<Acts['light'], string> = {
  on: 'You leave it on.',
  off: 'You leave it off.',
  never: 'It will burn until somebody from the council comes.',
}

/** The ending's paragraphs, in the order the night happened. */
export function closingFor(ending: Ending, world: Trace[]): string[] {
  const acts = readActs(world)
  return [
    FIRST[ending],
    ORDER[acts.order],
    acts.twice ? `${FORM} ${FORM_TWICE}` : FORM,
    LIGHT[acts.light],
    LAST[acts.light],
  ]
}
