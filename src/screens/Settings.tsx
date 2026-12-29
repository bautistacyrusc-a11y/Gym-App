import { stop } from '../data/spotify.ts'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import type { AtlasManifest } from '../atlas/Viewer.tsx'
import { useApp } from '../app-context.tsx'
import { LocalDb } from '../data/db.ts'
import { download, exportCsv, exportIcs, exportJson } from '../data/export.ts'
import { alive } from '../data/repo.ts'
import { countUnsynced, listProblems, type Problem } from '../data/sync.ts'
import { deviceTimezone, WEEKDAYS } from '../lib/dates.ts'
import { call } from '../lib/api.ts'
import { clearNavigationMemory } from '../shell/navigation.ts'
import { canNotify, primeSound } from '../shell/alerts.ts'
import { Page } from '../shell/Page.tsx'
import { updateNow, useNewVersion, useUpdateState, type UpdateState } from '../shell/update.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Check, DraftText, Field, NumberInput, Select } from '../ui/Fields.tsx'
import { connectPush, disconnectPush } from '../shell/push.ts'
import { CommunitySettings } from './Community.tsx'
import { GoogleButton } from './Auth.tsx'
import { useWho } from './Pictures.tsx'
import { PreferencesForm } from './Preferences.tsx'

const SECTIONS = [
  ['plus', 'Your plan'],
  ['app', 'App version'],
  ['training', 'Plan and effort'],
  ['units', 'Units and dates'],
  ['timer', 'Rest timer'],
  ['reminders', 'Reminders and messages'],
  ['community', 'Community'],
  ['display', 'Theme and text'],
  ['account', 'Profile and sign-in'],
  ['sync', 'Sync'],
  ['data', 'Your data'],
  ['credits', 'Credits'],
] as const

const GROUPS = ['Training', 'Display', 'Account']

export function SettingsScreen() {
  const { hash } = useLocation()
  useEffect(() => {
    if (hash) setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 100)
  }, [hash])
  return (
    <Page title="Settings" back="/" noSettings>
      <nav aria-label="Settings groups" className="tabs">
        {GROUPS.map((g) => (
          <a key={g} href={`#group-${g}`} onClick={(e) => (e.preventDefault(), document.getElementById(`group-${g}`)?.scrollIntoView())}>
            {g}
          </a>
        ))}
      </nav>
      <div className="settings-list">
        <PlusSection />
        <AppSection />
        <h2 id="group-Training">Training</h2>
        <TrainingSection />
        <UnitSection />
        <TimerSection />
        <ReminderSection />
        <Section id="community">
          <CommunitySettings />
        </Section>
        <h2 id="group-Display">Display</h2>
        <DisplaySection />
        <h2 id="group-Account">Account</h2>
        <AccountSection />
        <SyncSection />
        <DataSection />
        <Credits />
      </div>
      <div className="lockup" />
    </Page>
  )
}

/** Settings are saved here first and then synced. The line below the title always tells which. */
function Section({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <section className="section" id={id}>
      <h3>{SECTIONS.find((s) => s[0] === id)![1]}</h3>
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
          <GoogleButton back="/settings" as={account.id}>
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
  const { permission, ask, tried } = useNotificationPermission()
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
      <Check
        label="Notify when the app is in the background"
        checked={settings.timer_notify && permission === 'granted'}
        onChange={(on) => void (on ? ask().then((ok) => updateSettings({ timer_notify: ok })) : updateSettings({ timer_notify: false }))}
      />
      <Blocked permission={permission} show={tried || settings.timer_notify} />
      <p className="muted small">
        With notifications allowed, the alert also reaches a locked phone. It needs a connection. On an iPhone, first add Vigro to the Home
        Screen: tap Share, then Add to Home Screen.
      </p>
    </Section>
  )
}

