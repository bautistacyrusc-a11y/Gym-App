import { describe, expect, it } from 'vitest'
import { programs } from '../../data/programs.ts'
import { guessFives, liftFor, loadable, maxOf, platesFor, startingLoad, warmups } from '../../src/lib/weights.ts'
import { readTsv } from '../../tools/seed/tsv.ts'

const squat = { name: 'Back squat', implement: 'barbell' }
const line = { reps_min: 3, reps_max: 5, target_rir: 1 }

describe('starting weights', () => {
  it('come from the lift, the reps and what is left over, rounded down', () => {
    // 100 kg × 5 is about 116.7 kg once. Six possible reps are 97.2 kg.
    expect(startingLoad(squat, line, { squat: maxOf(100, 5) }, 'kg')).toBe(95)
    expect(
      startingLoad({ name: 'Lateral raise', implement: 'dumbbells' }, { reps_min: 12, reps_max: 20, target_rir: 1 }, { bench: 100 }, 'kg'),
    ).toBe(6)
  })
  it('never exceed the set they were worked out from', () => {
    for (const kg of [40, 62.5, 100, 180]) expect(startingLoad(squat, line, { squat: maxOf(kg, 5) }, 'kg')!).toBeLessThanOrEqual(kg)
  })
  it('stay empty without a matching lift', () => {
    expect(startingLoad(squat, line, { bench: 100 }, 'kg')).toBeNull()
    expect(startingLoad({ name: 'Pull-up', implement: '' }, line, { bench: 100 }, 'kg')).toBeNull()
  })
  it('can be loaded in pounds too', () => {
    expect(loadable(100, 'barbell', 'lb') / 0.45359237).toBeCloseTo(220, 3)
  })
  it('a guess is lighter for a beginner and never below the bar', () => {
    const [a, b] = [guessFives(75, 'beginner', 'male', 'kg'), guessFives(75, 'intermediate', 'male', 'kg')]
    for (const k of ['squat', 'bench', 'deadlift'] as const) expect(a[k]).toBeLessThan(b[k])
    expect(guessFives(45, 'beginner', 'female', 'kg').bench).toBe(20)
  })
  it('warm-ups climb and stay below the working weight', () => {
    expect(warmups(100, 3, 'barbell', 'kg')).toEqual([
      { kg: 40, reps: 8 },
      { kg: 60, reps: 5 },
      { kg: 80, reps: 2 },
    ])
    expect(warmups(30, 3, 'barbell', 'kg').map((w) => w.kg)).toEqual([20, 20, 22.5])
  })
})

describe('plates', () => {
  it('add up to the weight on the bar', () => {
    expect(platesFor(100, 'kg')).toEqual([25, 15])
    expect(platesFor(82.5, 'kg')).toEqual([25, 5, 1.25])
    expect(platesFor(20, 'kg')).toEqual([])
    expect(platesFor(225 * 0.45359237, 'lb')).toEqual([45, 45])
    for (let kg = 20; kg <= 300; kg += 2.5) expect(platesFor(kg, 'kg')!.reduce((a, b) => a + 2 * b, 20)).toBeCloseTo(kg, 6)
  })
  it('say nothing when the bar is too heavy or no plates fit', () => {
    expect(platesFor(15, 'kg')).toBeNull()
    expect(platesFor(21, 'kg')).toBeNull()
  })
})

it('every loaded exercise in the six-day plan gets a weight', () => {
  const plan = programs.find((p) => p.name === 'Power and muscle')!
  expect(plan.sessions).toHaveLength(6)
  const catalog = new Map(readTsv('exercises.tsv').map((e) => [e.name, e]))
  for (const s of plan.sessions)
    for (const l of s.lines) {
      const name = l.split('|')[0]!.trim()
      if (catalog.get(name)!.tracking === 'load_reps') expect(liftFor(name), name).toBeDefined()
    }
})
