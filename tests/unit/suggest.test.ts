import { expect, it } from 'vitest'
import type { Profile, Program } from '../../src/data/types.ts'
import { NO_EQUIPMENT } from '../../src/lib/aims.ts'
import { suggestPrograms } from '../../src/lib/suggest.ts'
import catalog from '../../worker/catalog.json'

const programs = catalog.tables.programs as unknown as Program[]
const gym = ['barbell', 'bench', 'cable machine', 'dip bars', 'dumbbells', 'kettlebell', 'machines', 'pull-up bar', 'rack']
const best = (p: Partial<Profile>) =>
  suggestPrograms(programs, {
    main_goal: null,
    experience: 'beginner',
    days_per_week: 3,
    session_minutes: 60,
    equipment: gym,
    disciplines: [],
    ...p,
  } as Profile)[0]!

it('puts a program that suits the goal and level first, and says why', () => {
  const muscle = best({ main_goal: 'muscle' })
  expect(muscle.program.name).toBe('Full-body base')
  expect(muscle.reasons[0]).toBe('Suits your goal to build muscle')
  expect(best({ main_goal: 'muscle', experience: 'advanced', days_per_week: 5, session_minutes: 90 }).program.discipline).toBe(
    'bodybuilding',
  )
  expect(best({ main_goal: 'mobility' }).program.name).toBe('Daily mobility')
})
it('keeps unrelated training out of the first three', () => {
  const profile = { main_goal: 'muscle', experience: 'beginner', days_per_week: 3, session_minutes: 60, equipment: gym, disciplines: [] }
  const first = suggestPrograms(programs, profile as unknown as Profile).slice(0, 3)
  expect(first.map((s) => s.reasons[0])).toEqual(Array(3).fill('Suits your goal to build muscle'))
})
it('puts a chosen sport first, with its cautions', () => {
  const s = best({ main_goal: 'sport', disciplines: ['strongman'] })
  expect(s.program.discipline).toBe('strongman')
  expect(s.cautions.length).toBeGreaterThan(0)
})
it('does not put a program that needs equipment first for someone without any', () => {
  for (const main_goal of ['lose', 'fitness', 'mobility'])
    expect(best({ main_goal, equipment: [NO_EQUIPMENT] }).program.equipment).toEqual([])
})
