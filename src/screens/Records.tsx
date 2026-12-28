import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import type { Settings } from '../data/types.ts'
import { formatDate } from '../lib/dates.ts'
import { groupBy } from '../lib/group.ts'
import { computeRecords, countsForRecords, estimateOneRepMax, type LoggedExercise, type PersonalRecord } from '../lib/records.ts'
import { plain } from '../lib/search.ts'
import { formatSet } from '../lib/training.ts'
import { formatNumber, fromKg, type LoadUnit } from '../lib/units.ts'
import { useUnits } from '../shell/hooks.ts'
import { Field } from '../ui/Fields.tsx'

export function recordValue(r: PersonalRecord, s: Pick<Settings, 'load_unit' | 'distance_unit'>): string {
  const units = { load: s.load_unit as LoadUnit, distance: s.distance_unit as 'km' | 'mi' }
  return r.set ? formatSet(r.set, r.tracking, units) : `${formatNumber(fromKg(r.value, units.load), 1)} ${units.load}`
}

/** Best estimate per lift, from normal two-handed barbell, dumbbell or machine sets only. */
function estimates(log: LoggedExercise[]) {
  const best = new Map<string, { name: string; kg: number; from: LoggedExercise; set: LoggedExercise['sets'][number] }>()
  for (const l of log) {
    if (l.exercise.tracking !== 'load_reps') continue
    for (const set of l.sets) {
      if (!countsForRecords(set) || set.load_kg === null || !set.reps) continue
      const kg = estimateOneRepMax(set.load_kg, set.reps)
      const key = `${l.exercise.exercise_id ?? l.exercise.exercise_name}|${set.load_basis}`
      if (kg && kg > (best.get(key)?.kg ?? 0)) best.set(key, { name: l.exercise.exercise_name, kg, from: l, set })
    }
  }
  return [...best.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function Records({ log }: { log: LoggedExercise[] }) {
  const units = useUnits()
  const [q, setQ] = useState('')
  const records = useMemo(() => computeRecords(log), [log])
  const guesses = useMemo(() => estimates(log), [log])
  if (!records.length)
    return (
      <div className="empty">
        <p>Your best lifts show up here after your first workout.</p>
        <Link className="btn" to="/">
          Go to today
        </Link>
      </div>
    )
  const match = (name: string) => plain(name).includes(plain(q))
  const groups = [...groupBy(records, (r) => r.exerciseKey).values()]
    .filter((g) => match(g[0]!.exerciseName))
    .sort((a, b) => a[0]!.exerciseName.localeCompare(b[0]!.exerciseName))
  const shownGuesses = guesses.filter((g) => match(g.name))
  return (
    <>
      <div className="filters">
        <Field label="Search exercises">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        </Field>
        <details>
          <summary>How this is worked out</summary>
          <p>
            A record is the best finished set among sets that are alike: same exercise, same meaning of the load (per hand, total, added or
            assisted), same implement, one side or both, and the same reps or distance. Warm-ups, skipped sets and missed attempts never
            count. Meet totals add the best made single of each lift from one session. Records are read from your log each time, so
            correcting or deleting a session corrects them too.
          </p>
        </details>
      </div>
      {groups.map((g) => (
        <section className="recs" key={g[0]!.exerciseKey}>
          <h2>{g[0]!.exerciseName}</h2>
          <ul className="rows">
            {g
              .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }))
              .map((r) => (
                <li key={r.key}>
                  <Link className="row" to={`/progress/workout/${r.workoutId}`}>
                    <span className="grow">
                      {r.label}
                      <br />
                      <span className="muted small">{formatDate(r.date)}</span>
                    </span>
                    <span className="num end">{recordValue(r, { load_unit: units.load, distance_unit: units.distance })}</span>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
      {!groups.length && <p className="empty">No records match.</p>}
      {shownGuesses.length > 0 && (
        <section className="recs">
          <h2>Your estimated max for one rep</h2>
          <details>
            <summary>These are guesses, not lifts you have made</summary>
            <p>
              Formula (Epley): load × (1 + reps ÷ 30). It is only used for sets of 2 to 10 reps, assumes the set was close to your limit,
              and can be off by several percent, more so for isolation work.
            </p>
          </details>
          <ul className="rows">
            {shownGuesses.map((g) => (
              <li key={`${g.name}${g.set.load_basis}`}>
                <Link className="row" to={`/progress/workout/${g.from.workout.id}`}>
                  <span className="grow">
                    {g.name}
                    <br />
                    <span className="muted small">from {formatSet(g.set, 'load_reps', units)}</span>
                  </span>
                  <span className="num end">
                    about {formatNumber(fromKg(g.kg, units.load), 1)} {units.load}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
