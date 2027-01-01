import { describe, expect, it } from 'vitest'
import { heatOf } from '../../src/lib/heat.ts'
import { dots, ffmi, phaseAt, READY, totalOf, weeksInARow, wilks } from '../../src/lib/tools.ts'

describe('points', () => {
  it('matches the published Wilks coefficients', () => {
    expect(wilks('male', 100, 700)).toBeCloseTo(700 * 0.6086, 0)
    expect(wilks('female', 60, 300)).toBeCloseTo(300 * 1.1149, 0)
  })
  it('gives a lighter lifter more points for the same total', () => {
    for (const sex of ['male', 'female'] as const) expect(dots(sex, 60, 300)).toBeGreaterThan(dots(sex, 90, 300))
  })
})

it('works out lean mass for the height', () => {
  expect(ffmi(80, 180, 15)).toEqual({ lean: 68, value: 21, adjusted: 21 })
})

describe('interval clock', () => {
  const r = { work: 20, rest: 10, rounds: 2 }
  it('goes from ready through each round, without a rest at the end', () => {
    expect(phaseAt(r, 0)).toMatchObject({ phase: 'ready', left: READY })
    expect(phaseAt(r, READY)).toMatchObject({ phase: 'work', left: 20, round: 1 })
    expect(phaseAt(r, READY + 25)).toMatchObject({ phase: 'rest', left: 5, round: 1 })
    expect(phaseAt(r, READY + 30)).toMatchObject({ phase: 'work', round: 2 })
    expect(phaseAt(r, READY + 50)).toMatchObject({ phase: 'over', round: 2 })
    expect(totalOf(r)).toBe(50)
  })
  it('works without any rest', () => {
    const n = { work: 60, rest: 0, rounds: 3 }
    expect(phaseAt(n, READY + 179)).toMatchObject({ phase: 'work', round: 3, left: 1 })
    expect(phaseAt(n, READY + 180).phase).toBe('over')
  })
})

describe('weeks in a row', () => {
  // 2027-03-10 is a Wednesday.
  const today = '2027-03-10'
  it('never breaks on rest days or in a week that has just begun', () => {
    expect(weeksInARow(['2027-03-01', '2027-02-27', '2027-02-16'], today, 1)).toBe(3)
    expect(weeksInARow(['2027-03-08', '2027-03-01'], today, 1)).toBe(2)
  })
  it('ends with a whole week off', () => {
    expect(weeksInARow(['2027-03-09', '2027-02-20'], today, 1)).toBe(1)
    expect(weeksInARow(['2027-02-20'], today, 1)).toBe(0)
    expect(weeksInARow([], today, 1)).toBe(0)
  })
})

it('colours muscles by logged sets only', () => {
  expect([0, 1, 9, 10, 19, 20].map(heatOf)).toEqual([null, 1, 1, 2, 2, 3])
})