function ReminderSection() {
  const { db, settings, updateSettings, today, notify } = useApp()
  const { permission, ask, tried } = useNotificationPermission()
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
    <Section id="reminders">
      <Check
        label="Remind me on training days"
        checked={settings.reminders_enabled && permission === 'granted'}
        onChange={(on) =>
          void (on ? ask().then((ok) => updateSettings({ reminders_enabled: ok })) : updateSettings({ reminders_enabled: false }))
        }
      />
      <Blocked permission={permission} show={tried || settings.reminders_enabled} />
      <Field label="Time">
        <input
          type="time"
          value={settings.reminder_time.slice(0, 5)}
          required
          onChange={(e) => e.target.value && void updateSettings({ reminder_time: e.target.value })}
        />
      </Field>
      <p className="muted small">
        The reminder arrives at this time on days with a planned workout, also when the app is closed. You can add your plan to your
        calendar as well.
      </p>
      <Check
        label="Tell me about reactions and comments"
        hint="For your posts in the community."
        checked={settings.community_notify && permission === 'granted'}
        onChange={(on) =>
          void (on ? ask().then((ok) => updateSettings({ community_notify: ok })) : updateSettings({ community_notify: false }))
        }
      />
      <button type="button" className="btn" onClick={() => void calendar()}>
        Save calendar file
      </button>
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
          <GoogleButton back="/settings?delete=#data" as={account.id}>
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

type Manifest = Pick<AtlasManifest, 'license' | 'redistribution' | 'sources' | 'modifications'>
function ModelCredits({ title, url, summary }: { title: string; url: string; summary: string }) {
  const [manifest, setManifest] = useState<Manifest | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    fetch(url)
      .then((r) => (r.ok ? (r.json() as Promise<Manifest>) : Promise.reject(new Error())))
      .then(setManifest)
      .catch(() => setFailed(true))
  }, [url])
  return (
    <>
      <h4>{title}</h4>
      {manifest ? (
        <>
          <p>
            Made from the sources below and shared under{' '}
            <a href={manifest.license.url} rel="noreferrer" target="_blank">
              {manifest.license.name}
            </a>
            . {manifest.redistribution}
          </p>
          <ul className="rows">
            {manifest.sources.map((s) => (
              <li key={s.name}>
                <div className="row">
                  <span className="grow">
                    {s.url ? (
                      <a href={s.url} rel="noreferrer" target="_blank">
                        {s.name}
                      </a>
                    ) : (
                      s.name
                    )}
                    <span className="block small">{s.author}</span>
                    <span className="muted small block">
                      {s.license}
                      {s.version && `, version ${s.version.slice(0, 10)}`}
                      {s.note && `. ${s.note}`}
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <details>
            <summary>What was changed</summary>
            <ul className="bullets">
              {manifest.modifications.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </details>
        </>
      ) : (
        <p>{failed ? `These credits need a connection the first time. ${summary}` : 'Loading credits'}</p>
      )}
    </>
  )
}

function Credits() {
  return (
    <Section id="credits">
      <ModelCredits
        title="Muscle atlas"
        url="/atlas/manifest.json"
        summary="The model is adapted from Z-Anatomy and BodyParts3D under CC BY-SA 4.0."
      />
      <p className="muted small">The atlas is for learning and is not medical advice. It has not been reviewed by a clinician.</p>
      <ModelCredits
        title="Person and demonstrations"
        url="/coach/manifest.json"
        summary="The person is made from MakeHuman data under CC0, with muscle relief adapted from Z-Anatomy under CC BY-SA 4.0."
      />
      <ModelCredits
        title="Food"
        url="/art/food/manifest.json"
        summary="Food values come from the USDA through TempoLife under CC BY 4.0. The food pictures are Microsoft Fluent Emoji under the MIT License."
      />
      <p>
        Packaged foods come from{' '}
        <a href="https://openfoodfacts.org" target="_blank" rel="noreferrer">
          Open Food Facts
        </a>
        , made by its contributors, under the{' '}
        <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">
          Open Database License
        </a>
        . Our copy is at <a href="/food/more.json">/food/more.json</a> under the same license. Home cooking is worked out from usual
        recipes, so it is an estimate.
      </p>
      <h4>Reactions</h4>
      <p>The reaction pictures are Microsoft Fluent Emoji under the MIT License.</p>
      <p>Videos are edited with Mediabunny under the Mozilla Public License 2.0. Its sound encoder is built from FFmpeg.</p>
      <h4>Type</h4>
      <p>Figtree by Erik Kennedy and Anton by Vernon Adams, under the SIL Open Font License 1.1.</p>
      <h4>Pictures</h4>
      <p>
        The exercise and muscle pictures are renders of the two models above and share their CC BY-SA 4.0 license. The lifter on the cover
        is an AI-generated picture. It does not show how to do an exercise.
      </p>
    </Section>
  )
}
