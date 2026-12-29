import { blend, type Foot, type Hold, type Pose, type V3 } from './pose.ts'

export type Finish = 'metal' | 'rubber' | 'pad' | 'accent' | 'stone' | 'cloth' | 'wood' | 'water'
/** What a piece of equipment moves with: one hand, both hands, both feet, the tire that is being turned, or a bone. Without one it stands in the room. */
export type Carrier = 'L' | 'R' | 'hands' | string
export type Prop =
  | { kind: 'box'; size: V3; at: V3; turn?: V3; finish?: Finish; on?: Carrier }
  | { kind: 'tube'; radius: number; length: number; at: V3; turn?: V3; finish?: Finish; on?: Carrier }
  | { kind: 'ball'; radius: number; at: V3; finish?: Finish; on?: Carrier }
  | { kind: 'ring'; radius: number; tube: number; at: V3; turn?: V3; finish?: Finish; on?: Carrier }
  | { kind: 'barbell'; plate?: number; on?: Carrier; at?: V3; bar?: number; length?: number; follow?: boolean }
  | { kind: 'dumbbell'; on: 'L' | 'R' | 'hands' }
  | { kind: 'kettlebell'; on: 'L' | 'R' | 'hands'; hang: 'arm' | 'down' | 'rack' | 'up' }
  /** A cable, strap or rope from a fixed point to a hand or bone. */
  | { kind: 'line'; from: V3; on: Carrier; at?: V3; thick?: number }

export interface Cue {
  /** Second at which the words start to apply. */
  at: number
  text: string
}
export interface Motion {
  seconds: number
  pose: (t: number) => Pose
  cues: Cue[]
  props: Prop[]
  /** Camera angle around the body. 0 is the front, 90 the left side. */
  view: number
  /** Camera height angle. */
  tilt: number
  /** Seconds at which a stop of the movement is reached. */
  stops: number[]
  /** Second that shows the exercise best in a still picture. */
  still: number
}

/* Short forms for writing poses. Only the left side is given and the right mirrors it. */
export interface Arm {
  hold: Hold
  elbow: V3
}
export interface Leg {
  foot: Foot
  knee: V3
}
export const IN: V3 = [-1, 0, 0]
export const OUT: V3 = [1, 0, 0]
export const FWD: V3 = [0, 0, 1]
export const UP: V3 = [0, 1, 0]
export const DOWN: V3 = [0, -1, 0]
export const CHEST = 'spine01'

export const arm = (at: V3, thumb: V3, elbow: V3 = [0.4, -0.3, -1], extra: Partial<Hold> = {}): Arm => ({
  hold: { at, thumb, ...extra },
  elbow,
})
export const palm = (at: V3, fingers: V3, thumb: V3, elbow: V3 = [0.4, 0, -1], extra: Partial<Hold> = {}): Arm => ({
  hold: { at, thumb, fingers, ...extra },
  elbow,
})
export const leg = (at: V3, knee: V3 = [0.2, 0, 1], extra: Partial<Foot> = {}): Leg => ({
  foot: { at, yaw: 10, pitch: 0, roll: 0, toes: 0, pivot: 'ankle', ...extra },
  knee,
})
/** The same arm, straightened by moving the hand that way. */
export const straight = (a: Arm, way: V3): Arm => ({ ...a, hold: { ...a.hold, long: way } })
/** A leg in the air, placed by its ankle. */
export const fly = (at: V3, knee: V3, pitch: number, extra: Partial<Foot> = {}): Leg =>
  leg(at, knee, { pitch, yaw: 0, pivot: 'air', ...extra })

const flip = (v: V3): V3 => [-v[0], v[1], v[2]]
export const mirrorArm = (a: Arm): Arm => ({
  hold: {
    ...a.hold,
    at: flip(a.hold.at),
    thumb: flip(a.hold.thumb),
    ...(a.hold.fingers && { fingers: flip(a.hold.fingers) }),
    ...(a.hold.spare && { spare: flip(a.hold.spare) }),
    ...(a.hold.long && { long: flip(a.hold.long) }),
  },
  elbow: flip(a.elbow),
})
export const mirrorLeg = (l: Leg): Leg => ({
  foot: { ...l.foot, at: flip(l.foot.at), yaw: -l.foot.yaw, roll: -l.foot.roll },
  knee: flip(l.knee),
})

