/** What someone does without weights: how far, how fast, how long and how much of it each week. */
import { addDays, startOfWeek } from './dates.ts'
import { countsForRecords, type LoggedExercise } from './records.ts'

/** A pace over a shorter distance than this is a sprint, not endurance. */
const PACE_FROM = 1000
interface Best {
  value: number
  date: string
  workoutId: string
}
export interface Cardio {
  name: string
  exerciseId: string | null
  tracking: string
  /** Metres. */
  far?: Best
  /** Milliseconds for a metre, over a kilometre or more. */
  pace?: Best
  hold?: Best
  rounds?: Best
  /** Metres of work this week and last week. */
  week: number
  before: number
  /** When the latest session started. */
  last: string
}

export function cardio(log: LoggedExercise[], today: string, weekStart: number): Cardio[] {
  const out = new Map<string, Cardio>()
  const week = startOfWeek(today, weekStart)
  const before = addDays(week, -7)
  for (const { workout, exercise: e, sets } of log) {
    if (!['distance_time', 'hold', 'rounds'].includes(e.tracking)) continue
    const key = `${e.exercise_id ?? e.exercise_name}|${e.tracking}`
    for (const s of sets) {
      // A hold with weight or help is another exercise, so only plain ones are compared here.
      if (!countsForRecords(s) || (e.tracking === 'hold' && s.load_kg)) continue
      const row = out.get(key) ?? {
        name: e.exercise_name,
        exerciseId: e.exercise_id,
        tracking: e.tracking,
        week: 0,
        before: 0,
        last: '',
      }
      out.set(key, row)
      row.last = workout.started_at
      const best = (was: Best | undefined, value: number, lower = false): Best =>
        was && (lower ? was.value <= value : was.value >= value) ? was : { value, date: workout.local_date, workoutId: workout.id }
      if (e.tracking === 'hold' && s.duration_ms) row.hold = best(row.hold, s.duration_ms)
      if (e.tracking === 'rounds' && s.rounds) row.rounds = best(row.rounds, s.rounds)
      if (e.tracking === 'distance_time' && s.distance_m) {
        row.far = best(row.far, s.distance_m)
        if (s.duration_ms && s.distance_m >= PACE_FROM) row.pace = best(row.pace, s.duration_ms / s.distance_m, true)
        if (workout.local_date >= week) row.week += s.distance_m
        else if (workout.local_date >= before) row.before += s.distance_m
      }
    }
  }
  return [...out.values()].filter((r) => r.far || r.hold || r.rounds).sort((a, b) => b.last.localeCompare(a.last))
}
