import { describe, expect, it } from 'vitest'
import type { Goal, Profile, Program } from '../../src/data/types.ts'
import { addDays } from '../../src/lib/dates.ts'
import { guide, journey, keepAt, lightest, speedOf, targetFor, weekOf } from '../../src/lib/food.ts'
import { forDays, suggestPrograms } from '../../src/lib/suggest.ts'
import { outlook } from '../../src/lib/outlook.ts'
import catalog from '../../worker/catalog.json'

const first = '2026-06-01'
const eat = (...kcal: (number | null)[]) =>
  kcal.flatMap((k, i) => (k === null ? [] : [{ local_date: addDays(first, i), kcal: k, protein_g: 100 }]))
const week = (today: string, ...kcal: (number | null)[]) => weekOf(eat(...kcal), { first, today, target: 2000, floor: 1500 })

describe('a week of calories', () => {
  it('lets days over and days under cancel out', () => {
    const w = week('2026-06-08', 2600, 2500, 1700, 1700, 1800, 1900, 1800)
    expect(w).toMatchObject({ over: 1100, under: 1100, balance: 0, counted: 7, average: 2000, kcal: 14000, rest: null })
  })
  it('counts neither a day without food nor an unfinished one', () => {
    const w = week('2026-06-04', 2300, null, 1900, 400)
    expect(w).toMatchObject({ over: 300, under: 100, balance: 200, counted: 2, logged: 3, average: 2100 })
    // Thursday is still open, so four days share the 200.
    expect(w.rest).toEqual({ days: 4, kcal: 1950, gentle: false })
  })
  it('counts today once it is over', () => {
    const w = week('2026-06-03', 2000, 2000, 2400)
    expect(w).toMatchObject({ balance: 400, counted: 3 })
    expect(w.rest).toEqual({ days: 4, kcal: 1900, gentle: false })
  })
  it('never asks anyone to starve or stuff themselves for one bad day', () => {
    expect(week('2026-06-07', 5000, 2000, 2000, 2000, 2000, 2000).rest).toEqual({ days: 1, kcal: 1800, gentle: true })
    expect(week('2026-06-07', 500, 500, 500, 500, 500, 500).rest).toEqual({ days: 1, kcal: 2200, gentle: true })
    expect(weekOf(eat(4000), { first, today: '2026-06-02', target: 1500, floor: 1500 }).rest!.kcal).toBe(1500)
  })
  it('only adds up without a target', () => {
    expect(weekOf(eat(2000, 1000), { first, today: '2026-06-08', target: null, floor: 1200 })).toMatchObject({
      kcal: 3000,
      average: 1500,
      balance: 0,
      rest: null,
    })
  })
})

describe('the way to a goal weight', () => {
  const man = { sex: 'male', age: 30, height: 180, weight: 80, activity: 'medium' } as const
  it('takes longer than a straight line, because a lighter body uses less', () => {
    const j = journey(man, 2300, 75)
    expect(j.perDay).toBe(2300 - keepAt(man))
    expect(j.perWeek).toBeCloseTo(-0.417, 2)
    const straight = 5 / -j.perWeek
    expect(j.weeks!).toBeGreaterThan(straight)
    expect(j.weeks!).toBeLessThan(straight * 1.4)
    expect(j.points[0]).toEqual({ week: 0, kg: 80 })
    expect(j.points.at(-1)!.kg).toBe(75)
  })
  it('says so when the calories do not lead there', () => {
    expect(journey(man, 2300, 50).weeks).toBeNull()
    expect(journey(man, 3000, 75).weeks).toBeNull()
    expect(journey(man, 3050, 84).weeks).toBeGreaterThan(10)
  })
  it('has three speeds, and the fast one stays within 1% of the weight a week', () => {
    const at = (speed: 'easy' | 'steady' | 'fast', weight = 80) => targetFor({ ...man, weight, goal: 'lose' }, speed)!.kcal
    expect([at('easy'), at('steady'), at('fast')]).toEqual([2500, 2300, 2050])
    const high = { ...man, weight: 50, height: 150, age: 18, activity: 'high', goal: 'lose' } as const
    expect(-journey(high, targetFor(high, 'fast')!.kcal, 45).perWeek).toBeLessThanOrEqual(0.5 + 0.03)
  })
  it('knows the lightest healthy weight and splits carbs and fat', () => {
    expect(lightest(180)).toBe(60)
    const g = guide(2300, 160)
    expect(g).toEqual({ fat: 75, carbs: 245 })
    expect(Math.abs(g.fat * 9 + g.carbs * 4 + 160 * 4 - 2300)).toBeLessThan(50)
  })
  it('follows the scale once there are two weeks of weigh-ins', () => {
    const p = {
      kcal_target: 2300,
      food_set_on: first,
      sex: 'male',
      height_cm: 180,
      birth_year: 1996,
      activity: 'medium',
    } as Profile
    const goal = { target: 75, baseline: 80, direction: 'decrease', starts_on: first } as Goal
    const scale = (perWeek: number, n = 5) =>
      Array.from({ length: n }, (_, i) => ({ date: addDays(first, i * 4), kg: 80 + (perWeek * i * 4) / 7 }))
    const on = addDays(first, 17)
    expect(speedOf(scale(-0.5, 3))).toBeNull()
    expect(speedOf(scale(-0.5))!.perWeek).toBeCloseTo(-0.5)
    expect(outlook(p, goal, scale(-0.5, 2), on)).toMatchObject({ measured: false, real: null })
    expect(outlook(p, goal, scale(-0.5), on)).toMatchObject({ measured: true, weeks: 8 })
    // Going up says nothing about when the goal is reached, so the plan answers.
    expect(outlook(p, goal, scale(0.3), on)).toMatchObject({ measured: false })
    expect(outlook(p, goal, [{ date: first, kg: 74.9 }], on)!.reached).toBe(true)
    expect(outlook(p, undefined, scale(-0.5), on)).toBeNull()
  })
})

it('offers plans for five and six days to someone who wants them', () => {
  const programs = catalog.tables.programs as unknown as Program[]
  const names = (days: number, o: Partial<Profile> = {}) => {
    const p = { main_goal: null, experience: 'beginner', session_minutes: 60, equipment: [], disciplines: [], ...o, days_per_week: days }
    return forDays(suggestPrograms(programs, p as unknown as Profile), days, p as unknown as Profile).slice(0, 3)
  }
  for (const d of [5, 6]) expect(names(d).every((s) => s.program.days_per_week >= 5)).toBe(true)
  expect(names(5).map((s) => s.program.name)).toContain('Five-day muscle builder')
  expect(names(6)[0]!.program.days_per_week).toBe(6)
  expect(names(5).some((s) => s.program.discipline === 'mobility')).toBe(false)
  expect(names(5, { main_goal: 'mobility' })[0]!.program.name).toBe('Daily mobility')
})
