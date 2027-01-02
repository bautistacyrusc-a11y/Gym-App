import { stop } from '../data/spotify.ts'
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import { LocalDb } from '../data/db.ts'
import { download, exportCsv, exportIcs, exportJson } from '../data/export.ts'
import { alive } from '../data/repo.ts'
import { countUnsynced, listProblems, type Problem } from '../data/sync.ts'
import { deviceTimezone, WEEKDAYS } from '../lib/dates.ts'
import { call } from '../lib/api.ts'
import { CONTACT } from '../site/legal.ts'
import { useWide } from '../shell/hooks.ts'
import { formatTimer } from '../lib/units.ts'
import { clearNavigationMemory } from '../shell/navigation.ts'
import { canNotify, notifyUser, primeSound } from '../shell/alerts.ts'
import { Page } from '../shell/Page.tsx'
import { updateNow, useNewVersion, useUpdateState, type UpdateState } from '../shell/update.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Icon, type IconName } from '../ui/Icon.tsx'
import { Check, DraftText, Field, NumberInput, Select } from '../ui/Fields.tsx'
import { connectPush, disconnectPush } from '../shell/push.ts'
import { CommunitySettings } from './Community.tsx'
import { GoogleButton } from './Auth.tsx'
import { Credits } from './Credits.tsx'
import { useWho } from './Pictures.tsx'
import { PreferencesForm } from './Preferences.tsx'

const SECTIONS = {
  plus: 'Your plan',
  account: 'Profile and sign-in',
  training: 'Plan and effort',
  timer: 'Rest timer',
  units: 'Units and dates',
  notifications: 'Notifications',
  display: 'Theme and text',
  community: 'Community',
  sync: 'Sync',
  data: 'Your data',
  app: 'App version',
  credits: 'Credits',
} as const
type Id = keyof typeof SECTIONS
const VIEWS: Record<Id, () => React.ReactNode> = {
  plus: PlusSection,
  account: AccountSection,
  training: TrainingSection,
  timer: TimerSection,
  units: UnitSection,
  notifications: NotificationSection,
  display: DisplaySection,
  community: () => (
    <Section id="community">
      <CommunitySettings />
    </Section>
  ),
  sync: SyncSection,
  data: DataSection,
  app: AppSection,
  credits: () => (
    <Section id="credits">
      <Credits />
    </Section>
  ),
}

/** A short menu. Each line says how it is set now and opens a page of its own. On a computer both are side by side. */
export function SettingsScreen() {
  const { id } = useParams()
  const { hash, search } = useLocation()
  const { plus } = useApp()
  const wide = useWide()
  const old = hash.slice(1)
  // Older links name the part after a #.
  if (!id && old in SECTIONS) return <Navigate to={`/settings/${old}${search}`} replace />
  if (id && (!(id in SECTIONS) || (id === 'plus' && !plus.on))) return <Navigate to="/settings" replace />
  const open = id as Id | undefined
  const View = open && VIEWS[open]
  return (
    <Page title={open ? SECTIONS[open] : 'Settings'} back={open ? '/settings' : '/'} noSettings desk="full">
      {(wide || !open) && <Menu open={open} />}
      {View && (
        <div className="settings-list">
          <View />
        </div>
      )}
    </Page>
  )
}

