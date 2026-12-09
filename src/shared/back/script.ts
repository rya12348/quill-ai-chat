/**
 * BACK — the script.
 *
 * The whole game is data: chapters of pages. Pages are the browser's view of a
 * site; `set` is what the page remembers, `trace` is what left the browser and
 * can never be called back, `know` is what the player learned and cannot
 * unlearn. Chapter 4 shows all three disagreeing at once, which is the game.
 *
 * Nothing here names a real site. The paper each page is printed on is in
 * src/back.css; no page ships an image, a font or a sound of its own.
 */

/** `when` is a space-separated all-must-hold list; `not` is one token to lack. */
type Cond = { when?: string; not?: string }

export type Block =
  | ({ k: 'p'; text: string } & Cond)
  | ({ k: 'h'; text: string } & Cond)
  | ({ k: 'small'; text: string } & Cond)
  | ({ k: 'note'; text: string } & Cond)
  | ({ k: 'quote'; text: string; by?: string } & Cond)
  | ({ k: 'record'; lines: string[] } & Cond)
  | ({ k: 'msg'; text: string; mine?: boolean } & Cond)
  | ({ k: 'photo'; caption: string } & Cond)
  | ({ k: 'gap' } & Cond)
  | ({ k: 'link'; label: string; to: string; note?: string } & Cond)

export type Trace = { id: string; text: string }

export type Choice = {
  label: string
  /** Page state. Rewound by Back. */
  set?: string[]
  /** What the player knows. Never rewound. */
  know?: string[]
  /** What left the browser. Never rewound, and never called back. */
  trace?: Trace
  to?: string
  next?: boolean
  note?: string
  danger?: boolean
  when?: string
  not?: string
}

export type Page = {
  id: string
  title: string
  url: string
  blocks: Block[]
  choices?: Choice[]
  /** A page the present has lost: it answers 404 until `known` has `restoredBy`. */
  missing?: boolean
  restoredBy?: string
  /** What looking at this page teaches, if `when` holds. Never rewound. */
  onEnter?: { know: string[]; when?: string }
  /** Small line under the toolbar, shown while the player has never gone back. */
  hint?: string
}

export type Intro = { title: string; lines: string[] }

export type Chapter = {
  id: string
  /** Shown in the chapter list only once reached. */
  name: string
  start: string
  pages: Page[]
  intro: Intro
  /** Back lands somewhere the history never went, when `when` holds. */
  backOverride?: Record<string, { to: string; when?: string }>
  /** Only the last chapter has a living tab. */
  closing?: boolean
}

