import { addDays } from '../lib/dates.ts'
import { groupBy } from '../lib/group.ts'
import { countsForRecords, type LoggedExercise } from '../lib/records.ts'
import { maxOf, type Lift } from '../lib/weights.ts'
import type { LocalDb } from './db.ts'
import { alive, byPosition } from './repo.ts'
import type { Exercise, MuscleRole, RoutineExercise, SetRow, WorkoutExercise } from './types.ts'

export interface LoadedExercise {
  exercise: WorkoutExercise
  sets: SetRow[]
}

export async function workoutDetail(db: LocalDb, workoutId: string): Promise<LoadedExercise[]> {
  const exercises = byPosition(alive(await db.workout_exercises.where('workout_id').equals(workoutId).toArray()))
  const sets = alive(
    await db.sets
      .where('workout_exercise_id')
      .anyOf(exercises.map((e) => e.id))
      .toArray(),
  )
  const by = groupBy(sets, (s) => s.workout_exercise_id)
  return exercises.map((exercise) => ({ exercise, sets: byPosition(by.get(exercise.id) ?? []) }))
}

/** All finished work, oldest first. The basis for records, trends, goals and muscle history. */
export async function loadLog(db: LocalDb): Promise<LoggedExercise[]> {
  const [workouts, exercises, sets] = await Promise.all([db.workouts.toArray(), db.workout_exercises.toArray(), db.sets.toArray()])
  const finished = new Map(
    alive(workouts)
      .filter((w) => w.status === 'finished')
      .map((w) => [w.id, w]),
  )
  const by = groupBy(alive(sets), (s) => s.workout_exercise_id)
  return alive(exercises)
    .filter((e) => finished.has(e.workout_id))
    .map((exercise) => ({ workout: finished.get(exercise.workout_id)!, exercise, sets: byPosition(by.get(exercise.id) ?? []) }))
    .sort((a, b) => a.workout.started_at.localeCompare(b.workout.started_at) || a.exercise.position - b.exercise.position)
}

/** The last finished session that contained this exercise with the same way of measuring it. Easy days count only when there is no other. */
export async function previousPerformance(
  db: LocalDb,
  match: {
    exerciseId: string
    tracking: string
    basis: string
    implement: string
    /** Sessions over a similar distance come first, so an easy run does not start from the long one. */
    distance?: number | null
  },
  before?: { startedAt: string; workoutId: string },
): Promise<{ date: string; startedAt: string; sets: SetRow[]; workoutId: string } | null> {
  const entries = alive(await db.workout_exercises.where('exercise_id').equals(match.exerciseId).toArray()).filter(
    (e) => e.tracking === match.tracking && e.load_basis === match.basis && e.implement === match.implement,
  )
  const workouts = await db.workouts.bulkGet([...new Set(entries.map((e) => e.workout_id))])
  const candidates = workouts
    .filter(
      (w) => w && !w.deleted_at && w.status === 'finished' && w.id !== before?.workoutId && (!before || w.started_at < before.startedAt),
    )
    .sort((a, b) => b!.started_at.localeCompare(a!.started_at))
  const near = (m: number | null) => m !== null && m > match.distance! / 1.5 && m < match.distance! * 1.5
  let other = null
  let light = null
  for (const w of candidates) {
    const ids = entries.filter((e) => e.workout_id === w!.id).map((e) => e.id)
    const sets = byPosition(alive(await db.sets.where('workout_exercise_id').anyOf(ids).toArray()).filter((s) => s.status === 'done'))
    if (!sets.length) continue
    const found = { date: w!.local_date, startedAt: w!.started_at, sets, workoutId: w!.id }
    if ((w!.plan as { light?: boolean } | null)?.light) {
      light ??= found
      continue
    }
    if (!match.distance || match.tracking !== 'distance_time' || sets.some((s) => near(s.distance_m))) return found
    other ??= found
  }
  return other ?? light
}

export async function rolesOf(db: LocalDb, exerciseId: string): Promise<MuscleRole[]> {
  return alive(await db.exercise_muscles.where('exercise_id').equals(exerciseId).toArray()).map((r) => ({
    muscle_id: r.muscle_id,
    group_id: r.group_id,
    role: r.role as MuscleRole['role'],
  }))
}

