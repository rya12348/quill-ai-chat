import { Hono, type Context } from 'hono'

import type { AppContext } from '../env'
import { diveCard, diveDay, isSimsburySlot, rateDiveAnswer, simsburyTextAt } from '../butter-dive-bank'
import { fullCard } from '../butter-cards-full'
import { DIVE_DAY_LOCK } from '../dive-day'
import { simsburyForDay } from '../butter-simsbury'
import { TIERS, answerTier, type ButterTier } from '../butter-topics'

/**
 * The Daily Dive — Butter's seven-prompt dive.
 *
 * The dive is Krillion's other half, so its questions have to be *today's*
 * questions and its rarity verdicts the shipped ones. `/today` reads the real
 * card and `/answer` rates against the same card, which is what makes "Name a
 * movie that's at least two and a half hours long" score the same way here as
 * it does there.
 *
 * The local deck in `butter-dive-bank.ts` is the fallback: if krillion.io is
 * unreachable the dive still deals seven cards of its own rather than a dead
 * screen. A response carries `source` so the answer that follows is rated
 * against the deck it was dealt from.
 */

const SOURCE = 'https://krillion.io'
const now = () => Date.now()

export const butterDive = new Hono<AppContext>()

function crossSite(c: Context<AppContext>): boolean {
  const origin = c.req.header('origin')
  if (!origin) return false
  try {
    return new URL(origin).host !== new URL(c.req.url).host
  } catch {
    return true
  }
}

async function upstream(path: string, init: RequestInit = {}): Promise<Response | null> {
  try {
    return await fetch(`${SOURCE}${path}`, {
      ...init,
      cache: 'no-store',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        // Their edge answers a bare request; naming ourselves keeps the call
        // legible in their logs rather than looking like a browser.
        'user-agent': 'Ink-Butter-Dive/1.0 (+https://www.inkbrowser.dpdns.org/butter)',
        ...((init.headers as Record<string, string> | undefined) ?? {}),
      },
    })
  } catch {
    return null
  }
}

/**
 * Put the town's own rounds onto a day's seven prompts. The slots are fixed per
 * day, so this is the same edit on the live deck and on the local one — and the
 * ids stay p1…p7, which is what keeps the client, the rating and the answer
 * sheet pointing at the same round.
 */
function withSimsbury<
  T extends { id: string; text: string },
>(prompts: T[], dayNumber: number): T[] {
  return prompts.map((prompt, index) => {
    const text = simsburyTextAt(dayNumber, index)
    return text ? { ...prompt, text } : prompt
  })
}

/** Today's seven prompts: the real card first, the local deck if it is down. */
butterDive.get('/today', async (c) => {
  const res = await upstream('/api/today')
  if (res?.ok) {
    const body = (await res.json().catch(() => null)) as
      | { date?: string; dayNumber?: number; resetsAt?: string; prompts?: { id: string; text: string }[] }
      | null
    if (body && Array.isArray(body.prompts) && body.prompts.length === 7) {
      const dayNumber = diveDay(String(body.date ?? '')).dayNumber
      return c.json(
        { ...body, prompts: withSimsbury(body.prompts, dayNumber), source: 'live' },
        200,
        { 'cache-control': 'no-store' },
      )
    }
  }
  // Their edge did not answer. The lock is their own card, taken that morning
  // by `scripts/sync-dive-day.mjs`, so the day's seven prompts are still the
  // day's — the local deck is a different game's questions under the same
  // heading, and is only worth dealing once the lock has run out too.
  const resets = Date.parse(DIVE_DAY_LOCK.resetsAt)
  const lockFresh = Number.isFinite(resets) ? now() < resets : DIVE_DAY_LOCK.date === diveDay().date
  if (lockFresh) {
    return c.json(
      {
        date: DIVE_DAY_LOCK.date,
        dayNumber: DIVE_DAY_LOCK.dayNumber,
        resetsAt: DIVE_DAY_LOCK.resetsAt,
        prompts: withSimsbury(DIVE_DAY_LOCK.prompts, DIVE_DAY_LOCK.dayNumber),
        source: 'locked',
      },
      200,
      { 'cache-control': 'no-store' },
    )
  }
  const local = diveDay()
  return c.json({ ...local, source: 'local' }, 200, { 'cache-control': 'no-store' })
})