const ch1: Chapter = {
  id: 'house',
  name: 'The house',
  start: 'hub',
  intro: {
    title: 'One · The house',
    lines: [
      'The laptop was still open on the kitchen table.',
      'The van comes at seven.',
    ],
  },
  pages: [
    {
      id: 'hub',
      title: 'Hale — home',
      url: 'hale.home',
      hint: 'Back is the only way out of a page that has no links.',
      blocks: [
        { k: 'small', text: 'HALE · home · outside 4°' },
        { k: 'h', text: '14 Alder Row' },
        { k: 'p', text: 'The heating is on. The hall is 21°. It has been on since yesterday.' },
        { k: 'p', text: 'This page was last opened yesterday at 21.42.', not: 'porch-on' },
        { k: 'link', label: 'Front door', to: 'door' },
        { k: 'link', label: 'Porch light', to: 'porch' },
        { k: 'link', label: 'Heating', to: 'heating' },
        { k: 'link', label: 'Household', to: 'household' },
        { k: 'gap' },
        { k: 'p', text: 'Porch light on. Heating off. Everything else is done.', when: 'porch-on heat-off' },
      ],
      // The house asks for two things and will not let go until it has them.
      // A player who leaves without doing both has not met the house, and the
      // last chapter is about what you did to it.
      choices: [{ label: 'Step away from the screen', next: true, when: 'porch-on heat-off' }],
    },
    {
      id: 'door',
      title: 'Front door',
      url: 'hale.home/door',
      hint: 'There is no link back. Press Back.',
      blocks: [
        { k: 'small', text: 'HALE · front door' },
        { k: 'h', text: 'Locked' },
        { k: 'p', text: 'Unlocked yesterday at 21.38. Locked yesterday at 21.38.' },
        { k: 'p', text: 'Nobody has opened it since.' },
        { k: 'note', text: 'A lock on a page is a lock on a page. There is no button here.' },
      ],
    },
    {
      id: 'porch',
      title: 'Porch light',
      url: 'hale.home/porch',
      blocks: [
        { k: 'small', text: 'HALE · porch light' },
        { k: 'h', text: 'Off' },
        { k: 'p', text: 'Last on: yesterday, 21.31.', not: 'porch-on' },
        { k: 'h', text: 'On', when: 'porch-on' },
        { k: 'p', text: 'On. It will stay on until somebody turns it off.', when: 'porch-on' },
      ],
      choices: [
        // The house's own state, not the page's memory: you can go back to the
        // panel and the light is still on, because you turned it on.
        {
          label: 'Turn the porch light on',
          set: ['porch-on'],
          know: ['porch-on'],
          trace: { id: 'porch', text: '01.06  porch light on' },
          not: 'porch-on',
        },
      ],
    },
    {
      id: 'heating',
      title: 'Heating',
      url: 'hale.home/heating',
      blocks: [
        { k: 'small', text: 'HALE · heating' },
        { k: 'h', text: 'On · 21°' },
        { k: 'record', lines: ['Schedule', '06.00 – 10.00, every day', 'Set by R. Ader, 2019'] },
        { k: 'p', text: 'The house will be 12° by morning if this stays on.', not: 'heat-off' },
        { k: 'h', text: 'Off', when: 'heat-off' },
        { k: 'p', text: 'It will be 12° by morning. The boiler will not come on again by itself.', when: 'heat-off' },
      ],
      choices: [
        {
          label: 'Turn the heating off',
          set: ['heat-off'],
          know: ['heat-off'],
          trace: { id: 'heat', text: '01.09  heating off' },
          not: 'heat-off',
        },
      ],
    },
    {
      id: 'household',
      title: 'Household',
      url: 'hale.home/household',
      blocks: [
        { k: 'small', text: 'HALE · household' },
        { k: 'record', lines: ['Ruth Ader', '1 occupant', 'Account 4471 · opened 1998', 'Council ref. AR-4471'] },
        { k: 'p', text: 'Only you can close this household. The council needs a form, not a click.' },
        { k: 'note', text: 'The cookie banner at the bottom of this page has been open for four years.' },
      ],
    },
  ],
}

