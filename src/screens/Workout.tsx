import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import {
  addExercise,
  deleteWorkout,
  finishWorkout,
  removeExercise,
  repeatWorkout,
  retimeWorkout,
  saveRoutineFromWorkout,
} from '../data/actions.ts'
import { workoutDetail, type LoadedExercise } from '../data/queries.ts'
import { alive, remove, save } from '../data/repo.ts'
import type { MuscleRole, Workout } from '../data/types.ts'
import { formatDate } from '../lib/dates.ts'
import { goalProgress } from '../lib/goals.ts'
import { countSets } from '../lib/muscles.ts'
import { executionOrder, nextOpen } from '../lib/order.ts'
import { computeRecords } from '../lib/records.ts'
import { groupLabels, isWorking } from '../lib/training.ts'
import { formatElapsed } from '../lib/units.ts'
import { Missing, Page } from '../shell/Page.tsx'
import { useLog, useStart } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { DraftText, Field, NumberInput } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'
import { ExercisePicker } from './ExerciseList.tsx'
import { RolePicture } from './Pictures.tsx'
import { recordValue } from './Records.tsx'
import { SetLines } from './SetTable.tsx'
import { ExerciseBlock } from './WorkoutExercise.tsx'

export function WorkoutPage() {
  const { id = '' } = useParams()
  const { db } = useApp()
  const data = useLiveQuery(async () => {
    const workout = await db.workouts.get(id)
    return { workout: workout?.deleted_at ? undefined : workout, detail: await workoutDetail(db, id) }
  }, [db, id])
  if (!data) return null
  if (!data.workout) return <Missing what="session" back="/" />
  return data.workout.status === 'active' ? (
    <Active key={id} workout={data.workout} detail={data.detail} />
  ) : (
    <Finished key={id} workout={data.workout} detail={data.detail} />
  )
}

function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  return (
    <span className="num elapsed" role="timer" aria-label="Elapsed time">
      {formatElapsed(now - new Date(since).getTime())}
    </span>
  )
}

