import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useApp } from '../app-context.tsx'
import { useNotes, type Note } from '../data/news.ts'
import { ago } from '../lib/dates.ts'
import { canNotify } from '../shell/alerts.ts'
import { Page } from '../shell/Page.tsx'
import { Icon } from '../ui/Icon.tsx'

export function NotificationsPage() {
  const { db, settings } = useApp()
  const { ready, now, clips, fresh } = useNotes()
  // What was new when this page opened keeps its mark until the page is left.
  const [marked, setMarked] = useState<string[]>([])
  const key = fresh.join()
  const last = useRef('')
  useEffect(() => {
    if (!key || last.current === key) return
    last.current = key
    const ids = key.split(',')
    setMarked((m) => [...new Set([...m, ...ids])])
    void db.transaction('rw', db.meta, async () => {
      const old = ((await db.meta.get('seen'))?.value as string[] | undefined) ?? []
      await db.meta.put({ key: 'seen', value: [...new Set([...old, ...ids])].slice(-300) })
    })
  }, [db, key])
  const list = (notes: Note[]) => (
    <ul className="rows notes-list">
      {notes.map((n) => (
        <li key={n.id}>
          <Link className="row" to={n.to}>
            <Icon name={n.icon} />
            <span className="grow">
              <strong>{n.title}</strong>
              <span className="muted small block">{n.text}</span>
            </span>
            {n.at && <span className="muted small">{ago(n.at)}</span>}
            {marked.includes(n.id) && <span className="new">New</span>}
          </Link>
        </li>
      ))}
    </ul>
  )
  const off =
    !canNotify() ||
    Notification.permission !== 'granted' ||
    (!settings.reminders_enabled && !settings.community_notify && !settings.timer_notify)
  return (
    <Page title="Notifications" back="/" home>
      {ready && !now.length && !clips.length && (
        <div className="empty">
          <p>Nothing new. Planned workouts and news from Clips show up here.</p>
        </div>
      )}
      {now.length > 0 && (
        <section className="section">
          <h2>Now</h2>
          {list(now)}
        </section>
      )}
      {clips.length > 0 && (
        <section className="section">
          <h2>Clips</h2>
          {list(clips)}
        </section>
      )}
      <section className="section">
        {off && <p className="muted">Messages to your phone are off.</p>}
        <div className="btns">
          <Link className="btn" to="/settings/notifications">
            <Icon name="bell" size={18} /> Choose what reaches your phone
          </Link>
        </div>
      </section>
    </Page>
  )
}

/** The bell on Today. Its number is what has not been looked at yet. */
export function Bell() {
  const { fresh } = useNotes()
  const n = fresh.length
  return (
    <Link to="/notifications" className="btn icon bell" aria-label={n ? `Notifications, ${n} new` : 'Notifications'}>
      <Icon name="bell" />
      {n > 0 && <span aria-hidden="true">{n > 9 ? '9+' : n}</span>}
    </Link>
  )
}
