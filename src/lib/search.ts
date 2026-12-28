import type { Exercise, ExerciseMuscle, Muscle, MuscleGroup } from '../data/types.ts'
import { groupBy } from './group.ts'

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
  /** Only exercises that can be done with this equipment. */
  available: string[] | null
}
export const NO_FILTER: ExerciseFilter = { q: '', equipment: '', movement: '', discipline: '', available: null }

export interface IndexedExercise {
  exercise: Exercise
  name: string
  aliases: string
  muscles: string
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
  return hits.sort((a, b) => a.rank - b.rank || a.exercise.name.localeCompare(b.exercise.name)).map((h) => h.exercise)
}