const ch2: Chapter = {
  id: 'order',
  name: 'The order',
  start: 'shop',
  intro: {
    title: 'Two · The order',
    lines: ['The last page it had open was a shop.', 'The basket was still full.'],
  },
  pages: [
    {
      id: 'shop',
      title: 'Northgate — good morning',
      url: 'northgate.shop',
      blocks: [
        { k: 'small', text: 'NORTHGATE · delivered to your door since 2011' },
        { k: 'h', text: 'Good morning, Ruth' },
        { k: 'p', text: 'Your order is being packed.' },
        { k: 'link', label: 'Your order', to: 'order' },
        { k: 'link', label: 'Account', to: 'account' },
        { k: 'gap' },
        { k: 'p', text: 'The page and the shop do not agree.', when: 'cancelled-once saw-truth' },
        { k: 'link', label: 'Leave the laptop alone', to: 'leave', when: 'cancelled-once saw-truth' },
        { k: 'link', label: 'Leave it as it is', to: 'leave', when: 'kept-once' },
      ],
    },
    {
      id: 'order',
      title: 'Order 8814',
      url: 'northgate.shop/order/8814',
      blocks: [
        { k: 'small', text: 'NORTHGATE · order 8814' },
        { k: 'h', text: 'Saturday, 8.00 – 9.00' },
        { k: 'record', lines: ['2 × sourdough', '1 × butter', '1 × damson jam', '1 × milk', 'To: 14 Alder Row'] },
        { k: 'p', text: 'Packed last night. Out for delivery on Saturday.' },
        { k: 'note', text: 'There are two of everything that spoils.' },
        { k: 'p', text: 'This order has been cancelled. Nothing will be delivered.', when: 'cancelled' },
      ],
      choices: [
        {
          label: 'Cancel this order',
          set: ['cancelled'],
          know: ['cancelled-once'],
          trace: { id: 'cancel', text: '01.19  order 8814 cancelled' },
          not: 'cancelled',
        },
        {
          label: 'Change the address',
          note: 'The address book is empty. There is nowhere else to send it.',
          not: 'cancelled',
        },
        {
          label: 'Keep it',
          set: ['left-order'],
          know: ['kept-once'],
          trace: { id: 'keep', text: '01.21  order 8814 confirmed' },
          not: 'cancelled',
        },
      ],
    },
    {
      id: 'account',
      title: 'Account',
      url: 'northgate.shop/account',
      blocks: [
        { k: 'small', text: 'NORTHGATE · account' },
        { k: 'record', lines: ['Signed in: Ruth Ader', 'Orders since 2011: 214'] },
        { k: 'p', text: '8814 · Saturday 8.00 · cancelled 01.19', when: 'cancelled-once' },
        { k: 'p', text: '8814 · Saturday 8.00 · confirmed', when: 'kept-once' },
        { k: 'p', text: '8814 · Saturday 8.00 · packed', not: 'cancelled-once kept-once' },
        { k: 'note', text: 'Every change of mind is written down here, in order, with a time.' },
        {
          k: 'link',
          label: 'Back to the shop',
          to: 'shop',
          note: 'The order page will not remember what you did.',
        },
      ],
      onEnter: { know: ['saw-truth'], when: 'cancelled-once' },
    },
    {
      id: 'leave',
      title: 'Northgate — good morning',
      url: 'northgate.shop',
      blocks: [
        { k: 'small', text: 'NORTHGATE' },
        { k: 'p', text: 'You close the laptop lid a little. The screen stays on, because the lid is broken.' },
        { k: 'note', text: 'Saturday will arrive whether or not this page knows about it.' },
      ],
      choices: [{ label: 'Go on', next: true }],
    },
  ],
}

const ch3: Chapter = {
  id: 'cinema',
  name: 'The cinema',
  start: 'listings',
  intro: {
    title: 'Three · The seats',
    lines: ['A cinema she went to on her own.', 'The page about it is not there any more.'],
  },
  pages: [
    {
      id: 'listings',
      title: 'Kinema — this week',
      url: 'kinema.press',
      blocks: [
        { k: 'small', text: 'KINEMA · 42 seats · Screen 2' },
        { k: 'h', text: 'This week' },
        { k: 'link', label: 'The Long Quiet — Friday, 8.00', to: 'film' },
        { k: 'link', label: 'Salt — Friday, 5.30', to: 'salt' },
        { k: 'p', text: 'The seats you booked are still in your name.', when: 'restored' },
      ],
    },
    {
      id: 'film',
      title: 'The Long Quiet',
      url: 'kinema.press/film/long-quiet',
      missing: true,
      restoredBy: 'saw-404',
      onEnter: { know: ['restored'], when: 'saw-404' },
      blocks: [
        { k: 'small', text: 'KINEMA · film' },
        { k: 'h', text: 'The Long Quiet' },
        { k: 'p', text: 'Friday, 8.00. Screen 2, back row. 96 minutes.' },
        { k: 'record', lines: ['Booking 2291', '2 seats', 'Checked in: 1'] },
        { k: 'quote', text: 'Went alone in the end. Still good.', by: 'Ruth A., 23.05' },
        { k: 'gap' },
        { k: 'p', text: 'This copy of the page was saved on 3 March.', when: 'restored' },
        { k: 'p', text: 'The film left the site last month. Somebody took this page down.' },
      ],
      choices: [{ label: 'Step away from the screen', next: true, when: 'restored' }],
    },
    {
      id: 'salt',
      title: 'Salt',
      url: 'kinema.press/film/salt',
      blocks: [
        { k: 'small', text: 'KINEMA · film' },
        { k: 'h', text: 'Salt' },
        { k: 'p', text: 'Friday, 5.30. Screen 1. 101 minutes.' },
        { k: 'record', lines: ['Booking 2288', '1 seat', 'Checked in: 1'] },
      ],
    },
  ],
}

