import { expect, it } from 'vitest'
import type { Muscle, MuscleRole } from '../../src/data/types.ts'
import { readPlus, workByPart } from '../../src/lib/plus.ts'

const now = Date.parse('2026-05-10T12:00:00Z')
it('keeps everything open while Plus is not offered or not known yet', () => {
  expect(readPlus(undefined, now)).toMatchObject({ on: false, has: true })
  expect(readPlus({ on: false, until: null }, now)).toMatchObject({ on: false, has: true })
})
it('opens Plus until the moment the trial ends', () => {
  const until = '2026-05-10T12:00:01.000Z'
  expect(readPlus({ on: true, until: null }, now)).toMatchObject({ on: true, has: false })
  expect(readPlus({ on: true, until }, now).has).toBe(true)
  expect(readPlus({ on: true, until }, now + 1000)).toMatchObject({ on: true, has: false, until })
})
it('counts a set once for each part, and main work before assisting work', () => {
  const role = (group_id: string, r: string) => ({ group_id, muscle_id: null, role: r }) as MuscleRole
  const row = {
    working: 3,
    roles: [role('latissimus-dorsi', 'primary'), role('rhomboids', 'assisting'), role('biceps-brachii', 'assisting')],
  }
  const parts = new Map(workByPart([row, row], new Map<string, Muscle>()).map((p) => [p.id, p]))
  expect(parts.get('back')).toMatchObject({ primary: 6, assisting: 0 })
  expect(parts.get('biceps')).toMatchObject({ primary: 0, assisting: 6 })
  expect(parts.get('chest')).toMatchObject({ primary: 0, assisting: 0 })
})

it('counts a muscle without separate heads for its part of the body', () => {
  const muscles = new Map([['latissimus-dorsi', { id: 'latissimus-dorsi', group_id: null }]]) as never
  const roles = [{ muscle_id: 'latissimus-dorsi', group_id: null, role: 'primary' as const }]
  expect(workByPart([{ roles, working: 3 }], muscles).find((p) => p.id === 'back')).toMatchObject({ primary: 3, assisting: 0 })
})
