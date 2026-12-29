import guide from '../../src/coach/how-to.json' with { type: 'json' }
import stills from '../../src/coach/stills.json' with { type: 'json' }
import { litOf } from '../../src/coach/lit.ts'
import type { Exercise, Muscle, MuscleGroup, MuscleRole, Program, Role, Routine, RoutineExercise } from '../../src/data/types.ts'
import { expandRoles } from '../../src/lib/muscles.ts'
import { PARTS } from '../../src/lib/parts.ts'
import { planText } from '../../src/lib/training.ts'

const SHOWN: Record<(typeof PARTS)[number]['id'], string[]> = {
  chest: ['Bench press', 'Push-up', 'Incline dumbbell press', 'Cable fly'],
  back: ['Lat pulldown', 'Pull-up', 'Barbell row', 'Seated cable row'],
  shoulders: ['Overhead press', 'Lateral raise', 'Dumbbell shoulder press', 'Rear delt fly'],
  biceps: ['Barbell curl', 'Dumbbell curl', 'Chin-up', 'Hammer curl'],
  triceps: ['Triceps pushdown', 'Dip', 'Lying triceps extension', 'Close-grip bench press'],
  forearms: ['Wrist curl', "Farmer's walk", 'Dead hang', 'Reverse wrist curl'],
  abs: ['Hanging leg raise', 'Cable crunch', 'Plank', 'Side plank'],
  'lower-back': ['Back extension', 'Conventional deadlift', 'Good morning', 'Cat-cow'],
  glutes: ['Hip thrust', 'Bulgarian split squat', 'Glute bridge', 'Kettlebell swing'],
  'front-thighs': ['Back squat', 'Leg press', 'Leg extension', 'Walking lunge'],
  'back-thighs': ['Romanian deadlift', 'Lying leg curl', 'Seated leg curl', 'Nordic curl'],
  calves: ['Standing calf raise', 'Seated calf raise', 'Tibialis raise', 'Ankle rocks'],
}

interface Catalog {
  tables: {
    muscle_groups: MuscleGroup[]
    muscles: Muscle[]
    exercises: Exercise[]
    exercise_muscles: (MuscleRole & { exercise_id: string })[]
    programs: Program[]
    routines: Routine[]
    routine_exercises: RoutineExercise[]
  }
}
export function siteData({ tables: t }: Catalog) {
  const file = (name: string) => (stills as Record<string, string>)[name]!
  const move = (name: string) => {
    const e = t.exercises.find((x) => x.name === name)
    const steps = (guide as Record<string, { steps: string[] }>)[name]?.steps
    if (!e || !steps || !file(name)) throw new Error(`${name} is not in the catalog`)
    const roles = t.exercise_muscles.filter((r) => r.exercise_id === e.id)
    const { lit, foot } = litOf(expandRoles(roles, t.muscles), t.muscles)
    const called = (role: Role) => [
      ...new Set(
        roles
          .filter((r) => r.role === role)
          .map((r) => (t.muscle_groups.find((g) => g.id === r.group_id) ?? t.muscles.find((m) => m.id === r.muscle_id))!.common_name),
      ),
    ]
    const on = (role: Role) => [...lit].filter(([, r]) => r === role).map(([k]) => k)
    return {
      name,
      file: file(name),
      steps,
      primary: called('primary'),
      assisting: called('assisting'),
      lit: { primary: on('primary'), assisting: on('assisting') },
      foot,
    }
  }
  const byPlace = (a: { position: number }, b: { position: number }) => a.position - b.position
  return {
    exercises: t.exercises.length,
    muscles: t.muscles.length,
    moves: Object.fromEntries(PARTS.map((p) => [p.id, SHOWN[p.id].map(move)])),
    programs: t.programs.map((p) => ({
      id: p.id,
      name: p.name,
      discipline: p.discipline,
      experience: p.experience,
      days_per_week: p.days_per_week,
      session_minutes: p.session_minutes,
      equipment: p.equipment,
      summary: p.summary,
      days: t.routines
        .filter((r) => r.program_id === p.id)
        .sort(byPlace)
        .map((r) => ({
          name: r.name,
          lines: t.routine_exercises
            .filter((l) => l.routine_id === r.id)
            .sort(byPlace)
            .map((l) => [t.exercises.find((e) => e.id === l.exercise_id)!.name, planText(l)]),
        })),
    })),
  }
}
