import stills from '../coach/stills.json' with { type: 'json' }
import type { Exercise } from '../data/types.ts'

const GYM = ['strength', 'bodybuilding', 'powerlifting']
const place = new Map(Object.keys(stills).map((name, i) => [name, i]))
/** Your own exercises first, then everyday gym lifts in catalog order, then the specialist ones. */
const rank = (e: Exercise) => (e.user_id ? -1 : (place.get(e.name) ?? 500) + (GYM.includes(e.discipline) ? 0 : 1000))

export const commonFirst = (a: Exercise, b: Exercise) => rank(a) - rank(b) || a.name.localeCompare(b.name)
