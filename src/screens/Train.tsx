import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import { alive, create } from '../data/repo.ts'
import type { Program } from '../data/types.ts'
import type { ExerciseFilter } from '../lib/search.ts'
import { AIMS } from '../lib/aims.ts'
import { suggestPrograms } from '../lib/suggest.ts'
import { DISCIPLINES, SPLITS, type Discipline } from '../lib/training.ts'
import { Page, Tabs } from '../shell/Page.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Field, Select } from '../ui/Fields.tsx'
import { ExerciseForm } from './ExerciseForm.tsx'
import { exerciseLine, ExerciseSearch } from './ExerciseList.tsx'
import { PreferencesForm } from './Preferences.tsx'

const TABS = [
  ['programs', 'Programs'],
  ['library', 'Exercise library'],
  ['routines', 'My routines'],
] as const

export function Train() {
  const { tab } = useParams()
  if (!TABS.some(([k]) => k === tab)) return <Navigate to="/train/programs" replace />
  return (
    <Page title="Train">
      <Tabs label="Train sections" root="/train" tabs={TABS} current={tab} />
      {tab === 'programs' ? <Programs /> : tab === 'library' ? <Library /> : <Routines />}
    </Page>
  )
}

const level = (p: Program) => p.experience.charAt(0).toUpperCase() + p.experience.slice(1)

function Programs() {
  const { db, profile } = useApp()
  const [params, setParams] = useSearchParams()
  const [dialog, setDialog] = useState<'prefs' | 'new' | null>(null)
  const programs = useLiveQuery(async () => alive(await db.programs.toArray()), [db])
  if (!programs) return null
  const own = programs.filter((p) => p.user_id).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
  const discipline = params.get('discipline') ?? ''
  const aim = AIMS[profile.main_goal ?? '']
  const shared = suggestPrograms(
    programs.filter((p) => !p.user_id && (!discipline || p.discipline === discipline)),
    profile,
  )
  return (
    <>
      <section className="section">
        <h2>Your programs</h2>
        {own.length ? (
          <ul className="rows">
            {own.map((p) => (
              <li key={p.id}>
                <Link className="row" to={`/train/programs/${p.id}`}>
                  <span className="grow">
                    {p.name}
                    <span className="muted small block">
                      {DISCIPLINES[p.discipline as Discipline]}, {p.days_per_week} days a week
                    </span>
                  </span>
                  {p.active && <strong>Current</strong>}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">None yet. Copy a starter below, or build your own.</p>
        )}
        <button type="button" className="btn" onClick={() => setDialog('new')}>
          New program
        </button>
      </section>
      <section className="section">
        <h2>Starter programs</h2>
        <div className="split">
          <p>
            Ordered for {aim && `your goal to ${aim.verb}, `}
            {profile.experience} level, {profile.days_per_week} days a week, {profile.session_minutes} minutes
            {profile.equipment.length ? ', with your equipment' : ''}.
          </p>
          <button type="button" className="btn" onClick={() => setDialog('prefs')}>
            Change
          </button>
        </div>
        <Field label="Discipline">
          <Select
            value={discipline}
            onChange={(d) => setParams(d ? { discipline: d } : {}, { replace: true })}
            options={[['', 'All disciplines'], ...Object.entries(DISCIPLINES)]}
          />
        </Field>
        <ul className="rows">
          {shared.map((s) => (
            <li key={s.program.id}>
              <Link className="row" to={`/train/programs/${s.program.id}`}>
                <span className="grow">
                  <strong>{s.program.name}</strong>
                  <span className="block">
                    {DISCIPLINES[s.program.discipline as Discipline]}. {SPLITS[s.program.split as keyof typeof SPLITS]} split,{' '}
                    {s.program.days_per_week} days. {level(s.program)}.
                  </span>
                  {s.reasons.length > 0 && <span className="muted small block">Why it fits: {s.reasons.join('. ')}.</span>}
                  {s.cautions.length > 0 && <span className="muted small block">Keep in mind: {s.cautions.join('. ')}.</span>}
                </span>
              </Link>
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
    <Dialog title="New program" onClose={onClose}>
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
        <button className="btn primary">Create program</button>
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
    available: params.has('mine') ? profile.equipment : null,
  }
  const onFilter = (f: ExerciseFilter) => {
    const next = new URLSearchParams()
    for (const k of ['q', 'equipment', 'movement', 'discipline'] as const) if (f[k]) next.set(k, f[k])
    if (f.available) next.set('mine', '1')
    setParams(next, { replace: true })
  }
  return (
    <>
      <ExerciseSearch
        filter={filter}
        onFilter={onFilter}
        row={(e, image) => (
          <Link className="row" to={`/train/library/${e.id}`}>
            {image}
            {exerciseLine(e)}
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
  const { db, notify } = useApp()
  const navigate = useNavigate()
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
        <h2>Single routines</h2>
        {alone.length ? list(alone) : <p className="muted">A routine is one session you can start or schedule at any time.</p>}
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault()
            void create(db, 'routines', { name: name.trim() }).then(
              (r) => navigate(`/train/routines/${r.id}`),
              (x: Error) => notify(x.message),
            )
          }}
        >
          <Field label="New routine">
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} placeholder="Name" />
          </Field>
          <button className="btn">Create routine</button>
        </form>
      </section>
      {inProgram.length > 0 && (
        <section className="section">
          <h2>In your programs</h2>
          {list(inProgram)}
        </section>
      )}
    </>
  )
}
