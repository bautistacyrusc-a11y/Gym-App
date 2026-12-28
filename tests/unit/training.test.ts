import { describe, expect, it } from 'vitest'
import { groupPatches } from '../../src/data/actions.ts'
import { csvCell, exportIcs } from '../../src/data/export.ts'
import type { LoadedExercise } from '../../src/data/queries.ts'
import type { Muscle, MuscleRole } from '../../src/data/types.ts'
import { localDate, startOfWeek } from '../../src/lib/dates.ts'
import { countSets, expandRoles } from '../../src/lib/muscles.ts'
import { executionOrder, nextOpen } from '../../src/lib/order.ts'
import { nextLoad } from '../../src/lib/progression.ts'
import { planSessions, suggestWeekdays } from '../../src/lib/schedule.ts'
import { entry, set } from './build.ts'

const ex = (id: string, group: string | null, kinds: string[]): LoadedExercise => {
  const e = entry(
    { group_key: group },
    kinds.map((kind) => ({ kind, status: 'planned' })),
  )
  e.exercise.id = id
  e.sets.forEach((s, i) => (s.id = `${id}${i + 1}`))
  return e
}

describe('set order', () => {
  it('runs a superset round by round and rests after each round', () => {
    const steps = executionOrder([
      ex('a', 'A', ['warmup', 'working', 'working']),
      ex('b', 'A', ['working', 'working']),
      ex('c', null, ['working']),
    ])
    expect(steps.map((s) => s.setId)).toEqual(['a1', 'a2', 'b1', 'a3', 'b2', 'c1'])
    expect(steps.map((s) => s.restAfter)).toEqual([true, false, true, false, true, true])
  })
  it('goes straight into a drop set', () => expect(executionOrder([ex('a', null, ['working', 'drop'])])[0]?.restAfter).toBe(false))
  it('finds a set that was passed over', () => {
    const list = [ex('a', null, ['working', 'working'])]
    list[0]!.sets[1]!.status = 'done'
    expect(nextOpen(executionOrder(list), list, 'a2')?.setId).toBe('a1')
  })
})

describe('linking exercises', () => {
  const list = (...keys: (string | null)[]) =>
    keys.map((k, i) => ({ id: String(i), group_key: k, set_method: k ? 'superset' : 'straight' }))
  it('joins two, then three', () => {
    expect(groupPatches(list(null, null), 0, true).map((p) => p.patch)).toEqual(Array(2).fill({ group_key: 'A', set_method: 'superset' }))
    expect(groupPatches(list('A', 'A', null), 1, true).map((p) => p.patch.set_method)).toEqual(['circuit', 'circuit', 'circuit'])
  })
  it('never leaves a group of one', () =>
    expect(groupPatches(list('A', 'A'), 0, false).map((p) => p.patch.group_key)).toEqual([null, null]))
})

describe('progression', () => {
  const target = { sets: 2, reps_min: 5, reps_max: 8, increment_kg: 2.5 }
  const did = (...reps: number[]) => reps.map((r) => set({ load_kg: 80, reps: r }))
  it('adds weight once every set is at the top of the range', () => expect(nextLoad(target, did(8, 8))).toBe(82.5))
  it('waits otherwise', () => {
    expect(nextLoad(target, did(8, 7))).toBeNull()
    expect(nextLoad(target, did(8))).toBeNull()
  })
})

describe('muscle counts', () => {
  const m = (id: string, group_id: string) => ({ id, group_id }) as Muscle
  const map = new Map([m('long', 'triceps'), m('short', 'triceps'), m('pec', 'chest')].map((x) => [x.id, x]))
  const roles: MuscleRole[] = [
    { group_id: 'triceps', muscle_id: null, role: 'assisting' },
    { group_id: null, muscle_id: 'long', role: 'primary' },
  ]
  it('counts a set once per muscle, with the stronger role', () => {
    expect(countSets([{ roles, working: 3 }], { groupId: 'triceps' }, map)).toMatchObject({ direct: 3, indirect: 0 })
    expect(countSets([{ roles, working: 3 }], { muscleId: 'short' }, map)).toMatchObject({ direct: 0, indirect: 3 })
    expect(countSets([{ roles, working: 3 }], { muscleId: 'pec' }, map)).toMatchObject({ direct: 0, indirect: 0 })
  })
  it('highlights every part of a group', () =>
    expect([...expandRoles(roles, [...map.values()])]).toEqual(
      expect.arrayContaining([
        ['long', 'primary'],
        ['short', 'assisting'],
      ]),
    ))
})

describe('schedule', () => {
  const plan = {
    programId: '6f9619ff-8b86-4d01-b42d-00cf4fc964ff',
    routineCount: 2,
    weekdays: [1, 3],
    startIndex: 0,
    startedOn: '2026-05-04',
    deloadEveryWeeks: 2,
  }
  it('alternates sessions, marks deload weeks and gives stable ids', () => {
    const a = planSessions({ ...plan, from: '2026-05-04', through: '2026-05-13' })
    expect(a.map((s) => [s.date, s.routineIndex, s.isDeload])).toEqual([
      ['2026-05-04', 0, false],
      ['2026-05-06', 1, false],
      ['2026-05-11', 0, true],
      ['2026-05-13', 1, true],
    ])
    expect(planSessions({ ...plan, from: '2026-05-11', through: '2026-05-13' })[0]?.id).toBe(a[2]?.id)
  })
  it.each([1, 2, 3, 4, 5, 6, 7])('spreads %i days', (n) => expect(new Set(suggestWeekdays(n)).size).toBe(n))
  it('uses the chosen timezone and first weekday', () => {
    expect(localDate('2026-05-04T23:30:00Z', 'Asia/Tokyo')).toBe('2026-05-05')
    expect(startOfWeek('2026-05-06', 1)).toBe('2026-05-04')
    expect(startOfWeek('2026-05-06', 0)).toBe('2026-05-03')
  })
})

describe('export', () => {
  it('quotes separators and defuses formulas', () => {
    expect(csvCell('a, "b"')).toBe('"a, ""b"""')
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvCell(-3)).toBe('-3')
  })
  it('writes calendar entries at the reminder time', () =>
    expect(exportIcs([{ id: 'x', date: '2026-05-04', name: 'Push, pull' }], '07:30')).toContain('DTSTART:20260504T073000'))
})
