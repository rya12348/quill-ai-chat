/**
 * BACK — one tab, one button, eight chapters.
 *
 * The whole game is a browser with a back arrow. The room around it is dark and
 * keeps the only honest record: the strip at the bottom lists what left the
 * browser (an order cancelled, a household closed) and it never rewinds, while
 * everything inside the window does. That contrast is the design; the button is
 * the story's subject, not its gimmick.
 *
 * Everything here is presentation. The rules live in src/shared/back/engine.ts
 * and the prose in src/shared/back/script.ts, so the whole game can be tested
 * without a browser, and a writer can change a line without touching a view.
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
  freshState,
  goBack,
  isMissing,
  mergeSave,
  open,
  choose,
  readSave,
  type Ending,
  type Save,
  type State,
} from '../../shared/back/engine'
import { CHAPTERS, chapterAt, type Block, type Choice, type Intro } from '../../shared/back/script'
import '../../back.css'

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
  const saveRef = useRef(save)
  const pageRef = useRef<HTMLDivElement | null>(null)

  /* ------------------------------------------------------------- the flow */

  const begin = useCallback((chapter: number) => {
    setMenu(false)
    setIntro(chapterAt(chapter).intro)
    setState(freshState(chapter))
  }, [])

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

  const close = useCallback(() => {
    setState((prev) => (prev ? closeTab(prev) : prev))
  }, [])

  /* ------------------------------------------------------------- persistence */

  useEffect(() => {
    if (!state) return
    const merged = mergeSave(saveRef.current, state)
    if (JSON.stringify(merged) === JSON.stringify(saveRef.current)) return
    saveRef.current = merged
    setSave(merged)
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(merged))
    } catch {
      // Private mode: the chapter still plays, it just does not survive a reload.
    }
  }, [state])

  /*
   * Ink earns from an in-page card: a fixed iframe on top of everything, with a
   * z-index in the billions. A story read in the dark cannot have a discount
   * banner over its first page, so while the game is open that one node is
   * hidden and put back on the way out. Nothing is removed, rewritten or
   * swapped; only a fixed iframe above z 1,000,000 is touched, which is only
   * ever the injected card.
   */
  useEffect(() => {
    const hidden = new Map<HTMLIFrameElement, string>()
    const hide = (frame: HTMLIFrameElement) => {
      frame.style.setProperty('display', 'none', 'important')
    }
    const sweep = () => {
      for (const frame of document.querySelectorAll('iframe')) {
        if (!hidden.has(frame)) {
          const style = window.getComputedStyle(frame)
          if (style.position !== 'fixed' || Number(style.zIndex) < 1_000_000) continue
          hidden.set(frame, frame.style.display)
        }
        // The card rewrites its own inline style every so often, which puts it
        // back; the second pass catches that.
        if (frame.style.display !== 'none') hide(frame)
      }
    }
    sweep()
    // The card is injected beside <body>, not inside it, so the whole document
    // is watched, and a light interval catches a re-styled card.
    const observer = new MutationObserver(sweep)
    observer.observe(document.documentElement, { childList: true })
    const timer = window.setInterval(sweep, 1200)
    return () => {
      observer.disconnect()
      window.clearInterval(timer)
      for (const [frame, display] of hidden) frame.style.setProperty('display', display || 'block', 'important')
    }
  }, [])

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

  /* Left arrow or Backspace is Back. That is the whole control scheme. */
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
      if (menu) return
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
    const line = `BACK — ${CHAPTERS.length} chapters, ${state.backs} backs, one tab.`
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
                  <button type="button" className="bk-btn" onClick={() => begin(save.furthest)}>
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
              About an hour · saves as you go · no sound
              {save.endings.length > 0 ? ' · you have closed this tab before' : ''}
            </p>
          </div>
        </div>
      </div>
    )
  }

  if (state.ending) {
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

  const page = currentPage(state)
  const missing = isMissing(state)
  const blocks = blocksOf(state, page)
  const choices = choicesOf(state, page)
  const closable = canCloseTab(state)

  return (
    <div className="bk-room">
      <div className="bk-stage">
        <div className="bk-topline">
          <b>BACK</b>
          <span className="bk-dot" />
          <span>
            {state.chapter + 1} of {CHAPTERS.length} · {chapterOf(state).name}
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
                  if (closable) close()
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
                {page.hint && state.backs === 0 && <p className="bk-hint">{page.hint}</p>}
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

function Ending({
  ending,
  backs,
  copied,
  onCopy,
  onChapters,
  onAgain,
}: {
  ending: Ending
  backs: number
  copied: boolean
  onCopy: () => void
  onChapters: () => void
  onAgain: () => void
}) {
  const kept = ending === 'kept'
  return (
    <div className="bk-end">
      {kept ? (
        <>
          <p>You closed the tab with the draft still in it.</p>
          <p>The van comes at seven. The porch light is on, and it will stay on, because nobody is going to turn it off.</p>
          <p>You leave it on.</p>
        </>
      ) : (
        <>
          <p>You went back to before you read it.</p>
          <p>The page is empty. You are not. You will carry the whole of it now, and the page will carry nothing.</p>
          <p>The van comes at seven. The porch light is on. You leave it on.</p>
        </>
      )}
      <p className="bk-count">
        {backs} {backs === 1 ? 'press' : 'presses'} of Back · she went back on the draft eleven times · neither of you got anywhere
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
