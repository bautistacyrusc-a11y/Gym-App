import { MONTHLY_PHP, type SandboxAction } from '../shared/membership.ts'
import { useLiveQuery } from 'dexie-react-hooks'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { LocalDb, type RestTimer } from './data/db.ts'
import { save, setWriteListener } from './data/repo.ts'
import { countUnsynced, SyncEngine, type SyncCounts, type SyncOutcome } from './data/sync.ts'
import type { Muscle, MuscleGroup, Profile, Settings } from './data/types.ts'
import { deviceTimezone, localDate } from './lib/dates.ts'
import { readPlus, type Plus, type PlusAnswer } from './lib/plus.ts'
import { call, signInProblem } from './lib/api.ts'

const ACCOUNT_KEY = 'gymlog.account'
export interface Account {
  id: string
  email: string
}
function rememberedAccount(): Account | null {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? 'null') as Account | null
  } catch {
    return null
  }
}

export interface AuthState {
  /** undefined while the first check runs. */
  account: Account | null | undefined
  /** False when the account is known but its sign-in has expired: the log still works on this device. */
  signedIn: boolean
  setSignedIn: (yes: boolean) => void
  forget: () => void
}

/** Remembers the last account, so the log opens offline and before the server has answered. */
export function useAuth(): AuthState {
  const [account, setAccount] = useState<Account | null | undefined>(() => rememberedAccount() ?? undefined)
  const [signedIn, setSignedIn] = useState(() => rememberedAccount() !== null)
  useEffect(() => {
    void call<Account>('GET', '/me').then((r) => {
      if (r.ok) {
        const a = { id: r.data.id, email: r.data.email }
        localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a))
        setAccount((old) => (old && old.id === a.id && old.email === a.email ? old : a))
        setSignedIn(true)
      } else {
        if (r.status === 401) setSignedIn(false)
        setAccount((old) => old ?? null)
      }
    })
  }, [])
  const forget = useCallback(() => {
    localStorage.removeItem(ACCOUNT_KEY)
    setAccount(null)
  }, [])
  return { account, signedIn, setSignedIn, forget }
}

interface Toast {
  text: string
  undo?: () => Promise<unknown>
  id: number
}
interface AppValue {
  account: Account
  db: LocalDb
  settings: Settings
  profile: Profile
  muscles: Muscle[]
  muscleMap: Map<string, Muscle>
  groups: MuscleGroup[]
  signedIn: boolean
  online: boolean
  syncing: boolean
  counts: SyncCounts
  outcome: SyncOutcome | null
  engine: SyncEngine
  syncNow: () => Promise<SyncOutcome>
  now: number
  today: string
  updateSettings: (patch: Partial<Settings>) => Promise<void>
  updateProfile: (patch: Partial<Profile>) => Promise<void>
  toast: Toast | null
  notify: (text: string, undo?: () => Promise<unknown>) => void
  dismissToast: () => void
  timer: RestTimer | null
  setTimer: (t: RestTimer | null) => Promise<void>
  forget: () => void
  plus: Plus
  refreshPlus: () => Promise<boolean>
  simulate: (action: SandboxAction, revision: number, consent: boolean) => Promise<string | null>
  /** Gives what went wrong, or nothing. */
  startTrial: () => Promise<string | null>
}
const Ctx = createContext<AppValue | null>(null)
export function useApp(): AppValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp outside AppProvider')
  return v
}

