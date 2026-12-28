import type { Discipline } from './training.ts'

/** Stored when someone trains without equipment. An empty list means they have not said. */
export const NO_EQUIPMENT = 'body weight'

export interface Aim {
  label: string
  /** Completes "your goal to ...". */
  verb: string
  note?: string
  /** Kinds of training that serve it, the closest first. */
  suits: Discipline[]
}
export const AIMS: Record<string, Aim> = {
  muscle: { label: 'Build muscle', verb: 'build muscle', suits: ['bodybuilding', 'strength', 'calisthenics'] },
  strength: { label: 'Get stronger', verb: 'get stronger', suits: ['strength', 'powerlifting', 'calisthenics'] },
  lose: {
    label: 'Lose weight',
    verb: 'lose weight',
    note: 'The app tracks your weight and training. It does not plan your food.',
    suits: ['strength', 'functional', 'endurance'],
  },
  gain: { label: 'Gain weight', verb: 'gain weight', suits: ['bodybuilding', 'strength'] },
  fitness: { label: 'Get fitter', verb: 'get fitter', suits: ['functional', 'endurance', 'strength'] },
  mobility: { label: 'Move better', verb: 'move better', suits: ['mobility'] },
  sport: { label: 'Train for a strength sport', verb: 'train for your sport', suits: [] },
}
export const SPORTS: Discipline[] = ['powerlifting', 'weightlifting', 'strongman', 'calisthenics']
