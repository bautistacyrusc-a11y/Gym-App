import { arm, leg, palm, pose, through, type Arm, type Motion } from './motion.ts'
import { motionFor } from './moves.ts'
import type { V3 } from './pose.ts'

export const POSTURES = { stand: 'Stand', flex: 'Flex', run: 'Run' } as const
export type Posture = keyof typeof POSTURES

/** A loose arm: a little bent, the palm toward the thigh and the fingers half closed. `wide` keeps it clear of broad hips. */
const loose = (wide: number, z = 0.07, y = 0.87): Arm =>
  palm([0.285 + wide, y, z], [0.02, -1, 0.16], [0.12, 0.16, 1], [0.55, 0, -1], { curl: 38 })

/** Weight on one leg: the hip on that side rises, the chest leans back over it, and the other knee is loose. */
const ease = (wide: number, breath: number) =>
  pose({
    hip: [0.035, 0.906, 0],
    roll: 3.5,
    side: -5.5,
    twist: -3,
    turn: 2,
    lean: 1,
    bend: -2 - 2 * breath,
    look: 1 + breath,
    gaze: 3,
    shrug: 1.5 * breath,
    armL: loose(wide + 0.045, 0.06, 0.875 + 0.004 * breath),
    armR: loose(wide + 0.01, 0.09, 0.865 + 0.004 * breath),
    legL: leg([0.085 + wide / 2, 0, -0.01], [0.15, 0, 1], { yaw: 12 }),
    legR: leg([0.16 + wide / 2, 0, 0.09], [0.35, 0, 1], { yaw: 24 }),
  })

const flexed = (tight: number) => {
  const fist: V3 = [0.42 - 0.05 * tight, 1.64 + 0.03 * tight, 0.06]
  return pose({
    hip: [0.02, 0.908, 0],
    roll: 2,
    side: -3,
    bend: -5 - 2 * tight,
    look: 3,
    gaze: -6,
    shrug: 2 * tight,
    armL: arm(fist, [0.25, 0.3, -1], [1, -0.05, 0.05], { round: 0.004, curl: 78 }),
    armR: arm(fist, [0.25, 0.3, -1], [1, -0.05, 0.05], { round: 0.004, curl: 78 }),
    legL: leg([0.1, 0, 0], [0.15, 0, 1], { yaw: 14 }),
    legR: leg([0.17, 0, 0.08], [0.35, 0, 1], { yaw: 24 }),
  })
}

/** How the person is shown away from an exercise. */
export function postureOf(p: Posture, wide = 0): Motion {
  if (p === 'run') return motionFor('Run')!
  if (p === 'flex')
    return through(
      [
        { to: flexed(0), take: 0.9 },
        { to: flexed(1), take: 0.7, hold: 1.4 },
      ],
      [],
      { view: 8, tilt: 3 },
    )
  return through(
    [
      { to: ease(wide, 0), take: 2, hold: 0.25 },
      { to: ease(wide, 1), take: 1.6, hold: 0.1 },
    ],
    [],
    { view: 14, tilt: 3, still: 0 },
  )
}
/** Still and even, with both sides seen alike, for looking up muscles. */
export const NEUTRAL = pose({ arms: loose(0.05), legs: leg([0.12, 0, 0], [0.2, 0, 1], { yaw: 12 }) })