export function AppProvider({
  auth,
  account,
  children,
}: {
  auth: AuthState
  account: Account
  children: (state: 'ready' | SyncOutcome | 'loading', retry: () => void) => ReactNode
}) {
  const db = useMemo(() => new LocalDb(account.id), [account.id])
  const engine = useMemo(() => new SyncEngine(db), [db])
  const [online, setOnline] = useState(() => navigator.onLine)
  const [syncing, setSyncing] = useState(false)
  const [outcome, setOutcome] = useState<SyncOutcome | null>(null)
  const [toast, setToast] = useState<Toast | null>(() => (signInProblem ? { text: signInProblem, id: 0 } : null))
  const [now, setNow] = useState(() => Date.now())

  // Set in the same moment as a write, because counting the queue takes a little longer.
  const [written, setWritten] = useState(false)

  const { setSignedIn } = auth
  const syncNow = useCallback(async () => {
    setSyncing(true)
    const r = await engine.run()
    if (r === 'ok' || r === 'signed-out') setSignedIn(r === 'ok')
    setWritten(false)
    setOutcome(r)
    setSyncing(false)
    return r
  }, [engine, setSignedIn])

  useEffect(() => {
    let wait: ReturnType<typeof setTimeout> | undefined
    const soon = (ms: number) => {
      clearTimeout(wait)
      wait = setTimeout(() => void syncNow(), ms)
    }
    setWriteListener(() => {
      setWritten(true)
      soon(1200)
    })
    soon(0)
    const up = () => {
      setOnline(true)
      soon(200)
    }
    const down = () => setOnline(false)
    const seen = () => {
      setNow(Date.now())
      if (document.visibilityState === 'visible') soon(200)
    }
    addEventListener('online', up)
    addEventListener('offline', down)
    document.addEventListener('visibilitychange', seen)
    const beat = setInterval(() => {
      setNow(Date.now())
      if (document.visibilityState === 'visible') soon(0)
    }, 60_000)
    return () => {
      clearTimeout(wait)
      clearInterval(beat)
      setWriteListener(() => {})
      removeEventListener('online', up)
      removeEventListener('offline', down)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [syncNow])

  const settings = useLiveQuery(() => db.user_settings.get(account.id), [db, account.id])
  const profile = useLiveQuery(() => db.profiles.get(account.id), [db, account.id])
  const muscles = useLiveQuery(() => db.muscles.toArray(), [db])
  const groups = useLiveQuery(() => db.muscle_groups.toArray(), [db])
  const counts = useLiveQuery(() => countUnsynced(db), [db])
  const timer = useLiveQuery(async () => ((await db.meta.get('timer'))?.value as RestTimer | undefined) ?? null, [db])

  const paid = useLiveQuery(async () => ((await db.meta.get('plus'))?.value as PlusAnswer | undefined) ?? null, [db])
  const hour = Math.floor(now / 3_600_000)
  // An old hourly refresh must not replace a newer purchase or trial.
  const requestId = useRef(0)
  const refreshPlus = useCallback(async () => {
    const id = ++requestId.current
    const r = await call<PlusAnswer>('GET', '/plus', { account: account.id })
    if (!r.ok || id !== requestId.current) return false
    await db.meta.put({ key: 'plus', value: r.data })
    return true
  }, [db, account.id])
  useEffect(() => {
    if (!online) return
    const check = () => {
      void refreshPlus()
    }
    check()
    window.addEventListener('focus', check)
    return () => window.removeEventListener('focus', check)
  }, [refreshPlus, online, hour])
  const end = paid?.sandbox?.paidUntil ?? paid?.until
  useEffect(() => {
    if (!end) return
    const delay = Date.parse(end) - Date.now()
    if (delay <= 0 || delay > 3600000) return
    const timer = setTimeout(() => setNow(Date.now()), delay + 1)
    return () => clearTimeout(timer)
  }, [end, now])
  const simulate = async (action: SandboxAction, revision: number, consent: boolean) => {
    const r = await call<PlusAnswer>('POST', '/plus/sandbox', {
      account: account.id,
      body: { action, revision, consent, monthlyPhp: MONTHLY_PHP },
    })
    if (!r.ok) {
      if (r.status === 409) await refreshPlus()
      return r.status === 409 ? 'The membership changed. Check your current plan.' : 'Update failed. Please refresh your membership.'
    }
    requestId.current++
    await db.meta.put({ key: 'plus', value: r.data })
    setNow(Date.now())
    return null
  }
  const startTrial = async () => {
    const r = await call<PlusAnswer>('POST', '/plus/trial', { account: account.id, body: {} })
    if (r.ok) {
      requestId.current++
      await db.meta.put({ key: 'plus', value: r.data })
      setNow(Date.now())
    } else if (r.code === 'trial-used') await refreshPlus()
    if (r.ok) return null
    return r.code === 'trial-used'
      ? 'You have already used your free trial.'
      : r.status === 0
        ? 'Starting the trial needs a connection.'
        : 'The trial could not be started. Try again.'
  }

  // Nothing is shown until one full download has finished, so a new device never looks like an empty log.
  const loaded = useLiveQuery(async () => (await db.meta.get('lastSync')) !== undefined, [db])

  // The first sign-in stores the device timezone. After that only the person changes it.
  const tzDone = useRef(false)
  useEffect(() => {
    if (!settings || tzDone.current) return
    tzDone.current = true
    if (settings.timezone === 'UTC' && settings.version === 1 && deviceTimezone() !== 'UTC')
      void save(db, 'user_settings', account.id, { timezone: deviceTimezone() })
  }, [settings, db, account.id])

  const theme = settings?.theme ?? 'system'
  const scale = settings?.text_scale ?? 1
  const calm = settings?.reduce_motion ?? false
  useEffect(() => {
    const root = document.documentElement
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches)
      root.dataset.theme = dark ? 'dark' : 'light'
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#050809' : '#f5f8f7')
    }
    apply()
    root.style.setProperty('--text-scale', String(scale))
    root.dataset.motion = calm ? 'reduce' : ''
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme, scale, calm])

  const muscleMap = useMemo(() => new Map((muscles ?? []).map((m) => [m.id, m])), [muscles])
  const notify = useCallback((text: string, undo?: Toast['undo']) => setToast({ text, undo, id: Date.now() }), [])
  const dismissToast = useCallback(() => setToast(null), [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast((x) => (x?.id === toast.id ? null : x)), toast.undo ? 8000 : 5000)
    return () => clearTimeout(t)
  }, [toast])

  const ready = loaded && settings && profile && muscles && groups && counts
  if (!ready) return <>{children(outcome && outcome !== 'ok' ? outcome : 'loading', () => void syncNow())}</>
  const value: AppValue = {
    account,
    db,
    settings,
    profile,
    muscles,
    muscleMap,
    groups,
    signedIn: auth.signedIn,
    online,
    syncing,
    counts: written && !counts.pending ? { ...counts, pending: 1 } : counts,
    outcome,
    engine,
    syncNow,
    now,
    today: localDate(now, settings.timezone),
    updateSettings: (p) => save(db, 'user_settings', account.id, p),
    updateProfile: (p) => save(db, 'profiles', account.id, p),
    toast,
    notify,
    dismissToast,
    timer: timer ?? null,
    setTimer: async (t) => void (t ? await db.meta.put({ key: 'timer', value: t }) : await db.meta.delete('timer')),
    forget: auth.forget,
    plus: readPlus(paid, now),
    startTrial,
    refreshPlus,
    simulate,
  }
  return <Ctx.Provider value={value}>{children('ready', () => {})}</Ctx.Provider>
}
