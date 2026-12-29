import type { Rows } from './rows.ts'

/** Tables that sync per row. The order matters: parents are pushed before their children. */
export const SYNC_TABLES = [
  'profiles',
  'user_settings',
  'exercises',
  'exercise_muscles',
  'programs',
  'routines',
  'routine_exercises',
  'workouts',
  'scheduled_sessions',
  'workout_exercises',
  'sets',
  'measurements',
  'goals',
  'foods',
  'food_entries',
  'saved_meals',
] as const
export type SyncTable = (typeof SYNC_TABLES)[number]
export type ServerRow<T extends SyncTable> = Rows[T]

export type SyncState = 'synced' | 'pending' | 'conflict' | 'error'
export interface LocalMeta {
  _state: SyncState
  /** Mutation ids already sent, so a lost response is recognised instead of applied twice. */
  _sent: string[]
  _error?: string
  _server?: Record<string, unknown>
}
export type Local<T extends SyncTable> = ServerRow<T> & LocalMeta

export type Muscle = Rows['muscles']
export type MuscleGroup = Rows['muscle_groups']
export type Exercise = Local<'exercises'>
export type ExerciseMuscle = Local<'exercise_muscles'>
export type Program = Local<'programs'>
export type Routine = Local<'routines'>
export type RoutineExercise = Local<'routine_exercises'>
export type Workout = Local<'workouts'>
export type ScheduledSession = Local<'scheduled_sessions'>
export type WorkoutExercise = Local<'workout_exercises'>
export type SetRow = Local<'sets'>
export type Measurement = Local<'measurements'>
export type Goal = Local<'goals'>
export type OwnFood = Local<'foods'>
export type FoodEntry = Local<'food_entries'>
export type SavedMeal = Local<'saved_meals'>
export type Settings = Local<'user_settings'>
export type Profile = Local<'profiles'>

export type Tracking =
  'load_reps' | 'bodyweight_reps' | 'reps' | 'hold' | 'carry' | 'event_load' | 'attempt' | 'distance_time' | 'rounds' | 'mobility'
export type LoadBasis = 'total' | 'per_hand' | 'added' | 'assisted' | 'none'
export type Role = 'primary' | 'assisting'
/** Muscle roles as copied onto a workout exercise. */
export interface MuscleRole {
  muscle_id: string | null
  group_id: string | null
  role: Role
}
export interface Target {
  sets?: number
  reps_min?: number | null
  reps_max?: number | null
  duration_seconds?: number | null
  distance_m?: number | null
  interval_seconds?: number | null
  target_rir?: number | null
  tempo?: string
  /** The last set goes on until no good rep is left, or until one is left where failing is dangerous. */
  all_out?: 'full' | 'safe' | null
  increment_kg?: number | null
  notes?: string
}
