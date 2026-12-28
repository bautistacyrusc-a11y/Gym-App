import type { SetRow, Workout, WorkoutExercise } from '../data/types.ts'
import { groupBy } from './group.ts'
import { round } from './units.ts'

export interface LoggedExercise {
  workout: Workout
  exercise: WorkoutExercise
  sets: SetRow[]
}

export type RecordKind = 'load' | 'reps' | 'time' | 'distance' | 'hold' | 'rounds' | 'total'
export interface PersonalRecord {
  /** Two results compete only when this key is identical. */
  key: string
  kind: RecordKind
  exerciseKey: string
  exerciseName: string
  label: string
  value: number
  better: 'higher' | 'lower'
  set: SetRow | null
  tracking: string
  workoutId: string
  date: string
}

/** Records never mix exercises, load conventions (per hand, total, added, assisted), implements or sides. */
export function likeKey(e: WorkoutExercise, s: SetRow): string {
  const side = s.side === 'left' || s.side === 'right' ? 'one-side' : 'both'
  return [e.exercise_id ?? e.exercise_name, s.load_basis, e.implement, side, s.implement_count ?? ''].join('|')
}

/** Warm-ups, missed attempts and unfinished rows never set a record. */
export const countsForRecords = (s: SetRow) => s.status === 'done' && s.kind !== 'warmup' && s.success !== false && !s.deleted_at

type Candidate = Omit<PersonalRecord, 'exerciseName' | 'exerciseKey' | 'set' | 'tracking' | 'workoutId' | 'date'>

function candidates(e: WorkoutExercise, s: SetRow): Candidate[] {
  const like = likeKey(e, s)
  const out: Candidate[] = []
  const load = s.load_kg
  // With assistance, less help is the better result.
  const loadBetter = s.load_basis === 'assisted' ? 'lower' : 'higher'
  switch (e.tracking) {
    case 'load_reps':
    case 'attempt':
    case 'event_load':
      if (load !== null && s.reps) {
        const extra = [s.height_cm !== null ? `h${s.height_cm}` : '', s.sequence].filter(Boolean).join('|')
        const note = [s.height_cm !== null ? `at ${s.height_cm} cm` : '', s.sequence].filter(Boolean).join(', ')
        out.push({
          key: `load|${like}|r${s.reps}|${extra}`,
          kind: 'load',
          label: `Heaviest ${s.reps === 1 ? 'single' : `set of ${s.reps}`}${note ? ` ${note}` : ''}`,
          value: load,
          better: loadBetter,
        })
      }
      break
    case 'bodyweight_reps':
    case 'reps':
      if (s.reps) {
        const l = load ?? 0
        out.push({
          key: `reps|${like}|${round(l, 2)}`,
          kind: 'reps',
          label: l ? 'Most reps at this load' : 'Most reps',
          value: s.reps,
          better: 'higher',
        })
        if (l)
          out.push({
            key: `load|${like}|r${s.reps}`,
            kind: 'load',
            label: `${loadBetter === 'lower' ? 'Least assistance' : 'Most added load'} for ${s.reps}`,
            value: l,
            better: loadBetter,
          })
      }
      break
    case 'hold':
    case 'mobility':
      if (s.duration_ms)
        out.push({
          key: `hold|${like}|${round(load ?? 0, 2)}`,
          kind: 'hold',
          label: load ? 'Longest hold at this load' : 'Longest hold',
          value: s.duration_ms,
          better: 'higher',
        })
      break
    case 'carry':
      if (load !== null && s.distance_m) {
        const d = round(s.distance_m, 1)
        out.push({ key: `load|${like}|d${d}`, kind: 'load', label: `Heaviest over ${d} m`, value: load, better: 'higher' })
        if (s.duration_ms)
          out.push({
            key: `time|${like}|d${d}|${round(load, 2)}`,
            kind: 'time',
            label: `Fastest ${d} m at this load`,
            value: s.duration_ms,
            better: 'lower',
          })
      }
      break
    case 'distance_time':
      if (s.distance_m) {
        out.push({ key: `distance|${like}`, kind: 'distance', label: 'Longest distance', value: s.distance_m, better: 'higher' })
        if (s.duration_ms)
          out.push({
            key: `time|${like}|d${round(s.distance_m, 0)}`,
            kind: 'time',
            label: 'Fastest over this distance',
            value: s.duration_ms,
            better: 'lower',
          })
      }
      break
    case 'rounds':
      if (s.rounds)
        out.push({
          key: `rounds|${like}|${s.work_seconds ?? ''}|${s.interval_rest_seconds ?? ''}`,
          kind: 'rounds',
          label: 'Most rounds',
          value: s.rounds,
          better: 'higher',
        })
  }
  return out
}

const beats = (a: number, b: number, better: 'higher' | 'lower') => (better === 'higher' ? a > b : a < b)

