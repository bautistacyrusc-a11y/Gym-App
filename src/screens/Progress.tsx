import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import { alive } from '../data/repo.ts'
import type { MuscleRole } from '../data/types.ts'
import { formatDate, startOfWeek } from '../lib/dates.ts'
import { groupBy } from '../lib/group.ts'
import { displayMeasure, inputUnit, measureLabel, UNIT_LABEL } from '../lib/measure.ts'
import { countSets } from '../lib/muscles.ts'
import { likeKey, trend, TREND_METRICS, type LoggedExercise, type TrendMetric } from '../lib/records.ts'
import { distanceUnitFor, formatSet, isWorking, loadLabel } from '../lib/training.ts'
import { formatClock, formatNumber, formatTimer, fromKg, fromMetres, round } from '../lib/units.ts'
import { Page, Tabs } from '../shell/Page.tsx'
import { useLog, useUnits } from '../shell/hooks.ts'
import { Field, Select } from '../ui/Fields.tsx'
import { Calendar } from './Calendar.tsx'
import { ChartTable, LineChart, type ChartPoint } from './Chart.tsx'
import { Goals } from './Goals.tsx'
import { LimitsToday } from './Limits.tsx'
import { Measurements } from './Measurements.tsx'
import { Icon } from '../ui/Icon.tsx'
import { PlusRow } from './Plus.tsx'
import { RolePicture } from './Pictures.tsx'
import { Records } from './Records.tsx'
import { ToolsLink } from './Tools.tsx'
import { MuscleCounts } from './Workout.tsx'

const TABS = [
  ['history', 'Workouts'],
  ['records', 'Best'],
  ['trends', 'Charts'],
  ['measurements', 'Body'],
  ['goals', 'Goals'],
] as const

export function Progress() {
  const { tab } = useParams()
  const log = useLog()
  if (!TABS.some(([k]) => k === tab)) return <Navigate to="/progress/history" replace />
  return (
    <Page title="Progress" desk="full">
      <Tabs label="Progress sections" root="/progress" tabs={TABS} current={tab} />
      {log &&
        (tab === 'history' ? (
          <History log={log} />
        ) : tab === 'records' ? (
          <>
            <LimitsToday />
            <Records log={log} />
            <ToolsLink />
          </>
        ) : tab === 'trends' ? (
          <>
            <WorkloadLink />
            <Trends log={log} />
          </>
        ) : tab === 'measurements' ? (
          <Measurements />
        ) : (
          <Goals log={log} />
        ))}
    </Page>
  )
}

function WorkloadLink() {
  const { plus } = useApp()
  if (!plus.has) return <PlusRow feature="workload">Muscle workload trends</PlusRow>
  return (
    <Link className="plusrow" to="/workload">
      <Icon name="chart" />
      <span>Muscle workload trends</span>
      <Icon name="next" size={18} />
    </Link>
  )
}

const month = (date: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(`${date}T00:00:00Z`))

