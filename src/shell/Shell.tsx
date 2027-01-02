import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useApp } from '../app-context.tsx'
import { alive } from '../data/repo.ts'
import { deviceTimezone } from '../lib/dates.ts'
import { signInUrl } from '../lib/api.ts'
import { applyUpdate, useNewVersion } from './update.ts'
import { Icon } from '../ui/Icon.tsx'
import { TabIcon } from '../ui/TabIcon.tsx'
import { notifyUser } from './alerts.ts'
import { listenForTaps, setHaptics } from './haptics.ts'
import { connectPush, handOverRest, pushOn } from './push.ts'
import { lastIn, tabOf, TABS, useKeyboardSpace, useNavigationMemory } from './navigation.ts'
import { TimerBar } from './TimerBar.tsx'
import type { ReactNode } from 'react'

export function Shell({ children }: { children: ReactNode }) {
  useNavigationMemory()
  useKeyboardSpace()
  useReminder()
  useMessages()
  useBadge()
  const { account, toast, dismissToast, notify, counts, signedIn, online, outcome } = useApp()
  const update = useNewVersion()
  const { pathname, search } = useLocation()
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
              <TabIcon name={t.icon} open={tab === t.root} />
              <span>{t.name}</span>
            </Link>
          ))}
        </nav>
      </div>
      {!online && (
        <p className="banner slim" role="status">
          Offline. Changes are saved on this device.
        </p>
      )}
      {signedOut && (
        <div className="banner" role="status">
          <span>Changes stay on this device until you sign in again.</span>
          <a className="btn" href={signInUrl(pathname + search, account.id)}>
            Sign in
          </a>
        </div>
      )}
      {attention > 0 && !pathname.startsWith('/settings') && (
        <div className="banner" role="status">
          <span>
            {attention} {attention === 1 ? 'change needs' : 'changes need'} your attention.
          </span>
          <Link className="btn" to="/settings/sync">
            Review
          </Link>
        </div>
      )}
      {update && (
        <div className="banner" role="status">
          <span>A new version is ready. Your log is kept.</span>
          <button type="button" className="btn" onClick={applyUpdate}>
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
    </div>
  )
}

/** Taps that can be felt, and messages from the server while the app is closed. */
function useMessages() {
  const { account, settings, signedIn, online, timer } = useApp()
  const navigate = useNavigate()
  useEffect(() => setHaptics(settings.haptics), [settings.haptics])
  useEffect(() => listenForTaps(), [])
  const wanted = settings.timer_notify || settings.reminders_enabled || settings.community_notify
  useEffect(() => {
    if (wanted && signedIn && online) void connectPush(account.id)
  }, [wanted, signedIn, online, account.id])
  useEffect(() => {
    const go = (e: MessageEvent) => {
      const to = (e.data as { go?: unknown } | null)?.go
      if (typeof to === 'string' && /^\/(?!\/)/.test(to)) void navigate(to)
    }
    navigator.serviceWorker?.addEventListener('message', go)
    return () => navigator.serviceWorker?.removeEventListener('message', go)
  }, [navigate])
  // The page is put to sleep behind a locked screen, so the server watches the clock until it is back.
  useEffect(() => {
    const seen = () => {
      const away = document.visibilityState === 'hidden'
      const wants = away && timer && !timer.muted && settings.timer_notify && timer.endsAt > Date.now()
      handOverRest(account.id, wants ? timer.endsAt : null, wants ? `/workout/${timer.workoutId}` : '/')
    }
    document.addEventListener('visibilitychange', seen)
    return () => document.removeEventListener('visibilitychange', seen)
  }, [timer, settings.timer_notify, account.id])
}

/** A mark on the app icon while today's training is still to be done. */
function useBadge() {
  const { db, today } = useApp()
  const open = useLiveQuery(
    async () =>
      alive(await db.scheduled_sessions.where('scheduled_on').equals(today).toArray()).filter(
        (s) => s.status === 'planned' && !s.workout_id,
      ).length,
    [db, today],
  )
  useEffect(() => {
    if (open === undefined || !('setAppBadge' in navigator)) return
    void (open ? navigator.setAppBadge(open) : navigator.clearAppBadge()).catch(() => {})
  }, [open])
}

/** Used when no message service reaches this device. It only fires while the app is open or in the background. */
function useReminder() {
  const { db, settings, today } = useApp()
  const sent = useRef('')
  useEffect(() => {
    if (!settings.reminders_enabled) return
    const check = async () => {
      // The server sends it when this device can receive messages.
      if (pushOn()) return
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
