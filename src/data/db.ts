import Dexie, { type Table } from 'dexie'
import type { Local, Muscle, MuscleGroup, SyncTable } from './types.ts'

export interface RestTimer {
  /** Everything else is derived from this timestamp, so a locked screen or reload loses nothing. */
  endsAt: number
  totalMs: number
  label: string
  workoutId: string
  muted: boolean
  kind: 'rest' | 'work'
  /** Set for "every minute" clocks: the length of one interval. */
  intervalMs?: number
}

/** One IndexedDB database per account, so accounts on a shared device never see each other's drafts. */
export class LocalDb extends Dexie {
  profiles!: Table<Local<'profiles'>, string>
  user_settings!: Table<Local<'user_settings'>, string>
  exercises!: Table<Local<'exercises'>, string>
  exercise_muscles!: Table<Local<'exercise_muscles'>, string>
  programs!: Table<Local<'programs'>, string>
  routines!: Table<Local<'routines'>, string>
  routine_exercises!: Table<Local<'routine_exercises'>, string>
  workouts!: Table<Local<'workouts'>, string>
  scheduled_sessions!: Table<Local<'scheduled_sessions'>, string>
  workout_exercises!: Table<Local<'workout_exercises'>, string>
  sets!: Table<Local<'sets'>, string>
  measurements!: Table<Local<'measurements'>, string>
  goals!: Table<Local<'goals'>, string>
  foods!: Table<Local<'foods'>, string>
  food_entries!: Table<Local<'food_entries'>, string>
  saved_meals!: Table<Local<'saved_meals'>, string>
  muscles!: Table<Muscle, string>
  muscle_groups!: Table<MuscleGroup, string>
  meta!: Table<{ key: string; value: unknown }, string>

  readonly userId: string
  constructor(userId: string) {
    super(LocalDb.nameFor(userId))
    this.userId = userId
    this.version(1).stores({
      profiles: 'id, _state',
      user_settings: 'id, _state',
      exercises: 'id, _state',
      exercise_muscles: 'id, exercise_id, _state',
      programs: 'id, _state',
      routines: 'id, program_id, _state',
      routine_exercises: 'id, routine_id, _state',
      workouts: 'id, status, local_date, _state',
      scheduled_sessions: 'id, scheduled_on, program_id, routine_id, workout_id, _state',
      workout_exercises: 'id, workout_id, exercise_id, _state',
      sets: 'id, workout_exercise_id, _state',
      measurements: 'id, kind, _state',
      goals: 'id, _state',
      muscles: 'id',
      muscle_groups: 'id',
      meta: 'key',
    })
    this.version(2).stores({
      foods: 'id, _state',
      food_entries: 'id, local_date, _state',
      saved_meals: 'id, _state',
    })
  }
  static nameFor(userId: string) {
    return `gymlog-${userId}`
  }
  synced<T extends SyncTable>(name: T): Table<Local<T>, string> {
    return this.table(name)
  }
}
