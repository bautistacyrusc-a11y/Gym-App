import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import { alive, create } from '../data/repo.ts'
import type { Program } from '../data/types.ts'
import type { ExerciseFilter } from '../lib/search.ts'
import { forDays, suggestPrograms, type Suggestion } from '../lib/suggest.ts'
import { DISCIPLINES, SPLITS, STYLES, type Discipline } from '../lib/training.ts'
import { useNewRoutine } from '../shell/hooks.ts'
import { Page, Tabs } from '../shell/Page.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Field, Select } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'
import { ExerciseForm } from './ExerciseForm.tsx'
import { ExerciseSearch } from './ExerciseList.tsx'
import { useWho } from './Pictures.tsx'
import { PlanPicture, styleArt, Why } from './Plans.tsx'
import { PreferencesForm } from './Preferences.tsx'

const TABS = [
  ['programs', 'Plans'],
  ['library', 'Exercises'],
  ['routines', 'My workouts'],
] as const

export function Train() {
  const { tab } = useParams()
  if (!TABS.some(([k]) => k === tab)) return <Navigate to="/train/programs" replace />
  return (
    <Page title="Train" desk="full">
      <Tabs label="Train sections" root="/train" tabs={TABS} current={tab} />
      {tab === 'programs' ? <Programs /> : tab === 'library' ? <Library /> : <Routines />}
    </Page>
  )
}

const level = (p: Program) => p.experience.charAt(0).toUpperCase() + p.experience.slice(1)

