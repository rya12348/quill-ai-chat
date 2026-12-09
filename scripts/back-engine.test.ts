/**
 * BACK's rules, driven directly. These are the three claims the game makes,
 * and the tests that keep a later edit from quietly breaking one of them.
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  blocksOf,
  canCloseTab,
  canGoBack,
  choicesOf,
  choose,
  closeTab,
  freshState,
  goBack,
  isMissing,
  open,
  type State,
} from '../src/shared/back/engine'
import { closingFor } from '../src/shared/back/ending'
import { CHAPTERS, chapterAt, pageIn } from '../src/shared/back/script'

function page(state: State) {
  return pageIn(chapterAt(state.chapter), state.page)!
}

test('chapter 1: Back is the only way out of a page with no links', () => {
  let state = freshState(0)
  assert.equal(state.page, 'hub')
  state = open(state, 'door')
  assert.equal(page(state).id, 'door')
  assert.equal(choicesOf(state, page(state)).length, 0)
  state = goBack(state)
  assert.equal(state.page, 'hub')
  assert.equal(state.backs, 1)
})

test('chapter 2: Back restores the page, never the order', () => {
  let state = freshState(1)
  state = open(state, 'order')
  const cancel = choicesOf(state, page(state)).find((choice) => choice.label === 'Cancel this order')!
  state = choose(state, cancel)
  assert.equal(state.flags.cancelled, true)
  assert.deepEqual(
    state.world.map((trace) => trace.id),
    ['cancel'],
  )

  // Back to the shop, then forward into the order again: a fresh page.
  state = goBack(state)
  state = open(state, 'order')
  assert.equal(state.flags.cancelled, undefined, 'the page forgot the cancellation')
  assert.deepEqual(
    state.world.map((trace) => trace.id),
    ['cancel'],
    'the shop did not forget it',
  )
})

test('chapter 2: the page answers the click it just took', () => {
  let state = freshState(1)
  state = open(state, 'order')
  state = choose(state, choicesOf(state, page(state)).find((c) => c.label === 'Cancel this order')!)
  const text = blocksOf(state, page(state))
    .filter((block) => block.k === 'p')
    .map((block) => block.text)
    .join(' ')
  assert.ok(text.includes('cancelled at 01.19'), 'the order page says it was cancelled')
  assert.ok(
    !choicesOf(state, page(state)).some((c) => c.label === 'Cancel this order'),
    'the button is gone, so the page cannot be clicked into silence',
  )
})

test('a receipt is printed once, even if you do it twice', () => {
  let state = freshState(1)
  state = open(state, 'order')
  state = choose(state, choicesOf(state, page(state)).find((c) => c.label === 'Cancel this order')!)
  state = goBack(state)
  state = open(state, 'order')
  state = choose(state, choicesOf(state, page(state)).find((c) => c.label === 'Cancel this order')!)
  assert.deepEqual(
    state.world.map((trace) => trace.id),
    ['cancel'],
    'one cancellation, one line in the strip',
  )
})

test('chapter 2: the account is the record, and it is permanent', () => {
  let state = freshState(1)
  state = open(state, 'order')
  state = choose(state, choicesOf(state, page(state)).find((c) => c.set?.includes('cancelled'))!)
  state = goBack(state)
  state = open(state, 'account')
  assert.ok(state.known.includes('saw-truth'))
  assert.equal(state.flags.cancelled, undefined, 'the account carries no page state of its own')
  assert.equal(state.world.length, 1)
})

test('chapter 3: a lost page comes back only after you have seen it missing', () => {
  let state = freshState(2)
  state = open(state, 'film')
  assert.ok(isMissing(state), 'the page is gone the first time')
  assert.ok(state.known.includes('saw-404'))
  state = goBack(state)
  state = open(state, 'film')
  assert.ok(!isMissing(state), 'the browser kept its copy')
  assert.ok(state.known.includes('restored'))
})

test('chapter 4: Back undoes the message, not the person', () => {
  let state = freshState(3)
  // Back before waiting has nowhere to go: the trick only lands once she writes.
  assert.equal(canGoBack(state), false)
  state = choose(state, choicesOf(state, page(state)).find((c) => c.label === 'Wait a minute')!)
  assert.ok(state.known.includes('devi-said'))
  assert.ok(canGoBack(state))

  state = goBack(state)
  assert.equal(state.page, 'chat-rewound')
  assert.ok(state.known.includes('known-rewind'))
  assert.ok(state.known.includes('devi-said'), 'what she said stays said')
  assert.equal(state.flags['devi-again'], undefined, 'the page lost her message')
})

test('chapter 5: sending the form twice makes two receipts', () => {
  let state = freshState(4)
  state = open(state, 'form')
  state = choose(state, choicesOf(state, page(state)).find((c) => c.label === 'Deceased')!)
  state = choose(state, choicesOf(state, page(state)).find((c) => c.label === 'Send this form')!)
  assert.equal(state.world.length, 1)
  assert.ok(state.known.includes('sent-once'))

  // Back to the council page, then into the form again: it has forgotten the
  // reason and the send, and it will calmly let you do it a second time.
  state = goBack(state)
  assert.equal(state.page, 'civic')
  state = open(state, 'form')
  assert.equal(state.flags.sent, undefined, 'the page forgot the send')
  const second = choicesOf(state, page(state)).find((c) => c.label === 'Send this form')
  assert.ok(second, 'the form offers itself again')
  state = choose(state, second!)
  assert.deepEqual(
    state.world.map((trace) => trace.id),
    ['closed', 'closed2'],
  )
})

test('chapter 6: Back goes to a page the history never held', () => {
  let state = freshState(5)
  assert.equal(state.page, 'gone')
  assert.equal(state.history.length, 0, 'nothing to pop')
  state = goBack(state)
  assert.equal(state.page, 'blog')
  assert.ok(state.known.includes('found-blog'))
})

test('the last chapter: the only two endings are the two ways out', () => {
  const last = CHAPTERS.length - 1
  let kept = freshState(last)
  assert.ok(canCloseTab(kept))
  kept = closeTab(kept)
  assert.equal(kept.ending, 'kept')

  let unread = freshState(last)
  unread = goBack(unread)
  assert.equal(unread.page, 'blank')
  assert.ok(unread.known.includes('unread'))
  unread = closeTab(unread)
  assert.equal(unread.ending, 'unread')
})

test('a resumed chapter keeps what the player already did', () => {
  const seed = {
    known: ['sent-once', 'why-deceased'],
    world: [{ id: 'closed', text: '02.14  household 4471 closed' }],
  }
  const after = freshState(
    CHAPTERS.findIndex((chapter) => chapter.id === 'after'),
    seed,
  )
  assert.ok(after.known.includes('sent-once'), 'the save carries what was learned')
  assert.deepEqual(
    after.world.map((trace) => trace.id),
    ['closed', 'porch'],
    'and what left the browser, on top of the chapter premise',
  )
  // The house reads as closed on the first page, because it is.
  const blocks = blocksOf(after, pageIn(chapterAt(after.chapter), after.page)!)
  assert.ok(blocks.some((block) => block.k === 'p' && block.text === 'This household is closed.'))
})

test('the house chapter cannot be left until the boiler is off', () => {
  const index = CHAPTERS.findIndex((chapter) => chapter.id === 'after')
  let state = freshState(index, { known: ['sent-once'], world: [] })
  const exit = () => choicesOf(state, pageIn(chapterAt(state.chapter), state.page)!).find((choice) => choice.next)
  assert.equal(exit(), undefined, 'the chapter does not offer a way out on arrival')

  state = open(state, 'heat')
  state = choose(state, choicesOf(state, pageIn(chapterAt(state.chapter), state.page)!).find((c) => c.label === 'Turn the heating off')!)
  assert.deepEqual(
    state.world.map((trace) => trace.id),
    ['porch', 'closed', 'heat-off'],
    'the chapter opens on its premise, and the boiler is a receipt, not a page state',
  )
  state = goBack(state)
  assert.ok(exit(), 'the house lets go once it is out')
})

test('every chapter can be finished, and every page in it can be opened', () => {
  for (let index = 0; index < CHAPTERS.length; index += 1) {
    const chapter = chapterAt(index)
    const start = freshState(index)
    const queue: State[] = [start]
    const seen = new Set<string>()
    const reached = new Set<string>([start.page])
    let finished = false
    let budget = 20000

    while (queue.length > 0 && budget > 0) {
      budget -= 1
      const state = queue.shift()!
      const key = [
        state.page,
        Object.keys(state.flags).sort().join(','),
        [...state.known].sort().join(','),
        // Only the last few rungs matter for Back, and a full stack would make
        // two identical situations look different forever.
        state.history
          .map((entry) => entry.page)
          .slice(-4)
          .join('>'),
      ].join('|')
      if (seen.has(key)) continue
      seen.add(key)
      reached.add(state.page)

      const page = pageIn(chapter, state.page)!
      const choices = choicesOf(state, page)
      // The exit of a chapter is a choice that turns it, or the last tab closing.
      // The walk keeps going: a chapter that can be left is not proof that its
      // other pages can be found.
      if (choices.some((choice) => choice.next)) finished = true
      if (chapter.closing && canCloseTab(state)) finished = true

      for (const block of blocksOf(state, page)) {
        // A link to a page that is not in this chapter would be a typo, and the
        // walk would hide it; the page check fails it loudly instead.
        assert.ok(pageIn(chapter, block.k === 'link' ? block.to : page.id), `chapter ${index + 1}: a link points nowhere`)
        if (block.k === 'link') queue.push(open(state, block.to))
      }
      for (const choice of choices) {
        // Advancing is not a move inside the chapter, so it is not walked.
        if (!choice.next) queue.push(choose(state, choice))
      }
      if (canGoBack(state) && state.history.length < 6) queue.push(goBack(state))
    }

    assert.ok(finished, `chapter ${index + 1} (${chapter.name}) cannot be finished`)
    const unreachable = chapter.pages.filter((page) => !reached.has(page.id)).map((page) => page.id)
    assert.deepEqual(unreachable, [], `chapter ${index + 1} has pages nobody can open`)
    assert.ok(budget > 0, `chapter ${index + 1} ran out of search budget`)
  }
})

test('the ending is the record, not a moral', () => {
  const world = [
    { id: 'porch', text: '01.06  porch light on' },
    { id: 'heat', text: '01.09  heating off' },
    { id: 'cancel', text: '01.19  order 8814 cancelled' },
    { id: 'closed', text: '02.14  household 4471 closed' },
  ]
  const lines = closingFor('kept', world)
  assert.equal(lines[0], 'You closed the tab with the draft still in it.')
  assert.ok(lines.some((line) => line.includes('nothing comes')), 'the cancelled order reaches the last page')
  assert.ok(lines.some((line) => line.includes('porch light is on')), 'the light reaches the last page')
})

test('an untouched order and a dark porch read differently', () => {
  const world = [
    { id: 'porch-off', text: '03.07  porch light off' },
    { id: 'closed', text: '02.14  household 4471 closed' },
    { id: 'closed2', text: '02.31  household 4471 closed again' },
  ]
  const lines = closingFor('unread', world)
  assert.ok(lines[0].includes('You are not.'), 'unreading the draft is always the first thing said')
  assert.ok(lines.some((line) => line.includes('Nobody cancelled it')))
  assert.ok(lines.some((line) => line.includes('told the council again')))
  assert.ok(lines.some((line) => line.includes('the same colour as the yard')))
})

test('the tab does not close before the last chapter', () => {
  for (let index = 0; index < CHAPTERS.length - 1; index += 1) {
    const state = freshState(index)
    assert.equal(canCloseTab(state), false, `chapter ${index + 1} must keep its only tab`)
    assert.equal(closeTab(state).ending, null)
  }
})
