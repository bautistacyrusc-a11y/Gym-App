/** Works out a starting weight for each exercise of a plan from three lifts, and which plates make it up. */
import { fromKg, round, toKg, type LoadUnit } from './units.ts'

export const LIFTS = { squat: 'Squat', bench: 'Bench press', deadlift: 'Deadlift' } as const
export type Lift = keyof typeof LIFTS
/** The exercise that stands for each lift in goals and tests. */
export const MAIN: Record<Lift, string> = { squat: 'Back squat', bench: 'Bench press', deadlift: 'Conventional deadlift' }
/** The most a person could lift once, in kg. Estimated, unless a single was entered. */
export type Maxes = Partial<Record<Lift, number>>

/** Epley, as under Records, but also for a single. */
export const maxOf = (kg: number, reps: number) => (reps <= 1 ? kg : kg * (1 + reps / 30))
const forReps = (max: number, reps: number) => (reps <= 1 ? max : max / (1 + reps / 30))

/** Rough shares of a main lift. People and machines differ, so these are places to start, not standards. */
const SHARES: Record<string, [Lift, number]> = {
  'Back squat': ['squat', 1],
  'Paused squat': ['squat', 0.88],
  'Front squat': ['squat', 0.78],
  'Hack squat': ['squat', 0.8],
  'Leg press': ['squat', 1.4],
  'Leg extension': ['squat', 0.45],
  'Bulgarian split squat': ['squat', 0.18],
  'Walking lunge': ['squat', 0.16],
  'Standing calf raise': ['squat', 0.7],
  'Seated calf raise': ['squat', 0.4],
  'Conventional deadlift': ['deadlift', 1],
  'Sumo deadlift': ['deadlift', 1],
  'Trap-bar deadlift': ['deadlift', 1],
  'Romanian deadlift': ['deadlift', 0.7],
  'Dumbbell Romanian deadlift': ['deadlift', 0.27],
  'Hip thrust': ['deadlift', 0.85],
  'Lying leg curl': ['deadlift', 0.3],
  'Seated leg curl': ['deadlift', 0.33],
  'Bench press': ['bench', 1],
  'Paused bench press': ['bench', 0.93],
  'Close-grip bench press': ['bench', 0.88],
  'Incline bench press': ['bench', 0.78],
  'Overhead press': ['bench', 0.6],
  'Dumbbell bench press': ['bench', 0.38],
  'Incline dumbbell press': ['bench', 0.32],
  'Dumbbell shoulder press': ['bench', 0.26],
  'Machine chest press': ['bench', 0.85],
  'Cable fly': ['bench', 0.13],
  'Pec deck': ['bench', 0.5],
  'Lateral raise': ['bench', 0.11],
  'Rear delt fly': ['bench', 0.1],
  'Face pull': ['bench', 0.3],
  'Barbell row': ['bench', 0.8],
  'Dumbbell row': ['bench', 0.36],
  'Lat pulldown': ['bench', 0.75],
  'Seated cable row': ['bench', 0.75],
  'Chest-supported row': ['bench', 0.7],
  'Barbell curl': ['bench', 0.38],
  'Dumbbell curl': ['bench', 0.16],
  'Hammer curl': ['bench', 0.18],
  'Triceps pushdown': ['bench', 0.36],
  'Overhead triceps extension': ['bench', 0.28],
  'Lying triceps extension': ['bench', 0.36],
  'Cable crunch': ['bench', 0.45],
}
export const liftFor = (exercise: string): Lift | undefined => SHARES[exercise]?.[0]

const STEP: Record<string, Record<LoadUnit, number>> = {
  dumbbells: { kg: 2, lb: 5 },
  dumbbell: { kg: 2, lb: 5 },
  cable: { kg: 2.5, lb: 5 },
}
const OTHER: Record<LoadUnit, number> = { kg: 2.5, lb: 5 }
export const BAR: Record<LoadUnit, number> = { kg: 20, lb: 45 }

