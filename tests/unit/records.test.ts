import { describe, expect, it } from 'vitest'
import { computeRecords, estimateOneRepMax, trend } from '../../src/lib/records.ts'
import { carry, entry } from './build.ts'

const kg = (n: number, reps: number, more = {}) => ({ load_kg: n, load_value: n, reps, ...more })

describe('records', () => {
  it('leaves out warm-ups, missed attempts and unfinished rows', () => {
    const log = [
      entry({}, [kg(200, 5, { kind: 'warmup' }), kg(80, 5), kg(90, 5, { status: 'planned' }), kg(95, 5, { status: 'skipped' })]),
      entry({ exercise_id: 'snatch', tracking: 'attempt' }, [kg(70, 1, { success: true }), kg(75, 1, { success: false })]),
    ]
    expect(computeRecords(log).map((r) => r.value)).toEqual([80, 70])
  })
  it('keeps per-hand carries apart from total loads', () => {
    const walk = { exercise_id: 'x', tracking: 'carry', implement: 'handles' }
    const r = computeRecords([entry(walk, [carry(40, 20, 18_000)]), entry(walk, [carry(180, 20, 25_000, 'total')], '2026-05-05')])
    expect(r.filter((x) => x.kind === 'load').map((x) => x.value)).toEqual([40, 180])
  })
  it('compares carry times only at the same load and distance', () => {
    const walk = { tracking: 'carry' }
    const r = computeRecords([entry(walk, [carry(40, 20, 18_000), carry(40, 20, 17_000), carry(40, 10, 8_000), carry(60, 20, 30_000)])])
    expect(
      r
        .filter((x) => x.kind === 'time')
        .map((x) => x.value)
        .sort((a, b) => a - b),
    ).toEqual([8_000, 17_000, 30_000])
  })
  it('treats less assistance as better', () => {
    const r = computeRecords([
      entry({ tracking: 'bodyweight_reps' }, [kg(20, 8, { load_basis: 'assisted' }), kg(10, 8, { load_basis: 'assisted' })]),
    ])
    expect(r.find((x) => x.kind === 'load')?.value).toBe(10)
  })
  it('keeps the first holder of a tie and forgets deleted sessions', () => {
    const a = entry({}, [kg(80, 5)], '2026-05-01')
    const b = entry({}, [kg(80, 5)], '2026-05-08')
    expect(computeRecords([b, a])[0]?.date).toBe('2026-05-01')
    a.workout.deleted_at = 'now'
    expect(computeRecords([b, a])[0]?.date).toBe('2026-05-08')
  })
  it('adds a total only from made singles in one session', () => {
    const lift = (name: string, sets: object[], date: string) =>
      entry({ exercise_id: name, competition_lift: name, tracking: 'attempt' }, sets, date)
    const made = (n: number) => kg(n, 1, { success: true })
    const log = [
      lift('squat', [made(150), kg(160, 1, { success: false })], '2026-05-01'),
      lift('bench', [made(100)], '2026-05-01'),
      lift('deadlift', [made(180)], '2026-05-01'),
      lift('squat', [made(200)], '2026-05-09'),
    ]
    expect(computeRecords(log).find((r) => r.kind === 'total')?.value).toBe(430)
  })
  it('estimates a one-rep max only in the range where the formula holds', () => {
    expect(estimateOneRepMax(80, 5)).toBeCloseTo(93.33, 2)
    expect(estimateOneRepMax(80, 1)).toBeNull()
    expect(estimateOneRepMax(80, 15)).toBeNull()
  })
  it('draws one trend point per session', () => {
    expect(trend([entry({}, [kg(80, 5), kg(85, 3), kg(100, 5, { kind: 'warmup' })])], 'load').map((p) => p.value)).toEqual([85])
  })
})
