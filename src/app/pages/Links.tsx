import { Check, Copy, ExternalLink } from 'lucide-react'
import { useState } from 'react'

/**
 * Every address Ink answers on.
 *
 * A classroom filter blocks one hostname at a time, so the same site is reachable
 * on several free roots and two Pages deployments. Somebody whose link stopped
 * loading needs somewhere to find the next one without asking around, and a
 * single shareable address ("ink/links") is what gets handed out instead of six
 * of them. They are all the same deployment: same account, same library, same
 * games.
 */

const LINKS = [
  { url: 'https://www.inkbrowser.dpdns.org', note: 'the main one' },
  { url: 'https://ink.is-cool.dev', note: 'free root' },
  { url: 'https://ink.runs-on.dev', note: 'free root' },
  { url: 'https://ink.runs-at.dev', note: 'free root' },
  { url: 'https://inkapp.weblet.tech', note: 'free root' },
  { url: 'https://inkgames.us.ci', note: 'free root' },
  { url: 'https://inkgames.cc.cd', note: 'free root' },
  { url: 'https://inkgames.ccwu.cc', note: 'free root' },
  { url: 'https://ink-jo3.pages.dev', note: 'backup' },
  { url: 'https://ink-harbor-2f9.pages.dev', note: 'backup' },
  { url: 'https://ink-mirror.cadoffryan.workers.dev', note: 'mirror' },
]

function CopyButton({ url }: { url: string }) {
  const [copied, setCopied] = useState(false)

  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(url).then(
          () => {
            setCopied(true)
            window.setTimeout(() => setCopied(false), 1500)
          },
          () => undefined,
        )
      }}
      className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line px-2.5 text-[12px] font-medium text-muted transition-colors hover:bg-surface-2 hover:text-fg"
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      {copied ? 'Copied' : 'Copy'}
    </button>
  )
}

export function Links() {
  return (
    <main className="mx-auto w-full max-w-[720px] px-4 pb-16 pt-8">
      <h1 className="font-display text-[24px] font-semibold tracking-[-0.02em] text-fg">Every Ink link</h1>
      <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
        Some school networks block one address and not another. If Ink will not load, open the next one — they are all
        the same site, with the same games and the same account.
      </p>

      <ul className="mt-6 space-y-2">
        {LINKS.map((link) => (
          <li
            key={link.url}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-line bg-surface px-3.5 py-3"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-medium text-fg">{link.url.replace('https://', '')}</p>
              <p className="text-[11.5px] text-faint">{link.note}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <CopyButton url={link.url} />
              <a
                href={link.url}
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-control bg-fg px-3 text-[12px] font-medium text-bg transition-opacity hover:opacity-90"
              >
                Open
                <ExternalLink className="size-3.5" />
              </a>
            </div>
          </li>
        ))}
      </ul>

      <p className="mt-6 text-[12px] leading-relaxed text-faint">
        Nothing to install, and no account to make: Ink opens on a guest identity.
      </p>
    </main>
  )
}
