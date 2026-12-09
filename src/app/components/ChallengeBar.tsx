import { Check, Copy } from 'lucide-react'
import { useMemo, useState } from 'react'

import { challengeCode, challengeHere, challengeLink } from '../../shared/challenge'
import { Button } from './ui'

/**
 * The end of a daily, sent to somebody else.
 *
 * A finished puzzle used to end in a score and a copied emoji grid, which the
 * friend then had to be told how to compare. This sends the same board with
 * the score attached: the link is the puzzle, no account is needed to open it,
 * and the page already knows what was played.
 *
 * The button is available as soon as there is a score worth sending (at least
 * one) or the daily is finished, because a half-finished Wheel at 14 words is
 * still a score to beat.
 */
/**
 * The incoming line on its own, for the top of a board still being played.
 *
 * A friend's link opens a puzzle nobody has explained yet, so the score to beat
 * belongs above the first tap — by the end it is a result, not a reason.
 */
export function ChallengeNotice({ done }: { done: boolean }) {
  const incoming = useMemo(() => challengeHere(), [])
  if (!incoming || done) return null
  return (
    <p className="mt-2 text-[12px] text-muted">
      A friend got {incoming.score}/{incoming.total}. Beat it.
    </p>
  )
}

export function ChallengeBar({ score, total, done }: { score: number; total: number; done: boolean }) {
  const incoming = useMemo(() => challengeHere(), [])
  const [copied, setCopied] = useState(false)

  const mine = { score: Math.max(0, Math.min(Math.round(score), total)), total }
  const code = challengeCode(mine)
  const ready = Boolean(code) && (done || mine.score > 0)

  async function copy() {
    const link = challengeLink(mine)
    if (!link) return
    let ok = false
    try {
      await navigator.clipboard.writeText(link)
      ok = true
    } catch {
      // A school Chromebook can refuse the async clipboard outright. The old
      // selection trick still works there, and a refusal shows nothing rather
      // than claiming a copy that did not happen.
      const field = document.createElement('textarea')
      field.value = link
      field.setAttribute('readonly', '')
      field.style.position = 'fixed'
      field.style.top = '0'
      field.style.opacity = '0'
      document.body.appendChild(field)
      try {
        field.select()
        ok = document.execCommand('copy')
      } catch {
        ok = false
      }
      document.body.removeChild(field)
    }
    if (!ok) return
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  // One sentence, both directions: only once the board is finished does it say
  // who won, because a mid-game score is not a result yet.
  const verdict =
    mine.score > (incoming?.score ?? 0)
      ? 'you beat it'
      : mine.score === incoming?.score
        ? 'a draw'
        : 'they win'

  return (
    <span className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" size="sm" disabled={!ready} onClick={() => void copy()}>
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
        {copied ? 'Link copied' : 'Challenge a friend'}
      </Button>
      {incoming ? (
        <span className="text-[12px] text-muted">
          {done
            ? `You ${mine.score}/${mine.total} · them ${incoming.score}/${incoming.total} — ${verdict}.`
            : `A friend got ${incoming.score}/${incoming.total}. Beat it.`}
        </span>
      ) : null}
    </span>
  )
}
