import type { SetRow, Target } from '../data/types.ts'

/**
 * Double progression: once every working set of the last session reached the top of its range, the
 * next step is the planned increment. Returns the suggested load in kg, or null.
 */
export function nextLoad(target: Target, previous: SetRow[] | undefined): number | null {
  const top = target.reps_max ?? target.reps_min
  if (!top || !target.increment_kg || !previous) return null
  const working = previous.filter((s) => s.kind === 'working' && s.status === 'done')
  if (working.length < (target.sets ?? 1) || working.some((s) => s.load_kg === null || (s.reps ?? 0) < top || s.success === false))
    return null
  const load = Math.max(...working.map((s) => s.load_kg!))
  // Assistance goes down as strength goes up.
  return working[0]!.load_basis === 'assisted' ? Math.max(0, load - target.increment_kg) : load + target.increment_kg
}
