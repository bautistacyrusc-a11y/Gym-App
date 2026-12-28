import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { useNavigate } from 'react-router'
import { useApp } from '../app-context.tsx'
import { loadLog } from '../data/queries.ts'
import { alive } from '../data/repo.ts'
import type { Workout } from '../data/types.ts'
import { indexExercises } from '../lib/search.ts'
import type { LoadUnit } from '../lib/units.ts'

export function useUnits() {
  const { settings } = useApp()
  return useMemo(
    () => ({ load: settings.load_unit as LoadUnit, distance: settings.distance_unit as 'km' | 'mi' }),
    [settings.load_unit, settings.distance_unit],
  )
}

export function useExercises() {
  const { db } = useApp()
  return useLiveQuery(async () => alive(await db.exercises.toArray()).sort((a, b) => a.name.localeCompare(b.name)), [db])
}
export function useExerciseIndex() {
  const { db, muscles, groups } = useApp()
  const exercises = useExercises()
  const links = useLiveQuery(() => db.exercise_muscles.toArray(), [db])
  return useMemo(() => (exercises && links ? indexExercises(exercises, links, muscles, groups) : null), [exercises, links, muscles, groups])
}
export function useLog() {
  const { db } = useApp()
  return useLiveQuery(() => loadLog(db), [db])
}

/** Runs a start action once, then opens the session. */
export function useStart() {
  const navigate = useNavigate()
  const { notify } = useApp()
  return (start: Promise<Workout>) => {
    start.then((w) => navigate(`/workout/${w.id}`)).catch((e: Error) => notify(e.message))
  }
}
