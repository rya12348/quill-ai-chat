import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark'

const STORAGE_KEY = 'theme'
const listeners = new Set<() => void>()
let initialized = false

function savedTheme(): Theme | undefined {
  if (typeof window === 'undefined') return undefined
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    return saved === 'light' || saved === 'dark' ? saved : undefined
  } catch {
    return undefined
  }
}

function readTheme(): Theme {
  if (typeof document === 'undefined') return 'light'
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

function isRetro() {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('retro')
}

function applyTheme(theme: Theme, persist: boolean) {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('dark', theme === 'dark')
  document.documentElement.style.colorScheme = theme
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', isRetro() ? '#f0e0bd' : theme === 'dark' ? '#141310' : '#f7f6f2')
  if (persist) {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme)
    } catch {
      /* private browsing can refuse storage; the page still changes theme */
    }
  }
  listeners.forEach((listener) => listener())
}

export function initTheme() {
  if (initialized || typeof window === 'undefined') return
  initialized = true
  if (isRetro()) {
    applyTheme('light', false)
    return
  }
  // Ink opens dark. A shelf of games reads as one in the dark, and a white page
  // at 11pm is the wrong first impression. The toggle still offers light, and a
  // saved choice wins over this default.
  applyTheme(savedTheme() ?? 'dark', false)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'light')
  return {
    theme,
    toggle: () => applyTheme(readTheme() === 'dark' ? 'light' : 'dark', true),
  }
}