function Menu({ open }: { open?: Id }) {
  const app = useApp()
  const { account, profile, settings, plus, counts } = app
  const allowed = canNotify() && Notification.permission === 'granted'
  const alerts = (['timer_notify', 'reminders_enabled', 'community_notify'] as const).filter((k) => allowed && settings[k]).length
  const row = (id: Id, icon: IconName, value = '') => (
    <li>
      <Link className="row" to={`/settings/${id}`} replace={open !== undefined} aria-current={open === id ? 'page' : undefined}>
        <Icon name={icon} />
        <span className="grow">
          {SECTIONS[id]}
          {value && (
            <span className={id === 'sync' && counts.error + counts.conflict ? 'small block warn' : 'muted small block'}>{value}</span>
          )}
        </span>
        <Icon name="next" size={18} />
      </Link>
    </li>
  )
  const paper = (to: string, name: string, icon: IconName) => (
    <li>
      <Link className="row" to={to}>
        <Icon name={icon} />
        <span className="grow">{name}</span>
        <Icon name="next" size={18} />
      </Link>
    </li>
  )
  return (
    <nav className="settings-menu" aria-label="Settings">
      <ul className="rows">
        {row('account', 'people', profile.display_name || account.email)}
        {plus.on && row('plus', 'plus', plus.has ? 'Vigro Plus, free trial' : 'Vigro Free')}
      </ul>
      <h2>Training</h2>
      <ul className="rows">
        {row('training', 'train', 'Goal, days and equipment')}
        {paper('/me', 'My 3D body', 'body')}
        {row('timer', 'clock', `${formatTimer(settings.default_rest_seconds * 1000)} rest`)}
        {row('units', 'plate', settings.load_unit === 'kg' ? 'Kilograms' : 'Pounds')}
      </ul>
      <h2>App</h2>
      <ul className="rows">
        {row('notifications', 'bell', alerts ? `${alerts} of 3 on` : 'Off')}
        {row('display', 'text', { system: 'Same as device', light: 'Light', dark: 'Dark' }[settings.theme])}
        {row('community', 'camera', 'Your name in Clips')}
        {row('app', 'turn', `Vigro ${__VERSION__}`)}
      </ul>
      <h2>Your data</h2>
      <ul className="rows">
        {row('sync', 'layers', syncText(app))}
        {row('data', 'down', 'Save a copy or delete your account')}
      </ul>
      <h2>About</h2>
      <ul className="rows">
        {paper('/privacy', 'Privacy policy', 'body')}
        {paper('/terms', 'Terms of use', 'menu')}
        <li>
          <a className="row" href={`mailto:${CONTACT}?subject=Vigro`}>
            <Icon name="chat" />
            <span className="grow">
              Contact us
              <span className="muted small block">{CONTACT}</span>
            </span>
            <Icon name="next" size={18} />
          </a>
        </li>
        {row('credits', 'layers')}
      </ul>
    </nav>
  )
}

/** Settings are saved here first and then synced. The line below the title always tells which. */
function Section({ id, children }: { id: Id; children: React.ReactNode }) {
  return (
    <section className="section" id={id}>
      {children}
    </section>
  )
}

/** Clears everything this device holds about the account. */
async function wipeLocal(db: LocalDb) {
  stop()
  db.close()
  await db.delete()
  clearNavigationMemory()
}

function AccountSection() {
  const { account, db, counts, profile, updateProfile, syncNow, notify, forget, signedIn } = useApp()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState(false)
  const unsynced = counts.pending + counts.error + counts.conflict
  const signOut = async () => {
    await disconnectPush(account.id)
    const r = await call('POST', '/auth/sign-out', { account: account.id })
    // Offline, the sign-in would survive and open the log again later, so say so instead.
    if (!r.ok && r.status !== 401) {
      setDialog(false)
      void connectPush(account.id)
      return notify('Signing out needs a connection. Try again when you are online.')
    }
    void navigate('/', { replace: true })
    // Leave the log before removing its database, so no screen reads from it any more.
    forget()
    await wipeLocal(db)
  }
  return (
    <Section id="account">
      <p>
        {signedIn ? 'Signed in as' : 'Signed out. Last used by'} {account.email}
      </p>
      <Field label="Name">
        <DraftText value={profile.display_name} maxLength={80} onChange={(display_name) => void updateProfile({ display_name })} />
      </Field>
      <div className="btns">
        {!signedIn && (
          <GoogleButton back="/settings/account" as={account.id}>
            Sign in
          </GoogleButton>
        )}
        <button
          type="button"
          className="btn"
          onClick={() =>
            void (async () => {
              if (unsynced) await syncNow()
              const left = await listUnsynced(db)
              if (left) setDialog(true)
              else await signOut()
            })()
          }
        >
          Sign out
        </button>
      </div>
      {dialog && (
        <Dialog title="Some changes are not synced" onClose={() => setDialog(false)}>
          <p>
            {unsynced} {unsynced === 1 ? 'change exists' : 'changes exist'} only on this device. Signing out removes the local copy, so{' '}
            {unsynced === 1 ? 'it' : 'they'} would be lost. Reconnect and sync first, or save an export.
          </p>
          <button type="button" className="btn primary" onClick={() => setDialog(false)}>
            Stay signed in
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void exportJson(db).then((t) => download('vigro.json', 'application/json', t))}
          >
            Save a JSON export
          </button>
          <button type="button" className="btn danger" onClick={() => void signOut()}>
            Sign out and lose them
          </button>
        </Dialog>
      )}
    </Section>
  )
}
const listUnsynced = async (db: LocalDb) => {
  const c = await countUnsynced(db)
  return c.pending + c.error + c.conflict
}