/** Always computed from the current log, so correcting or deleting a workout corrects the records. */
export function computeRecords(log: LoggedExercise[]): PersonalRecord[] {
  const best = new Map<string, PersonalRecord>()
  const sorted = [...log].sort((a, b) => a.workout.started_at.localeCompare(b.workout.started_at))
  for (const { workout, exercise, sets } of sorted) {
    if (workout.deleted_at || exercise.deleted_at) continue
    for (const set of sets) {
      if (!countsForRecords(set)) continue
      for (const c of candidates(exercise, set)) {
        const held = best.get(c.key)
        if (held && !beats(c.value, held.value, c.better)) continue
        best.set(c.key, {
          ...c,
          exerciseKey: exercise.exercise_id ?? exercise.exercise_name,
          exerciseName: exercise.exercise_name,
          tracking: exercise.tracking,
          set,
          workoutId: workout.id,
          date: workout.local_date,
        })
      }
    }
  }
  for (const total of meetTotals(sorted)) {
    const held = best.get(total.key)
    if (!held || total.value > held.value) best.set(total.key, total)
  }
  return [...best.values()]
}

const MEETS = [
  { name: 'Powerlifting total', lifts: ['squat', 'bench', 'deadlift'] },
  { name: 'Weightlifting total', lifts: ['snatch', 'clean_and_jerk'] },
]
/** Best made single of each lift, all from one session and all logged as attempts. */
export function meetTotals(log: LoggedExercise[]): PersonalRecord[] {
  const out: PersonalRecord[] = []
  const sessions = groupBy(
    log.filter((l) => l.exercise.tracking === 'attempt' && l.exercise.competition_lift && !l.workout.deleted_at && !l.exercise.deleted_at),
    (l) => l.workout.id,
  )
  for (const entries of sessions.values())
    for (const meet of MEETS) {
      const bests = meet.lifts.map((lift) =>
        Math.max(
          0,
          ...entries
            .filter((l) => l.exercise.competition_lift === lift)
            .flatMap((l) => l.sets)
            .filter((s) => countsForRecords(s) && s.success === true && s.reps === 1 && !s.sequence)
            .map((s) => s.load_kg ?? 0),
        ),
      )
      if (bests.some((b) => b === 0)) continue
      out.push({
        key: `total|${meet.name}`,
        kind: 'total',
        exerciseKey: meet.name,
        exerciseName: meet.name,
        label: 'Best total from one session',
        value: bests.reduce((a, b) => a + b, 0),
        better: 'higher',
        set: null,
        tracking: 'attempt',
        workoutId: entries[0]!.workout.id,
        date: entries[0]!.workout.local_date,
      })
    }
  return out
}

/** Epley: load × (1 + reps ÷ 30). Only offered for 2 to 10 reps, where the error stays moderate. */
export function estimateOneRepMax(loadKg: number, reps: number): number | null {
  return reps >= 2 && reps <= 10 ? loadKg * (1 + reps / 30) : null
}

export interface TrendPoint {
  date: string
  value: number
  workoutId: string
  set: SetRow
}
export type TrendMetric = 'load' | 'reps' | 'duration' | 'distance' | 'pace' | 'rounds'
export const TREND_METRICS: Record<string, TrendMetric[]> = {
  load_reps: ['load', 'reps'],
  attempt: ['load'],
  event_load: ['load', 'reps'],
  bodyweight_reps: ['reps', 'load'],
  reps: ['reps'],
  hold: ['duration'],
  carry: ['load', 'duration', 'distance'],
  distance_time: ['pace', 'distance', 'duration'],
  rounds: ['rounds'],
  mobility: ['duration', 'reps'],
}
/** Best counted set per workout. Carry times are only compared at one load and distance. */
export function trend(log: LoggedExercise[], metric: TrendMetric, like?: string): TrendPoint[] {
  const out: TrendPoint[] = []
  for (const { workout, exercise, sets } of log) {
    if (workout.deleted_at || exercise.deleted_at) continue
    let best: TrendPoint | null = null
    for (const set of sets) {
      if (!countsForRecords(set) || (like && likeKey(exercise, set) !== like)) continue
      const v =
        metric === 'load'
          ? set.load_kg
          : metric === 'reps'
            ? set.reps
            : metric === 'duration'
              ? set.duration_ms
              : metric === 'distance'
                ? set.distance_m
                : metric === 'rounds'
                  ? set.rounds
                  : set.distance_m && set.duration_ms
                    ? set.duration_ms / set.distance_m
                    : null
      if (v === null || v === undefined) continue
      const lower =
        metric === 'pace' ||
        (metric === 'duration' && exercise.tracking === 'carry') ||
        (metric === 'load' && set.load_basis === 'assisted')
      if (!best || beats(v, best.value, lower ? 'lower' : 'higher'))
        best = { date: workout.local_date, value: v, workoutId: workout.id, set }
    }
    if (best) out.push(best)
  }
  return out.sort((a, b) => a.date.localeCompare(b.date))
}
