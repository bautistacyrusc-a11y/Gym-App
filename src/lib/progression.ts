import type { SetRow, Target } from '../data/types.ts'
import { formatDuration, formatNumber, formatPace, fromMetres, round, type DistanceUnit } from './units.ts'

/** Kinds that count as planned work. Drops continue another set, and warm-ups prepare for one. */
const PLANNED = ['working', 'backoff', 'failure']
/** This many reps above the top of the range means that the weight is far too light. */
const EASY = 4

/**
 * Double progression: once every set of the last session reached the top of its range, the next step is the
 * planned increment. It is twice that when an all-out last set went far past the range. Back-off sets are
 * lighter on purpose, so only the heavier sets decide the load. Returns it in kg, or null.
 */
export function nextLoad(target: Target, previous: SetRow[] | undefined): number | null {
  const top = target.reps_max ?? target.reps_min
  if (!top || !target.increment_kg || !previous) return null
  const done = previous.filter((s) => PLANNED.includes(s.kind) && s.status === 'done')
  const working = done.filter((s) => s.kind !== 'backoff')
  if (!working.length || done.length < (target.sets ?? 1)) return null
  if (done.some((s) => s.load_kg === null || (s.reps ?? 0) < top || s.success === false)) return null
  const load = Math.max(...working.map((s) => s.load_kg!))
  const last = done.at(-1)!
  const step = target.increment_kg * (target.all_out && last.kind !== 'backoff' && last.reps! >= top + EASY ? 2 : 1)
  // Assistance goes down as strength goes up.
  return working[0]!.load_basis === 'assisted' ? Math.max(0, load - step) : load + step
}

const PUSH = ['straight', 'superset', 'pyramid', 'top_backoff', 'drop']
const BUILDS = ['bodybuilding', 'strength', 'powerlifting', 'calisthenics']
/**
 * How far the last set of an exercise goes. Under a barbell a failed rep can pin someone, so there it stops
 * with one good rep left.
 */
export function allOutFor(e: { tracking: string; discipline: string; implement: string }, method: string): 'full' | 'safe' | null {
  if (!['load_reps', 'bodyweight_reps', 'reps'].includes(e.tracking) || !PUSH.includes(method) || !BUILDS.includes(e.discipline))
    return null
  return e.implement === 'barbell' ? 'safe' : 'full'
}
/** The set that is taken all out: the last planned one that is not a drop or a warm-up. */
export const allOutSet = (target: Target, sets: SetRow[]) =>
  target.all_out ? sets.findLast((s) => PLANNED.includes(s.kind) && s.status !== 'skipped') : undefined

export interface Step {
  label: string
  /** What the person is asked to do. */
  text: string
  values: Partial<Pick<SetRow, 'duration_ms' | 'distance_m' | 'rounds'>>
}
/** Small steps for work that has no weight to add: further, faster, longer or more rounds. */
export function nextSteps(tracking: string, method: string, previous: SetRow[] | undefined, unit: 'km' | 'mi'): Step[] {
  const done = (previous ?? []).filter((s) => PLANNED.includes(s.kind) && s.status === 'done')
  const last = done.at(-1)
  if (!last) return []
  if (tracking === 'hold') {
    if (done.some((s) => !s.duration_ms)) return []
    const ms = Math.min(...done.map((s) => s.duration_ms!)) + 5000
    return [{ label: 'Hold longer', text: formatDuration(ms), values: { duration_ms: ms } }]
  }
  if (tracking === 'rounds') {
    if (done.some((s) => !s.rounds)) return []
    const rounds = Math.floor(Math.min(...done.map((s) => s.rounds!))) + 1
    return [{ label: 'One more round', text: `${rounds} rounds`, values: { rounds } }]
  }
  if (tracking !== 'distance_time' || done.some((s) => !s.distance_m || !s.duration_ms)) return []
  const metres = last.distance_m!
  // The average of all repeats, so one very fast one does not set the bar.
  const ms = done.reduce((a, s) => a + (s.duration_ms! / s.distance_m!) * metres, 0) / done.length
  const quick = Math.floor((ms * 0.98) / 1000) * 1000
  const out: Step[] = []
  if (method !== 'interval') {
    const per = metres / fromMetres(metres, unit as DistanceUnit)
    const far = Math.max(round((metres * 1.1) / per, 1), round(metres / per + 0.1, 1))
    const distance_m = round(far * per, 4)
    const duration_ms = Math.round((ms * distance_m) / metres / 1000) * 1000
    out.push({
      label: 'Go further',
      text: `${formatNumber(far)} ${unit} in ${formatDuration(duration_ms)}`,
      values: { distance_m, duration_ms },
    })
  }
  if (quick > 0)
    out.push({
      label: 'Go faster',
      text: `${formatDuration(quick)}, ${formatPace(quick, metres, unit)}`,
      values: { distance_m: metres, duration_ms: quick },
    })
  return out
}