function TrainingSection() {
  const { settings, updateSettings } = useApp()
  return (
    <Section id="training">
      <PreferencesForm />
      <Field label="Effort" hint="Reps in reserve is how many more you could have done. RPE rates the same thing from 1 to 10.">
        <Select
          value={settings.effort_scale}
          onChange={(effort_scale) => void updateSettings({ effort_scale })}
          options={{ rir: 'Reps in reserve', rpe: 'RPE', off: 'Do not ask' }}
        />
      </Field>
    </Section>
  )
}

function UnitSection() {
  const { settings, updateSettings } = useApp()
  const zones = [...new Set([settings.timezone, deviceTimezone(), 'UTC', ...(Intl.supportedValuesOf?.('timeZone') ?? [])])]
  return (
    <Section id="units">
      <div className="pair">
        <Field label="Weight">
          <Select
            value={settings.load_unit}
            onChange={(load_unit) => void updateSettings({ load_unit })}
            options={{ kg: 'Kilograms', lb: 'Pounds' }}
          />
        </Field>
        <Field label="Distance">
          <Select
            value={settings.distance_unit}
            onChange={(distance_unit) => void updateSettings({ distance_unit })}
            options={{ km: 'Kilometres', mi: 'Miles' }}
          />
        </Field>
        <Field label="First day of the week">
          <Select
            value={String(settings.week_start)}
            onChange={(d) => void updateSettings({ week_start: Number(d) })}
            options={WEEKDAYS.map((d, i): [string, string] => [String(i), d])}
          />
        </Field>
        <Field label="Timezone">
          <Select
            value={settings.timezone}
            onChange={(timezone) => void updateSettings({ timezone })}
            options={zones.map((z): [string, string] => [z, z.replaceAll('_', ' ')])}
          />
        </Field>
      </div>
      <p className="muted small">
        Changing units only changes how numbers are shown. What you typed is kept, so switching back gives the same number.
      </p>
    </Section>
  )
}

function useNotificationPermission() {
  const [permission, setPermission] = useState(() => (canNotify() ? Notification.permission : 'unsupported'))
  const [tried, setTried] = useState(false)
  const { account } = useApp()
  const ask = async () => {
    setTried(true)
    if (!canNotify()) return false
    const p = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
    setPermission(p)
    if (p === 'granted') void connectPush(account.id)
    return p === 'granted'
  }
  return { permission, ask, tried }
}
const Blocked = ({ permission, show }: { permission: string; show: boolean }) =>
  !show ? null : permission === 'denied' ? (
    <p className="note alert" role="status">
      Notifications are blocked for this site. Allow them in your browser's site settings, then turn this on again.
    </p>
  ) : permission === 'unsupported' ? (
    <p className="note">This browser has no notifications here. On an iPhone, add the app to the home screen first.</p>
  ) : null

function TimerSection() {
  const { settings, updateSettings } = useApp()
  return (
    <Section id="timer">
      <Field label="Default rest" hint="Used when an exercise has no rest of its own. Write minutes as 2:00.">
        <NumberInput
          mode="time"
          max={1_800_000}
          value={settings.default_rest_seconds * 1000}
          onChange={(v) => v !== null && void updateSettings({ default_rest_seconds: Math.round(v / 1000) })}
        />
      </Field>
      <Check
        label="Take the last set all out"
        hint="The app asks for as many good reps as you can. With a barbell it asks you to stop one rep earlier, because a failed rep can trap you."
        checked={settings.all_out}
        onChange={(all_out) => void updateSettings({ all_out })}
      />
      <Check
        label="Start rest when a set is done"
        checked={settings.timer_autostart}
        onChange={(timer_autostart) => void updateSettings({ timer_autostart })}
      />
      <Check
        label="Play a sound"
        checked={settings.timer_sound}
        onChange={(timer_sound) => {
          primeSound()
          void updateSettings({ timer_sound })
        }}
      />
      <Check
        label="Vibrate"
        hint={'vibrate' in navigator ? undefined : 'This device does not support vibration from the browser.'}
        checked={settings.timer_vibrate}
        onChange={(timer_vibrate) => void updateSettings({ timer_vibrate })}
      />
      <p className="muted small">
        To hear it on a locked phone, turn on <Link to="/settings/notifications">notifications</Link>.
      </p>
    </Section>
  )
}

