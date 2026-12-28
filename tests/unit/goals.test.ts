import { expect, it } from 'vitest'
import type { Measurement, Muscle } from '../../src/data/types.ts'
import { goalProgress } from '../../src/lib/goals.ts'
import type { LoggedExercise } from '../../src/lib/records.ts'
import { carry, entry, goal } from './build.ts'

const muscles = new Map([['pec', { id: 'pec', group_id: 'chest' } as Muscle]])
const ctx = (log: LoggedExercise[], measurements: Partial<Measurement>[] = []) => ({
  log,
  measurements: measurements as Measurement[],
  muscles,
  today: '2026-05-06',
  weekStart: 1,
})
const lift = goal({ metric: 'lift_load', exercise_id: 'bench', target: 100, min_reps: 5, baseline: 80, load_basis: 'total' })
const kg = (n: number, reps: number) => ({ load_kg: n, reps })

it('follows an edit and a deletion', () => {
  const a = entry({}, [kg(80, 5)], '2026-05-01')
  const b = entry({}, [kg(90, 5)], '2026-05-04')
  expect(goalProgress(lift, ctx([a, b]))).toMatchObject({ current: 90, fraction: 0.5, reached: false, source: { workoutId: '2026-05-04' } })
  b.sets[0]!.load_kg = 100
  expect(goalProgress(lift, ctx([a, b]))).toMatchObject({ current: 100, reached: true })
  b.workout.deleted_at = 'now'
  expect(goalProgress(lift, ctx([a, b]))).toMatchObject({ current: 80, reached: false })
})
it('needs the agreed reps', () => expect(goalProgress(lift, ctx([entry({}, [kg(120, 3)])])).current).toBeNull())
it('counts an event time only over its own distance and at least its load', () => {
  const g = goal({
    metric: 'event_time',
    exercise_id: 'bench',
    distance_m: 20,
    load_kg: 40,
    load_basis: 'per_hand',
    target: 15_000,
    direction: 'decrease',
  })
  const sets = [carry(40, 20, 18_000), carry(30, 20, 12_000), carry(40, 10, 7_000), carry(80, 20, 11_000, 'total')]
  expect(goalProgress(g, ctx([entry({ tracking: 'carry' }, sets)])).current).toBe(18_000)
})
it('counts sessions and direct sets in the current week only', () => {
  const roles = [{ muscle_id: null, group_id: 'chest', role: 'primary' }]
  const log = [
    entry({ muscles: roles }, [kg(80, 5), { ...kg(40, 5), kind: 'warmup' }], '2026-05-04'),
    entry({ muscles: [{ ...roles[0]!, role: 'assisting' }] }, [kg(80, 5)], '2026-05-05'),
    entry({ muscles: roles }, [kg(80, 5)], '2026-05-03'),
  ]
  expect(goalProgress(goal({ metric: 'weekly_sessions', target: 3 }), ctx(log)).current).toBe(2)
  expect(goalProgress(goal({ metric: 'weekly_sets', group_id: 'chest', target: 10 }), ctx(log)).current).toBe(1)
})
it('reads body weight from the latest entry, not the best one', () => {
  const g = goal({ metric: 'measurement', measurement_kind: 'body_weight', target: 80, tolerance: 1, direction: 'maintain' })
  const m = (value: number, d: string) => ({ kind: 'body_weight', value, local_date: d, measured_at: `${d}T08:00:00Z`, deleted_at: null })
  expect(goalProgress(g, ctx([], [m(80.5, '2026-05-01'), m(82, '2026-05-02')]))).toMatchObject({ current: 82, reached: false })
  expect(goalProgress(g, ctx([], [m(82, '2026-05-01'), m(80.5, '2026-05-02')])).reached).toBe(true)
})
