import stills from '../coach/stills.json'
import type { Program } from '../data/types.ts'
import type { Discipline } from '../lib/training.ts'
import { Icon } from '../ui/Icon.tsx'
import { Shot } from './Pictures.tsx'

/** One exercise that stands for each style of training. */
const FACES: Record<Discipline, keyof typeof stills> = {
  strength: 'Back squat',
  bodybuilding: 'Dumbbell curl',
  powerlifting: 'Conventional deadlift',
  weightlifting: 'Snatch',
  strongman: 'Atlas stone load',
  calisthenics: 'Pull-up',
  functional: 'Kettlebell swing',
  endurance: 'Run',
  mobility: 'Cat-cow',
}
export const styleArt = (discipline: string) => {
  const file = stills[FACES[discipline as Discipline]]
  return file ? `/art/moves/${file}.webp` : null
}

export const PlanPicture = ({ program }: { program: Program }) => <Shot of={styleArt(program.discipline)} />

/** Why a plan fits, as a short list of ticks. */
export const Why = ({ reasons }: { reasons: string[] }) => (
  <span className="why small">
    {reasons.slice(0, 3).map((r) => (
      <span key={r}>
        <Icon name="check" size={16} /> {r}
      </span>
    ))}
  </span>
)
