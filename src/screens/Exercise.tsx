import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import { addToToday } from '../data/actions.ts'
import { rolesOf } from '../data/queries.ts'
import { remove } from '../data/repo.ts'
import type { MuscleRole } from '../data/types.ts'
import { formatDate } from '../lib/dates.ts'
import { computeRecords } from '../lib/records.ts'
import { BASIS_LABEL, DISCIPLINES, formatSet, TRACKING, type Discipline } from '../lib/training.ts'
import { Missing, Page } from '../shell/Page.tsx'
import { useLog, useUnits } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Demo } from './Demo.tsx'
import { ExerciseForm } from './ExerciseForm.tsx'
import { capital } from './ExerciseList.tsx'
import { stillOf } from './Pictures.tsx'
import { recordValue } from './Records.tsx'

export function AddToToday({ exerciseId, name }: { exerciseId: string; name: string }) {
  const { db, settings, today, notify } = useApp()
  const active = useLiveQuery(
    () =>
      db.workouts
        .where('status')
        .equals('active')
        .filter((w) => !w.deleted_at)
        .first(),
    [db],
  )
  const count = useLiveQuery(
    async () =>
      active
        ? db.workout_exercises
            .where('workout_id')
            .equals(active.id)
            .filter((e) => !e.deleted_at && e.exercise_id === exerciseId)
            .count()
        : 0,
    [db, active, exerciseId],
  )
  const [busy, setBusy] = useState(false)
  return (
    <>
      <button
        type="button"
        className="btn primary"
        disabled={busy}
        aria-label={`Add ${name} to today's session`}
        onClick={() => {
          setBusy(true)
          void addToToday(db, settings, today, exerciseId)
            .then(() => notify(`${name} added to today's session.`))
            .catch((e: Error) => notify(e.message))
            .finally(() => setBusy(false))
        }}
      >
        Add to today&rsquo;s session
      </button>
      {active && Boolean(count) && (
        <Link className="btn" to={`/workout/${active.id}`}>
          Open session
        </Link>
      )}
    </>
  )
}

export function MuscleLinks({ roles, role }: { roles: MuscleRole[]; role: 'primary' | 'assisting' }) {
  const { muscleMap, groups } = useApp()
  const list = roles.filter((r) => r.role === role)
  if (!list.length) return <span>None listed</span>
  return (
    <ul className="inline">
      {list.map((r) => {
        const name = r.group_id ? groups.find((g) => g.id === r.group_id)?.common_name : muscleMap.get(r.muscle_id ?? '')?.common_name
        return (
          <li key={`${r.group_id}${r.muscle_id}`}>
            <Link to={r.group_id ? `/anatomy?g=${r.group_id}` : `/anatomy?m=${r.muscle_id}`}>{name}</Link>
          </li>
        )
      })}
    </ul>
  )
}

export function ExercisePage() {
  const { id = '' } = useParams()
  const { db, settings, notify } = useApp()
  const units = useUnits()
  const navigate = useNavigate()
  const [edit, setEdit] = useState(false)
  const log = useLog()
  const data = useLiveQuery(async () => ({ exercise: await db.exercises.get(id), roles: await rolesOf(db, id) }), [db, id])
  const entries = useMemo(() => (log ?? []).filter((l) => l.exercise.exercise_id === id), [log, id])
  const records = useMemo(() => computeRecords(entries).filter((r) => r.kind !== 'total'), [entries])
  if (!data) return null
  const { exercise: e, roles } = data
  if (!e || e.deleted_at) return <Missing what="exercise" back="/train/library" />
  const demo = stillOf(e) !== null
  return (
    <Page title={e.name} back="/train/library">
      <section className="section">
        <p>
          {DISCIPLINES[e.discipline as Discipline]}. {capital(e.movement)}.{' '}
          {e.equipment.length ? `Needs ${e.equipment.join(', ')}.` : 'No equipment needed.'}
        </p>
        <div className="btns">
          <AddToToday exerciseId={e.id} name={e.name} />
          <Link className="btn" to={`/anatomy?ex=${e.id}`}>
            Show muscles
          </Link>
        </div>
      </section>
      {demo ? (
        <section className="section">
          <h2>How to do it</h2>
          <Demo name={e.name} roles={roles} />
        </section>
      ) : (
        e.instructions && (
          <section className="section">
            <h2>How to do it</h2>
            <p>{e.instructions}</p>
          </section>
        )
      )}
      <section className="section">
        <h2>Muscles</h2>
        <div>
          <h3>Primary</h3>
          <MuscleLinks roles={roles} role="primary" />
        </div>
        <div>
          <h3>Assisting</h3>
          <MuscleLinks roles={roles} role="assisting" />
        </div>
      </section>
      <section className="section">
        <h2>How it is logged</h2>
        <p>
          {TRACKING[e.tracking as keyof typeof TRACKING].label}.{' '}
          {e.load_basis !== 'none' && `${BASIS_LABEL[e.load_basis as keyof typeof BASIS_LABEL]}. `}
          {e.per_side && 'Each side separately.'}
        </p>
        {e.aliases.length > 0 && <p className="muted">Also called {e.aliases.join(', ')}.</p>}
      </section>
      {records.length > 0 && (
        <section className="section">
          <h2>Personal records</h2>
          <ul className="rows">
            {records.map((r) => (
              <li key={r.key}>
                <Link className="row" to={`/progress/workout/${r.workoutId}`}>
                  <span className="grow">
                    {r.label}
                    <span className="muted small block">{formatDate(r.date)}</span>
                  </span>
                  <span className="num end">{recordValue(r, settings)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="section">
        <h2>Recent sessions</h2>
        {entries.length ? (
          <ul className="rows">
            {entries
              .slice(-8)
              .reverse()
              .map((l) => (
                <li key={l.exercise.id}>
                  <Link className="row" to={`/progress/workout/${l.workout.id}`}>
                    <span className="grow">
                      {formatDate(l.workout.local_date)}
                      <span className="num block small">
                        {l.sets
                          .filter((s) => s.status === 'done')
                          .map((s) => `${s.kind === 'warmup' ? 'W ' : ''}${formatSet(s, l.exercise.tracking, units, true)}`)
                          .join(', ')}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        ) : (
          <p className="muted">Not logged yet.</p>
        )}
      </section>
      {e.user_id && (
        <div className="section">
          <div className="btns">
            <button type="button" className="btn" onClick={() => setEdit(true)}>
              Edit exercise
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() =>
                void remove(db, [{ table: 'exercises', id: e.id }]).then((undo) => {
                  notify(`${e.name} deleted. Logged sets are kept.`, undo)
                  void navigate('/train/library', { replace: true })
                })
              }
            >
              Delete exercise
            </button>
          </div>
        </div>
      )}
      {edit && (
        <Dialog title="Edit exercise" onClose={() => setEdit(false)}>
          <p className="muted">Sessions you already logged keep the old name and measurements.</p>
          <ExerciseForm exercise={e} onSaved={() => setEdit(false)} />
        </Dialog>
      )}
    </Page>
  )
}
