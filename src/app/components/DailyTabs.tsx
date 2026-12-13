import { Link } from 'react-router'

import { cx } from '../lib/cx'

const TABS = [
  { key: 'tangle', to: '/daily', label: 'Tangle' },
  { key: 'fake', to: '/daily/fake', label: 'Real or fake' },
  { key: 'join', to: '/daily/join', label: 'Join' },
  { key: 'wheel', to: '/daily/wheel', label: 'Wheel' },
  { key: 'case', to: '/daily/case', label: 'Case File' },
  { key: 'conections', to: '/daily/conections', label: 'Conections' },
  { key: 'board', to: '/daily/board', label: 'Board' },
] as const

export type DailyKey = (typeof TABS)[number]['key']

/** The dailies sit on one shelf, so any of them can hand you the others. */
export function DailyTabs({ active }: { active: DailyKey }) {
  return (
    <nav aria-label="Daily games" className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-control border border-line bg-surface p-1">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          to={tab.to}
          aria-current={tab.key === active ? 'page' : undefined}
          className={cx(
            'flex h-7 shrink-0 items-center rounded-[7px] px-2 text-[12px] font-semibold transition-colors',
            tab.key === active ? 'bg-accent text-bg' : 'text-muted hover:bg-surface-2 hover:text-fg',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