export interface RoutineLine {
  line: RoutineExercise
  exercise: Exercise
}
export async function routineLines(db: LocalDb, routineId: string): Promise<RoutineLine[]> {
  const lines = byPosition(alive(await db.routine_exercises.where('routine_id').equals(routineId).toArray()))
  const exercises = await db.exercises.bulkGet(lines.map((l) => l.exercise_id))
  return lines.flatMap((line, i) => (exercises[i] ? [{ line, exercise: exercises[i] }] : []))
}

/** Heaviest plain working set of the last session with this exercise, or the plan's own weight if that was set later. */
export async function plannedLoads(db: LocalDb, lines: RoutineLine[]): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  for (const { line, exercise } of lines) {
    const last = await previousPerformance(db, {
      exerciseId: exercise.id,
      tracking: exercise.tracking,
      basis: exercise.load_basis,
      implement: exercise.implement,
    })
    const planned = line.load_kg != null && (!last || (line.load_set_at ?? '') > last.startedAt) ? line.load_kg : null
    const load = planned ?? Math.max(0, ...(last?.sets ?? []).filter((s) => s.kind === 'working').map((s) => s.load_kg ?? 0))
    if (load) out.set(line.id, load)
  }
  return out
}

/** The logged set of up to 10 reps that says most about each main lift. */
export async function bestLifts(db: LocalDb): Promise<Partial<Record<Lift, { kg: number; reps: number }>>> {
  const out: Partial<Record<Lift, { kg: number; reps: number }>> = {}
  for (const { exercise, sets } of await loadLog(db)) {
    const lift = exercise.competition_lift as Lift | null
    if (lift !== 'squat' && lift !== 'bench' && lift !== 'deadlift') continue
    for (const s of sets) {
      if (!countsForRecords(s) || !s.load_kg || !s.reps || s.reps > 10) continue
      const best = out[lift]
      if (!best || maxOf(s.load_kg, s.reps) > maxOf(best.kg, best.reps)) out[lift] = { kg: s.load_kg, reps: s.reps }
    }
  }
  return out
}

/** Older sets say little about today. */
const RECENT_DAYS = 90
export interface Limit {
  kg: number
  /** The logged set it is worked out from. Missing when the person entered the number. */
  from?: { kg: number; reps: number; date: string; workoutId: string; exercise: string }
  /** The heaviest single rep or set that was really lifted, at any time. */
  lifted?: number
}
/** What each main lift can do now: the best recent set, or the entered number while that is higher. */
export async function limits(db: LocalDb, today: string): Promise<Partial<Record<Lift, Limit>>> {
  const out: Partial<Record<Lift, Limit>> = {}
  const profile = alive(await db.profiles.toArray())[0]
  const typed = { squat: profile?.max_squat_kg, bench: profile?.max_bench_kg, deadlift: profile?.max_deadlift_kg }
  for (const lift of Object.keys(typed) as Lift[]) if (typed[lift]) out[lift] = { kg: typed[lift] }
  const since = addDays(today, -RECENT_DAYS)
  const lifted: Partial<Record<Lift, number>> = {}
  for (const { workout, exercise, sets } of await loadLog(db)) {
    const lift = exercise.competition_lift as Lift | null
    if (lift !== 'squat' && lift !== 'bench' && lift !== 'deadlift') continue
    for (const s of sets) {
      if (!countsForRecords(s) || !s.load_kg || !s.reps) continue
      lifted[lift] = Math.max(lifted[lift] ?? 0, s.load_kg)
      const kg = maxOf(s.load_kg, s.reps)
      if (s.reps <= 10 && workout.local_date >= since && kg >= (out[lift]?.kg ?? 0))
        out[lift] = {
          kg,
          from: { kg: s.load_kg, reps: s.reps, date: workout.local_date, workoutId: workout.id, exercise: exercise.exercise_name },
        }
    }
  }
  for (const lift of Object.keys(out) as Lift[]) out[lift]!.lifted = lifted[lift]
  return out
}

export async function latestBodyWeight(db: LocalDb): Promise<number | null> {
  const rows = alive(await db.measurements.toArray()).filter((m) => m.kind === 'body_weight')
  return rows.sort((a, b) => a.measured_at.localeCompare(b.measured_at)).at(-1)?.value ?? null
}

export async function programRoutines(db: LocalDb, programId: string) {
  return byPosition(alive(await db.routines.where('program_id').equals(programId).toArray()))
}

export const isOwn = (row: { user_id: string | null }) => row.user_id !== null
