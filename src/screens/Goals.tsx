import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useApp } from '../app-context.tsx'
import { alive, create, draft, remove, save, type Fields } from '../data/repo.ts'
import type { Goal } from '../data/types.ts'
import { daysBetween, formatDate } from '../lib/dates.ts'
import { goalProgress } from '../lib/goals.ts'
import { canonicalUnit, fromCanonical, inputUnit, MEASURES, measureLabel, toCanonical, UNIT_LABEL } from '../lib/measure.ts'
import type { LoggedExercise } from '../lib/records.ts'
import { formatDuration, formatNumber, fromKg, fromMetres, round, toKg, toMetres, type LoadUnit } from '../lib/units.ts'
import { useExercises, useUnits } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Check, Field, NumberInput, Select } from '../ui/Fields.tsx'

type Metric =
  | 'lift_load'
  | 'event_time'
  | 'hold_time'
  | 'max_reps'
  | 'distance_time'
  | 'weekly_distance'
  | 'weekly_sessions'
  | 'weekly_sets'
  | 'measurement'
const KINDS: Record<string, { label: string; metrics: Metric[]; note?: string }> = {
  strength: { label: 'Strength', metrics: ['lift_load', 'max_reps'] },
  muscle: {
    label: 'Muscle gain',
    metrics: ['measurement', 'weekly_sets'],
    note: 'Growth is only shown from measurements you enter. Training sets are a habit to keep, not proof of growth.',
  },
  weight: { label: 'Body weight', metrics: ['measurement'] },
  consistency: { label: 'Consistency', metrics: ['weekly_sessions'] },
  event: { label: 'Event performance', metrics: ['event_time', 'lift_load'] },
  endurance: { label: 'Endurance', metrics: ['distance_time', 'weekly_distance'] },
  mobility: { label: 'Mobility', metrics: ['hold_time', 'measurement'] },
}
const METRICS: Record<Metric, string> = {
  lift_load: 'Load on a lift',
  event_time: 'Time over an event distance',
  hold_time: 'Length of a hold',
  max_reps: 'Most reps',
  distance_time: 'Time over a distance',
  weekly_distance: 'Distance each week',
  weekly_sessions: 'Sessions each week',
  weekly_sets: 'Direct working sets each week',
  measurement: 'A measurement you enter',
}

export function goalValue(
  goal: Pick<Goal, 'metric' | 'measurement_kind'>,
  v: number,
  units: { load: LoadUnit; distance: 'km' | 'mi' },
): string {
  switch (goal.metric as Metric) {
    case 'lift_load':
      return `${formatNumber(fromKg(v, units.load), 1)} ${units.load}`
    case 'event_time':
    case 'hold_time':
    case 'distance_time':
      return formatDuration(v)
    case 'max_reps':
      return `${v} reps`
    case 'weekly_distance':
      return `${formatNumber(fromMetres(v, units.distance), 2)} ${units.distance}`
    case 'weekly_sessions':
      return `${v} ${v === 1 ? 'session' : 'sessions'}`
    case 'weekly_sets':
      return `${v} sets`
    default: {
      const unit = inputUnit(goal.measurement_kind ?? '', units.load)
      return `${formatNumber(fromCanonical(v, unit), 1)} ${UNIT_LABEL[unit]}`
    }
  }
}