/** Rounds down to a weight that can be loaded, because starting light is easy to correct. Returns kg. */
export function loadable(kg: number, implement: string, unit: LoadUnit): number {
  const step = (STEP[implement] ?? OTHER)[unit]
  return toKg(Math.max(step, Math.floor(fromKg(kg, unit) / step + 1e-6) * step), unit)
}

export interface Planned {
  reps_min: number | null
  reps_max: number | null
  target_rir: number | null
}
/** The weight for the top of the rep range with the planned reps left over. Null when there is nothing to go by. */
export function startingLoad(exercise: { name: string; implement: string }, line: Planned, maxes: Maxes, unit: LoadUnit): number | null {
  const share = SHARES[exercise.name]
  const max = share && maxes[share[0]]
  const reps = line.reps_max ?? line.reps_min
  if (!share || !max || !reps) return null
  return loadable(forReps(max * share[1], reps + (line.target_rir ?? 2)), exercise.implement, unit)
}

/** Three singles for a test: a safe one, one just under the limit and one just above it. Each is a real step up. */
export function attempts(maxKg: number, unit: LoadUnit): [number, number, number] {
  const step = toKg(OTHER[unit], unit)
  const first = loadable(maxKg * 0.9, 'barbell', unit)
  const second = Math.max(first + step, loadable(maxKg * 0.97, 'barbell', unit))
  return [first, second, Math.max(second + step, toKg(Math.ceil((fromKg(maxKg, unit) * 1.01) / OTHER[unit]) * OTHER[unit], unit))]
}
/** A goal that is close enough to reach in one block of training: a twentieth more, rounded up. */
export function nextGoal(maxKg: number, unit: LoadUnit): number {
  const step = OTHER[unit]
  return toKg(Math.ceil((fromKg(maxKg, unit) * 1.05) / step) * step, unit)
}

/** Warm-ups climb toward the working weight while the reps go down. */
export function warmups(kg: number, count: number, implement: string, unit: LoadUnit): { kg: number; reps: number }[] {
  const steps = [[], [0.6], [0.5, 0.75], [0.4, 0.6, 0.8]][count] ?? Array.from({ length: count }, (_, i) => 0.4 + (0.45 * i) / (count - 1))
  const bar = implement === 'barbell' ? toKg(BAR[unit], unit) : 0
  return steps.map((share, i) => ({
    kg: Math.min(kg, Math.max(bar, loadable(kg * share, implement, unit))),
    reps: Math.max(2, 8 - i * 3),
  }))
}

const PLATES: Record<LoadUnit, number[]> = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] }
/** Plates for one side of the bar, heaviest first. Null when the bar alone is heavier or no set of plates fits. */
export function platesFor(kg: number, unit: LoadUnit): number[] | null {
  let left = round((fromKg(kg, unit) - BAR[unit]) / 2, 3)
  if (left < 0) return null
  const out: number[] = []
  for (const p of PLATES[unit])
    while (left >= p - 1e-3) {
      out.push(p)
      left = round(left - p, 3)
    }
  return left > 0.01 ? null : out
}

/** Careful one-rep maxes as a share of body weight, for people who have never tested a lift. */
const GUESS: Record<string, Record<Lift, number>> = {
  beginner: { squat: 0.7, bench: 0.5, deadlift: 0.9 },
  intermediate: { squat: 1.15, bench: 0.85, deadlift: 1.4 },
  advanced: { squat: 1.5, bench: 1.15, deadlift: 1.85 },
}
const FEMALE: Record<Lift, number> = { squat: 0.75, bench: 0.6, deadlift: 0.75 }
/** A guess at what someone could lift five times, in kg. */
export function guessFives(bodyKg: number, experience: string, sex: 'male' | 'female', unit: LoadUnit): Record<Lift, number> {
  const share = GUESS[experience] ?? GUESS.beginner!
  const one = (l: Lift) =>
    Math.max(toKg(BAR[unit], unit), loadable(forReps(bodyKg * share[l] * (sex === 'female' ? FEMALE[l] : 1), 5), 'barbell', unit))
  return { squat: one('squat'), bench: one('bench'), deadlift: one('deadlift') }
}