/** The thread as it stands before anything is undone. Used twice, on purpose. */
const DEVI_THREAD: Block[] = [
  { k: 'small', text: 'TALKBOX · Devi M.' },
  { k: 'msg', text: 'you there?' },
  { k: 'msg', text: "she'd have liked the porch light on. that's all she ever talked about." },
  { k: 'msg', text: 'i know', mine: true },
  { k: 'msg', text: 'did she call you back in the end?' },
  { k: 'msg', text: 'she did. i was at work.', mine: true },
  { k: 'msg', text: 'right.' },
]

const ch4: Chapter = {
  id: 'messages',
  name: 'The messages',
  start: 'chat',
  intro: {
    title: 'Four · The messages',
    lines: ['The tab she kept pinned.', 'You cannot type in it. You are not signed in.'],
  },
  backOverride: { chat: { to: 'chat-rewound', when: 'devi-again' } },
  pages: [
    {
      id: 'chat',
      title: 'Talkbox — Devi',
      url: 'talkbox.chat/devi',
      blocks: [
        ...DEVI_THREAD,
        { k: 'gap' },
        { k: 'msg', text: 'read the drafts, love.', when: 'devi-again' },
        { k: 'note', text: 'The chat box at the bottom is greyed out. The message never sends.', not: 'devi-again' },
        { k: 'note', text: 'You have a bad feeling about pressing Back.', when: 'devi-again' },
      ],
      choices: [
        { label: 'Wait a minute', to: 'chat', set: ['devi-again'], know: ['devi-said'], not: 'devi-again' },
      ],
    },
    {
      id: 'chat-rewound',
      title: 'Talkbox — Devi',
      url: 'talkbox.chat/devi',
      onEnter: { know: ['known-rewind'] },
      blocks: [
        ...DEVI_THREAD,
        { k: 'gap' },
        { k: 'msg', text: 'i already sent that once. why did you delete it?', when: 'known-rewind' },
        { k: 'p', text: 'Nobody is typing.', when: 'known-rewind' },
      ],
      choices: [
        { label: 'Leave the tab', to: 'end', when: 'known-rewind' },
      ],
    },
    {
      id: 'end',
      title: 'Talkbox — Devi',
      url: 'talkbox.chat/devi',
      blocks: [
        { k: 'p', text: 'You close the tab. It opens again by itself, on the same page, because this browser has one tab.' },
        { k: 'note', text: 'Devi does not write again.' },
      ],
      choices: [{ label: 'Go on', next: true }],
    },
  ],
}

