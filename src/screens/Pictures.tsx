import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useMemo } from 'react'
import { useApp } from '../app-context.tsx'
import art from '../atlas/art.json'
import type { MuscleRole } from '../data/types.ts'
import { Icon } from '../ui/Icon.tsx'

const drawn = new Set<string>(art)

/** The picture that shows the main muscle of an exercise, when there is one. */
function useKeyOf() {
  const { muscleMap } = useApp()
  return useCallback(
    (roles: Pick<MuscleRole, 'muscle_id' | 'group_id' | 'role'>[]) => {
      for (const r of roles) {
        if (r.role !== 'primary') continue
        const key = r.group_id ?? muscleMap.get(r.muscle_id ?? '')?.group_id ?? r.muscle_id
        if (key && drawn.has(key)) return key
      }
      return null
    },
    [muscleMap],
  )
}

export function usePictures(): (exerciseId: string) => string | null {
  const { db } = useApp()
  const keyOf = useKeyOf()
  const links = useLiveQuery(() => db.exercise_muscles.toArray(), [db])
  const keys = useMemo(() => {
    const by = new Map<string, NonNullable<typeof links>>()
    for (const l of links ?? []) if (!l.deleted_at) by.set(l.exercise_id, [...(by.get(l.exercise_id) ?? []), l])
    return new Map([...by].map(([id, roles]) => [id, keyOf(roles as unknown as MuscleRole[])]))
  }, [links, keyOf])
  return useCallback((id) => keys.get(id) ?? null, [keys])
}

/** Decorative: the exercise name next to it says the same. */
export function Picture({ of }: { of: string | null }) {
  return (
    <span className="pic" aria-hidden="true">
      {of ? <img src={`/art/muscles/${of}.webp`} alt="" width="56" height="56" loading="lazy" /> : <Icon name="train" />}
    </span>
  )
}

export function RolePicture({ roles }: { roles: MuscleRole[] }) {
  return <Picture of={useKeyOf()(roles)} />
}