function Active({ workout, detail }: { workout: Workout; detail: LoadedExercise[] }) {
  const { db, settings, setTimer, notify } = useApp()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<'add' | 'finish' | 'discard' | null>(null)
  const steps = useMemo(() => executionOrder(detail), [detail])
  const lastDone = useRef<string | undefined>(undefined)
  const [after, setAfter] = useState<string>()
  const current = nextOpen(steps, detail, after)
  const tags = groupLabels(detail.map((d) => d.exercise))
  const currentId = current?.setId ?? null

  useEffect(() => {
    if (!lastDone.current) return
    lastDone.current = undefined
    const el = document.querySelector<HTMLElement>('[data-next-set]')
    el?.focus({ preventScroll: true })
    // The button below the table comes into view with its row, unless the table is too long for both.
    const row = el?.closest('tr')
    const log = row?.closest('.exercise')?.querySelector('.log')
    const both = row && log && log.getBoundingClientRect().bottom - row.getBoundingClientRect().top < innerHeight - 300
    ;(both ? log : row)?.scrollIntoView({
      block: 'nearest',
      behavior: settings.reduce_motion || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    })
  }, [currentId, settings.reduce_motion])

  const onDone = async (setId: string) => {
    lastDone.current = setId
    setAfter(setId)
    const step = steps.find((s) => s.setId === setId)
    const more = steps.some((s) => s.setId !== setId && detail.some((d) => d.sets.some((x) => x.id === s.setId && x.status === 'planned')))
    const e = detail.find((d) => d.exercise.id === step?.exerciseId)?.exercise
    const rest = e?.rest_seconds ?? settings.default_rest_seconds
    // An interval clock keeps its own time, so it is never replaced by a rest timer.
    if (!step?.restAfter || !more || !rest || !settings.timer_autostart || e?.set_method === 'emom') return
    await setTimer({
      endsAt: Date.now() + rest * 1000,
      totalMs: rest * 1000,
      label: e?.exercise_name ?? '',
      workoutId: workout.id,
      muted: false,
      kind: 'rest',
    })
  }

  const open = detail.flatMap((d) => d.sets.filter((s) => s.status === 'planned'))
  const work = detail.flatMap((d) => d.sets.filter((s) => s.kind !== 'warmup' && s.status !== 'skipped'))
  const worked = work.filter(isWorking).length
  const share = work.length ? worked / work.length : 0
  const done = detail.some((d) => d.sets.some((s) => s.status === 'done'))
  const finish = async (how: 'skip' | 'remove') => {
    await finishWorkout(db, workout.id, how)
    setDialog(null)
    scrollTo(0, 0)
  }
  const discard = async () => {
    const undo = await deleteWorkout(db, workout.id)
    notify('Session discarded.', undo)
    void navigate('/', { replace: true })
  }
  return (
    <Page
      title={workout.name}
      heading={
        <span className="session">
          <span className="name">{workout.name}</span>
          <Elapsed since={workout.started_at} />
        </span>
      }
      back="/"
      actions={
        <button
          type="button"
          className="btn"
          onClick={() => (done && !open.length ? void finish('skip') : setDialog(done ? 'finish' : 'discard'))}
        >
          Finish
        </button>
      }
    >
      {detail.length === 0 && (
        <div className="empty">
          <p>Add the first exercise. Your last numbers for it are filled in when there are any.</p>
        </div>
      )}
      {work.length > 0 && (
        <section className="section tally" aria-label="Workout progress">
          <p>
            <span className="figure">{Math.round(share * 100)}%</span>{' '}
            <span className="muted small">
              {worked} of {work.length} working sets
            </span>
          </p>
          <div className="meter" aria-hidden="true">
            <div style={{ width: `${share * 100}%` }} />
          </div>
        </section>
      )}
      {detail.map((d) => (
        <ExerciseBlock
          key={d.exercise.id}
          entry={d}
          workout={workout}
          list={detail}
          tag={tags.get(d.exercise.id)}
          currentId={currentId}
          live
          onDone={onDone}
        />
      ))}
      <div className="section">
        <button type="button" className={`btn ${detail.length ? '' : 'primary big'}`} onClick={() => setDialog('add')}>
          <Icon name="plus" size={18} /> Add exercise
        </button>
        <Field label="Session notes">
          <DraftText lines value={workout.notes} maxLength={4000} onChange={(notes) => void save(db, 'workouts', workout.id, { notes })} />
        </Field>
        <button type="button" className="btn quiet" onClick={() => setDialog('discard')}>
          Discard session
        </button>
      </div>
      {dialog === 'add' && (
        <ExercisePicker
          title="Add exercise"
          onClose={() => setDialog(null)}
          onPick={(e) => {
            setDialog(null)
            void addExercise(db, settings, workout.id, e.id)
              .then((id) => setTimeout(() => document.getElementById(`ex-${id}`)?.scrollIntoView({ block: 'center' }), 150))
              .catch((x: Error) => notify(x.message))
          }}
        />
      )}
      {dialog === 'finish' && (
        <Dialog title={`${open.length} ${open.length === 1 ? 'set is' : 'sets are'} not done`} onClose={() => setDialog(null)}>
          <ul className="rows">
            {detail
              .map((d) => ({ d, n: d.sets.filter((s) => s.status === 'planned').length }))
              .filter((x) => x.n)
              .map(({ d, n }) => (
                <li className="row" key={d.exercise.id}>
                  <span className="grow">{d.exercise.exercise_name}</span>
                  <span className="num">{n}</span>
                </li>
              ))}
          </ul>
          <p>Choose what happens to them. Neither choice counts them as done.</p>
          <button type="button" className="btn primary" onClick={() => void finish('skip')}>
            Mark as skipped and finish
          </button>
          <button type="button" className="btn" onClick={() => void finish('remove')}>
            Remove them and finish
          </button>
          <button type="button" className="btn" onClick={() => setDialog(null)}>
            Keep training
          </button>
        </Dialog>
      )}
      {dialog === 'discard' && (
        <Dialog title="Discard this session?" onClose={() => setDialog(null)}>
          <p>
            {done
              ? 'Every set you logged in it is deleted. You can undo this for a few seconds.'
              : 'No set has been marked done yet, so there is nothing to save.'}
          </p>
          <button type="button" className="btn danger" onClick={() => void discard()}>
            Discard session
          </button>
          <button type="button" className="btn" onClick={() => setDialog(null)}>
            Keep training
          </button>
        </Dialog>
      )}
    </Page>
  )
}

