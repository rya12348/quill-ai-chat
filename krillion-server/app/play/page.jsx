'use client'

import { useEffect, useState } from 'react'
import { TIERS, TIER_IDS, bandFor, MAX_DAY_SCORE, ROUNDS_PER_DAY } from '@/lib/core'

const post = (path, body) =>
  fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

export default function Page() {
  const [day, setDay] = useState(null)
  const [player, setPlayer] = useState('')
  const [run, setRun] = useState('')
  const [index, setIndex] = useState(0)
  const [answer, setAnswer] = useState('')
  const [rounds, setRounds] = useState([])
  const [verdict, setVerdict] = useState(null)
  const [report, setReport] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    let id = localStorage.getItem('krillion:player')
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem('krillion:player', id)
    }
    setPlayer(id)
    setRun(crypto.randomUUID())
    fetch('/api/today')
      .then((r) => r.json())
      .then(setDay)
      .catch(() => setErr('Could not reach the server.'))
  }, [])

  async function submit(event) {
    event.preventDefault()
    if (!answer.trim() || busy || !day) return
    setBusy(true)
    setErr('')
    try {
      const prompt = day.prompts[index]
      const res = await post('/api/submit', {
        playerId: player,
        runId: run,
        date: day.date,
        promptId: prompt.id,
        answer,
      })
      const data = await res.json()
      if (!res.ok) {
        setErr(data.error || 'Something went wrong.')
        return
      }
      const round = {
        text: prompt.text,
        accepted: data.accepted,
        answer: data.answer,
        tier: data.tier,
        score: data.score || 0,
        quip: data.quip,
        receipt: data.receipt,
      }
      setRounds((prev) => [...prev, round])
      setVerdict(round)
      setAnswer('')
    } finally {
      setBusy(false)
    }
  }

  async function diveAgain(nextRounds) {
    setBusy(true)
    try {
      setIndex(0)
      setRounds([])
      setVerdict(null)
      setReport(null)
      setAnswer('')
      setErr('')
      setRun(crypto.randomUUID())
    } finally {
      setBusy(false)
    }
  }

  async function finish(played) {
    setBusy(true)
    setErr('')
    try {
      const score = played.reduce((n, r) => n + r.score, 0)
      const res = await post('/api/today/complete', {
        playerId: player,
        date: day.date,
        score,
        runId: run,
        receipts: played.map((r) => r.receipt),
        record: true,
      })
      const data = await res.json()
      if (!res.ok) {
        setErr(data.error || 'Could not record the dive.')
        return
      }
      setReport({ ...data, score })
    } finally {
      setBusy(false)
    }
  }

  function advance() {
    if (index + 1 < day.prompts.length) {
      setIndex(index + 1)
      setVerdict(null)
      return
    }
    finish(rounds)
  }

  if (!day) {
    return (
      <main className="page">
        <div className="masthead">
          <span className="wordmark">Krillion</span>
        </div>
        <p className="sub">{err || 'Surfacing…'}</p>
      </main>
    )
  }

  if (report) {
    const band = bandFor(report.score)
    const tier = TIERS[band.tier]
    const top = Math.max(1, ...(report.dist || [0]))
    return (
      <main className="page">
        <div className="masthead">
          <span className="wordmark">Krillion</span>
          <span className="meta">Day {day.dayNumber} · {day.date}</span>
        </div>

        <section className="card summary">
          <div className="prompt-n">Surface report</div>
          <div className="total">{report.score}</div>
          <div className="bandline">
            {tier.emoji} {tier.name}
          </div>
          <div className="betters">
            {report.sample ? `Better than ${report.betterThan}% of ${report.sample} dives today` : 'First dive recorded today'}
          </div>

          {report.dist && (
            <>
              <div className="hist">
                {report.dist.map((n, i) => (
                  <div
                    key={i}
                    className={`bar${i === Math.min(70, Math.floor(report.score / 10)) ? ' mine' : ''}`}
                    style={{ height: `${Math.max(2, (n / top) * 84)}px` }}
                  />
                ))}
              </div>
              <div className="spark-label">
                <span>0</span>
                <span>350</span>
                <span>700</span>
              </div>
            </>
          )}

          <div className="tiers">
            {TIER_IDS.map((id) => (
              <span key={id} className={`tier-chip${id === 'krillion' ? ' k' : ''}`}>
                {TIERS[id].emoji} <b>{TIERS[id].name}</b> +{TIERS[id].score}
              </span>
            ))}
          </div>

          <button className="btn" onClick={() => diveAgain()}>
            Dive again
          </button>
        </section>

        <div className="foot">
          Max {MAX_DAY_SCORE} · {ROUNDS_PER_DAY} prompts · scored server-side against the curate answer bank.
        </div>
      </main>
    )
  }

  const prompt = day.prompts[index]

  return (
    <main className="page">
      <div className="masthead">
        <span className="wordmark">Krillion</span>
        <span className="meta">Day {day.dayNumber} · {day.date}</span>
      </div>

      <h1 className="title">The daily dive</h1>
      <p className="sub">
        Seven prompts. One answer each. The rarer the answer, the deeper you go.
      </p>

      <section className="card">
        <div className="prompt-n">
          Prompt {index + 1} / {day.prompts.length}
        </div>
        <div className="prompt">{prompt.text}</div>

        <form onSubmit={submit} className="row">
          <input
            type="text"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            placeholder="Type your answer"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            disabled={!!verdict}
          />
          {!verdict && (
            <button className="btn" disabled={busy || !answer.trim()}>
              {busy ? '…' : 'Dive'}
            </button>
          )}
        </form>

        {err && <div className="err">{err}</div>}

        {verdict && (
          <div className="verdict">
            {verdict.accepted ? (
              <>
                <div className="verdict-line">
                  <span>{TIERS[verdict.tier]?.emoji}</span>
                  <span className="tier">{TIERS[verdict.tier]?.name}</span>
                  <span className="score">+{verdict.score}</span>
                </div>
                <div className="quip">
                  {verdict.answer}
                  {verdict.quip ? ` — ${verdict.quip}` : ''}
                </div>
              </>
            ) : (
              <div className="verdict-line">
                <span>⬛</span>
                <span className="tier">Not in the answer set</span>
                <span className="score">+0</span>
              </div>
            )}
            <div className="dots">
              {day.prompts.map((_, i) => {
                const r = rounds[i]
                return (
                  <span
                    key={i}
                    className={`dot${r ? (r.accepted ? ' on' : ' miss') : ''}`}
                  />
                )
              })}
            </div>
            <div style={{ marginTop: 18 }}>
              <button className="btn" onClick={advance} disabled={busy}>
                {index + 1 < day.prompts.length ? 'Next prompt' : 'Surface'}
              </button>
            </div>
          </div>
        )}
      </section>
    </main>
  )
}
