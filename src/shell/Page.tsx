import { useEffect, useRef, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icon } from '../ui/Icon.tsx'
import { Go } from './Go.tsx'

export function useBack(fallback: string) {
  const navigate = useNavigate()
  return () => {
    const index = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (index > 0) void navigate(-1)
    else void navigate(fallback, { replace: true })
  }
}

function SettingsLink() {
  return (
    <Link to="/settings" className="btn quiet settings" aria-label="Settings">
      <Icon name="settings" />
      <span>Settings</span>
    </Link>
  )
}

export function Page({
  title,
  heading,
  back,
  wide,
  desk,
  actions,
  noSettings,
  home,
  bell,
  children,
}: {
  title: string
  heading?: ReactNode
  /** Where "back" leads when there is no earlier page. */
  back?: string
  wide?: boolean
  /** How a computer uses the room next to the first column. */
  desk?: 'two' | 'two flip' | 'grid' | 'split' | 'full'
  actions?: ReactNode
  noSettings?: boolean
  /** Today and Food have their own main button. */
  home?: boolean
  bell?: ReactNode
  children: ReactNode
}) {
  const goBack = useBack(back ?? '/')
  useEffect(() => {
    document.title = `${title} · Vigro`
  }, [title])
  return (
    <>
      <header className="head">
        {back && (
          <button type="button" className="btn icon back" onClick={goBack} aria-label="Back">
            <Icon name="back" />
          </button>
        )}
        <h1>{heading ?? title}</h1>
        {actions}
        {!noSettings && !actions && !home && <Go />}
        {bell}
        {!noSettings && <SettingsLink />}
      </header>
      <main id="main" tabIndex={-1} className={wide ? 'wide' : desk ? `desk ${desk.replace(/\b(?=\w)/g, 'desk-')}` : undefined}>
        {children}
      </main>
    </>
  )
}

export const Missing = ({ what, back }: { what: string; back: string }) => (
  <Page title="Not found" back={back}>
    <div className="empty">
      <p>This {what} is not on this device. It may have been deleted, or it has not synced yet.</p>
      <Link className="btn" to={back}>
        Go back
      </Link>
    </div>
  </Page>
)

export function Tabs({
  label,
  root,
  tabs,
  current,
}: {
  label: string
  root: string
  tabs: readonly (readonly [string, string])[]
  current?: string
}) {
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = nav.current!
    const on = el.querySelector<HTMLElement>('[aria-current]')
    if (on) el.scrollLeft = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2
  }, [current])
  return (
    <nav className="tabs" aria-label={label} ref={nav}>
      {tabs.map(([k, name]) => (
        <Link key={k} to={`${root}/${k}`} aria-current={current === k ? 'page' : undefined}>
          {name}
        </Link>
      ))}
    </nav>
  )
}
