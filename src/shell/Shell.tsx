import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { registerSW } from 'virtual:pwa-register'
import { useApp } from '../app-context.tsx'
import { useLiveQuery } from 'dexie-react-hooks'
import { activeWorkout, startEmpty, startRoutine } from '../data/actions.ts'
import { alive } from '../data/repo.ts'
import { deviceTimezone } from '../lib/dates.ts'
import { SignInDialog } from '../screens/Auth.tsx'
import { Icon } from '../ui/Icon.tsx'
import { notifyUser } from './alerts.ts'
import { lastIn, tabOf, TABS, useKeyboardSpace, useNavigationMemory } from './navigation.ts'
import { useStart } from './hooks.ts'
import { TimerBar } from './TimerBar.tsx'
import type { ReactNode } from 'react'

export function Shell({ children }: { children: ReactNode }) {
  useNavigationMemory()
  useKeyboardSpace()
  useReminder()
  const { toast, dismissToast, notify, counts, signedIn, online, outcome } = useApp()
  const [signIn, setSignIn] = useState(false)
  const update = useAppUpdate()
  const { pathname } = useLocation()
  const tab = tabOf(pathname)
  const attention = counts.conflict + counts.error
  const signedOut = online && (!signedIn || outcome === 'signed-out')
  return (
    <div className="shell">
      <a className="btn skip" href="#main">
        Skip to content
      </a>
      <div className="foot">
        <nav className="nav" aria-label="Main">
          {TABS.map((t) => (
            <Link
              key={t.root}
              to={tab === t.root ? t.root : lastIn(t.root)}
              state={{ keep: true }}
              aria-current={tab === t.root ? 'page' : undefined}
            >
              <Icon name={t.icon} />
              <span>{t.name}</span>
            </Link>
          ))}
        </nav>
        <Go />
      </div>
      {!online && (
        <p className="banner slim" role="status">
          Offline. Changes are saved on this device.
        </p>
      )}
      {signedOut && (
        <div className="banner" role="status">
          <span>Changes stay on this device until you sign in again.</span>
          <button type="button" className="btn" onClick={() => setSignIn(true)}>
            Sign in
          </button>
        </div>
      )}
      {attention > 0 && pathname !== '/settings' && (
        <div className="banner" role="status">
          <span>
            {attention} {attention === 1 ? 'change needs' : 'changes need'} your attention.
          </span>
          <Link className="btn" to="/settings#sync">
            Review
          </Link>
        </div>
      )}
      {update && (
        <div className="banner" role="status">
          <span>A new version is ready. Your log is kept.</span>
          <button type="button" className="btn" onClick={update}>
            Update
          </button>
        </div>
      )}
      {children}
      <div className="dock">
        {toast && (
          <div className="toast" role="status" key={toast.id}>
            <p>{toast.text}</p>
            {toast.undo && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  dismissToast()
                  void toast.undo!().catch(() => notify('That could not be undone.'))
                }}
              >
                Undo
              </button>
            )}
            <button type="button" className="btn icon" aria-label="Dismiss" onClick={dismissToast}>
              <Icon name="cross" />
            </button>
          </div>
        )}
        <TimerBar />
      </div>
      {signIn && <SignInDialog onClose={() => setSignIn(false)} />}
    </div>
  )
}

/** One tap from anywhere to the session: the one in progress, today's plan, or an empty one. */
function Go() {
  const { db, settings, today } = useApp()
  const start = useStart()
  const { pathname } = useLocation()
  const data = useLiveQuery(async () => {
    const active = await activeWorkout(db)
    const planned = alive(await db.scheduled_sessions.where('scheduled_on').equals(today).toArray()).find(
      (s) => s.status === 'planned' && !s.workout_id && s.routine_id,
    )
    return { active, planned }
  }, [db, today])
  if (!data || pathname === `/workout/${data.active?.id}`) return null
  const { active, planned } = data
  if (active)
    return (
      <Link className="go" to={`/workout/${active.id}`} aria-label="Open the session in progress">
        <Icon name="play" size={26} />
      </Link>
    )
  return (
    <button
      type="button"
      className="go"
      aria-label={planned ? "Quick start today's plan" : 'Quick start without a plan'}
      onClick={() => start(planned ? startRoutine(db, settings, planned.routine_id!, planned.id) : startEmpty(db, settings))}
    >
      <Icon name={planned ? 'play' : 'plus'} size={26} />
    </button>
  )
}

/** Never reloads by itself: a session in progress decides when to update. */
function useAppUpdate() {
  const [apply, setApply] = useState<(() => void) | null>(null)
  useEffect(() => {
    if (!import.meta.env.PROD) return
    const update = registerSW({ onNeedRefresh: () => setApply(() => () => void update(true)) })
  }, [])
  return apply
}

/** A web app cannot wake itself up, so this only fires while the app is open or in the background. */
function useReminder() {
  const { db, settings, today } = useApp()
  const sent = useRef('')
  useEffect(() => {
    if (!settings.reminders_enabled) return
    const check = async () => {
      const time = new Intl.DateTimeFormat('en-GB', {
        timeZone: settings.timezone || deviceTimezone(),
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date())
      if (time < settings.reminder_time.slice(0, 5) || sent.current === today) return
      if ((await db.meta.get('reminded'))?.value === today) return
      const planned = alive(await db.scheduled_sessions.where('scheduled_on').equals(today).toArray()).find(
        (s) => s.status === 'planned' && !s.workout_id,
      )
      if (!planned?.routine_id) return
      sent.current = today
      await db.meta.put({ key: 'reminded', value: today })
      const routine = await db.routines.get(planned.routine_id)
      await notifyUser('Training today', routine?.name ?? 'You have a session planned.', 'gymlog-reminder')
    }
    void check()
    const id = setInterval(() => void check(), 30_000)
    return () => clearInterval(id)
  }, [db, settings.reminders_enabled, settings.reminder_time, settings.timezone, today])
}