function NotificationSection() {
  const { db, account, settings, updateSettings, today, notify, online } = useApp()
  const { permission, ask, tried } = useNotificationPermission()
  const [busy, setBusy] = useState(false)
  const allowed = permission === 'granted'
  const turn = (key: 'timer_notify' | 'reminders_enabled' | 'community_notify') => (on: boolean) =>
    void (on ? ask().then((ok) => updateSettings({ [key]: ok })) : updateSettings({ [key]: false }))
  const test = async () => {
    setBusy(true)
    const known = await connectPush(account.id)
    const r = known ? await call<{ sent: number }>('POST', '/push/test', { account: account.id }) : null
    setBusy(false)
    if (!online) notify('The test needs a connection.')
    else if (r && !r.ok && r.status === 429) notify('A test was just sent. Wait ten seconds.')
    else if (r?.ok && r.data.sent) notify('Sent. It should appear in a moment.')
    else {
      // No message service here, so only the app itself can show something.
      await notifyUser('It works', 'Vigro can show messages while it is open.', 'vigro-test')
      notify('This browser only shows messages while Vigro is open.')
    }
  }
  const calendar = async () => {
    const sessions = alive(await db.scheduled_sessions.where('scheduled_on').aboveOrEqual(today).toArray()).filter(
      (s) => s.status === 'planned' && s.routine_id,
    )
    if (!sessions.length) return notify('Nothing is scheduled yet.')
    const routines = await db.routines.bulkGet(sessions.map((s) => s.routine_id!))
    download(
      'vigro-training.ics',
      'text/calendar',
      exportIcs(
        sessions.map((s, i) => ({ id: s.id, date: s.scheduled_on, name: routines[i]?.name ?? 'Training' })),
        settings.reminder_time,
      ),
    )
  }
  return (
    <Section id="notifications">
      <Blocked permission={permission} show={!allowed && (tried || permission !== 'default')} />
      <Check
        label="My rest is over"
        hint="Also on a locked phone. It needs a connection."
        checked={settings.timer_notify && allowed}
        onChange={turn('timer_notify')}
      />
      <Check
        label="I have a workout today"
        hint="Only on days with a planned workout."
        checked={settings.reminders_enabled && allowed}
        onChange={turn('reminders_enabled')}
      />
      <Field label="Time of the reminder">
        <input
          type="time"
          value={settings.reminder_time.slice(0, 5)}
          required
          onChange={(e) => e.target.value && void updateSettings({ reminder_time: e.target.value })}
        />
      </Field>
      <Check
        label="News from Clips"
        hint="Reactions, comments and tags."
        checked={settings.community_notify && allowed}
        onChange={turn('community_notify')}
      />
      <div className="btns">
        {allowed && (
          <button type="button" className="btn" disabled={busy} onClick={() => void test()}>
            <Icon name="bell" size={18} /> {busy ? 'Sending' : 'Send me a test'}
          </button>
        )}
        <button type="button" className="btn" onClick={() => void calendar()}>
          <Icon name="today" size={18} /> Save my plan to my calendar
        </button>
      </div>
      <p className="muted small">On an iPhone, first add Vigro to the Home Screen: tap Share, then Add to Home Screen.</p>
    </Section>
  )
}

function DisplaySection() {
  const { settings, updateSettings } = useApp()
  const who = useWho()
  return (
    <Section id="display">
      <div className="pair">
        <Field label="Theme">
          <Select
            value={settings.theme}
            onChange={(theme) => void updateSettings({ theme })}
            options={{ system: 'Same as device', light: 'Light', dark: 'Dark' }}
          />
        </Field>
        <Field label="Text size">
          <Select
            value={String(settings.text_scale)}
            onChange={(v) => void updateSettings({ text_scale: Number(v) })}
            options={[
              ['1', 'Standard'],
              ['1.15', 'Large'],
              ['1.3', 'Larger'],
              ['1.5', 'Largest'],
            ]}
          />
        </Field>
        <Field label="Model in the demos">
          <Select value={who} onChange={(coach) => void updateSettings({ coach })} options={{ man: 'Man', woman: 'Woman' }} />
        </Field>
        <Field label="3D model detail">
          <Select
            value={settings.atlas_detail}
            onChange={(atlas_detail) => void updateSettings({ atlas_detail })}
            options={{ auto: 'Choose for this device', lite: 'Lighter, 1.5 MB', full: 'Full, 3 MB' }}
          />
        </Field>
      </div>
      <Check
        label="Feel taps"
        hint="A small vibration when you tap. On an iPhone it needs iOS 18 or newer."
        checked={settings.haptics}
        onChange={(haptics) => void updateSettings({ haptics })}
      />
      <Check
        label="Reduce motion"
        hint="The device setting is always respected as well."
        checked={settings.reduce_motion}
        onChange={(reduce_motion) => void updateSettings({ reduce_motion })}
      />
    </Section>
  )
}

