import type { Exercise, ExerciseMuscle, Muscle, MuscleGroup } from '../data/types.ts'
import { commonFirst } from './common.ts'
import { groupBy } from './group.ts'
import { partOf } from './parts.ts'

export const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export interface ExerciseFilter {
  q: string
  equipment: string
  movement: string
  discipline: string
  /** A part of the body the exercise trains most. */
  part?: string
  /** Only exercises that can be done with this equipment. */
  available: string[] | null
}
export const NO_FILTER: ExerciseFilter = { q: '', equipment: '', movement: '', discipline: '', available: null }

export interface IndexedExercise {
  exercise: Exercise
  name: string
  aliases: string
  muscles: string
  parts: Set<string>
}
export function indexExercises(
  exercises: Exercise[],
  links: ExerciseMuscle[],
  muscles: Muscle[],
  groups: MuscleGroup[],
): IndexedExercise[] {
  const muscleNames = new Map(
    muscles.map((m) => [m.id, `${m.common_name} ${m.anatomical_name} ${groups.find((g) => g.id === m.group_id)?.common_name ?? ''}`]),
  )
  const groupNames = new Map(
    groups.map((g) => [
      g.id,
      `${g.common_name} ${g.anatomical_name} ${muscles
        .filter((m) => m.group_id === g.id)
        .map((m) => m.common_name)
        .join(' ')}`,
    ]),
  )
  const groupOf = new Map(muscles.map((m) => [m.id, m.group_id]))
  const by = groupBy(
    links.filter((l) => !l.deleted_at),
    (l) => l.exercise_id,
  )
  return exercises
    .filter((e) => !e.deleted_at)
    .map((exercise) => ({
      exercise,
      name: plain(exercise.name),
      aliases: plain(exercise.aliases.join(' ')),
      muscles: plain(
        (by.get(exercise.id) ?? []).map((l) => muscleNames.get(l.muscle_id ?? '') ?? groupNames.get(l.group_id ?? '') ?? '').join(' '),
      ),
      parts: new Set(
        (by.get(exercise.id) ?? [])
          .filter((l) => l.role === 'primary')
          .flatMap((l) => partOf(l.group_id ?? groupOf.get(l.muscle_id ?? '') ?? l.muscle_id)?.id ?? []),
      ),
    }))
}

/** Every word has to match somewhere. Name matches come first, then other names, then muscles. */
export function searchExercises(index: IndexedExercise[], f: ExerciseFilter): Exercise[] {
  const words = plain(f.q).split(' ').filter(Boolean)
  const own = f.available && new Set(f.available)
  const hits: { exercise: Exercise; rank: number }[] = []
  for (const e of index) {
    const x = e.exercise
    if (f.equipment && !(f.equipment === 'none' ? x.equipment.length === 0 : x.equipment.includes(f.equipment))) continue
    if (f.movement && x.movement !== f.movement) continue
    if (f.discipline && x.discipline !== f.discipline) continue
    if (f.part && !e.parts.has(f.part)) continue
    if (own && !x.equipment.every((q) => own.has(q))) continue
    let rank = 0
    let ok = true
    for (const w of words) {
      const r = e.name.startsWith(w) ? 0 : e.name.includes(w) ? 1 : e.aliases.includes(w) ? 2 : e.muscles.includes(w) ? 3 : -1
      if (r < 0) {
        ok = false
        break
      }
      rank += r
    }
    if (ok) hits.push({ exercise: x, rank })
  }
  return hits.sort((a, b) => a.rank - b.rank || commonFirst(a.exercise, b.exercise)).map((h) => h.exercise)
}