function Plans({ list, why }: { list: Suggestion[]; why?: boolean }) {
  return (
    <ul className="rows">
      {list.map((s, i) => (
        <li key={s.program.id}>
          <Link className="row" to={`/train/programs/${s.program.id}`}>
            <PlanPicture program={s.program} />
            <span className="grow">
              <strong>{s.program.name}</strong>
              <span className="muted small block">
                {s.program.days_per_week} days a week, {s.program.session_minutes} minutes
              </span>
              <span className="muted small block">{level(s.program)}</span>
              {why && i === 0 && s.reasons.length > 0 && <Why reasons={s.reasons} />}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Programs() {
  const { db, profile, updateProfile, notify } = useApp()
  const who = useWho()
  const [params, setParams] = useSearchParams()
  const [dialog, setDialog] = useState<'prefs' | 'new' | null>(null)
  const programs = useLiveQuery(async () => alive(await db.programs.toArray()), [db])
  if (!programs) return null
  const own = programs.filter((p) => p.user_id).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
  const discipline = params.get('discipline') ?? ''
  const shared = suggestPrograms(
    programs.filter((p) => !p.user_id && (!discipline || p.discipline === discipline)),
    profile,
  )
  const days = profile.days_per_week
  const fits = discipline ? shared : forDays(shared, days, profile)
  const active = own.find((p) => p.active)
  return (
    <>
      <section className="section" aria-labelledby="days">
        <h2 id="days">How many days a week?</h2>
        <div className="faces pickdays" role="group" aria-labelledby="days">
          {[2, 3, 4, 5, 6].map((n) => (
            <button
              type="button"
              key={n}
              aria-pressed={days === n}
              onClick={() => {
                setParams({}, { replace: true })
                void updateProfile({ days_per_week: n }).catch((x: Error) => notify(x.message))
              }}
            >
              {n}
            </button>
          ))}
        </div>
        {active && active.days_per_week !== days && (
          <p className="muted small">
            Your plan now has {active.days_per_week} {active.days_per_week === 1 ? 'day' : 'days'} a week. Start one of the plans below to
            change it.
          </p>
        )}
        {!discipline && <Plans list={fits.slice(0, 4)} why />}
      </section>
      <section className="section">
        <h2>Your plans</h2>
        {own.length ? (
          <ul className="rows">
            {own.map((p) => (
              <li key={p.id}>
                <Link className="row" to={`/train/programs/${p.id}`}>
                  <PlanPicture program={p} />
                  <span className="grow">
                    <strong>{p.name}</strong>
                    <span className="muted small block">{p.days_per_week} days a week</span>
                  </span>
                  {p.active && <span className="on">Current</span>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">None yet. Pick one above, or build your own.</p>
        )}
        <button type="button" className="btn" onClick={() => setDialog('new')}>
          <Icon name="plus" size={18} /> New plan
        </button>
      </section>
      <section className="section">
        <div className="split">
          <h2>{discipline ? STYLES[discipline as Discipline] : 'Or choose a style'}</h2>
          <button type="button" className="btn" onClick={() => setDialog('prefs')}>
            My answers
          </button>
        </div>
        {discipline && (
          <>
            <Plans list={fits} />
            <h2>Other styles</h2>
          </>
        )}
        <ul className="tiles wide">
          {Object.entries(STYLES).map(([k, name]) => (
            <li key={k}>
              <button
                type="button"
                className="tile"
                aria-pressed={discipline === k}
                onClick={(e) => {
                  setParams(discipline === k ? {} : { discipline: k }, { replace: true })
                  e.currentTarget.closest('.section')?.scrollIntoView({ block: 'start' })
                }}
              >
                <img src={styleArt(k, who)!} alt="" width="96" height="96" loading="lazy" />
                <span>{name}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {dialog === 'prefs' && (
        <Dialog title="Training preferences" onClose={() => setDialog(null)}>
          <PreferencesForm onSaved={() => setDialog(null)} />
        </Dialog>
      )}
      {dialog === 'new' && <NewProgram onClose={() => setDialog(null)} />}
    </>
  )
}

function NewProgram({ onClose }: { onClose: () => void }) {
  const { db, profile, notify } = useApp()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [discipline, setDiscipline] = useState<Discipline>('strength')
  const [split, setSplit] = useState<keyof typeof SPLITS>('full_body')
  const NAMES: Record<keyof typeof SPLITS, string[]> = {
    full_body: ['Full body A', 'Full body B'],
    upper_lower: ['Upper A', 'Lower A', 'Upper B', 'Lower B'],
    push_pull_legs: ['Push', 'Pull', 'Legs'],
    body_part: ['Chest', 'Back', 'Legs', 'Shoulders', 'Arms'],
    custom: ['Session 1'],
  }
  const submit = async () => {
    const program = await create(db, 'programs', {
      name: name.trim(),
      discipline,
      split,
      experience: profile.experience,
      days_per_week: Math.max(1, Math.min(7, NAMES[split].length)),
      session_minutes: profile.session_minutes,
    })
    for (const [position, n] of NAMES[split].entries()) await create(db, 'routines', { name: n, program_id: program.id, position })
    void navigate(`/train/programs/${program.id}`)
  }
  return (
    <Dialog title="New plan" onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          void submit().catch((x: Error) => notify(x.message))
        }}
      >
        <Field label="Name">
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} />
        </Field>
        <Field label="Discipline">
          <Select value={discipline} onChange={setDiscipline} options={DISCIPLINES} />
        </Field>
        <Field label="Weekly split" hint={`Starts with ${NAMES[split].join(', ')}. You can rename, add and remove sessions.`}>
          <Select value={split} onChange={setSplit} options={SPLITS} />
        </Field>
        <button className="btn primary">Create plan</button>
      </form>
    </Dialog>
  )
}

function Library() {
  const { profile } = useApp()
  const [params, setParams] = useSearchParams()
  const [creating, setCreating] = useState(false)
  const navigate = useNavigate()
  const filter: ExerciseFilter = {
    q: params.get('q') ?? '',
    equipment: params.get('equipment') ?? '',
    movement: params.get('movement') ?? '',
    discipline: params.get('discipline') ?? '',
    part: params.get('part') ?? '',
    available: params.has('mine') ? profile.equipment : null,
  }
  const onFilter = (f: ExerciseFilter) => {
    const next = new URLSearchParams()
    for (const k of ['q', 'equipment', 'movement', 'discipline', 'part'] as const) if (f[k]) next.set(k, f[k])
    if (f.available) next.set('mine', '1')
    setParams(next, { replace: true })
  }
  return (
    <>
      <ExerciseSearch
        filter={filter}
        onFilter={onFilter}
        row={(e, card) => (
          <Link className="card" to={`/train/library/${e.id}`}>
            {card}
          </Link>
        )}
      />
      <div className="section">
        <button type="button" className="btn" onClick={() => setCreating(true)}>
          Create your own exercise
        </button>
      </div>
      {creating && (
        <Dialog title="New exercise" onClose={() => setCreating(false)}>
          <ExerciseForm initialName={filter.q} onSaved={(id) => void navigate(`/train/library/${id}`)} />
        </Dialog>
      )}
    </>
  )
}

function Routines() {
  const { db } = useApp()
  const add = useNewRoutine()
  const data = useLiveQuery(async () => {
    const routines = alive(await db.routines.toArray()).filter((r) => r.user_id)
    const lines = alive(await db.routine_exercises.toArray())
    const programs = new Map(alive(await db.programs.toArray()).map((p) => [p.id, p.name]))
    return routines
      .map((routine) => ({
        routine,
        count: lines.filter((l) => l.routine_id === routine.id).length,
        program: routine.program_id ? programs.get(routine.program_id) : undefined,
      }))
      .sort(
        (a, b) =>
          (a.program ?? '').localeCompare(b.program ?? '') ||
          a.routine.position - b.routine.position ||
          a.routine.name.localeCompare(b.routine.name),
      )
  }, [db])
  const [name, setName] = useState('')
  if (!data) return null
  const list = (rows: typeof data) => (
    <ul className="rows">
      {rows.map(({ routine, count, program }) => (
        <li key={routine.id}>
          <Link className="row" to={`/train/routines/${routine.id}`}>
            <span className="grow">
              {routine.name}
              {program && <span className="muted small block">{program}</span>}
            </span>
            <span className="muted">
              {count} {count === 1 ? 'exercise' : 'exercises'}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
  const alone = data.filter((d) => !d.program)
  const inProgram = data.filter((d) => d.program)
  return (
    <>
      <section className="section">
        <h2>My workouts</h2>
        {alone.length ? list(alone) : <p className="muted">Make your own workout and start it any time.</p>}
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            void add(() => create(db, 'routines', { name: name.trim() }))
          }}
        >
          <Field label="New workout">
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} placeholder="Name" />
          </Field>
          <button className="btn">Create workout</button>
        </form>
      </section>
      {inProgram.length > 0 && (
        <section className="section">
          <h2>In your plans</h2>
          {list(inProgram)}
        </section>
      )}
    </>
  )
}