const ch5: Chapter = {
  id: 'form',
  name: 'The form',
  start: 'civic',
  intro: {
    title: 'Five · The form',
    lines: ['Nobody has told the council yet.', 'There is a form for that.'],
  },
  pages: [
    {
      id: 'civic',
      title: 'Civic — household',
      url: 'civic.gov/household',
      blocks: [
        { k: 'small', text: 'CIVIC · household services' },
        { k: 'h', text: '14 Alder Row' },
        { k: 'record', lines: ['Bins: Thursday', 'Library card: 4471', 'Parking permit: none'] },
        { k: 'link', label: 'Tell us about a change', to: 'form' },
        { k: 'link', label: 'Bins and collections', to: 'bins' },
      ],
    },
    {
      id: 'form',
      title: 'Change of circumstances',
      url: 'civic.gov/household/change',
      blocks: [
        { k: 'small', text: 'CIVIC · form AR-1' },
        { k: 'h', text: 'Change of circumstances' },
        { k: 'record', lines: ['Name: Ruth Ader', 'Address: 14 Alder Row', 'Reference: AR-4471'] },
        { k: 'p', text: 'Choose a reason.' },
        { k: 'record', lines: ['Reason select: moved away'], when: 'reason-moved' },
        { k: 'record', lines: ['Reason select: moved into care'], when: 'reason-care' },
        { k: 'record', lines: ['Reason select: deceased'], when: 'reason-deceased' },
        { k: 'gap' },
        { k: 'p', text: 'Thank you. The household at 14 Alder Row has been closed.' , when: 'sent' },
        { k: 'p', text: 'Allow five working days. Bins and collections have been cancelled.', when: 'sent' },
        { k: 'note', text: 'This form does not know that it has already been sent once.', when: 'sent-once' },
        { k: 'note', text: 'One name, one address, one reason. That is a whole life in a form.', not: 'sent' },
      ],
      onEnter: { know: ['sent-once'], when: 'sent' },
      choices: [
        { label: 'Moved away', set: ['reason', 'reason-moved'], know: ['why-moved'], not: 'sent' },
        { label: 'Moved into care', set: ['reason', 'reason-care'], know: ['why-care'], not: 'sent' },
        { label: 'Deceased', set: ['reason', 'reason-deceased'], know: ['why-deceased'], not: 'sent' },
        {
          label: 'Send this form',
          set: ['sent'],
          trace: { id: 'closed', text: '02.14  household 4471 closed' },
          note: 'There is no undo on this page.',
          danger: true,
          when: 'reason',
          not: 'sent',
        },
        {
          label: 'Send this form',
          set: ['sent'],
          trace: { id: 'closed2', text: '02.31  household 4471 closed again' },
          note: 'The second time does nothing. It still happens.',
          danger: true,
          when: 'sent-once',
          not: 'sent',
        },
        { label: 'Go back to the council page', to: 'civic', when: 'sent' },
        { label: 'Step away from the form', to: 'civic-end', when: 'sent' },
      ],
    },
    {
      id: 'bins',
      title: 'Bins and collections',
      url: 'civic.gov/bins',
      blocks: [
        { k: 'small', text: 'CIVIC · bins' },
        { k: 'h', text: 'Thursday' },
        { k: 'p', text: 'General waste, fortnightly. Recycling, weekly. Garden waste, £58 a year.' },
        { k: 'p', text: 'This household is closed. There are no collections.', when: 'sent-once' },
        { k: 'note', text: 'A bin day is the last thing a house stops doing.' },
      ],
    },
    {
      id: 'civic-end',
      title: 'Civic — household',
      url: 'civic.gov/household',
      blocks: [
        { k: 'small', text: 'CIVIC' },
        { k: 'p', text: 'You take your hand off the mouse.' },
        { k: 'note', text: 'The council will write to a house with nobody in it.' },
      ],
      choices: [{ label: 'Go on', next: true }],
    },
  ],
}

