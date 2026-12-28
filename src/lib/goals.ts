import type { Goal, Measurement, Muscle } from '../data/types.ts'
import { startOfWeek } from './dates.ts'
import { countSets } from './muscles.ts'
import { countsForRecords, type LoggedExercise } from './records.ts'
import { isWorking } from './training.ts'
import type { MuscleRole } from '../data/types.ts'

export interface GoalProgress {
  /** In canonical units (kg, ms, m, cm). Null until something relevant has been logged. */
  current: number | null
  /** 0 to 1. Null when there is nothing to compare with yet. */
  fraction: number | null
  reached: boolean
  source: { workoutId?: string; measurementId?: string; date: string } | null
}

interface Context {
  log: LoggedExercise[]
  measurements: Measurement[]
  muscles: Map<string, Muscle>
  today: string
  weekStart: number
}

const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.01, b * 0.0005)

/** Goals are worked out from the log every time. Nothing is stored, so edits can never leave them stale. */
export function goalProgress(goal: Goal, ctx: Context): GoalProgress {
  let current: number | null = null
  let source: GoalProgress['source'] = null
  const lower = goal.direction === 'decrease'
  const take = (v: number, s: NonNullable<GoalProgress['source']>) => {
    if (current === null || (lower ? v < current : v > current)) {
      current = v
      source = s
    }
  }
  const log = ctx.log.filter((l) => l.workout.local_date >= goal.starts_on && !l.workout.deleted_at && !l.exercise.deleted_at)
  const week = startOfWeek(ctx.today, ctx.weekStart)

  if (goal.metric === 'measurement') {
    // The latest entry is the current value, not the best one.
    const latest = ctx.measurements
      .filter((m) => m.kind === goal.measurement_kind && !m.deleted_at && m.local_date >= goal.starts_on)
      .sort((a, b) => a.measured_at.localeCompare(b.measured_at))
      .at(-1)
    if (latest) {
      current = latest.value
      source = { measurementId: latest.id, date: latest.local_date }
    }
  } else if (goal.metric === 'weekly_sessions') {
    current = new Set(log.filter((l) => l.workout.local_date >= week && l.sets.some((s) => s.status === 'done')).map((l) => l.workout.id))
      .size
  } else if (goal.metric === 'weekly_sets') {
    const entries = log
      .filter((l) => l.workout.local_date >= week)
      .map((l) => ({ roles: l.exercise.muscles as unknown as MuscleRole[], working: l.sets.filter(isWorking).length }))
    current = countSets(entries, { muscleId: goal.muscle_id ?? undefined, groupId: goal.group_id ?? undefined }, ctx.muscles).direct
  } else if (goal.metric === 'weekly_distance') {
    current = log
      .filter((l) => l.workout.local_date >= week && l.exercise.exercise_id === goal.exercise_id)
      .flatMap((l) => l.sets.filter(isWorking))
      .reduce((sum, s) => sum + (s.distance_m ?? 0), 0)
  } else {
    for (const l of log) {
      if (l.exercise.exercise_id !== goal.exercise_id) continue
      for (const s of l.sets) {
        if (!countsForRecords(s) || (goal.load_basis && s.load_basis !== goal.load_basis)) continue
        const at = { workoutId: l.workout.id, date: l.workout.local_date }
        const loadOk =
          goal.load_kg === null ||
          (s.load_kg !== null && (s.load_basis === 'assisted' ? s.load_kg <= goal.load_kg + 0.01 : s.load_kg >= goal.load_kg - 0.01))
        if (goal.metric === 'lift_load') {
          if (s.load_kg !== null && (s.reps ?? 0) >= (goal.min_reps ?? 1)) take(s.load_kg, at)
        } else if (goal.metric === 'max_reps') {
          if (s.reps && loadOk) take(s.reps, at)
        } else if (goal.metric === 'hold_time') {
          if (s.duration_ms && loadOk) take(s.duration_ms, at)
        } else if (s.duration_ms && s.distance_m && goal.distance_m !== null && near(s.distance_m, goal.distance_m) && loadOk) {
          take(s.duration_ms, at)
        }
      }
    }
  }
  return { current, source, ...compare(goal, current) }
}

function compare(goal: Goal, current: number | null): { fraction: number | null; reached: boolean } {
  if (current === null) return { fraction: null, reached: false }
  if (goal.direction === 'maintain') {
    const ok = Math.abs(current - goal.target) <= (goal.tolerance ?? 0) + 1e-6
    return { fraction: ok ? 1 : null, reached: ok }
  }
  const reached = goal.direction === 'increase' ? current >= goal.target - 1e-6 : current <= goal.target + 1e-6
  if (reached) return { fraction: 1, reached }
  if (goal.metric.startsWith('weekly_')) return { fraction: goal.target ? current / goal.target : null, reached }
  if (goal.baseline === null || goal.baseline === goal.target) return { fraction: null, reached }
  return { fraction: Math.min(1, Math.max(0, (current - goal.baseline) / (goal.target - goal.baseline))), reached }
}