function Finished({ workout, detail }: { workout: Workout; detail: LoadedExercise[] }) {
  const { db, settings, muscleMap, groups, today, notify } = useApp()
  const navigate = useNavigate()
  const start = useStart()
  const { pathname } = useLocation()
  const [edit, setEdit] = useState(false)
  const [add, setAdd] = useState(false)
  const log = useLog()
  const goals = useLiveQuery(async () => alive(await db.goals.toArray()).filter((g) => !g.archived), [db])
  const measurements = useLiveQuery(() => db.measurements.toArray(), [db])
  const records = useMemo(() => (log ? computeRecords(log).filter((r) => r.workoutId === workout.id) : []), [log, workout.id])
  const moved = useMemo(() => {
    if (!log || !goals || !measurements) return []
    const ctx = { log, measurements, muscles: muscleMap, today, weekStart: settings.week_start }
    return goals.map((goal) => ({ goal, p: goalProgress(goal, ctx) })).filter((x) => x.p.source?.workoutId === workout.id)
  }, [log, goals, measurements, muscleMap, today, settings.week_start, workout.id])
  const working = detail.reduce((n, d) => n + d.sets.filter(isWorking).length, 0)
  const minutes = Math.max(
    0,
    Math.round((new Date(workout.finished_at ?? workout.started_at).getTime() - new Date(workout.started_at).getTime()) / 60_000),
  )
  const entries = detail.map((d) => ({ roles: d.exercise.muscles as unknown as MuscleRole[], working: d.sets.filter(isWorking).length }))
  const byMuscle = groups
    .map((g) => ({ g, ...countSets(entries, { groupId: g.id }, muscleMap) }))
    .filter((x) => x.direct || x.indirect)
    .sort((a, b) => b.direct - a.direct || b.indirect - a.indirect)
  const tags = groupLabels(detail.map((d) => d.exercise))

  const stopEditing = async () => {
    // A row added while correcting but never marked done is not part of the history.
    for (const d of await workoutDetail(db, workout.id)) {
      const blank = d.sets.filter((s) => s.status === 'planned')
      if (blank.length && blank.length === d.sets.length) await removeExercise(db, d.exercise.id)
      else
        await remove(
          db,
          blank.map((s) => ({ table: 'sets' as const, id: s.id })),
        )
    }
    setEdit(false)
  }
  return (
    <Page
      title={workout.name}
      back={pathname.startsWith('/progress') ? '/progress/history' : '/'}
      actions={
        <button type="button" className="btn" onClick={() => (edit ? void stopEditing() : setEdit(true))}>
          {edit ? 'Done editing' : 'Edit'}
        </button>
      }
    >
      <section className="section">
        <p>{formatDate(workout.local_date)}</p>
        <dl className="facts">
          <div>
            <dt>Time</dt>
            <dd>{minutes} min</dd>
          </div>
          <div>
            <dt>Working sets</dt>
            <dd>{working}</dd>
          </div>
          <div>
            <dt>Exercises</dt>
            <dd>{detail.length}</dd>
          </div>
        </dl>
        {edit && (
          <>
            <Field label="Name">
              <DraftText
                value={workout.name}
                maxLength={120}
                onChange={(name) => name.trim() && void save(db, 'workouts', workout.id, { name })}
              />
            </Field>
            <div className="pair">
              <Field label="Date">
                <input
                  type="date"
                  value={workout.local_date}
                  max={today}
                  onChange={(e) => e.target.value && void retimeWorkout(db, workout, e.target.value, minutes)}
                />
              </Field>
              <Field label="Minutes">
                <NumberInput
                  mode="integer"
                  max={1440}
                  value={minutes}
                  onChange={(m) => m !== null && void retimeWorkout(db, workout, workout.local_date, m)}
                />
              </Field>
            </div>
            <Field label="Session notes">
              <DraftText
                lines
                value={workout.notes}
                maxLength={4000}
                onChange={(notes) => void save(db, 'workouts', workout.id, { notes })}
              />
            </Field>
          </>
        )}
        {!edit && workout.notes && <p className="note-line">{workout.notes}</p>}
      </section>
      {!edit && records.length > 0 && (
        <section className="section">
          <h2>Personal records set here</h2>
          <ul className="rows">
            {records.map((r) => (
              <li className="row" key={r.key}>
                <span className="grow">
                  {r.exerciseName}
                  <br />
                  <span className="muted small">{r.label}</span>
                </span>
                <span className="num end">{recordValue(r, settings)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!edit && moved.length > 0 && (
        <section className="section">
          <h2>Goals</h2>
          <ul className="rows">
            {moved.map(({ goal, p }) => (
              <li key={goal.id}>
                <Link className="row" to="/progress/goals">
                  <span className="grow">{goal.title}</span>
                  <span>{p.reached ? 'Reached' : p.fraction !== null ? `${Math.round(p.fraction * 100)}% of the way` : 'Best so far'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {detail.map((d) =>
        edit ? (
          <ExerciseBlock
            key={d.exercise.id}
            entry={d}
            workout={workout}
            list={detail}
            tag={tags.get(d.exercise.id)}
            currentId={null}
            live={false}
            onDone={async () => {}}
          />
        ) : (
          <section className="exercise" key={d.exercise.id}>
            <header>
              <RolePicture name={d.exercise.exercise_name} roles={d.exercise.muscles as unknown as MuscleRole[]} />
              <div>
                <h2>
                  {tags.get(d.exercise.id) && <span className="tag">{tags.get(d.exercise.id)}</span>}
                  {d.exercise.exercise_name}
                </h2>
              </div>
              {d.exercise.exercise_id && (
                <Link
                  className="btn"
                  to={`/anatomy?ex=${d.exercise.exercise_id}`}
                  aria-label={`Show muscles of ${d.exercise.exercise_name}`}
                >
                  Muscles
                </Link>
              )}
            </header>
            <SetLines exercise={d.exercise} sets={d.sets} />
            {d.exercise.notes && <p className="note-line">{d.exercise.notes}</p>}
          </section>
        ),
      )}
      {edit && (
        <div className="section">
          <button type="button" className="btn" onClick={() => setAdd(true)}>
            <Icon name="plus" size={18} /> Add exercise
          </button>
        </div>
      )}
      {!edit && byMuscle.length > 0 && (
        <section className="section">
          <h2>Working sets by muscle</h2>
          <MuscleCounts rows={byMuscle.map((x) => ({ id: x.g.id, name: x.g.common_name, direct: x.direct, indirect: x.indirect }))} />
        </section>
      )}
      <div className="section">
        <div className="btns">
          <button type="button" className="btn" onClick={() => start(repeatWorkout(db, settings, workout.id))}>
            Repeat today
          </button>
          <button
            type="button"
            className="btn"
            onClick={() =>
              void saveRoutineFromWorkout(db, workout.id, workout.name).then(
                (r) => navigate(`/train/routines/${r.id}`),
                (e: Error) => notify(e.message),
              )
            }
          >
            Save as routine
          </button>
          <button
            type="button"
            className="btn danger"
            onClick={() =>
              void deleteWorkout(db, workout.id).then((undo) => {
                notify('Session deleted. Records and goals were recalculated.', undo)
                void navigate('/progress/history', { replace: true })
              })
            }
          >
            Delete session
          </button>
        </div>
      </div>
      {add && (
        <ExercisePicker
          title="Add exercise"
          onClose={() => setAdd(false)}
          onPick={(e) => {
            setAdd(false)
            void addExercise(db, settings, workout.id, e.id)
          }}
        />
      )}
    </Page>
  )
}

export function MuscleCounts({ rows }: { rows: { id: string; name: string; direct: number; indirect: number }[] }) {
  return (
    <>
      <table className="data">
        <thead>
          <tr>
            <th scope="col">Muscle</th>
            <th scope="col" className="num">
              Direct
            </th>
            <th scope="col" className="num">
              Indirect
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <th scope="row">
                <Link to={`/anatomy?g=${r.id}`}>{r.name}</Link>
              </th>
              <td className="num">{r.direct}</td>
              <td className="num">{r.indirect}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Direct means the muscle is a primary mover, indirect means it assists. A set counts once per muscle, warm-ups never count, and the
        two columns are not added up.
      </p>
    </>
  )
}