const ch6: Chapter = {
  id: 'blog',
  name: 'The page she made',
  start: 'gone',
  intro: {
    title: 'Six · The page she made',
    lines: ['She kept a page of her own.', 'It is not there any more.'],
  },
  backOverride: { gone: { to: 'blog' } },
  pages: [
    {
      id: 'gone',
      title: 'lamp.page',
      url: 'lamp.page',
      hint: 'There is nothing to click. Back has one place left to go.',
      blocks: [
        { k: 'small', text: 'lamp.page' },
        { k: 'h', text: 'This domain is for sale' },
        { k: 'p', text: '£2,400 or nearest offer. Serious enquiries only.' },
        { k: 'link', label: 'Make an offer', to: 'offer' },
        { k: 'note', text: 'The page you were on a minute ago is not this page.' },
      ],
    },
    {
      id: 'offer',
      title: 'Enquiries',
      url: 'lamp.page/enquiries',
      blocks: [
        { k: 'small', text: 'lamp.page' },
        { k: 'h', text: 'Enquiries' },
        { k: 'p', text: 'Name, email, budget. Somebody will reply within two days.' },
        { k: 'note', text: 'You are not going to make an offer.' },
      ],
    },
    {
      id: 'blog',
      title: 'lamp — the light in the hall',
      url: 'lamp.page/2019/hall',
      onEnter: { know: ['found-blog'] },
      blocks: [
        { k: 'small', text: 'lamp · thirteen years of small rooms' },
        { k: 'photo', caption: '14 Alder Row · 3 March' },
        { k: 'h', text: 'The light in the hall' },
        { k: 'p', text: 'Sixty watts, on since six. It is the only thing in this house that has never needed fixing.' },
        { k: 'p', text: 'I have taken this picture eleven times. This is the one where it looks right.' },
        { k: 'gap' },
        { k: 'link', label: 'Older posts (11)', to: 'older' },
        { k: 'note', text: 'This copy came from the browser. It was saved on 3 March.' },
      ],
    },
    {
      id: 'older',
      title: 'lamp — archive',
      url: 'lamp.page/archive',
      blocks: [
        { k: 'small', text: 'lamp · archive' },
        { k: 'h', text: 'Older posts' },
        { k: 'p', text: 'Nothing stored. The rest of this page was not saved, and the site is gone.' },
      ],
      choices: [
        { label: 'Go back to the post', to: 'blog' },
        { label: 'Go on', next: true, when: 'found-blog' },
      ],
    },
  ],
}

/** The draft's body. Chapter eight reads it; chapter nine admits what it cost. */
const DRAFT_BODY: Block[] = [
  { k: 'p', text: 'I know you are busy. I am not asking you to call.' },
  { k: 'p', text: 'The van is coming on Saturday. I have filled the freezer, which was optimistic.' },
  { k: 'p', text: 'I only wanted to say that the light in the hall is the best thing in this house. It is on now. It has been on since six.' },
  { k: 'p', text: 'I will leave it on for you.' },
]

/**
 * The chapter the record was built for.
 *
 * Every trace before this one was a receipt. Here the receipt is the room: the
 * household is closed, the heating has been running for six hours, and the only
 * thing the player can still do is put the house out. Nothing here needs Back,
 * and that is the point — the one page that will not come back is the household.
 */