export function Goals({ log }: { log: LoggedExercise[] }) {
  const { db, muscleMap, settings, today, notify } = useApp()
  const units = useUnits()
  const [editing, setEditing] = useState<Goal | 'new' | null>(null)
  const data = useLiveQuery(
    async () => ({
      goals: alive(await db.goals.toArray()).sort((a, b) => a.created_at.localeCompare(b.created_at)),
      measurements: await db.measurements.toArray(),
    }),
    [db],
  )
  const rows = useMemo(() => {
    if (!data) return null
    const ctx = { log, measurements: data.measurements, muscles: muscleMap, today, weekStart: settings.week_start }
    return data.goals.map((goal) => ({ goal, p: goalProgress(goal, ctx) }))
  }, [data, log, muscleMap, today, settings.week_start])
  if (!rows) return null
  const current = rows.filter((r) => !r.goal.archived)
  const archived = rows.filter((r) => r.goal.archived)
  return (
    <>
      <section className="section">
        <p>Progress is read from your log and measurements each time, so corrections show up here at once.</p>
        <button type="button" className="btn primary" onClick={() => setEditing('new')}>
          Add goal
        </button>
      </section>
      {current.map(({ goal, p }) => {
        const weekly = goal.metric.startsWith('weekly_')
        const left = goal.due_on ? daysBetween(today, goal.due_on) : null
        return (
          <section className="recs" key={goal.id}>
            <div className="split">
              <h2>{goal.title}</h2>
              <button type="button" className="btn" onClick={() => setEditing(goal)} aria-label={`Edit ${goal.title}`}>
                Edit
              </button>
            </div>
            <dl className="facts">
              <div>
                <dt>{weekly ? 'This week' : goal.metric === 'measurement' ? 'Latest' : 'Best so far'}</dt>
                <dd>{p.current === null ? 'None yet' : goalValue(goal, p.current, units)}</dd>
              </div>
              <div>
                <dt>{goal.direction === 'maintain' ? 'Stay near' : 'Target'}</dt>
                <dd>
                  {goalValue(goal, goal.target, units)}
                  {goal.direction === 'maintain' && goal.tolerance ? ` ± ${goalValue(goal, goal.tolerance, units)}` : ''}
                </dd>
              </div>
              {goal.baseline !== null && !weekly && (
                <div>
                  <dt>Started at</dt>
                  <dd>{goalValue(goal, goal.baseline, units)}</dd>
                </div>
              )}
            </dl>
            {p.fraction !== null && (
              <div
                className="progress"
                role="progressbar"
                aria-label={goal.title}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(p.fraction * 100)}
              >
                <div style={{ width: `${Math.min(100, p.fraction * 100)}%` }} />
              </div>
            )}
            <p className="small">
              {p.reached ? (
                <strong>{goal.direction === 'maintain' ? 'Within your range. ' : weekly ? 'Done for this week. ' : 'Reached. '}</strong>
              ) : (
                ''
              )}
              {goal.source === 'measurement' ? 'From measurements you enter.' : 'From logged results.'}{' '}
              {goal.due_on &&
                (left! >= 0
                  ? `Due ${formatDate(goal.due_on)}, ${left} ${left === 1 ? 'day' : 'days'} left.`
                  : `Was due ${formatDate(goal.due_on)}.`)}
            </p>
            {p.source && (
              <p>
                <Link
                  to={
                    p.source.workoutId ? `/progress/workout/${p.source.workoutId}` : `/progress/measurements?open=${p.source.measurementId}`
                  }
                >
                  Set on {formatDate(p.source.date)}
                </Link>
              </p>
            )}
          </section>
        )
      })}
      {!current.length && (
        <p className="empty muted">No goals yet. You can have several at once, for strength, habits, events or measurements.</p>
      )}
      {archived.length > 0 && (
        <details className="recs">
          <summary>Archived goals ({archived.length})</summary>
          <ul className="rows">
            {archived.map(({ goal }) => (
              <li className="row" key={goal.id}>
                <span className="grow">{goal.title}</span>
                <button type="button" className="btn" onClick={() => void save(db, 'goals', goal.id, { archived: false })}>
                  Bring back
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {editing && (
        <Dialog title={editing === 'new' ? 'Add goal' : 'Edit goal'} onClose={() => setEditing(null)}>
          <GoalForm goal={editing === 'new' ? undefined : editing} log={log} onDone={() => setEditing(null)} />
          {editing !== 'new' && (
            <div className="btns">
              <button
                type="button"
                className="btn"
                onClick={() => void save(db, 'goals', editing.id, { archived: true }).then(() => setEditing(null))}
              >
                Archive
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() => {
                  void remove(db, [{ table: 'goals', id: editing.id }]).then((undo) => notify('Goal deleted.', undo))
                  setEditing(null)
                }}
              >
                Delete
              </button>
            </div>
          )}
        </Dialog>
      )}
    </>
  )
}

function GoalForm({ goal, log, onDone }: { goal?: Goal; log: LoggedExercise[]; onDone: () => void }) {
  const { db, groups, muscleMap, settings, today, notify } = useApp()
  const units = useUnits()
  const exercises = useExercises() ?? []
  const measurements = useLiveQuery(() => db.measurements.toArray(), [db]) ?? []
  const [kind, setKind] = useState(goal?.kind ?? 'strength')
  const [chosen, setMetric] = useState<Metric>((goal?.metric as Metric) ?? 'lift_load')
  const metrics = KINDS[kind]!.metrics
  const metric = metrics.includes(chosen) ? chosen : metrics[0]!
  const [exerciseId, setExercise] = useState(goal?.exercise_id ?? '')
  const [groupId, setGroup] = useState(goal?.group_id ?? '')
  const [measure, setMeasure] = useState(goal?.measurement_kind ?? '')
  const measureKind = measure || (kind === 'weight' ? 'body_weight' : kind === 'mobility' ? 'ankle_flexion' : 'upper_arm')
  const unit = metric === 'measurement' ? inputUnit(measureKind, units.load) : ''
  const time = metric === 'event_time' || metric === 'hold_time' || metric === 'distance_time'
  const out = (v: number | null): number | null => {
    if (v === null) return null
    if (metric === 'lift_load') return round(fromKg(v, units.load), 2)
    if (metric === 'weekly_distance') return round(fromMetres(v, units.distance), 2)
    return metric === 'measurement' ? round(fromCanonical(v, unit), 2) : v
  }
  const into = (v: number): number =>
    metric === 'lift_load'
      ? toKg(v, units.load)
      : metric === 'weekly_distance'
        ? toMetres(v, units.distance)
        : metric === 'measurement'
          ? toCanonical(v, unit)
          : v
  const [target, setTarget] = useState<number | null>(goal ? out(goal.target) : null)
  const [baseline, setBaseline] = useState<number | null>(goal ? out(goal.baseline) : null)
  const [tolerance, setTolerance] = useState<number | null>(goal ? out(goal.tolerance) : 1)
  const [direction, setDirection] = useState(goal?.direction ?? 'increase')
  const [reps, setReps] = useState<number | null>(goal?.min_reps ?? 1)
  const [load, setLoad] = useState<number | null>(goal?.load_kg ? round(fromKg(goal.load_kg, units.load), 2) : null)
  const [distance, setDistance] = useState<number | null>(
    goal?.distance_m ? (metric === 'event_time' ? goal.distance_m : round(fromMetres(goal.distance_m, units.distance), 3)) : null,
  )
  const [due, setDue] = useState(goal?.due_on ?? '')
  const [past, setPast] = useState(goal ? goal.starts_on < goal.created_at.slice(0, 10) : false)
  const [title, setTitle] = useState(goal?.title ?? '')

  const ALLOWED: Partial<Record<Metric, string[]>> = {
    lift_load: ['load_reps', 'attempt', 'event_load', 'carry', 'bodyweight_reps'],
    max_reps: ['load_reps', 'bodyweight_reps', 'reps', 'event_load'],
    hold_time: ['hold', 'mobility'],
    event_time: ['carry', 'event_load', 'distance_time'],
    distance_time: ['distance_time'],
    weekly_distance: ['distance_time'],
  }
  const allowed = ALLOWED[metric]
  const options = allowed ? exercises.filter((e) => allowed.includes(e.tracking)) : []
  const exercise = options.find((e) => e.id === exerciseId)
  const way =
    metric === 'measurement'
      ? direction
      : metric === 'event_time' || metric === 'distance_time' || exercise?.load_basis === 'assisted'
        ? 'decrease'
        : 'increase'
  const show = (v: number) => goalValue({ metric, measurement_kind: measureKind }, into(v), units)
  const auto = (() => {
    if (target === null) return ''
    const what =
      metric === 'weekly_sessions' || metric === 'weekly_sets'
        ? metric === 'weekly_sets'
          ? `, ${groups.find((g) => g.id === groupId)?.common_name ?? ''}`
          : ' a week'
        : ''
    const name = metric === 'measurement' ? measureLabel(measureKind) : (exercise?.name ?? '')
    const over =
      distance && (metric === 'event_time' || metric === 'distance_time')
        ? ` over ${formatNumber(distance)} ${metric === 'event_time' ? 'm' : units.distance}`
        : ''
    return `${name ? `${name} ` : ''}${show(target)}${metric === 'lift_load' && reps && reps > 1 ? ` for ${reps}` : ''}${over}${what}`.slice(
      0,
      120,
    )
  })()

  const submit = async () => {
    if (target === null || (time && target === 0)) return notify('Enter a target first.')
    if (allowed && !exercise) return notify('Choose an exercise first.')
    if (metric === 'weekly_sets' && !groupId) return notify('Choose a muscle first.')
    if ((metric === 'event_time' || metric === 'distance_time') && !distance) return notify('Enter the distance first.')
    const fields: Partial<Fields<'goals'>> = {
      kind,
      metric,
      title: title.trim() || auto,
      exercise_id: exercise?.id ?? null,
      group_id: metric === 'weekly_sets' ? groupId : null,
      measurement_kind: metric === 'measurement' ? measureKind : null,
      min_reps: metric === 'lift_load' ? reps || 1 : null,
      load_kg:
        load !== null && (metric === 'max_reps' || metric === 'event_time' || metric === 'hold_time') ? toKg(load, units.load) : null,
      load_basis: exercise && exercise.load_basis !== 'none' && (metric === 'lift_load' || load !== null) ? exercise.load_basis : null,
      distance_m:
        distance !== null && metric === 'event_time'
          ? distance
          : distance !== null && metric === 'distance_time'
            ? toMetres(distance, units.distance)
            : null,
      target: into(target),
      tolerance: way === 'maintain' ? into(tolerance ?? 0) : null,
      unit:
        metric === 'lift_load'
          ? 'kg'
          : time
            ? 'ms'
            : metric === 'max_reps'
              ? 'reps'
              : metric === 'weekly_distance'
                ? 'm'
                : metric === 'weekly_sessions'
                  ? 'sessions'
                  : metric === 'weekly_sets'
                    ? 'sets'
                    : canonicalUnit(measureKind),
      direction: way,
      source: metric === 'measurement' ? 'measurement' : 'logged',
      starts_on: past ? '2000-01-01' : goal && goal.starts_on > '2000-01-01' ? goal.starts_on : today,
      due_on: due || null,
    }
    // Without a typed starting point, the best result up to now is where the goal starts from.
    const before = goalProgress({ ...draft(db, 'goals', fields), starts_on: '1900-01-01' } as Goal, {
      log,
      measurements,
      muscles: muscleMap,
      today,
      weekStart: settings.week_start,
    })
    fields.baseline = baseline !== null ? into(baseline) : metric.startsWith('weekly_') ? null : before.current
    if (goal) await save(db, 'goals', goal.id, fields)
    else await create(db, 'goals', fields)
    notify('Goal saved.')
    onDone()
  }
  const amount = (value: number | null, onChange: (v: number | null) => void) => (
    <NumberInput
      value={value}
      mode={time ? 'time' : metric === 'max_reps' || metric === 'weekly_sessions' || metric === 'weekly_sets' ? 'integer' : 'decimal'}
      max={time ? 604_800_000 : 100_000}
      onChange={onChange}
    />
  )
  const suffix = time
    ? ', as 1:30'
    : metric === 'lift_load'
      ? `, ${units.load}`
      : metric === 'weekly_distance'
        ? `, ${units.distance}`
        : unit
          ? `, ${UNIT_LABEL[unit]}`
          : ''
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        void submit().catch((x: Error) => notify(x.message))
      }}
    >
      <Field label="Goal" hint={KINDS[kind]!.note}>
        <Select value={kind} onChange={setKind} options={Object.entries(KINDS).map(([k, v]): [string, string] => [k, v.label])} />
      </Field>
      {metrics.length > 1 && (
        <Field label="Measured by">
          <Select value={metric} onChange={setMetric} options={metrics.map((m): [string, string] => [m, METRICS[m]])} />
        </Field>
      )}
      {allowed && (
        <Field label="Exercise">
          <Select
            value={exercise ? exerciseId : ''}
            onChange={setExercise}
            options={[['', 'Choose an exercise'], ...options.map((e): [string, string] => [e.id, e.name])]}
          />
        </Field>
      )}
      {metric === 'weekly_sets' && (
        <Field label="Muscle">
          <Select
            value={groupId}
            onChange={setGroup}
            options={[
              ['', 'Choose a muscle'],
              ...groups.map((g): [string, string] => [g.id, g.common_name]).sort((a, b) => a[1].localeCompare(b[1])),
            ]}
          />
        </Field>
      )}
      {metric === 'measurement' && (
        <div className="pair">
          <Field label="Measurement">
            <Select
              value={measureKind}
              onChange={setMeasure}
              options={Object.entries(MEASURES).map(([k, v]): [string, string] => [k, v.label])}
            />
          </Field>
          <Field label="Direction">
            <Select
              value={direction}
              onChange={setDirection}
              options={{ increase: 'Go up', decrease: 'Go down', maintain: 'Stay the same' }}
            />
          </Field>
        </div>
      )}
      <div className="pair">
        <Field label={`Target${suffix}`}>{amount(target, setTarget)}</Field>
        {way === 'maintain' && <Field label={`Allowed either way${suffix}`}>{amount(tolerance, setTolerance)}</Field>}
        {metric === 'lift_load' && exercise?.tracking !== 'carry' && (
          <Field label="For at least this many reps">
            <NumberInput mode="integer" max={1000} value={reps} onChange={setReps} />
          </Field>
        )}
        {(metric === 'event_time' || metric === 'distance_time') && (
          <Field label={metric === 'event_time' ? 'Distance, metres' : `Distance, ${units.distance}`}>
            <NumberInput max={1_000_000} value={distance} onChange={setDistance} />
          </Field>
        )}
        {(metric === 'event_time' || metric === 'max_reps' || metric === 'hold_time') && exercise && exercise.load_basis !== 'none' && (
          <Field label={`With at least, ${units.load}${exercise.load_basis === 'per_hand' ? ' per hand' : ''}`} hint="Optional.">
            <NumberInput max={5000} value={load} onChange={setLoad} />
          </Field>
        )}
        {!metric.startsWith('weekly_') && (
          <Field label={`Starting point${suffix}`} hint="Leave empty to use your best result so far.">
            {amount(baseline, setBaseline)}
          </Field>
        )}
        <Field label="Due date" hint="Optional.">
          <input type="date" value={due} min={goal ? undefined : today} onChange={(e) => setDue(e.target.value)} />
        </Field>
      </div>
      <Field label="Name" hint={auto && !title ? `Leave empty for "${auto}".` : undefined}>
        <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      {!metric.startsWith('weekly_') && <Check label="Count results from before today" checked={past} onChange={setPast} />}
      <button className="btn primary">Save goal</button>
    </form>
  )
}