export function syncText(p: {
  online: boolean
  signedIn: boolean
  syncing: boolean
  outcome: string | null
  counts: { pending: number; error: number; conflict: number }
}): string {
  const { pending, error, conflict } = p.counts
  if (error + conflict) return `${error + conflict} ${error + conflict === 1 ? 'change needs' : 'changes need'} your attention.`
  const waiting = pending ? `${pending} ${pending === 1 ? 'change is' : 'changes are'} saved on this device and waiting to sync.` : ''
  if (!p.online || p.outcome === 'offline') return `Offline. ${waiting || 'Everything was synced before the connection dropped.'}`
  if (!p.signedIn || p.outcome === 'signed-out') return `Sign in again to sync. ${waiting}`
  if (p.outcome === 'failed') return `The last sync failed and will be tried again. ${waiting}`
  if (p.syncing && pending) return `Syncing ${pending} ${pending === 1 ? 'change' : 'changes'}.`
  return waiting || 'Everything is synced.'
}

const TABLE_NAMES: Record<string, string> = {
  profiles: 'Profile',
  user_settings: 'Settings',
  exercises: 'Exercise',
  exercise_muscles: 'Exercise muscle',
  programs: 'Program',
  routines: 'Routine',
  routine_exercises: 'Routine line',
  workouts: 'Session',
  scheduled_sessions: 'Planned session',
  workout_exercises: 'Exercise in a session',
  sets: 'Set',
  measurements: 'Measurement',
  goals: 'Goal',
  foods: 'Your food',
  food_entries: 'Food in a meal',
  saved_meals: 'Saved meal',
}
const HIDDEN = new Set(['id', 'user_id', 'version', 'last_mutation', 'created_at', 'updated_at'])
const words = (k: string) => k.replaceAll('_', ' ')
const show = (v: unknown) => (v === null || v === undefined || v === '' ? 'empty' : typeof v === 'object' ? JSON.stringify(v) : String(v))

function SyncSection() {
  const app = useApp()
  const { db, counts, syncing, syncNow } = app
  const last = useLiveQuery(async () => (await db.meta.get('lastSync'))?.value as number | undefined, [db])
  const problems = useLiveQuery(() => listProblems(db), [db, counts.conflict, counts.error])
  return (
    <Section id="sync">
      <p role="status">{syncText(app)}</p>
      {last && <p className="muted small">Last sync {new Date(last).toLocaleString()}</p>}
      <button type="button" className="btn" disabled={syncing} onClick={() => void app.engine.retryErrors().then(syncNow)}>
        {syncing ? 'Syncing' : 'Sync now'}
      </button>
      {problems?.map((p) => (
        <ProblemRow key={p.row.id} problem={p} />
      ))}
    </Section>
  )
}

const UPDATE_TEXT: Record<UpdateState, string> = {
  idle: 'New versions install by themselves. You can also check now.',
  checking: 'Checking for a new version.',
  installing: 'Downloading the new version. The app will reopen by itself.',
  newest: 'You have the newest version.',
  updated: 'Updated. You have the newest version.',
  failed: 'The check did not work. Connect to the internet and try again.',
}

function PlusSection() {
  const { plus } = useApp()
  if (!plus.on) return null
  return (
    <Section id="plus">
      <p>
        <strong>{plus.has ? 'Vigro Plus, free trial' : 'Vigro Free'}</strong>
        {plus.has && plus.until && <span className="muted small block">Until {new Date(plus.until).toLocaleDateString()}</span>}
      </p>
      <Link className="btn" to="/plus">
        See Vigro Plus
      </Link>
    </Section>
  )
}

