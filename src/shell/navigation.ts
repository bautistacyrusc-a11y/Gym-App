import { useEffect, useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router'

export const TABS = [
  { root: '/', name: 'Today', icon: 'today' },
  { root: '/train', name: 'Train', icon: 'train' },
  { root: '/clips', name: 'Clips', icon: 'clips' },
  { root: '/anatomy', name: 'Muscles', icon: 'muscles' },
  { root: '/progress', name: 'Progress', icon: 'progress' },
] as const
export type TabRoot = (typeof TABS)[number]['root']

export function tabOf(pathname: string): TabRoot | null {
  if (/^\/(settings|notifications|me)(\/|$)/.test(pathname)) return null
  return TABS.slice(1).find((t) => pathname === t.root || pathname.startsWith(`${t.root}/`))?.root ?? '/'
}

const read = (key: string) => {
  try {
    return (JSON.parse(sessionStorage.getItem(key) ?? '{}') ?? {}) as Record<string, never>
  } catch {
    return {}
  }
}
const tabs: Record<string, string> = read('gymlog.tabs')
const scrolls: Record<string, number> = read('gymlog.scroll')
const store = (key: string, value: object) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private browsing can refuse storage. Navigation still works, only without memory.
  }
}

/** Where a tab was left, with its filters and selection. */
export const lastIn = (root: TabRoot) => tabs[root] ?? root
export function clearNavigationMemory() {
  for (const k of Object.keys(tabs)) delete tabs[k]
  for (const k of Object.keys(scrolls)) delete scrolls[k]
  store('gymlog.tabs', tabs)
  store('gymlog.scroll', scrolls)
}

/** Remembers the last address of each tab, and scroll positions for back navigation and tab changes. */
export function useNavigationMemory() {
  const { pathname, search, state } = useLocation()
  const type = useNavigationType()
  const page = `${pathname}${search}`
  const current = useRef('')

  useEffect(() => {
    history.scrollRestoration = 'manual'
    let raf = 0
    const onScroll = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        scrolls[current.current] = scrollY
      })
    }
    const save = () => store('gymlog.scroll', scrolls)
    addEventListener('scroll', onScroll, { passive: true })
    addEventListener('pagehide', save)
    return () => {
      removeEventListener('scroll', onScroll)
      removeEventListener('pagehide', save)
    }
  }, [])

  useLayoutEffect(() => {
    const before = current.current.split('?')[0]
    current.current = page
    const root = tabOf(pathname)
    if (root) {
      tabs[root] = page
      store('gymlog.tabs', tabs)
    }
    // Typing in a filter changes only the query. The page must not jump.
    if (before === pathname) return
    const target = type === 'POP' || (state as { keep?: boolean } | null)?.keep ? (scrolls[page] ?? 0) : 0
    let raf = 0
    const until = performance.now() + 1500
    const stop = () => cancelAnimationFrame(raf)
    const go = () => {
      scrollTo(0, target)
      // Rows load from the local database a moment later, so keep trying until the page is tall enough.
      if (Math.abs(scrollY - target) > 2 && performance.now() < until) raf = requestAnimationFrame(go)
    }
    go()
    addEventListener('pointerdown', stop, { once: true })
    addEventListener('wheel', stop, { once: true, passive: true })
    if (before) document.querySelector<HTMLElement>('main')?.focus({ preventScroll: true })
    return () => {
      stop()
      removeEventListener('pointerdown', stop)
      removeEventListener('wheel', stop)
    }
  }, [page, pathname, type, state])
}

/** Hides the bottom bars while the on-screen keyboard is open and keeps the active row in view. */
export function useKeyboardSpace() {
  useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    const tallest = new Map<number, number>()
    const check = () => {
      const width = Math.round(view.width * view.scale)
      const height = view.height * view.scale
      tallest.set(width, Math.max(tallest.get(width) ?? 0, height))
      const el = document.activeElement
      const typing = el instanceof HTMLElement && el.matches('input:not([type=checkbox], [type=radio]), textarea')
      const open = typing && tallest.get(width)! - height > 120
      document.documentElement.classList.toggle('kbd', open)
      if (open) requestAnimationFrame(() => (el.closest('tr') ?? el).scrollIntoView({ block: 'center' }))
    }
    check()
    const blur = () => setTimeout(check, 50)
    view.addEventListener('resize', check)
    document.addEventListener('focusin', check)
    document.addEventListener('focusout', blur)
    return () => {
      view.removeEventListener('resize', check)
      document.removeEventListener('focusin', check)
      document.removeEventListener('focusout', blur)
    }
  }, [])
}
