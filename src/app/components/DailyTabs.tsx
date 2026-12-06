import { Link } from 'react-router'

import { cx } from '../lib/cx'

const TABS = [
  { key: 'tangle', to: '/daily', label: 'Tangle' },
  { key: 'fake', to: '/daily/fake', label: 'Real or fake' },
] as const

/** The two dailies sit on one shelf, so either page can hand you the other. */
export function DailyTabs({ active }: { active: 'tangle' | 'fake' }) {
  return (
    <nav aria-label="Daily games" className="flex w-fit gap-1 rounded-control border border-line bg-surface p-1">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          to={tab.to}
          aria-current={tab.key === active ? 'page' : undefined}
          className={cx(
            'flex h-7 items-center rounded-[7px] px-2.5 text-[12.5px] font-semibold transition-colors',
            tab.key === active ? 'bg-accent text-bg' : 'text-muted hover:bg-surface-2 hover:text-fg',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
