import { AnimatePresence, motion } from 'motion/react'
import { Menu as MenuIcon, Bot, CalendarDays, ChevronDown, Code2, Eye, Fish, Globe2, Joystick, LayoutGrid, Library as LibraryIcon, ListOrdered, Monitor, MoreHorizontal, Newspaper, PanelLeftClose, PanelLeftOpen, PenLine, Pencil, Plus, Search, Settings as SettingsIcon, Trash2, Undo2, Users, X } from 'lucide-react'
import { createContext, useContext, useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'

import { BRAND } from '../../shared/config'
import { deviceId, playerName } from '../../shared/daily-board'
import { isGamesHost } from '../../shared/games-host'
import type { Conversation } from '../../shared/types'
import { isLocalTunnelHost } from '../../shared/traffic'
import { useConversations, useDeleteConversation, useMe, useRenameConversation } from '../lib/api'
import { ProjectNav } from './ProjectNav'
import { cx } from '../lib/cx'
import { DAY_GROUPS, dayGroup } from '../lib/format'
import { useTurn } from '../lib/turn'
import { InkThinking } from './InkThinking'
import { Avatar, Button, ConfirmDialog, Dialog, Input, Menu, useToast } from './ui'

export function Logo({ className, size = 28 }: { className?: string; size?: number }) {
  return (
    <Link to="/" className={cx('font-display inline-flex items-center gap-2.5 text-[20px] font-semibold tracking-[-0.02em]', className)}>
      <Mark size={size} />
      {BRAND}
    </Link>
  )
}

/** The brand mark: an ink nib. */
export function Mark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <span className={cx('grid shrink-0 place-items-center rounded-[9px] bg-fg text-bg', className)} style={{ width: size, height: size }} aria-hidden>
      <svg viewBox="0 0 64 64" width={size * 0.62} height={size * 0.62} fill="currentColor">
        <path d="M44 18c-9 1-17 8-20 18l-4 10 10-4c10-3 17-11 18-20l-9 9-3-3 8-10z" />
      </svg>
    </span>
  )
}

/** Lets the chat page own the mobile top bar instead of stacking a second header. */
const MobileNavContext = createContext<() => void>(() => {})
export const useMobileNav = () => useContext(MobileNavContext)

