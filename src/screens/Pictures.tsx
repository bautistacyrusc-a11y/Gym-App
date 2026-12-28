import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useMemo } from 'react'
import { useApp } from '../app-context.tsx'
import art from '../atlas/art.json'
import stills from '../coach/stills.json'
import type { Exercise, MuscleRole } from '../data/types.ts'
import { Icon } from '../ui/Icon.tsx'

const drawn = new Set<string>(art)
const moves = new Map<string, string>(Object.entries(stills))

/** A still of the person doing a catalog exercise. Exercises people make themselves have none. */
export const stillOf = (e: { name: string; user_id?: string | null }): string | null => {
  const file = e.user_id ? undefined : moves.get(e.name)
  return file ? `/art/moves/${file}.webp` : null
}

/** The picture that shows the main muscle of an exercise, when there is one. */
function useMuscleArt() {
  const { muscleMap } = useApp()
  return useCallback(
    (roles: Pick<MuscleRole, 'muscle_id' | 'group_id' | 'role'>[]) => {
      for (const r of roles) {
        if (r.role !== 'primary') continue
        const key = r.group_id ?? muscleMap.get(r.muscle_id ?? '')?.group_id ?? r.muscle_id
        if (key && drawn.has(key)) return `/art/muscles/${key}.webp`
      }
      return null
    },
    [muscleMap],
  )
}

export function usePictures(): (e: Pick<Exercise, 'id' | 'name' | 'user_id'>) => string | null {
  const { db } = useApp()
  const artOf = useMuscleArt()
  const links = useLiveQuery(() => db.exercise_muscles.toArray(), [db])
  const by = useMemo(() => {
    const roles = new Map<string, NonNullable<typeof links>>()
    for (const l of links ?? []) if (!l.deleted_at) roles.set(l.exercise_id, [...(roles.get(l.exercise_id) ?? []), l])
    return new Map([...roles].map(([id, r]) => [id, artOf(r as unknown as MuscleRole[])]))
  }, [links, artOf])
  return useCallback((e) => stillOf(e) ?? by.get(e.id) ?? null, [by])
}

/** Decorative: the exercise name next to it says the same. */
export function Picture({ of }: { of: string | null }) {
  return (
    <span className="pic" aria-hidden="true">
      {of ? <img src={of} alt="" width="56" height="56" loading="lazy" /> : <Icon name="train" />}
    </span>
  )
}

export function RolePicture({ name, roles }: { name: string; roles: MuscleRole[] }) {
  const artOf = useMuscleArt()
  return <Picture of={stillOf({ name }) ?? artOf(roles)} />
}