const chAfter: Chapter = {
  id: 'after',
  name: 'The house again',
  start: 'again',
  intro: {
    title: 'Seven · The house again',
    lines: ['The council writes to a house with nobody in it.', 'You go back to the panel to see what it says.'],
  },
  pages: [
    {
      id: 'again',
      title: 'Hale — home',
      url: 'hale.home',
      blocks: [
        { k: 'small', text: 'HALE · home · outside 3°' },
        { k: 'h', text: '14 Alder Row' },
        { k: 'p', text: 'This household is closed.', when: 'sent-once' },
        { k: 'p', text: 'The heating is still on. The hall is 21°.', when: 'sent-once' },
        { k: 'record', lines: ['Closed 02.14', 'Council ref. AR-4471'], when: 'sent-once' },
        { k: 'p', text: 'The heating is on. The hall is 21°.', not: 'sent-once' },
        { k: 'link', label: 'Heating', to: 'heat' },
        { k: 'link', label: 'Porch light', to: 'porch' },
        { k: 'link', label: 'Front door', to: 'door' },
        { k: 'gap' },
        { k: 'p', text: 'The boiler is off. The screen is the last thing on in this house.', when: 'boiler-off', not: 'porch-off' },
        { k: 'p', text: 'Everything in this house is off.', when: 'boiler-off porch-off' },
      ],
      choices: [{ label: 'Step away from the screen', next: true, when: 'boiler-off' }],
    },
    {
      id: 'heat',
      title: 'Heating',
      url: 'hale.home/heating',
      blocks: [
        { k: 'small', text: 'HALE · heating' },
        { k: 'h', text: 'On · 21°', not: 'boiler-off' },
        { k: 'p', text: 'The schedule was deleted with the household. Nothing will turn this off at ten.' , when: 'sent-once' },
        { k: 'p', text: 'The schedule is still set: six until ten, every day.', not: 'sent-once' },
        { k: 'h', text: 'Off', when: 'boiler-off' },
        { k: 'p', text: 'Off. Nobody will come to turn it back on.', when: 'boiler-off' },
      ],
      choices: [
        {
          label: 'Turn the heating off',
          know: ['boiler-off'],
          trace: { id: 'heat-off', text: '03.06  heating off' },
          not: 'boiler-off',
        },
      ],
    },
    {
      id: 'porch',
      title: 'Porch light',
      url: 'hale.home/porch',
      blocks: [
        { k: 'small', text: 'HALE · porch light' },
        { k: 'h', text: 'On', not: 'porch-off' },
        { k: 'p', text: 'On since yesterday at 21.31. Six hours.' },
        { k: 'h', text: 'Off', when: 'porch-off' },
        { k: 'p', text: 'Off. The step is the same colour as the yard now.', when: 'porch-off' },
        { k: 'note', text: 'She left it on for the van.', not: 'porch-off' },
      ],
      choices: [
        {
          label: 'Turn the porch light off',
          know: ['porch-off'],
          trace: { id: 'porch-off', text: '03.07  porch light off' },
          not: 'porch-off',
        },
      ],
    },
    {
      id: 'door',
      title: 'Front door',
      url: 'hale.home/door',
      blocks: [
        { k: 'small', text: 'HALE · front door' },
        { k: 'h', text: 'Locked' },
        { k: 'p', text: 'Unlocked yesterday at 21.38. Locked yesterday at 21.38.' },
        { k: 'p', text: 'The council has a key now. So does the estate agent.', when: 'sent-once' },
        { k: 'note', text: 'The page still says locked, because a page only knows what it was told.' },
      ],
    },
  ],
}

const ch7: Chapter = {
  id: 'drafts',
  name: 'The drafts',
  start: 'inbox',
  intro: {
    title: 'Eight · The drafts',
    lines: ['Her mail is still signed in.', 'There is one thing in it that was never sent.'],
  },
  backOverride: { drafts: { to: 'early' } },
  pages: [
    {
      id: 'inbox',
      title: 'Post — inbox',
      url: 'post.mail/inbox',
      blocks: [
        { k: 'small', text: 'POST · ruth.ader' },
        { k: 'h', text: 'Inbox' },
        { k: 'link', label: 'Northgate — your order is packed', to: 'mail-shop' },
        { k: 'link', label: 'Kinema — booking 2291', to: 'mail-kinema' },
        { k: 'link', label: 'Civic — household 4471', to: 'mail-civic' },
        { k: 'link', label: 'Drafts (1)', to: 'drafts', note: 'To: no name. Edited yesterday, 21.14.' },
        { k: 'gap' },
        { k: 'note', text: 'There are 3,414 messages and every one of them is from somebody else.' },
      ],
    },
    {
      id: 'drafts',
      title: 'Post — drafts (1)',
      url: 'post.mail/drafts',
      blocks: [
        { k: 'small', text: 'POST · drafts' },
        { k: 'record', lines: ['To: (no name)', 'Subject: (no subject)', 'Edited yesterday, 21.14', 'Sent: never'] },
        ...DRAFT_BODY,
        { k: 'gap' },
        { k: 'note', text: 'There is no send button. There is no name in the To: line.' },
      ],
      choices: [
        { label: 'Read it again', to: 'drafts', know: ['read-draft'], note: 'It says the same thing.' },
        { label: 'Go to the inbox', to: 'inbox' },
        { label: 'Go on', next: true, when: 'saw-early' },
      ],
    },
    {
      id: 'early',
      title: 'Post — drafts (0)',
      url: 'post.mail/drafts',
      onEnter: { know: ['saw-early', 'read-draft'] },
      blocks: [
        { k: 'small', text: 'POST · drafts · 21.08' },
        { k: 'h', text: 'Drafts (0)' },
        { k: 'p', text: 'Nothing here yet.' },
        { k: 'note', text: 'This is the mailbox before she wrote it. You have never seen this page.' },
        { k: 'link', label: 'Inbox', to: 'inbox' },
      ],
    },
    {
      id: 'mail-shop',
      title: 'Northgate',
      url: 'post.mail/inbox/8814',
      blocks: [
        { k: 'small', text: 'POST · Northgate' },
        { k: 'h', text: 'Your order is packed' },
        { k: 'p', text: 'Order 8814 leaves the depot on Saturday at 6.00.' },
        { k: 'p', text: 'This order was cancelled. Nothing will be delivered.', when: 'cancelled-once' },
      ],
    },
    {
      id: 'mail-kinema',
      title: 'Kinema',
      url: 'post.mail/inbox/2291',
      blocks: [
        { k: 'small', text: 'POST · Kinema' },
        { k: 'h', text: 'Your booking' },
        { k: 'p', text: 'Two seats, back row, Friday 8.00. We hope you enjoyed the film.' },
      ],
    },
    {
      id: 'mail-civic',
      title: 'Civic',
      url: 'post.mail/inbox/ar-1',
      blocks: [
        { k: 'small', text: 'POST · Civic' },
        { k: 'h', text: 'Household 4471 closed', when: 'sent-once' },
        { k: 'h', text: 'Household 4471 registered', not: 'sent-once' },
                { k: 'p', text: 'We have closed this household. If this was a mistake, telephone us. Do not reply to this message.',
          when: 'sent-once',
        },
        { k: 'record', lines: ['Reason given: moved away'], when: 'sent-once why-moved' },
        { k: 'record', lines: ['Reason given: moved into care'], when: 'sent-once why-care' },
        { k: 'record', lines: ['Reason given: deceased'], when: 'sent-once why-deceased' },
        { k: 'p', text: 'Your household is registered at 14 Alder Row. Bins on Thursday.', not: 'sent-once' },
      ],
    },
  ],
}