export function Shell() {
  const [drawer, setDrawer] = useState(false)
  // Remembered between visits; the drawer is separate and always starts closed.
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar') === 'closed')
  const location = useLocation()
  // The games-only address is a shelf, not a browser: it offers no proxy or
  // agent entry points.
  const gamesOnly = isGamesHost(window.location.hostname)
  const isChatSurface =
    location.pathname === '/chat' || location.pathname === '/room' || location.pathname.startsWith('/c/')
  // Butter's two pages are the game's own pages: the shipped dive and party fill
  // the window, so Ink's sidebar and mobile header stay out of them. BACK is the
  // same: it is one lit screen in a dark room, and a sidebar would break it.
  const isGameSurface =
    location.pathname === '/butter' ||
    location.pathname.startsWith('/butter/') ||
    location.pathname === '/nordle' ||
    location.pathname === '/back' ||
    location.pathname === '/geo'
  useEffect(() => setDrawer(false), [location.pathname, location.search])
  useEffect(() => {
    localStorage.setItem('sidebar', collapsed ? 'closed' : 'open')
  }, [collapsed])
  return (
    <div className={cx('flex h-dvh overflow-hidden', isGameSurface && 'app-shell--game')}>
      {collapsed ? (
        <aside className="hidden w-12 shrink-0 flex-col items-center border-r border-line bg-bg py-2 md:flex" aria-label="Collapsed sidebar">
          <Button variant="ghost" size="icon" aria-label="Show sidebar" title="Show sidebar" onClick={() => setCollapsed(false)}>
            <PanelLeftOpen />
          </Button>
          <NavLink
            to="/buffy"
            aria-label="Buffy"
            title="Buffy"
            className={({ isActive }) =>
              cx('mt-2 grid size-9 place-items-center rounded-tile transition-colors', isActive ? 'bg-surface text-fg shadow-card' : 'text-muted hover:bg-surface hover:text-fg')
            }
          >
            <Bot className="size-4" />
          </NavLink>
          {!gamesOnly && (
            <NavLink
              to="/browser"
              aria-label="AI Agent"
              title="AI Agent"
              className={({ isActive }) =>
                cx('mt-2 grid size-9 place-items-center rounded-tile transition-colors', isActive ? 'bg-surface text-fg shadow-card' : 'text-muted hover:bg-surface hover:text-fg')
              }
            >
              <Monitor className="size-4" />
            </NavLink>
          )}
          <NavLink
            to="/buffy/code"
            aria-label="Buffy Code"
            title="Buffy Code"
            className={({ isActive }) =>
              cx('mt-2 grid size-9 place-items-center rounded-tile transition-colors', isActive ? 'bg-surface text-fg shadow-card' : 'text-muted hover:bg-surface hover:text-fg')
            }
          >
            <Code2 className="size-4" />
          </NavLink>
        </aside>
      ) : (
        <aside className="hidden w-[276px] shrink-0 flex-col border-r border-line bg-bg md:flex">
          <Sidebar onCollapse={() => setCollapsed(true)} />
        </aside>
      )}
      <AnimatePresence>
        {drawer && (
          <motion.div key="drawer" className="fixed inset-0 z-40 bg-black/40 md:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onMouseDown={() => setDrawer(false)}>
            <motion.aside
              className="absolute inset-y-0 left-0 flex w-[292px] flex-col bg-bg shadow-dialog"
              initial={{ x: -40, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: -40, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onMouseDown={(e) => e.stopPropagation()}
            >
              <Sidebar onClose={() => setDrawer(false)} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
      <MobileNavContext.Provider value={() => setDrawer(true)}>
        <div className="flex min-w-0 flex-1 flex-col">
          {!isChatSurface && (
            <header className="flex h-12 shrink-0 items-center gap-2 px-3 md:hidden">
              <Button variant="ghost" size="icon" aria-label="Open menu" onClick={() => setDrawer(true)}>
                <MenuIcon />
              </Button>
              <Logo size={24} />
              <div className="ml-auto flex items-center gap-1">
                {!gamesOnly && (
                  <Link to="/browser" aria-label="Open AI Agent" title="AI Agent" className="grid size-9 place-items-center rounded-tile text-muted transition-colors hover:bg-surface-2 hover:text-fg">
                    <Monitor className="size-5" />
                  </Link>
                )}
              </div>
            </header>
          )}
          <Outlet />
        </div>
      </MobileNavContext.Provider>
    </div>
  )
}

function Sidebar({ onClose, onCollapse }: { onClose?: () => void; onCollapse?: () => void }) {
  const { data: me } = useMe()
  // The same name the leaderboard shows: the account's name, or a guest's made
  // name. Two names for one person read as two people.
  const [device] = useState(() => deviceId())
  const player = playerName(device, me && me.capabilities.auth !== 'guest' ? me.user.name : '')
  const { data } = useConversations()
  const turn = useTurn()
  const [query, setQuery] = useState('')
  // The rail shows one surface: Games. Everything else (Library and the whole
  // School shelf) lives behind this fold, so the sidebar stays quiet until asked.
  // A versioned key makes the collapsed default reach people who last left it open.
  const [toolsOpen, setToolsOpen] = useState(() => localStorage.getItem('sidebar-tools:v3') === 'open')
  useEffect(() => {
    localStorage.setItem('sidebar-tools:v3', toolsOpen ? 'open' : 'closed')
  }, [toolsOpen])
  const [chatsOpen, setChatsOpen] = useState(false)
  const [params] = useSearchParams()
  const showTraffic = Boolean(me && (me.capabilities.auth !== 'guest' || isLocalTunnelHost(window.location.hostname)))
  // Same rule as the shell, for the open sidebar and the drawer.
  const gamesOnly = isGamesHost(window.location.hostname)
  const selectedProject = params.get('project')
  // Opening a project is a request to see its chats, so reveal the history too.
  useEffect(() => {
    if (selectedProject) setChatsOpen(true)
  }, [selectedProject])
  const allItems = data?.items ?? []
  const needle = query.trim().toLowerCase()
  const scoped = selectedProject ? allItems.filter((conversation) => conversation.projectId === selectedProject) : allItems
  const items = needle ? scoped.filter((conversation) => conversation.title.toLowerCase().includes(needle)) : scoped
  const groups = DAY_GROUPS.map((group) => ({ group, items: items.filter((c) => dayGroup(c.updatedAt) === group) })).filter((g) => g.items.length)
  return (
    <>
      <div className="flex h-14 items-center justify-between px-4">
        <Logo />
        {(onClose || onCollapse) && (
          <div className="flex items-center gap-0.5">
            {onCollapse && (
              <Button variant="ghost" size="icon-sm" aria-label="Hide sidebar" title="Hide sidebar" onClick={onCollapse}>
                <PanelLeftClose />
              </Button>
            )}
            {onClose && (
              <Button variant="ghost" size="icon-sm" aria-label="Close menu" onClick={onClose}>
                <X />
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="px-3">
        <NavLink
          to={selectedProject ? `/chat?project=${encodeURIComponent(selectedProject)}` : '/chat'}
          end
          className={({ isActive }) =>
            cx('relative flex h-10 items-center gap-2.5 rounded-control px-3 text-[15px] font-medium transition-colors', isActive && !turn ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2.5 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
          }
        >
          <Plus className="size-[17px]" />
          New chat
        </NavLink>
        <NavLink
          to="/"
          className={({ isActive }) =>
            cx('relative mt-0.5 flex h-10 items-center gap-2.5 rounded-control px-3 text-[15px] font-medium transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2.5 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
          }
        >
          <Joystick className="size-[17px]" />
          Games
        </NavLink>
        <NavLink
          to="/daily/conections"
          className={({ isActive }) =>
            cx('relative mt-0.5 flex h-10 items-center gap-2.5 rounded-control px-3 text-[15px] font-medium transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2.5 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
          }
        >
          <CalendarDays className="size-[17px]" />
          Daily
        </NavLink>
        <NavLink
          to="/times"
          className={({ isActive }) =>
            cx('relative mt-0.5 flex h-10 items-center gap-2.5 rounded-control px-3 text-[15px] font-medium transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2.5 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
          }
        >
          <Newspaper className="size-[17px]" />
          Ink Times
        </NavLink>
        {/* The one story on the shelf: it opens full screen and keeps its own
            chapter list, so it is a link, not a tab. */}
        <NavLink
          to="/back"
          className={({ isActive }) =>
            cx('relative mt-0.5 flex h-10 items-center gap-2.5 rounded-control px-3 text-[15px] font-medium transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2.5 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
          }
        >
          <Undo2 className="size-[17px]" />
          BACK
        </NavLink>
        {/* A real link, not a route: the 465 `/play/` pages are the only part of
            Ink a search engine can rank, and until this existed nothing on the
            site pointed at them — the shelf's tiles go to `/games?s=…`, so the
            whole cluster was reachable only from the sitemap. */}
        <a
          href="/play/"
          className="relative mt-0.5 flex h-10 items-center gap-2.5 rounded-control px-3 text-[15px] font-medium text-muted transition-colors hover:bg-surface hover:text-fg"
        >
          <ListOrdered className="size-[17px]" />
          Game list
        </a>

        <button
          type="button"
          onClick={() => setToolsOpen((open) => !open)}
          aria-expanded={toolsOpen}
          aria-controls="sidebar-school"
          title={toolsOpen ? 'Hide School' : 'Show School'}
          className="mt-4 flex h-8 w-full items-center gap-2 rounded-control px-3 text-left transition-colors hover:bg-surface-2/50"
        >
          <span className="text-[12px] font-semibold uppercase tracking-[0.14em] text-faint">School</span>
          <span className="h-px flex-1 bg-line" />
          <ChevronDown className={cx('size-3.5 shrink-0 text-faint transition-transform', toolsOpen && 'rotate-180')} />
        </button>

        {toolsOpen && (
          <div id="sidebar-school">
        <NavLink
          to="/library"
          className={({ isActive }) =>
            cx('relative flex h-9 items-center gap-2.5 rounded-control px-3 text-[14px] transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
          }
        >
          <LibraryIcon className="size-4" />
          Library
        </NavLink>
        <NavLink
          to="/buffy"
          className={({ isActive }) =>
            cx('relative flex h-9 items-center gap-2.5 rounded-control px-3 text-[14px] transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
          }
        >
          <Bot className="size-4" />
          Buffy
        </NavLink>
        <NavLink
          to="/buffy/code"
          className={({ isActive }) =>
            cx('relative flex h-9 items-center gap-2.5 rounded-control px-3 text-[14px] transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
          }
        >
          <Code2 className="size-4" />
          Buffy Code
        </NavLink>
        <NavLink
          to="/humanizer"
          className={({ isActive }) =>
            cx('relative flex h-9 items-center gap-2.5 rounded-control px-3 text-[14px] transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
          }
        >
          <PenLine className="size-4" />
          Humanizer
        </NavLink>
        {!gamesOnly && (
          <NavLink
            to="/browser"
            className={({ isActive }) =>
              cx('relative mt-0.5 flex h-9 items-center gap-2.5 rounded-control px-3 text-[14px] transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
            }
          >
            <Monitor className="size-4" />
              AI Agent
          </NavLink>
        )}
        {showTraffic && (
          <NavLink
            to="/analytics"
            className={({ isActive }) =>
              cx('relative mt-0.5 flex h-9 items-center gap-2.5 rounded-control px-3 text-[14px] transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
            }
          >
            <Eye className="size-4" />
            Traffic
          </NavLink>
        )}
        <NavLink
          to="/room"
          className={({ isActive }) =>
            cx('relative mt-0.5 flex h-9 items-center gap-2.5 rounded-control px-3 text-[14px] transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
          }
        >
          <Users className="size-4" />
          Chat
        </NavLink>
        <NavLink
          to="/butter"
          className={({ isActive }) =>
            cx('relative mt-0.5 flex h-9 items-center gap-2.5 rounded-control px-3 text-[14px] transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
          }
        >
          <Fish className="size-4" />
          Butter Party
        </NavLink>
        <NavLink
          to="/nordle"
          className={({ isActive }) =>
            cx('relative mt-0.5 flex h-9 items-center gap-2.5 rounded-control px-3 text-[14px] transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
          }
        >
          <LayoutGrid className="size-4" />
          Nordle
        </NavLink>
        {!gamesOnly && (
          <NavLink
            to="/math"
            className={({ isActive }) =>
              cx('relative mt-0.5 flex h-9 items-center gap-2.5 rounded-control px-3 text-[14px] transition-colors', isActive ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')
            }
          >
            <Globe2 className="size-4" />
              Browser
          </NavLink>
        )}
          </div>
        )}
      </div>
      <ProjectNav
        selectedId={selectedProject}
        totalChats={allItems.length}
        chatsOpen={chatsOpen}
        onToggleChats={() => {
          const next = selectedProject ? true : !chatsOpen
          setChatsOpen(next)
          // Showing the history needs the room, so All chats folds Tools with it.
          if (next) setToolsOpen(false)
        }}
      />
      {chatsOpen && (
        <>
          <div className="px-3 pb-1 pt-1">
            <label className="relative block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search chats"
                aria-label="Search chats"
                className="block h-9 w-full rounded-control border border-line bg-surface pl-9 pr-3 text-[14px] text-fg placeholder:text-faint transition-[border-color,box-shadow] focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/15"
              />
            </label>
          </div>
          <nav id="sidebar-chat-history" className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-3" aria-label="Chats">
            {groups.map(({ group, items }) => (
              <section key={group} className="mb-4">
                <h2 className="px-3 pb-1.5 pt-1 text-[12.5px] font-medium text-faint">{group}</h2>
                <ul className="space-y-0.5">
                  {items.map((conversation) => (
                    <ConversationRow key={conversation.id} conversation={conversation} streaming={turn?.conversationId === conversation.id} />
                  ))}
                </ul>
              </section>
            ))}
            {data && items.length === 0 && (
              <p className="px-3 pt-6 text-center text-[13px] text-faint">
                {needle ? 'No chats match that search.' : selectedProject ? 'No chats in this project yet.' : 'Your chats will appear here.'}
              </p>
            )}
          </nav>
        </>
      )}
      <div className="mt-auto border-t border-line p-2">
        <NavLink to="/settings" className={({ isActive }) => cx('flex h-10 items-center gap-2.5 rounded-control px-2 transition-colors', isActive ? 'bg-surface shadow-card' : 'hover:bg-surface')}>
          {me && <Avatar name={player} src={me.user.picture} size={28} />}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14.5px] font-medium">{me ? player : 'Account'}</span>
            <span className="block truncate text-[13px] text-faint">
              {me ? `${me.usage.used} of ${me.usage.limit} replies today` : ''}
            </span>
          </span>
          <SettingsIcon className="size-[16px] text-faint" />
        </NavLink>
      </div>
    </>
  )
}

function ConversationRow({ conversation, streaming }: { conversation: Conversation; streaming: boolean }) {
  const { id } = useParams()
  const [params] = useSearchParams()
  const projectId = params.get('project')
  const href = `/c/${conversation.id}${projectId ? `?project=${encodeURIComponent(projectId)}` : ''}`
  const navigate = useNavigate()
  const toast = useToast()
  const active = id === conversation.id
  const [renaming, setRenaming] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [title, setTitle] = useState(conversation.title)
  const rename = useRenameConversation()
  const remove = useDeleteConversation()
  return (
    <li className="group relative">
      <NavLink
        to={href}
        className={cx('relative flex h-9 items-center gap-2 rounded-control pl-3 pr-9 text-[14px] transition-colors', active ? 'bg-surface text-fg shadow-card before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-accent' : 'text-muted hover:bg-surface hover:text-fg')}
      >
        <span className="min-w-0 flex-1 truncate">{conversation.title}</span>
        {conversation.reaction && (
          <span className="shrink-0 text-[13px] leading-none" title="Chat reaction" aria-label={`Chat reaction: ${conversation.reaction}`}>
            {conversation.reaction}
          </span>
        )}
        {streaming && <InkThinking compact />}
      </NavLink>
      <span className={cx('absolute right-1 top-1/2 -translate-y-1/2 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100', active && 'opacity-100')}>
        <Menu
          trigger={
            <Button variant="ghost" size="icon-sm" aria-label={`Options for ${conversation.title}`} className="size-7">
              <MoreHorizontal />
            </Button>
          }
          items={[
            {
              label: 'Rename',
              icon: <Pencil />,
              onSelect: () => {
                setTitle(conversation.title)
                setRenaming(true)
              },
            },
            { label: 'Delete', icon: <Trash2 />, danger: true, onSelect: () => setConfirm(true) },
          ]}
        />
      </span>
      <Dialog
        open={renaming}
        onClose={() => setRenaming(false)}
        title="Rename chat"
        footer={
          <>
            <Button onClick={() => setRenaming(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={rename.isPending}
              disabled={!title.trim()}
              onClick={() => rename.mutate({ id: conversation.id, title: title.trim() }, { onSuccess: () => setRenaming(false), onError: () => toast('Could not rename this chat', 'danger') })}
            >
              Save
            </Button>
          </>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (title.trim()) rename.mutate({ id: conversation.id, title: title.trim() }, { onSuccess: () => setRenaming(false) })
          }}
        >
          <Input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />
        </form>
      </Dialog>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Delete this chat?"
        description="Its messages are removed for good."
        loading={remove.isPending}
        onConfirm={() =>
          remove.mutate(conversation.id, {
            onSuccess: () => {
              setConfirm(false)
              if (active) navigate('/', { replace: true })
            },
            onError: () => toast('Could not delete this chat', 'danger'),
          })
        }
      />
    </li>
  )
}
