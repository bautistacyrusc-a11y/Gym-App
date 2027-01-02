import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../app-context.tsx'
import type { Me } from '../coach/figure.ts'
import { fitBuild, fitWeight, headOfBody, reliefOf, shapesOf, sizeOf, type Shapes } from '../coach/shape.ts'
import { loadFace } from '../data/mine.ts'
import { alive } from '../data/repo.ts'
import { weightGoal } from './FoodGoal.tsx'

/** What is known about the body, in centimetres and kilograms. Undefined while it is read. */
export function useNumbers() {
  const { db, profile } = useApp()
  const height = profile.height_cm
  return useLiveQuery(async () => {
    const list = alive(await db.measurements.toArray()).sort((a, b) => a.measured_at.localeCompare(b.measured_at))
    const last = (kind: string) => list.findLast((m) => m.kind === kind)?.value ?? null
    return {
      height,
      kg: last('body_weight'),
      waist: last('waist'),
      fat: last('body_fat'),
      goal: (await weightGoal(db))?.target ?? null,
    }
  }, [db, height])
}

/** Turns the numbers into a body. `at` gives the same person at another weight. */
export function useBody() {
  const { db, mine } = useApp()
  const numbers = useNumbers()
  const [shapes, setShapes] = useState<{ who: string; data: Shapes } | null>(null)
  const [failed, setFailed] = useState(false)
  const made = mine.face
  // While a new face is read the last one stays, so the picture is not taken away in between.
  const face = useLiveQuery(async () => (made ? await loadFace(db) : null), [db, made])
  const { who, muscle, hair, dye } = mine
  const used = mine.on || mine.made
  useEffect(() => {
    let gone = false
    if (used)
      shapesOf(who).then(
        (data) => {
          if (gone) return
          setShapes({ who, data })
          setFailed(false)
        },
        () => !gone && setFailed(true),
      )
    return () => void (gone = true)
  }, [who, used])
  const body = useMemo(() => {
    if (!numbers || face === undefined || !shapes || shapes.who !== who) return undefined
    const { height, kg, waist, fat, goal } = numbers
    if (!height || !kg) return null
    const table = shapes.data.table
    const now = muscle === null ? fitBuild(table, { who, height, kg, waist, fat }) : fitWeight(table, { muscle, weight: 0.5 }, height, kg)
    const at = (weight: number): Me => {
      const build = weight === kg ? now : fitWeight(table, now, height, weight)
      return { build, relief: reliefOf(who, build, height, weight), head: headOfBody(who, build, height), face, hair, dye }
    }
    // The lightest and heaviest body that can be drawn at this height.
    const range = [0, 1.5].map((weight) => sizeOf(table, { ...now, weight }, height).kg) as [number, number]
    return { at, now: at(kg), kg, goal, range }
  }, [numbers, face, shapes, who, muscle, hair, dye])
  return { body, failed, numbers, face }
}

/** The own body for a viewer: null when the man or woman is shown, and undefined until it is known. */
export function useShownMe(): Me | null | undefined {
  const { mine } = useApp()
  const { body, failed } = useBody()
  if (!mine.on || failed || body === null) return null
  return body?.now
}