function AppSection() {
  const state = useUpdateState()
  const waiting = useNewVersion()
  const working = state === 'checking' || state === 'installing'
  return (
    <Section id="app">
      <p>
        <strong>Vigro {__VERSION__}</strong>
        <span className="muted small block">
          Released {new Date(__BUILT__).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
        </span>
      </p>
      <button type="button" className="btn primary" disabled={working} onClick={() => void updateNow()}>
        {working ? 'Updating' : 'Update app'}
      </button>
      <p role="status">{waiting && !working ? 'A new version is ready. Tap Update app to open it.' : UPDATE_TEXT[state]}</p>
    </Section>
  )
}

function ProblemRow({ problem: { table, row } }: { problem: Problem }) {
  const { engine, syncNow } = useApp()
  const server = row._server
  const mine = row as unknown as Record<string, unknown>
  const name = String(mine.name ?? mine.title ?? mine.exercise_name ?? '')
  const differs = server ? Object.keys(server).filter((k) => !HIDDEN.has(k) && JSON.stringify(server[k]) !== JSON.stringify(mine[k])) : []
  const keep = (side: 'mine' | 'server') => void engine.resolve(table, row.id, side).then(syncNow)
  return (
    <div className="note alert problem">
      <h3>
        {TABLE_NAMES[table]}
        {name && `: ${name}`}
      </h3>
      {server ? (
        <>
          <p>This was changed on two devices. Choose which version to keep.</p>
          <table className="data">
            <thead>
              <tr>
                <th scope="col">What</th>
                <th scope="col">This device</th>
                <th scope="col">Other device</th>
              </tr>
            </thead>
            <tbody>
              {differs.map((k) => (
                <tr key={k}>
                  <th scope="row">{k === 'deleted_at' ? 'deleted' : words(k)}</th>
                  <td>{k === 'deleted_at' ? (mine[k] ? 'yes' : 'no') : show(mine[k])}</td>
                  <td>{k === 'deleted_at' ? (server[k] ? 'yes' : 'no') : show(server[k])}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="btns">
            <button type="button" className="btn" onClick={() => keep('mine')}>
              Keep this device
            </button>
            <button type="button" className="btn" onClick={() => keep('server')}>
              Keep the other
            </button>
          </div>
        </>
      ) : (
        <p>The server refused this change. {row._error} It is still saved on this device.</p>
      )}
    </div>
  )
}

function DataSection() {
  const { db, notify, today } = useApp()
  // Back from confirming with Google, the dialog opens where it was left.
  const [params, setParams] = useSearchParams()
  const confirm = params.has('delete')
  const setConfirm = (open: boolean) => setParams(open ? { delete: '' } : {}, { replace: true, preventScrollReset: true })
  const save = (kind: 'csv' | 'json') =>
    void (kind === 'csv' ? exportCsv(db) : exportJson(db)).then(
      (t) => {
        download(`vigro-${today}.${kind}`, kind === 'csv' ? 'text/csv' : 'application/json', t)
        notify('Export saved.')
      },
      () => notify('The export could not be made.'),
    )
  return (
    <Section id="data">
      <p>The CSV has one row per set. The JSON has everything you own, including plans, food, goals and settings.</p>
      <div className="btns">
        <button type="button" className="btn" onClick={() => save('csv')}>
          Export CSV
        </button>
        <button type="button" className="btn" onClick={() => save('json')}>
          Export JSON
        </button>
      </div>
      <h4>Delete account</h4>
      <p>Removes your account and everything in it from the server and this device. This cannot be undone.</p>
      <button type="button" className="btn danger" onClick={() => setConfirm(true)}>
        Delete account
      </button>
      {confirm && <DeleteDialog onClose={() => setConfirm(false)} />}
    </Section>
  )
}

function DeleteDialog({ onClose }: { onClose: () => void }) {
  const { db, account, forget } = useApp()
  const navigate = useNavigate()
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [google, setGoogle] = useState(false)
  const submit = async () => {
    if (typed.trim().toLowerCase() !== 'delete') return setError('Type delete to confirm.')
    const r = await call('DELETE', '/account', { account: account.id })
    if (!r.ok) {
      if (r.code === 'confirm' || r.status === 401) return setGoogle(true)
      return setError(r.status === 0 ? 'Deleting needs a connection. Nothing was deleted.' : 'The account was not deleted. Try again.')
    }
    void navigate('/', { replace: true })
    forget()
    await wipeLocal(db)
  }
  return (
    <Dialog title="Delete account" onClose={onClose}>
      <p>
        Every session, plan, goal and measurement of {account.email} is deleted for good. Save an export first if you want to keep them.
      </p>
      {google ? (
        <>
          <p role="status">Confirm that it is you. Sign in with the same Google account, then delete within five minutes.</p>
          <GoogleButton back="/settings/data?delete=" as={account.id}>
            Confirm with Google
          </GoogleButton>
        </>
      ) : (
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            setBusy(true)
            setError(null)
            void submit().finally(() => setBusy(false))
          }}
        >
          <Field label="Type delete to confirm">
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="none" />
          </Field>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="btn danger" disabled={busy}>
            {busy ? 'One moment' : 'Delete everything'}
          </button>
        </form>
      )}
    </Dialog>
  )
}
