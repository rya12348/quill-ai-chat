/**
 * BACK — one tab, one button, nine chapters.
 *
 * The whole game is a browser with a back arrow. The room around it is dark and
 * keeps the only honest record: the strip at the bottom lists what left the
 * browser (an order cancelled, a household closed) and it never rewinds, while
 * everything inside the window does. That contrast is the design; the button is
 * the story's subject, not its gimmick.
 *
 * Everything here is presentation. The rules live in src/shared/back/engine.ts
 * and the prose in src/shared/back/script.ts, so the whole game is tested
 * without a browser and a writer can change a line without touching a view.
 */
import { ChevronLeft, ChevronRight, Lock, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

import {
  SAVE_KEY,
  blocksOf,
  canCloseTab,
  canGoBack,
  chapterOf,
  choicesOf,
  closeTab,
  currentPage,
  choose,
  freshState,
  goBack,
  isMissing,
  mergeSave,
  open,
  readSave,
  type Ending as EndingKind,
  type Save,
  type State,
} from '../../shared/back/engine'
import { CHAPTERS, chapterAt, type Block, type Choice, type Intro } from '../../shared/back/script'
import { useAdCardHidden } from '../lib/use-ad-card-hidden'
import '../../back.css'

type Light = 'on' | 'off' | 'never'

function readStoredSave(): Save {
  try {
    return readSave(localStorage.getItem(SAVE_KEY))
  } catch {
    return readSave(null)
  }
}

export function BackGame() {
  const [save, setSave] = useState<Save>(readStoredSave)
  const [state, setState] = useState<State | null>(null)
  const [intro, setIntro] = useState<Intro | null>(null)
  const [menu, setMenu] = useState(false)
  const [copied, setCopied] = useState(false)
  const pageRef = useRef<HTMLDivElement | null>(null)
  const hintsSeen = useRef(new Set<string>())

  useAdCardHidden()

  /* ------------------------------------------------------------- the flow */

  /**
   * Start a chapter. `carry` is what makes Continue honest: a player who left
   * mid-story comes back to a house that still knows the order was cancelled
   * and the household closed, because the save carries it.
   */
  const begin = useCallback(
    (chapter: number, carry = false) => {
      setMenu(false)
      setIntro(chapterAt(chapter).intro)
      setState(freshState(chapter, carry ? { known: save.known, world: save.world } : undefined))
    },
    [save],
  )

  const pressBack = useCallback(() => {
    setState((prev) => (prev ? goBack(prev) : prev))
  }, [])

  const act = useCallback((choice: Choice) => {
    setState((prev) => {
      if (!prev) return prev
      const next = choose(prev, choice)
      if (next.chapter !== prev.chapter) setIntro(chapterAt(next.chapter).intro)
      return next
    })
  }, [])

  const follow = useCallback((to: string) => {
    setState((prev) => (prev ? open(prev, to) : prev))
  }, [])

  const shut = useCallback(() => {
    setState((prev) => (prev ? closeTab(prev) : prev))
  }, [])

  /* ------------------------------------------------------------- persistence */

  /* State folds into the save; the save is written once per change. */
  useEffect(() => {
    if (!state) return
    setSave((prev) => {
      const merged = mergeSave(prev, state)
      return JSON.stringify(merged) === JSON.stringify(prev) ? prev : merged
    })
  }, [state])

  useEffect(() => {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(save))
    } catch {
      // Private mode: the chapter still plays, it just does not survive a reload.
    }
  }, [save])

  /* The document title is the tab's title, because the tab is the game. */
  useEffect(() => {
    const original = document.title
    return () => {
      document.title = original
    }
  }, [])
  useEffect(() => {
    if (!state) {
      document.title = 'BACK'
      return
    }
    document.title = state.ending ? 'BACK' : `${currentPage(state).title} — BACK`
  }, [state])

  /* A new page starts at the top, out of the reader's way. */
  useEffect(() => {
    pageRef.current?.scrollTo({ top: 0 })
  }, [state?.page, state?.chapter])

  /* One line of help, once per page, and never again. */
  useEffect(() => {
    if (state) hintsSeen.current.add(state.page)
  }, [state])

  /* Left arrow or Backspace is Back. Escape closes the chapter list. */
  useEffect(() => {
    if (!state || state.ending) return
    const onKey = (event: KeyboardEvent) => {
      if (intro) {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          setIntro(null)
        }
        return
      }
      if (menu) {
        if (event.key === 'Escape') setMenu(false)
        return
      }
      if (event.key === 'ArrowLeft' || event.key === 'Backspace') {
        event.preventDefault()
        pressBack()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [state, intro, menu, pressBack])

  const copyResult = useCallback(() => {
    if (!state?.ending) return
    const line = `BACK — ${CHAPTERS.length} chapters, ${state.backs} presses of one button.`
    void (async () => {
      try {
        await navigator.clipboard.writeText(line)
        setCopied(true)
        window.setTimeout(() => setCopied(false), 2200)
      } catch {
        setCopied(false)
      }
    })()
  }, [state])

  /* ---------------------------------------------------------------- the views */

  if (!state) {
    return (
      <div className="bk-room">
        <div className="bk-stage">
          <div className="bk-title">
            <h1 className="bk-wordmark">BACK</h1>
            <p className="bk-tagline">One tab. One button. It does not do what you think.</p>
            <div style={{ marginTop: 34 }}>
              {save.furthest > 0 ? (
                <>
                  <button type="button" className="bk-btn" onClick={() => begin(save.furthest, true)}>
                    Continue — {chapterAt(save.furthest).name.toLowerCase()}
                  </button>
                  <button type="button" className="bk-btn" data-quiet="true" onClick={() => begin(0)}>
                    Start again
                  </button>
                </>
              ) : (
                <button type="button" className="bk-btn" onClick={() => begin(0)}>
                  Open the laptop
                </button>
              )}
            </div>
            <p className="bk-fine">
              About forty minutes · saves as you go · no sound
              {save.endings.length > 0 ? ' · you have closed this tab before' : ''}
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (state.ending) {
    const light: Light = state.world.some((trace) => trace.id === 'porch-off')
      ? 'off'
      : state.world.some((trace) => trace.id === 'porch')
        ? 'on'
        : 'never'
    return (
      <div className="bk-room">
        <div className="bk-stage">
          <div className="bk-topline">
            <b>BACK</b>
            <span className="bk-dot" />
            <span>the tab is closed</span>
          </div>
          <Ending
            ending={state.ending}
            backs={state.backs}
            light={light}
            copied={copied}
            onCopy={copyResult}
            onChapters={() => setMenu(true)}
            onAgain={() => begin(0)}
          />
        </div>
        {menu && <ChapterMenu save={save} onPick={begin} onClose={() => setMenu(false)} />}
      </div>
    )
  }

  const chapter = chapterOf(state)
  const page = currentPage(state)
  const missing = isMissing(state)
  const blocks = blocksOf(state, page)
  const choices = choicesOf(state, page)
  const closable = canCloseTab(state)
  const hint = page.hint && !hintsSeen.current.has(page.id) ? page.hint : null

  return (
    <div className="bk-room">
      <div className="bk-stage">
        <div className="bk-topline">
          <b>BACK</b>
          <span className="bk-dot" />
          <span>
            {state.chapter + 1} of {CHAPTERS.length} · {chapter.name}
          </span>
          <button type="button" className="bk-menu-btn" onClick={() => setMenu(true)}>
            Chapters
          </button>
        </div>

        <div className="bk-window">
          <div className="bk-tabs">
            <div className="bk-tab">
              <span className="bk-tab-glow" aria-hidden />
              <span className="bk-tab-title">{page.title}</span>
              <button
                type="button"
                className="bk-tab-close"
                data-live={closable ? 'true' : 'false'}
                aria-label={closable ? 'Close this tab' : 'This tab cannot be closed'}
                title={closable ? 'Close this tab' : 'It does not close'}
                disabled={!closable}
                onClick={() => {
                  if (closable) shut()
                }}
              >
                <X aria-hidden />
              </button>
            </div>
          </div>

          <div className="bk-toolbar">
            <button
              type="button"
              className="bk-nav"
              data-live={canGoBack(state) ? 'true' : 'false'}
              aria-label="Back"
              title="Back"
              disabled={!canGoBack(state)}
              onClick={pressBack}
            >
              <ChevronLeft aria-hidden />
            </button>
            <span className="bk-nav" aria-hidden>
              <ChevronRight />
            </span>
            <div className="bk-address" title="You cannot type here">
              <Lock aria-hidden />
              <span>{page.url}</span>
            </div>
          </div>

          <div
            className="bk-page"
            data-missing={missing ? 'true' : 'false'}
            data-final={chapter.closing ? 'true' : 'false'}
            ref={pageRef}
            aria-live="polite"
            aria-label={page.title}
          >
            {missing ? (
              <div className="bk-404">
                <h2>No page here</h2>
                <p>This page was taken down, or it never existed.</p>
                <p>This browser kept a copy of something.</p>
                <p style={{ opacity: 0.55 }}>404</p>
              </div>
            ) : (
              <div className="bk-paper">
                {blocks.map((block, index) => (
                  <BlockView key={index} block={block} onFollow={follow} />
                ))}
                {choices.length > 0 && (
                  <div className="bk-choices">
                    {choices.map((choice, index) => (
                      <button
                        key={index}
                        type="button"
                        className="bk-choice"
                        data-danger={choice.danger ? 'true' : 'false'}
                        onClick={() => act(choice)}
                      >
                        {choice.label}
                        {choice.note && <small>{choice.note}</small>}
                      </button>
                    ))}
                  </div>
                )}
                {hint && <p className="bk-hint">{hint}</p>}
              </div>
            )}
          </div>
        </div>

        <div className="bk-foot">
          <ol className="bk-traces" aria-label="What the house has recorded">
            {state.world.map((trace) => (
              <li key={trace.id}>{trace.text}</li>
            ))}
          </ol>
          <p className="bk-foot-note">← or backspace</p>
        </div>
      </div>

      {intro && (
        <div className="bk-veil">
          <div className="bk-card">
            <p className="bk-card-title">{intro.title}</p>
            <div className="bk-card-lines">
              {intro.lines.map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
            <button type="button" className="bk-btn" onClick={() => setIntro(null)}>
              Continue
            </button>
          </div>
        </div>
      )}

      {menu && <ChapterMenu save={save} onPick={begin} onClose={() => setMenu(false)} />}
    </div>
  )
}

/* ------------------------------------------------------------------ a page */

function BlockView({ block, onFollow }: { block: Block; onFollow: (to: string) => void }) {
  switch (block.k) {
    case 'p':
      return <p className="bk-p">{block.text}</p>
    case 'h':
      return <h2 className="bk-h">{block.text}</h2>
    case 'small':
      return <p className="bk-kicker">{block.text}</p>
    case 'note':
      return <p className="bk-note">{block.text}</p>
    case 'quote':
      return (
        <blockquote className="bk-quote">
          {block.text}
          {block.by && <cite>{block.by}</cite>}
        </blockquote>
      )
    case 'record':
      return <div className="bk-record">{block.lines.join('\n')}</div>
    case 'msg':
      return (
        <p className="bk-msg" data-mine={block.mine ? 'true' : 'false'}>
          {block.text}
        </p>
      )
    case 'photo':
      return (
        <figure className="bk-photo">
          <div className="bk-photo-frame" role="img" aria-label={block.caption} />
          <figcaption>{block.caption}</figcaption>
        </figure>
      )
    case 'gap':
      return <div className="bk-gap" />
    case 'link':
      return (
        <button type="button" className="bk-link" onClick={() => onFollow(block.to)}>
          <span className="bk-link-label">{block.label}</span>
          {block.note && <small>{block.note}</small>}
        </button>
      )
  }
}

/* -------------------------------------------------------------- the endings */

const CLOSING: Record<Light, { kept: string[]; unread: string[] }> = {
  on: {
    kept: [
      'You closed the tab with the draft still in it.',
      'The van comes at seven. The porch light is on, and it will stay on, because nobody is going to turn it off.',
      'You leave it on.',
    ],
    unread: [
      'You went back to before you read it.',
      'The page is empty. You are not. You will carry the whole of it now, and the page will carry nothing.',
      'The van comes at seven. The porch light is on. You leave it on.',
    ],
  },
  off: {
    kept: [
      'You closed the tab with the draft still in it.',
      'The van comes at seven. You turned the porch light off on the way past, and the step is the same colour as the yard.',
      'You leave it off.',
    ],
    unread: [
      'You went back to before you read it.',
      'The page is empty. You are not. You will carry the whole of it now, and the page will carry nothing.',
      'The van comes at seven. The porch light is off. You leave it off.',
    ],
  },
  never: {
    kept: [
      'You closed the tab with the draft still in it.',
      'The van comes at seven. The porch light is off. You never reached for it.',
      'You leave the house as it was.',
    ],
    unread: [
      'You went back to before you read it.',
      'The page is empty. You are not. You will carry the whole of it now, and the page will carry nothing.',
      'The van comes at seven. You leave the house as it was.',
    ],
  },
}

function Ending({
  ending,
  backs,
  light,
  copied,
  onCopy,
  onChapters,
  onAgain,
}: {
  ending: EndingKind
  backs: number
  light: Light
  copied: boolean
  onCopy: () => void
  onChapters: () => void
  onAgain: () => void
}) {
  const lines = CLOSING[light][ending === 'kept' ? 'kept' : 'unread']
  return (
    <div className="bk-end">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <p className="bk-count">
        {backs} {backs === 1 ? 'press' : 'presses'} of Back · she went back on the draft eleven times · the hall light had
        been on since six
      </p>
      <div>
        <button type="button" className="bk-btn" onClick={onCopy}>
          {copied ? 'Copied' : 'Copy the result'}
        </button>
        <button type="button" className="bk-btn" data-quiet="true" onClick={onChapters}>
          Chapters
        </button>
        <button type="button" className="bk-btn" data-quiet="true" onClick={onAgain}>
          Play again
        </button>
      </div>
    </div>
  )
}

/* --------------------------------------------------------------- the chapters */

function ChapterMenu({
  save,
  onPick,
  onClose,
}: {
  save: Save
  onPick: (chapter: number) => void
  onClose: () => void
}) {
  return (
    <div className="bk-veil" onClick={onClose}>
      <div className="bk-card" onClick={(event) => event.stopPropagation()}>
        <p className="bk-card-title">Chapters</p>
        <ul className="bk-list">
          {CHAPTERS.map((chapter, index) => {
            const unlocked = index <= save.furthest
            return (
              <li key={chapter.id} data-locked={!unlocked}>
                <b>{String(index + 1).padStart(2, '0')}</b>
                {unlocked ? (
                  <button type="button" onClick={() => onPick(index)}>
                    {chapter.name}
                  </button>
                ) : (
                  <span>Not yet</span>
                )}
              </li>
            )
          })}
        </ul>
        <button type="button" className="bk-btn" onClick={onClose}>
          Back to it
        </button>
      </div>
    </div>
  )
}