/**
 * Rate one answer against one prompt. The reply is the shape the dive draws:
 * `accepted` + `tier` + `score`, a `correction` when the word is a near miss,
 * or a `rejectionReason` when it is not on the card at all.
 */
butterDive.post('/answer', async (c) => {
  if (crossSite(c)) return c.json({ error: 'Cross-site request refused.' }, 403)
  const body = (await c.req.json().catch(() => ({}))) as {
    date?: string
    promptId?: string
    answer?: string
    playerId?: string
    runId?: string
    via?: string
  }
  const promptId = String(body.promptId ?? '')
  const answer = String(body.answer ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    // The shipped `MAX_ANSWER_LENGTH`: a card can carry an answer past forty
    // characters, and a shorter cut refused it before it was ever rated.
    .slice(0, 256)
  if (!/^p[1-7]$/.test(promptId)) return c.json({ error: 'Bad prompt' }, 400)
  if (!answer) return c.json({ error: 'Type an answer first.' }, 400)

  // A round of the town's own is rated here whatever deck the day came from:
  // the other site has never heard of Simsbury.
  const date = String(body.date ?? '')
  if (/^\d{4}-\d{2}-\d{2}$/.test(date) && isSimsburySlot(promptId, date)) {
    return c.json(rateDiveAnswer(promptId, answer, date), 200, { 'cache-control': 'no-store' })
  }

  if (body.via !== 'local') {
    const playerId = String(body.playerId ?? '')
    const runId = String(body.runId ?? '')
    // The live card only scores a dated, player-tagged run.
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && playerId && runId) {
      const res = await upstream('/api/submit', {
        method: 'POST',
        body: JSON.stringify({ date, promptId, answer, playerId, runId }),
      })
      if (res?.ok) {
        const rating = await res.json().catch(() => null)
        if (rating) return c.json(rating, 200, { 'cache-control': 'no-store' })
      }
      // The card came from the real game, so a local verdict would be a verdict
      // on a different prompt. Better to say the signal was lost.
      return c.json({ error: 'The dive is not taking answers right now.' }, 502)
    }
  }
  // The local deck rates here. Read the card's whole answer list first: the
  // bundle only carries a capped copy, and capping is exactly what refused
  // answers the card really has.
  const local = diveCard(promptId, date || undefined)
  if (local) {
    const full = await fullCard(local.prompt, c.env.ASSETS, new URL(c.req.url).origin)
    if (full) return c.json(rateDiveAnswer(promptId, answer, date || undefined, full), 200, { 'cache-control': 'no-store' })
  }
  return c.json(rateDiveAnswer(promptId, answer), 200, { 'cache-control': 'no-store' })
})

/**
 * The rare answer a rewarded video buys.
 *
 * The card is the server's own, so the answer handed back is really on today's
 * card. This gives away nothing: `/sheet` already publishes every answer and its
 * tier to anyone who asks. What it saves is the reading — one answer from the
 * top of the card, ready to submit.
 */
butterDive.get('/rare', (c) => {
  const promptId = String(c.req.query('promptId') ?? '')
  const date = String(c.req.query('date') ?? '')
  if (!/^p[1-7]$/.test(promptId)) return c.json({ error: 'Bad prompt' }, 400)
  const card = diveCard(promptId, date || undefined)
  if (!card) return c.json({ error: 'No rare answer for this round.' }, 404)
  let best: { answer: string; tier: string; score: number } | null = null
  for (const answer of card.answers) {
    const rated = answerTier(card, answer)
    if (rated && (!best || rated.score > best.score)) {
      best = { answer: rated.value, tier: rated.id, score: rated.score }
    }
  }
  if (!best) return c.json({ error: 'No rare answer for this round.' }, 404)
  return c.json({ promptId, ...best }, 200, { 'cache-control': 'no-store' })
})

