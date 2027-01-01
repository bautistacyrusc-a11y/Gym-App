import { describe, expect, it } from 'vitest'
import catalog from '../../worker/catalog.json' with { type: 'json' }
import type { RoutineLine } from '../../src/data/queries.ts'
import type { Exercise, MuscleRole, RoutineExercise } from '../../src/data/types.ts'
import {
  afterBreak,
  forPart,
  groupsIn,
  inMinutes,
  minutesOf,
  SORE,
  whenTaken,
  whenTired,
  withEquipment,
  without,
} from '../../src/lib/adapt.ts'
import { PARTS } from '../../src/lib/parts.ts'

const t = catalog.tables as unknown as {
  exercises: Exercise[]
  routines: { id: string; name: string; program_id: string }[]
  routine_exercises: RoutineExercise[]
  exercise_muscles: (MuscleRole & { exercise_id: string })[]
  muscles: { id: string; group_id: string | null }[]
}
const byId = new Map(t.exercises.map((e) => [e.id, e]))
const all = t.routines.map((r) =>
  t.routine_exercises
    .filter((l) => l.routine_id === r.id)
    .sort((a, b) => a.position - b.position)
    .map((line): RoutineLine => ({ line, exercise: byId.get(line.exercise_id)! })),
)
const groupOf = new Map(t.muscles.map((m) => [m.id, m.group_id]))
const groups = (id: string, only?: string) =>
  groupsIn(
    t.exercise_muscles.filter((r) => r.exercise_id === id),
    (m) => groupOf.get(m) ?? null,
    only,
  )
const works = (id: string) => groups(id, 'primary')
const names = (l: RoutineLine[]) => l.map((x) => x.exercise.name)
const session = (name: string, more: Partial<RoutineExercise> = {}): RoutineLine => {
  const exercise = t.exercises.find((e) => e.name === name)!
  return {
    exercise,
    line: {
      id: name,
      exercise_id: exercise.id,
      set_method: 'straight',
      sets: 3,
      reps_min: 8,
      reps_max: 12,
      rest_seconds: 120,
      warmup_sets: 0,
      group_key: null,
      duration_seconds: null,
      distance_m: null,
      load_kg: 50,
      ...more,
    } as RoutineExercise,
  }
}

describe('less time', () => {
  it('fits every starter workout, keeps the first exercise and never adds work', () => {
    for (const lines of all)
      for (const m of [15, 30, 45]) {
        const a = inMinutes(lines, m)
        expect(a.lines.length).toBeGreaterThan(0)
        expect(a.lines[0]!.exercise.id).toBe(lines[0]!.exercise.id)
        expect(minutesOf(a.lines)).toBeLessThanOrEqual(minutesOf(lines))
        if (a.lines.length > 1) expect(minutesOf(a.lines)).toBeLessThanOrEqual(m)
      }
  })
  it('leaves the plan itself alone and says what went', () => {
    const lines = [session('Back squat'), session('Bench press'), session('Barbell row'), session('Barbell curl')]
    const before = JSON.stringify(lines)
    const a = inMinutes(lines, 20)
    expect(JSON.stringify(lines)).toBe(before)
    expect(a.notes.join(' ')).toContain('Barbell curl')
  })
  it('says so when nothing has to change', () => {
    const lines = [session('Bench press')]
    const a = inMinutes(lines, 45)
    expect(a.lines).toEqual(lines)
    expect(a.notes[0]).toContain('already fits')
  })
})

describe('other equipment', () => {
  it('only uses what is there, for every starter workout', () => {
    for (const own of [[], ['dumbbells'], ['dumbbells', 'bench', 'bands']])
      for (const lines of all) {
        const a = withEquipment(lines, t.exercises, own, works)
        for (const l of a.lines) expect(l.exercise.equipment.every((q) => own.includes(q))).toBe(true)
        expect(new Set(names(a.lines)).size).toBe(a.lines.length)
      }
  })
  it('replaces with the same kind of movement and never keeps the old weight', () => {
    const a = withEquipment([session('Bench press')], t.exercises, [], works)
    expect(names(a.lines)).toEqual(['Push-up'])
    expect(a.lines[0]!.line.load_kg).toBeNull()
    expect(a.notes).toContain('Push-up instead of Bench press.')
  })
  it('finds something that does not need the taken machine', () => {
    const lines = [session('Lat pulldown'), session('Seated cable row')]
    const a = whenTaken(lines, t.exercises, new Set([lines[0]!.exercise.id]), [], works)
    expect(a.lines[0]!.exercise.movement).toBe('vertical pull')
    expect(a.lines[0]!.exercise.equipment).not.toContain('cable machine')
    expect(a.lines[1]!.exercise.name).toBe('Seated cable row')
  })
  it('offers something a lifter would accept', () => {
    const at = (name: string, own: string[]) => names(withEquipment([session(name)], t.exercises, own, works).lines)[0]
    const home = ['dumbbells', 'bench']
    expect(at('Bench press', home)).toBe('Dumbbell bench press')
    expect(at('Barbell row', home)).toBe('Dumbbell row')
    expect(at('Romanian deadlift', home)).toBe('Dumbbell Romanian deadlift')
    expect(at('Back squat', home)).toBe('Bulgarian split squat')
    expect(at('Back squat', [])).toBe('Bodyweight squat')
    expect(at('Conventional deadlift', [])).toBe('Glute bridge')
    for (const e of t.exercises.filter((x) => /row$/i.test(x.name) && x.movement === 'horizontal pull')) {
      const a = whenTaken([session(e.name)], t.exercises, new Set([e.id]), [], works)
      expect(names(a.lines)[0], e.name).toMatch(/row|inverted/i)
    }
  })
  it('does not leave half a superset', () => {
    const lines = [session('Sled drag', { group_key: 'a' }), session('Push-up', { group_key: 'a', set_method: 'superset' })]
    const a = withEquipment(lines, t.exercises, [], works)
    if (a.lines.length === 1) expect(a.lines[0]!.line).toMatchObject({ group_key: null, set_method: 'straight' })
  })
})

describe('the body', () => {
  it('makes a tired day half and light, and a break lighter', () => {
    const lines = [session('Bench press')]
    expect(whenTired(lines)).toMatchObject({ easy: true, share: 0.9 })
    expect(afterBreak(lines, 'two')).toMatchObject({ easy: false, share: 0.9 })
    expect(afterBreak(lines, 'month').lines[0]!.line.sets).toBe(2)
  })
  it('leaves out what works a sore area and never puts anything in its place', () => {
    for (const lines of all)
      for (const sore of Object.keys(SORE) as (keyof typeof SORE)[]) {
        const a = without(lines, sore, groups)
        for (const n of names(a.lines)) expect(names(lines)).toContain(n)
        const bad = PARTS.filter((p) => (SORE[sore].parts as readonly string[]).includes(p.id)).flatMap((p) => [...p.groups] as string[])
        for (const l of a.lines) expect(groups(l.exercise.id).some((g) => bad.includes(g))).toBe(false)
      }
  })
  it('has a workout for every part of the body', () => {
    for (const p of PARTS) {
      const a = forPart(p, t.exercises, works, [])
      expect(a.length, p.name).toBeGreaterThanOrEqual(1)
      expect(new Set(names(a)).size).toBe(a.length)
    }
  })
})
