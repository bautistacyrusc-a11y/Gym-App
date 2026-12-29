import { describe, expect, it } from 'vitest'
import { cardio } from '../../src/lib/cardio.ts'
import { allOutFor, allOutSet, nextLoad, nextSteps } from '../../src/lib/progression.ts'
import { planHints } from '../../src/lib/training.ts'
import { attempts, nextGoal } from '../../src/lib/weights.ts'
import { entry, set } from './build.ts'

const did = (kind: string, load_kg: number, reps: number) => set({ kind, load_kg, load_basis: 'total', reps })
const run = (km: number, min: number) => set({ distance_m: km * 1000, duration_ms: min * 60_000 })

describe('all-out sets', () => {
  const ex = (o = {}) => ({ tracking: 'load_reps', discipline: 'bodybuilding', implement: 'dumbbells', ...o })
  it('go to the end where failing is harmless and stop one rep short under a barbell', () => {
    expect(allOutFor(ex(), 'straight')).toBe('full')
    expect(allOutFor(ex({ implement: 'barbell' }), 'straight')).toBe('safe')
  })
  it('stay out of competition lifts, timed work, weightlifting and mobility', () => {
    expect(allOutFor(ex({ tracking: 'attempt' }), 'attempts')).toBeNull()
    expect(allOutFor(ex({ tracking: 'hold' }), 'hold')).toBeNull()
    expect(allOutFor(ex({ discipline: 'olympic_weightlifting' }), 'straight')).toBeNull()
    expect(allOutFor(ex(), 'emom')).toBeNull()
  })
  it('are the last planned set, not a drop or a warm-up', () => {
    const sets = ['warmup', 'working', 'working', 'drop'].map((kind) => set({ kind }))
    expect(allOutSet({ all_out: 'full' }, sets)).toBe(sets[2])
    expect(allOutSet({}, sets)).toBeUndefined()
  })
  it('replace the advice to hold back on the last set', () => {
    const hints = planHints({ sets: 3, reps_min: 8, reps_max: 12, target_rir: 2, all_out: 'full' } as never).join(' ')
    expect(hints).toContain('First sets: stop when you could still do about 2 more.')
    expect(hints).toContain('Last set: go until you cannot do another good rep.')
  })
})

describe('more weight', () => {
  const target = { sets: 3, reps_min: 6, reps_max: 8, increment_kg: 2.5, all_out: 'full' as const }
  it('goes up twice as fast after far more reps than planned in the last set', () => {
    expect(nextLoad(target, [did('working', 50, 8), did('working', 50, 8), did('working', 50, 9)])).toBe(52.5)
    expect(nextLoad(target, [did('working', 50, 8), did('working', 50, 8), did('working', 50, 12)])).toBe(55)
  })
  it('follows the heavy set when lighter sets come after it', () => {
    expect(nextLoad(target, [did('working', 100, 8), did('backoff', 90, 8), did('backoff', 90, 12)])).toBe(102.5)
    expect(nextLoad(target, [did('working', 100, 8), did('backoff', 90, 7), did('backoff', 90, 8)])).toBeNull()
  })
})

describe('small steps without weight', () => {
  it('offers a longer or a faster run', () => {
    expect(nextSteps('distance_time', 'straight', [run(5, 30)], 'km')).toEqual([
      { label: 'Go further', text: '5.5 km in 33:00', values: { distance_m: 5500, duration_ms: 33 * 60_000 } },
      { label: 'Go faster', text: expect.stringMatching(/^29:24/), values: { distance_m: 5000, duration_ms: 29.4 * 60_000 } },
    ])
  })
  it('keeps the distance of intervals', () =>
    expect(nextSteps('distance_time', 'interval', [run(0.4, 2), run(0.4, 2.2)], 'km').map((s) => s.label)).toEqual(['Go faster']))
  it('works in miles', () =>
    expect(nextSteps('distance_time', 'straight', [set({ distance_m: 1609.344, duration_ms: 600_000 })], 'mi')[0]!.text).toMatch(
      /^1\.1 mi/,
    ))
  it('adds five seconds to a hold and one round', () => {
    expect(nextSteps('hold', 'hold', [set({ duration_ms: 30_000 }), set({ duration_ms: 25_000 })], 'km')[0]!.values).toEqual({
      duration_ms: 30_000,
    })
    expect(nextSteps('rounds', 'amrap', [set({ rounds: 7 })], 'km')[0]!.values).toEqual({ rounds: 8 })
  })
  it('says nothing without a finished session', () => {
    expect(nextSteps('distance_time', 'straight', undefined, 'km')).toEqual([])
    expect(nextSteps('distance_time', 'straight', [set({ distance_m: 5000, status: 'planned' })], 'km')).toEqual([])
    expect(nextSteps('load_reps', 'straight', [did('working', 50, 8)], 'km')).toEqual([])
  })
})

it('sums up endurance per exercise and leaves sprints out of the pace', () => {
  const e = { exercise_id: 'run', exercise_name: 'Run', tracking: 'distance_time' }
  const log = [
    entry(e, [run(8, 48)], '2026-05-01'),
    entry(e, [run(5, 27), run(0.1, 0.3)], '2026-05-05'),
    entry({ exercise_id: 'plank', exercise_name: 'Plank', tracking: 'hold' }, [
      { duration_ms: 60_000 },
      { duration_ms: 90_000, load_kg: 10 },
    ]),
  ]
  const [first, plank] = cardio(log, '2026-05-06', 1)
  expect(first).toMatchObject({ name: 'Run', far: { value: 8000 }, pace: { value: 324, date: '2026-05-05' }, week: 5100, before: 8000 })
  expect(plank!.hold!.value).toBe(60_000)
})

describe('limits', () => {
  it('test singles climb to just above the limit', () => {
    expect(attempts(100, 'kg')).toEqual([90, 95, 102.5])
    for (const kg of [20, 47, 83, 260]) {
      const [a, b, c] = attempts(kg, 'kg')
      expect(a < b && b < c && c > kg).toBe(true)
    }
  })
  it('the next goal is about 5% more and can be loaded', () => expect(nextGoal(116.7, 'kg')).toBe(125))
})
