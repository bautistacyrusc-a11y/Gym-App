import type { LocalDb } from '../../src/data/db.ts'
import { draft, type Fields } from '../../src/data/repo.ts'
import type { Goal, SetRow } from '../../src/data/types.ts'
import type { LoggedExercise } from '../../src/lib/records.ts'

const db = { userId: 'user' } as LocalDb

export const set = (f: Partial<Fields<'sets'>>): SetRow => draft(db, 'sets', { status: 'done', ...f })
export function entry(
  exercise: Partial<Fields<'workout_exercises'>>,
  sets: Partial<Fields<'sets'>>[],
  date = '2026-05-04',
  workoutId = date,
): LoggedExercise {
  return {
    workout: draft(db, 'workouts', { id: workoutId, status: 'finished', local_date: date, started_at: `${date}T10:00:00.000Z` }),
    exercise: draft(db, 'workout_exercises', {
      exercise_id: 'bench',
      exercise_name: 'Bench press',
      tracking: 'load_reps',
      implement: 'barbell',
      ...exercise,
    }),
    sets: sets.map(set),
  }
}
export const goal = (f: Partial<Fields<'goals'>>): Goal =>
  draft(db, 'goals', { direction: 'increase', starts_on: '2026-01-01', source: 'logged', ...f })
export const carry = (kg: number, metres: number, ms: number, basis = 'per_hand') => ({
  load_kg: kg,
  load_value: kg,
  load_basis: basis,
  distance_m: metres,
  distance_value: metres,
  duration_ms: ms,
})