export interface Sketch extends Partial<Omit<Pose, 'footL' | 'footR' | 'handL' | 'handR' | 'kneeL' | 'kneeR' | 'elbowL' | 'elbowR'>> {
  arms?: Arm
  legs?: Leg
  armL?: Arm
  /** The right side, written as if it were a left side. */
  armR?: Arm
  legL?: Leg
  legR?: Leg
}
export const HANG = arm([0.27, 0.85, 0.03], FWD, [0.3, 0, -1], { long: [0, -0.8, 0] })
export function pose(s: Sketch): Pose {
  const { arms = HANG, legs = leg([0.1, 0, 0]), armL = arms, armR = arms, legL = legs, legR = legs, ...rest } = s
  const [ar, lr] = [mirrorArm(armR), mirrorLeg(legR)]
  return {
    hip: [0, 0.911, 0],
    turn: 0,
    roll: 0,
    lean: 0,
    bend: 0,
    twist: 0,
    side: 0,
    look: 0,
    gaze: 0,
    shrug: 0,
    reach: 0,
    ...rest,
    footL: legL.foot,
    footR: lr.foot,
    kneeL: legL.knee,
    kneeR: lr.knee,
    handL: armL.hold,
    handR: ar.hold,
    elbowL: armL.elbow,
    elbowR: ar.elbow,
  }
}

/** Radius of a bar that both hands hold in front of the body. */
const barOf = (props: Prop[]) => {
  for (const p of props) {
    if (p.kind === 'barbell' && (p.on ?? 'hands') === 'hands' && !p.at) return p.bar ?? 0.014
    // A log sits a little in front of the hands, so less of it lies between them and the body.
    if (p.kind === 'tube' && p.on === 'hands' && !p.at[0] && !p.at[1] && !p.turn) return p.radius - Math.max(0, p.at[2])
  }
  return undefined
}
const holding = (p: Pose, bar: number | undefined): Pose => (bar === undefined ? p : { ...p, bar })

/** One stop in a movement: how long it takes to get there, how long it is held, and what to do on the way. */
export interface Stop {
  to: Pose
  take: number
  hold?: number
  cue?: string
  /** Quick lifts move fastest at the end instead of easing out. */
  snap?: boolean
}
interface Look {
  view?: number
  tilt?: number
  still?: number
}
/** A looping movement through stops. The first stop is also where it returns. */
export function through(stops: Stop[], props: Prop[] = [], look: Look = {}): Motion {
  const marks: { from: number; until: number; a: Pose; b: Pose; snap: boolean }[] = []
  const cues: Cue[] = []
  let t = 0
  const ends: number[] = []
  stops.forEach((s, i) => {
    const before = stops[(i + stops.length - 1) % stops.length]!
    if (s.cue) cues.push({ at: t, text: s.cue })
    marks.push({ from: t, until: t + s.take, a: before.to, b: s.to, snap: Boolean(s.snap) })
    t += s.take
    ends.push(t)
    if (s.hold) {
      marks.push({ from: t, until: t + s.hold, a: s.to, b: s.to, snap: false })
      t += s.hold
    }
  })
  const seconds = t
  const bar = barOf(props)
  return {
    seconds,
    cues,
    props,
    view: look.view ?? 40,
    tilt: look.tilt ?? 8,
    stops: ends,
    still: look.still ?? ends[Math.min(1, ends.length - 1)]!,
    pose: (time) => {
      const at = ((time % seconds) + seconds) % seconds
      const m = marks.find((x) => at < x.until) ?? marks.at(-1)!
      const k = Math.min(1, (at - m.from) / Math.max(1e-6, m.until - m.from))
      return holding(blend(m.a, m.b, m.snap ? k * k * (2 - k) : k * k * (3 - 2 * k)), bar)
    },
  }
}
/** A steady cycle such as walking or rowing. */
export const cycle = (seconds: number, at: (phase: number) => Pose, cues: Cue[], props: Prop[] = [], look: Look = {}): Motion => ({
  seconds,
  cues,
  props,
  view: look.view ?? 55,
  tilt: look.tilt ?? 8,
  stops: Array.from({ length: 12 }, (_, i) => (i / 12) * seconds),
  still: look.still ?? 0,
  pose: (t) => holding(at((((t / seconds) % 1) + 1) % 1), barOf(props)),
})
/** Moves a whole pose, for exercises that share a shape. */
export const change = (p: Pose, s: Partial<Pose>): Pose => ({ ...p, ...s })

/** Upright with the arms a little away from the body, so every part can be seen. */
export const STANDING = pose({
  arms: palm([0.36, 0.84, 0.05], [0.18, -1, 0.04], OUT, [0.3, 0, -1], { curl: 0.2 }),
  legs: leg([0.12, 0, 0]),
})