const ch8: Chapter = {
  id: 'last',
  name: 'The last back',
  start: 'draft',
  closing: true,
  backOverride: { draft: { to: 'blank' } },
  intro: {
    title: 'Nine · The last back',
    lines: ['One page left.', 'One button left, and one more you have not used.'],
  },
  pages: [
    {
      id: 'draft',
      title: 'Post — drafts (1)',
      url: 'post.mail/drafts',
      onEnter: { know: ['read-draft'] },
      blocks: [
        { k: 'small', text: 'POST · drafts' },
        { k: 'record', lines: ['To: (no name)', 'Subject: (no subject)', 'Written 20.58 — 21.14', 'Undone 11 times', 'Sent: never'] },
        ...DRAFT_BODY,
        { k: 'p', text: '— Mum' },
        { k: 'gap' },
        { k: 'note', text: 'She wrote this and went back on it eleven times. The page still has the last one.' },
        { k: 'note', text: 'The tab will close now. It has been open for eleven hours.' },
        { k: 'note', text: 'You do not have to close it.' },
      ],
    },
    {
      id: 'blank',
      title: 'Post — drafts (0)',
      url: 'post.mail/drafts',
      onEnter: { know: ['unread'] },
      blocks: [
        { k: 'small', text: 'POST · drafts · 21.08' },
        { k: 'h', text: 'Drafts (0)' },
        { k: 'p', text: 'Nothing here yet.' },
        { k: 'note', text: 'You have seen it. The page has not.' },
        { k: 'note', text: 'Close the tab. It is the only thing left that works.' },
      ],
    },
  ],
}

export const CHAPTERS: Chapter[] = [ch1, ch2, ch3, ch4, ch5, ch6, chAfter, ch7, ch8]

export function chapterAt(index: number): Chapter {
  return CHAPTERS[Math.min(index, CHAPTERS.length - 1)]
}

export function pageIn(chapter: Chapter, id: string): Page | undefined {
  return chapter.pages.find((page) => page.id === id)
}