function History({ log }: { log: LoggedExercise[] }) {
  const { db } = useApp()
  const [shown, setShown] = useState(40)
  const workouts = useLiveQuery(
    async () =>
      alive(await db.workouts.where('status').equals('finished').toArray()).sort((a, b) => b.started_at.localeCompare(a.started_at)),
    [db],
  )
  const by = useMemo(() => groupBy(log, (l) => l.workout.id), [log])
  if (!workouts) return null
  if (!workouts.length)
    return (
      <div className="empty">
        <p>Your finished workouts show up here.</p>
        <Link className="btn" to="/">
          Go to today
        </Link>
      </div>
    )
  const months = groupBy(workouts.slice(0, shown), (w) => month(w.local_date))
  return (
    <>
      <Calendar workouts={workouts} />
      {[...months].map(([name, list]) => (
        <section key={name}>
          <h2 className="listhead">{name}</h2>
          <ul className="rows">
            {list.map((w) => {
              const entries = by.get(w.id) ?? []
              const sets = entries.reduce((n, e) => n + e.sets.filter(isWorking).length, 0)
              return (
                <li key={w.id}>
                  <Link className="row" to={`/progress/workout/${w.id}`}>
                    <span className="grow">
                      <span className="split">
                        <strong>{w.name}</strong>
                        <span className="muted small">{formatDate(w.local_date)}</span>
                      </span>
                      <span className="film" aria-hidden="true">
                        {entries.slice(0, 5).map((e) => (
                          <RolePicture
                            key={e.exercise.id}
                            name={e.exercise.exercise_name}
                            roles={e.exercise.muscles as unknown as MuscleRole[]}
                          />
                        ))}
                      </span>
                      <span className="muted small block">
                        {sets} {sets === 1 ? 'set' : 'sets'}
                        {entries.length ? `. ${entries.map((e) => e.exercise.exercise_name).join(', ')}` : ', no exercises'}
                      </span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      {workouts.length > shown && (
        <button type="button" className="btn" onClick={() => setShown(shown + 40)}>
          Show older sessions
        </button>
      )}
    </>
  )
}

/** The latest value, and how far it is from the first point drawn. The date says what it is compared with. */
function Change({ points, format }: { points: ChartPoint[]; format: (v: number) => string }) {
  const first = points[0]!
  const last = points.at(-1)!
  const diff = Math.round((last.value - first.value) * 1000) / 1000
  return (
    <p className="change">
      <span className="figure">{format(last.value)}</span>
      <span className="muted small">
        Latest, {formatDate(last.date)}.
        {points.length > 1 &&
          (diff
            ? ` ${diff > 0 ? '+' : '−'}${format(Math.abs(diff))} since ${formatDate(first.date)}.`
            : ` Same as on ${formatDate(first.date)}.`)}
      </span>
    </p>
  )
}

const METRIC_LABEL: Record<TrendMetric, string> = {
  load: 'Load',
  reps: 'Reps',
  duration: 'Time',
  distance: 'Distance',
  pace: 'Pace',
  rounds: 'Rounds',
}

function Trends({ log }: { log: LoggedExercise[] }) {
  const { db, settings, groups, muscleMap, today } = useApp()
  const units = useUnits()
  const [params, setParams] = useSearchParams()
  const measurements = useLiveQuery(
    async () => alive(await db.measurements.toArray()).sort((a, b) => a.measured_at.localeCompare(b.measured_at)),
    [db],
  )
  const exercises = useMemo(() => {
    const m = new Map<string, { name: string; tracking: string; count: number }>()
    for (const l of log) {
      const key = `${l.exercise.exercise_id ?? l.exercise.exercise_name}~${l.exercise.tracking}`
      if (!l.sets.some(isWorking)) continue
      m.set(key, { name: l.exercise.exercise_name, tracking: l.exercise.tracking, count: (m.get(key)?.count ?? 0) + 1 })
    }
    return [...m].sort((a, b) => a[1].name.localeCompare(b[1].name))
  }, [log])
  if (!measurements) return null
  const kinds = [...new Set(measurements.map((m) => m.kind))].sort()
  if (!exercises.length && !kinds.length)
    return (
      <div className="empty">
        <p>Charts show up here after your first workout or body measurement.</p>
      </div>
    )
  const busiest = [...exercises].sort((a, b) => b[1].count - a[1].count)[0]
  const wanted = params.get('of') ?? ''
  const of =
    exercises.some(([k]) => k === wanted) || kinds.some((k) => `measure:${k}` === wanted)
      ? wanted
      : busiest
        ? busiest[0]
        : `measure:${kinds[0]}`
  const set = (p: Record<string, string>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(p))
      if (v) next.set(k, v)
      else next.delete(k)
    setParams(next, { replace: true })
  }

  let points: ChartPoint[]
  let heading: string
  let format: (v: number) => string = (v) => formatNumber(v)
  let suffix = ''
  let controls = null
  if (of.startsWith('measure:')) {
    const kind = of.slice(8)
    const unit = inputUnit(kind, units.load)
    heading = `${measureLabel(kind)}, ${UNIT_LABEL[unit]}`
    suffix = ` ${UNIT_LABEL[unit]}`
    points = measurements
      .filter((m) => m.kind === kind)
      .map((m) => {
        const value = displayMeasure(m, unit)
        return {
          id: m.id,
          date: m.local_date,
          value,
          text: `${formatNumber(value)} ${UNIT_LABEL[unit]}`,
          to: `/progress/measurements?open=${m.id}`,
        }
      })
  } else {
    const tracking = exercises.find(([k]) => k === of)![1].tracking
    const mine = log.filter((l) => `${l.exercise.exercise_id ?? l.exercise.exercise_name}~${l.exercise.tracking}` === of)
    // Per hand and total, or two implements, are never drawn as one line.
    const variants = new Map<string, string>()
    for (const l of mine)
      for (const s of l.sets.filter(isWorking))
        variants.set(
          likeKey(l.exercise, s),
          [
            loadLabel(s.load_basis, units.load),
            l.exercise.implement,
            s.side === 'left' || s.side === 'right' ? 'one side' : '',
            s.implement_count ? `${s.implement_count} implements` : '',
          ]
            .filter(Boolean)
            .join(', '),
        )
    const metrics = TREND_METRICS[tracking] ?? ['load']
    const metric = (metrics.includes(params.get('metric') as TrendMetric) ? params.get('metric') : metrics[0]) as TrendMetric
    const like = variants.has(params.get('like') ?? '') ? params.get('like')! : [...variants.keys()][0]!
    let data = trend(mine, metric, like)
    // Carry and event times only compare at the same distance, so the latest distance is used.
    const latest = data.at(-1)?.set.distance_m
    const fixed = metric === 'duration' && (tracking === 'carry' || tracking === 'distance_time') && latest
    if (fixed) data = data.filter((p) => p.set.distance_m && Math.abs(p.set.distance_m - latest) < 1)
    const u = distanceUnitFor(tracking, units.distance)
    const convert: Record<TrendMetric, (v: number) => number> = {
      load: (v) => round(fromKg(v, units.load), 1),
      reps: (v) => v,
      duration: (v) => v / 1000,
      distance: (v) => round(fromMetres(v, u), 2),
      pace: (v) => v * (units.distance === 'mi' ? 1.609344 : 1),
      rounds: (v) => v,
    }
    heading = {
      load: `Best load, ${variants.get(like) ?? ''}`,
      reps: 'Best reps',
      duration: fixed ? `Best time over ${formatNumber(fromMetres(latest, u))} ${u}` : 'Longest time',
      distance: `Longest distance, ${u}`,
      pace: `Best pace per ${units.distance}`,
      rounds: 'Most rounds',
    }[metric]
    suffix = { load: ` ${units.load}`, reps: ' reps', duration: '', distance: ` ${u}`, pace: ` per ${units.distance}`, rounds: ' rounds' }[
      metric
    ]
    if (metric === 'duration') format = (v) => formatClock(Math.round(v * 10) * 100)
    if (metric === 'pace') format = (v) => formatTimer(v * 1000)
    points = data.map((p) => ({
      id: `${p.workoutId}${p.set.id}`,
      date: p.date,
      value: convert[metric](p.value),
      text: formatSet(p.set, tracking, units),
      to: `/progress/workout/${p.workoutId}`,
    }))
    controls = (
      <div className="pair">
        {metrics.length > 1 && (
          <Field label="Measure">
            <Select
              value={metric}
              onChange={(v) => set({ metric: v })}
              options={metrics.map((m): [string, string] => [m, METRIC_LABEL[m]])}
            />
          </Field>
        )}
        {variants.size > 1 && (
          <Field label="Compare">
            <Select value={like} onChange={(v) => set({ like: v })} options={[...variants]} />
          </Field>
        )}
      </div>
    )
  }
  const week = startOfWeek(today, settings.week_start)
  const entries = log
    .filter((l) => l.workout.local_date >= week)
    .map((l) => ({ roles: l.exercise.muscles as unknown as MuscleRole[], working: l.sets.filter(isWorking).length }))
  const rows = groups
    .map((g) => ({ id: g.id, name: g.common_name, ...countSets(entries, { groupId: g.id }, muscleMap) }))
    .filter((r) => r.direct || r.indirect)
  return (
    <>
      <section className="section">
        <Field label="Show">
          <select value={of} onChange={(e) => set({ of: e.target.value, metric: '', like: '' })}>
            {exercises.length > 0 && (
              <optgroup label="Exercises">
                {exercises.map(([k, e]) => (
                  <option key={k} value={k}>
                    {e.name}
                  </option>
                ))}
              </optgroup>
            )}
            {kinds.length > 0 && (
              <optgroup label="Measurements you entered">
                {kinds.map((k) => (
                  <option key={k} value={`measure:${k}`}>
                    {measureLabel(k)}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </Field>
        {controls}
        {points.length ? (
          <>
            <h2>{heading}</h2>
            <Change points={points} format={(v) => format(v) + suffix} />
            <LineChart points={points} label={heading} format={format} />
            <ChartTable points={points} heading={heading} />
          </>
        ) : (
          <p className="muted">Nothing to draw for this choice yet.</p>
        )}
      </section>
      {rows.length > 0 && (
        <section className="section">
          <h2>Muscles this week</h2>
          <MuscleCounts rows={rows.sort((a, b) => b.direct - a.direct || b.indirect - a.indirect)} />
        </section>
      )}
    </>
  )
}