/**
 * Their `/api/suggest`: the box on the result screen that takes a question idea.
 * The shipped client posts `{ playerId, text }` and reads `{ ok, reason }`, so
 * this forwards exactly that and hands the reply back untouched — `throttled`
 * is their daily limit, not ours to invent.
 */
butterDive.post('/suggest', async (c) => {
  if (crossSite(c)) return c.json({ error: 'Cross-site request refused.' }, 403)
  const body = (await c.req.json().catch(() => ({}))) as { playerId?: string; text?: string }
  const text = String(body.text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
  if (text.length < 3) return c.json({ error: 'Bad question' }, 400)
  const res = await upstream('/api/suggest', {
    method: 'POST',
    body: JSON.stringify({ playerId: String(body.playerId ?? ''), text }),
  })
  const out = res?.ok ? ((await res.json().catch(() => null)) as { ok?: boolean; reason?: string } | null) : null
  if (!out) return c.json({ ok: false, reason: 'unavailable' }, 502)
  return c.json(out, 200, { 'cache-control': 'no-store' })
})

/**
 * The answer sheet behind a day: every answer on all seven cards, with the tier
 * that decides its rarity. The result screen's "the catch" opens straight onto
 * this, so a round can be read back answer by answer.
 */
butterDive.get('/sheet', async (c) => {
  const date = String(c.req.query('date') ?? '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return c.json({ error: 'Bad date' }, 400)
  const res = await upstream(`/api/reveal?date=${encodeURIComponent(date)}`)
  const body = res?.ok
    ? ((await res.json().catch(() => null)) as { prompts?: { id: string; text: string; answers?: unknown[] }[] } | null)
    : null
  const day = diveDay(date)
  const cards = new Map(simsburyForDay(day.dayNumber).map((entry) => [entry.index, entry.card]))
  const upstreamPrompts = Array.isArray(body?.prompts) ? body.prompts : []
  // The town's rounds are answered from this file, never from the other site,
  // and they open even when the other site's sheets are down.
  const prompts = day.prompts.map((prompt, index) => {
    const card = cards.get(index)
    if (!card) {
      return upstreamPrompts.find((entry) => entry.id === prompt.id) ?? { id: prompt.id, text: prompt.text, answers: [] }
    }
    return {
      id: prompt.id,
      text: card.prompt,
      answers: card.answers.map((answer, at) => {
        const tier = (card.tiers?.[at] ?? 'schooler') as ButterTier
        return { answer, tier, score: TIERS[tier]?.score ?? 0 }
      }),
    }
  })
  if (!upstreamPrompts.length && !cards.size) {
    return c.json({ error: 'The answer sheets are lost at sea.' }, 502)
  }
  return c.json({ ...(body ?? {}), date, prompts }, 200, { 'cache-control': 'no-store' })
})

/**
 * Where a finished dive sits among the day: `dist` is the score histogram and
 * `betterThan` the percentile the result screen's curve is drawn from. Their
 * endpoint also records a run; Butter asks for the shape only, so it never
 * claims a score that was played somewhere else.
 */
butterDive.post('/catch', async (c) => {
  if (crossSite(c)) return c.json({ error: 'Cross-site request refused.' }, 403)
  const body = (await c.req.json().catch(() => ({}))) as {
    date?: string
    playerId?: string
    score?: number
  }
  const date = String(body.date ?? '')
  const score = Number(body.score ?? 0)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(score) || score < 0) {
    return c.json({ error: 'Bad dive' }, 400)
  }
  const res = await upstream('/api/today/complete', {
    method: 'POST',
    body: JSON.stringify({ date, playerId: String(body.playerId ?? ''), score, record: false }),
  })
  const out = res?.ok
    ? ((await res.json().catch(() => null)) as { betterThan?: number; dist?: number[] } | null)
    : null
  if (!out || typeof out.betterThan !== 'number') {
    return c.json({ error: 'The surface is quiet right now.' }, 502)
  }
  return c.json(
    { betterThan: out.betterThan, dist: Array.isArray(out.dist) ? out.dist : null },
    200,
    { 'cache-control': 'no-store' },
  )
})
