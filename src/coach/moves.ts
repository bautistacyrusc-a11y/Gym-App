import {
  arm,
  CHEST,
  cycle,
  DOWN,
  fly,
  FWD,
  HANG,
  IN,
  leg,
  OUT,
  palm,
  pose,
  straight,
  through,
  UP,
  type Arm,
  type Carrier,
  type Finish,
  type Leg,
  type Motion,
  type Prop,
  type Stop,
} from './motion.ts'
import type { Pose, V3 } from './pose.ts'

/* Movements for every exercise in the catalog, by name. Metres, degrees, seconds. */

const D = Math.PI / 180
const LEG = 0.826
const box = (size: V3, at: V3, finish: Finish = 'pad', turn?: V3, on?: Carrier): Prop => ({
  kind: 'box',
  size,
  at,
  finish,
  ...(turn && { turn }),
  ...(on && { on }),
})
const tube = (radius: number, length: number, at: V3, turn?: V3, finish: Finish = 'metal', on?: Carrier): Prop => ({
  kind: 'tube',
  radius,
  length,
  at,
  finish,
  ...(turn && { turn }),
  ...(on && { on }),
})
const line = (from: V3, on: Carrier, at?: V3): Prop => ({ kind: 'line', from, on, ...(at && { at }) })
const bench: Prop[] = [
  box([0.3, 0.08, 1.15], [0, 0.39, -0.32]),
  box([0.06, 0.35, 0.06], [0, 0.175, 0.1], 'metal'),
  box([0.06, 0.35, 0.06], [0, 0.175, -0.75], 'metal'),
  box([0.42, 0.04, 0.06], [0, 0.02, 0.1], 'metal'),
  box([0.42, 0.04, 0.06], [0, 0.02, -0.75], 'metal'),
]
/** A bench with a raised back. Angle is measured from flat. */
const seat = (angle: number, y = 0.42, long = 0.78): Prop[] => [
  box([0.32, 0.08, 0.4], [0, y - 0.04, 0.08]),
  box([0.32, 0.08, long], [0, y + (Math.sin(angle * D) * long) / 2 - 0.02, -0.16 - (Math.cos(angle * D) * long) / 2], 'pad', [angle, 0, 0]),
  box([0.07, y - 0.08, 0.07], [0, (y - 0.08) / 2, 0.05], 'metal'),
  box([0.45, 0.04, 0.07], [0, 0.02, 0.05], 'metal'),
  box([0.45, 0.04, 0.07], [0, 0.02, -0.5], 'metal'),
  box([0.07, 0.07, 0.6], [0, 0.05, -0.22], 'metal'),
]
const post = (x: number, z: number, high = 2.1): Prop[] => [
  box([0.1, high, 0.1], [x, high / 2, z], 'metal'),
  box([0.5, 0.05, 0.4], [x, 0.025, z], 'metal'),
]
const pullBar = (y: number, z = 0): Prop[] => [
  tube(0.016, 1.5, [0, y, z]),
  box([0.06, y, 0.06], [0.76, y / 2, z], 'metal'),
  box([0.06, y, 0.06], [-0.76, y / 2, z], 'metal'),
]
const handle = (length = 0.12): Prop[] => [
  tube(0.014, length, [0, 0, 0], undefined, 'rubber', 'L'),
  tube(0.014, length, [0, 0, 0], undefined, 'rubber', 'R'),
]
const dumbbells: Prop[] = [
  { kind: 'dumbbell', on: 'L' },
  { kind: 'dumbbell', on: 'R' },
]
const bar = (plate = 0.225, more: Partial<Extract<Prop, { kind: 'barbell' }>> = {}): Prop => ({
  kind: 'barbell',
  plate,
  on: 'hands',
  ...more,
})
const mat: Prop = box([0.75, 0.02, 1.95], [0, -0.012, 0], 'pad')

const feet = (x: number, z = 0, yaw = 12, knee: V3 = [0.35, 0, 1]) => leg([x, 0, z], knee, { yaw })

/* ---------- Squats ---------- */
/** The bar lies on the upper back. The skin decides how far behind, see Rig.onBack. */
const onBack = arm([0.38, 1.5, -0.1], IN, [0.25, -1, -0.35], { on: CHEST })
const inFront = palm([0.25, 1.535, 0.125], [0, -0.15, -1], IN, [0.25, -1, 0.8], { on: CHEST, curl: 74 })
/** Arms crossed over the bar, elbows high. */
const crossed = palm([-0.1, 1.575, 0.185], [-0.75, 0, -0.65], [0.65, 0, -0.75], [0.3, 0.1, 1], { on: CHEST, curl: 34 })
const goblet = arm([0.045, 1.42, 0.25], UP, [0.5, -1, 0], { on: CHEST })
const squat = (
  arms: Arm,
  o: { lean?: number; hip?: V3; wide?: number; cues: string[]; hold?: number; props?: Prop[]; view?: number; legs?: Leg },
) => {
  const legs = o.legs ?? feet(o.wide ?? 0.17, 0, 20, [0.3, 0, 1])
  const back = arms === onBack
  const balanceBar = back || undefined
  return through(
    [
      {
        to: pose({ balanceBar, arms, legs, hip: [0, 0.908, 0], ...(back && { lean: 12, look: -10 }) }),
        take: 1.3,
        hold: 0.5,
        cue: o.cues[1]!,
      },
      {
        to: pose({ balanceBar, arms, legs, hip: o.hip ?? [0, 0.475, -0.25], lean: o.lean ?? 39, bend: 1, look: -(o.lean ?? 39) * 0.6 }),
        take: 1.8,
        hold: o.hold ?? 0.15,
        cue: o.cues[0]!,
      },
    ],
    o.props ?? [bar()],
    { view: o.view ?? 62 },
  )
}

/** Straight arms reaching forward for balance, palms facing each other. */
const ahead = (y: number) => straight(palm([0.17, y, 0.5], FWD, UP, [0.6, -1, 0]), FWD)

/* ---------- Hinges ---------- */
const grip = (x: number, y: number, z: number, thumb: V3 = IN) => arm([x, y, z], thumb, [0.6, 0, -1])
/** Hands on a bar that hangs from straight arms. */
const hung = (x: number, y: number, z: number) => straight(grip(x, y, z), DOWN)
const deadTop = pose({ arms: hung(0.265, 0.85, 0.09), legs: feet(0.11) })
const deadKnee = pose({ hip: [0, 0.72, -0.24], lean: 52, bend: 2, look: -22, arms: hung(0.265, 0.47, 0.09), legs: feet(0.11) })
const deadLow = pose({
  settle: UP,
  hip: [0, 0.53, -0.29],
  lean: 57,
  bend: 3,
  look: -28,
  arms: grip(0.285, 0.225, 0.08),
  legs: feet(0.11, 0, 10, [0.15, 0, 1]),
})
const hingeLow = (arms: Arm) => pose({ hip: [0, 0.82, -0.24], lean: 72, bend: 2, look: -30, arms, legs: feet(0.11) })

/* ---------- Lying presses ---------- */
const flatLegs = leg([0.28, 0, 0.36], [0.35, 1, 0.5], { yaw: 15 })
const lying = (arms: Arm, more = {}) => pose({ hip: [0, 0.545, 0.02], lean: -90, bend: -5, look: 5, arms, legs: flatLegs, ...more })
const press = (low: Arm, top: Arm, cues: string[], props: Prop[], hold = 0.1, view = 60) => {
  return through(
    [
      { to: lying(top), take: 1.1, hold: 0.4, cue: cues[1]! },
      { to: lying(low), take: 1.6, hold, cue: cues[0]! },
    ],
    [...bench, ...props],
    { view, tilt: 14 },
  )
}
const inclined = (arms: Arm) =>
  pose({ hip: [0, 0.53, 0.06], lean: -48, bend: -4, look: 12, arms, legs: leg([0.26, 0, 0.44], [0.35, 1, 0.6], { yaw: 15 }) })
const seated = (arms: Arm, o: Parameters<typeof pose>[0] = {}) =>
  pose({ hip: [0, 0.515, 0.03], lean: -8, arms, legs: leg([0.2, 0, 0.42], [0.25, 1, 0.8]), ...o })

/* ---------- Body in one line from the toes ---------- */
const plank = (toe: number, ankleY: number, angle: number, o: { arms: Arm; bend?: number; sag?: number; look?: number; wide?: number }) => {
  const a = angle * D
  const z = toe - 0.01
  return pose({
    hip: [0, ankleY + LEG * Math.sin(a) + (o.sag ?? 0), z + LEG * Math.cos(a)],
    lean: 90 - angle,
    bend: o.bend ?? 0,
    look: o.look ?? -12,
    arms: o.arms,
    legs: leg([o.wide ?? 0.09, 0, toe - 0.13], [0, -1, 0], { pitch: 65, toes: -52, pivot: 'toe', yaw: 0 }),
  })
}
const flatHand = (x: number, y: number, z: number, elbow: V3 = [0.7, 0.2, -1]) => palm([x, y + 0.022, z], FWD, IN, elbow)

/* ---------- Hanging and pulling ---------- */
const HIGH = 2.35
const hang = (x: number, thumb: V3, o: Partial<Pose> & { legs?: Leg } = {}) =>
  pose({
    hip: [0, 1.11, -0.02],
    arms: arm([x, HIGH, 0], thumb, [1, 0.2, 0.3]),
    settle: DOWN,
    legs: fly([0.07, 0.29, -0.14], [0.1, 0, 1], 35),
    look: -6,
    ...o,
  })
const pulled = (x: number, thumb: V3, elbow: V3, o: Partial<Pose> & { legs?: Leg } = {}) =>
  pose({
    hip: [0, 1.7, -0.17],
    lean: -9,
    bend: -6,
    look: -8,
    arms: arm([x, HIGH, 0], thumb, elbow),
    legs: fly([0.07, 0.9, -0.32], [0.1, 0, 1], 35),
    ...o,
  })

/* ---------- Standing with weights ---------- */
const steady = feet(0.13, 0, 8, [0.2, 0, 1])
const upright = (arms: Arm, o = {}) => pose({ hip: [0, 0.91, 0], arms, legs: steady, ...o })
const pair = (a: Pose, b: Pose, cues: [string, string], props: Prop[], look = {}, slow = 1.6) =>
  through(
    [
      { to: a, take: slow, hold: 0.35, cue: cues[1] },
      { to: b, take: slow * 0.8, hold: 0.25, cue: cues[0] },
    ],
    props,
    look,
  )

/* ---------- Walking and running ---------- */
interface Gait {
  stride: number
  lift: number
  hip: number
  bob: number
  lean?: number
  wide?: number
}
const gait =
  (g: Gait, arms: (phase: number) => { armL: Arm; armR: Arm }, more = {}) =>
  (phase: number) => {
    const ground = 0.6
    const step = (p: number, side: number): Leg => {
      const q = (((p + side) % 1) + 1) % 1
      const x = g.wide ?? 0.08
      if (q < ground) {
        const t = q / ground
        const z = g.stride * (1 - 2 * t)
        return leg(
          [x, 0, z],
          [0.1, 0, 1],
          t < 0.18
            ? { pitch: -16 * (1 - t / 0.18), pivot: 'heel', yaw: 6 }
            : { pitch: 32 * Math.max(0, (t - 0.62) / 0.38) ** 1.4, toes: -28 * Math.max(0, (t - 0.62) / 0.38), pivot: 'toe', yaw: 6 },
        )
      }
      const t = (q - ground) / (1 - ground)
      const s = t * t * (3 - 2 * t)
      const up = Math.sin(Math.PI * Math.min(1, t * 1.08) ** 0.75)
      return leg([x, g.lift * up, g.stride * (-1 + 2 * s)], [0.1, 0, 1], {
        pitch: (1 - t) * (32 + 14 * up) - 16 * t ** 3,
        pivot: 'toe',
        yaw: 6,
        toes: -28 * (1 - t) ** 3,
      })
    }
    const w = phase * Math.PI * 4
    return pose({
      hip: [0, g.hip + g.bob * Math.cos(w + Math.PI * 1.2), 0],
      lean: g.lean ?? 3,
      turn: 5 * Math.cos(phase * Math.PI * 2) * -0.7,
      twist: 11 * Math.cos(phase * Math.PI * 2) * 0.6,
      legL: step(phase, 0),
      legR: step(phase, 0.5),
      ...arms(phase),
      ...more,
    })
  }
/** Passes smoothly through values given around a cycle, from 0 to 1. */
const around = (keys: [number, number][]) => (phase: number) => {
  const n = keys.length
  const p = ((phase % 1) + 1) % 1
  let i = keys.findIndex(([at], k) => p >= at && (k === n - 1 || p < keys[k + 1]![0]))
  if (i < 0) i = n - 1
  const key = (k: number): [number, number] => {
    const turn = Math.floor(k / n)
    const [at, v] = keys[k - turn * n]!
    return [at + turn, v]
  }
  const q = p < keys[0]![0] ? p + 1 : p
  const [a, b, c, d] = [key(i - 1), key(i), key(i + 1), key(i + 2)]
  const l = c[0] - b[0]
  const t = (q - b[0]) / l
  const [m1, m2] = [((c[1] - a[1]) / (c[0] - a[0])) * l, ((d[1] - b[1]) / (d[0] - b[0])) * l]
  return (2 * t ** 3 - 3 * t * t + 1) * b[1] + (t ** 3 - 2 * t * t + t) * m1 + (3 * t * t - 2 * t ** 3) * c[1] + (t ** 3 - t * t) * m2
}
interface Stride {
  /** Where the foot lands in front of the hips and where it leaves the ground behind them. */
  land: number
  leave: number
  hip: number
  bob: number
  lean: number
  /** Thigh forward from hanging, and knee bend, in the air. */
  thigh: [number, number][]
  knee: [number, number][]
  arms: number
}
const [THIGH, SHIN, ANKLE, BALL] = [0.372, 0.456, 0.092, [0.041, 0.146]] as const
/** Part of the cycle in which a foot is on the ground. The rest of it swings through, and twice nobody touches the ground. */
const STANCE = 0.36
/**
 * Running as it looks from the side: the foot lands almost under the body on a bent knee, pushes off behind, the heel
 * comes up toward the seat, the knee drives forward and the lower leg swings out just before landing.
 */
const running = (g: Stride) => {
  const height = (p: number) => g.hip + g.bob * Math.cos((p - 0.43) * Math.PI * 4)
  const tilt = around([
    [0.03, -2],
    [0.09, 0],
    [0.17, 2],
    [0.26, 16],
    [STANCE, 46],
    [0.46, 74],
    [0.57, 84],
    [0.68, 56],
    [0.79, 24],
    [0.9, 0],
    [0.97, -7],
  ])
  /** Ankle of the standing foot, which rolls over its ball. */
  const stand = (p: number): [number, number] => {
    const a = Math.max(0, tilt(p)) * D
    const [y, z] = [ANKLE - BALL[0], -BALL[1]]
    const foot = g.land + (g.leave - g.land) * (p / STANCE)
    return [foot + BALL[1] + z * Math.cos(a) + y * Math.sin(a), BALL[0] + y * Math.cos(a) - z * Math.sin(a) - 0]
  }
  const air = (p: number): [number, number] => {
    const k = around(g.knee)(p)
    const t = around(g.thigh)(p)
    return [THIGH * Math.sin(t * D) + SHIN * Math.sin((t - k) * D), height(p) - THIGH * Math.cos(t * D) - SHIN * Math.cos((t - k) * D)]
  }
  const times = [0, 0.06, 0.12, 0.18, 0.24, 0.3, STANCE, 0.45, 0.54, 0.63, 0.72, 0.81, 0.9, 0.96]
  const spots = times.map((p) => [p, ...(p <= STANCE ? stand(p) : air(p))] as [number, number, number])
  const [forward, up] = [around(spots.map((x) => [x[0], x[1]])), around(spots.map((x) => [x[0], x[2]]))]
  const step = (p: number): Leg => {
    const q = ((p % 1) + 1) % 1
    const [z, y] = q <= STANCE ? stand(q) : [forward(q), up(q)]
    const lifted = Math.max(0, tilt(q))
    const ease = (x: number) => x * x * (3 - 2 * x)
    const contact = q <= STANCE ? 1 : ease(Math.max(0, 1 - Math.min(q - STANCE, 1 - q) / 0.08))
    return leg([0.078, y, z], [0.055, 0, 1], {
      contact,
      pitch: tilt(q),
      pivot: 'air',
      yaw: 5,
      toes: -lifted * 0.85 * (1 - ease(Math.max(0, Math.min(1, (q - STANCE) / 0.095)))),
    })
  }
  const upper = [0.27, 0.36]
  /** The arm swings from the shoulder with a bent elbow: the hand goes from beside the hip to in front of the chest. */
  const armAt = (k: number): Arm => {
    const w = (k + 1) / 2
    const swing = -14 + g.arms * 34 * k
    const bent = 92 + 14 * w
    const [a, b] = [swing * D, (swing + bent) * D]
    const [ey, ez] = [-upper[0]! * Math.cos(a), upper[0]! * Math.sin(a)]
    const out = 0.27 - 0.15 * w
    return {
      hold: {
        on: CHEST,
        at: [out, 1.43 + ey - upper[1]! * Math.cos(b), 0.0 + ez + upper[1]! * Math.sin(b)],
        thumb: [-0.25 * w, Math.sin(b), Math.cos(b)],
        round: 0.004,
        curl: 70,
      },
      elbow: [0.35, ey * 3, ez * 3 - 0.35],
    }
  }
  return (phase: number) => {
    const c = Math.cos((phase + 0.055) * Math.PI * 2)
    // The body stays over the leg that carries it.
    const support = Math.cos((phase - 0.18) * Math.PI * 2)
    return pose({
      hip: [0.018 * support, height(phase), 0],
      lean: g.lean,
      bend: 2,
      look: -g.lean * 0.7,
      turn: -7 * c,
      twist: 17 * c,
      gaze: -9 * c,
      // The side in the air drops a little.
      roll: 2.1 * support,
      legL: step(phase),
      legR: step(phase + 0.5),
      armL: armAt(-c),
      armR: armAt(c),
    })
  }
}
const run = (g: Stride, seconds: number, cues: string[]) => {
  const stride = running(g)
  return cycle(
    seconds * 2 * cues.length,
    (p) => stride((p * cues.length * 2) % 1),
    cues.map((text, i) => ({ at: i * seconds * 2, text })),
    [],
    { view: 80, still: seconds * 0.4 },
  )
}
const swing = (amount: number) => (phase: number) => {
  const one = (s: number): Arm => {
    const k = Math.cos(phase * Math.PI * 2) * s * amount
    return arm([0.26, 0.835 + 0.05 * Math.abs(k), 0.05 + 0.26 * k], [0, 0.2, 1], [0.3, 0, -1])
  }
  return { armL: one(-1), armR: one(1) }
}
const carry = (a: Arm) => () => ({ armL: a, armR: a })
const loaded: Gait = { stride: 0.17, lift: 0.07, hip: 0.886, bob: 0.008, lean: 5, wide: 0.1 }
/** Several steps for one pass through the words. */
const walk = (
  g: Gait,
  arms: (p: number) => { armL: Arm; armR: Arm },
  cues: string[],
  props: Prop[],
  o: { step?: number; view?: number; more?: object } = {},
) => {
  const step = o.step ?? 1.1
  return cycle(
    step * cues.length,
    (p) => gait(g, arms, o.more)((p * cues.length) % 1),
    cues.map((t, i) => ({ at: i * step, text: t })),
    props,
    { view: o.view ?? 50, still: step * 0.05 },
  )
}

/* ---------- Olympic lifts ---------- */
const olympic = (x: number) => {
  const g = (y: number, z: number, elbow: V3 = [0.8, 0.5, -0.4]) => arm([x, y, z], IN, elbow)
  const drop = x > 0.3 ? 0.06 : 0
  return {
    floor: pose({
      settle: UP,
      hip: [0, 0.5 - drop * 1.3, -0.27],
      lean: 53 + drop * 200,
      bend: 2,
      look: -28,
      arms: g(0.225, 0.09),
      legs: feet(0.12, 0, 12, [0.15, 0, 1]),
    }),
    knee: pose({
      hip: [0, 0.71 - drop, -0.24],
      lean: 52 + drop * 60,
      bend: 2,
      look: -22,
      arms: straight(g(0.47, 0.115), DOWN),
      legs: feet(0.12, 0, 14),
    }),
    power: pose({ hip: [0, 0.8, -0.06], lean: 14, arms: straight(g(0.74 + drop * 1.6, 0.17), DOWN), legs: feet(0.12, 0, 14) }),
    drive: pose({
      hip: [0, 0.965, 0.02],
      lean: -7,
      shrug: 11,
      arms: straight(g(0.95 + drop * 1.6, 0.1), DOWN),
      legs: leg([0.12, 0, 0], [0.2, 0, 1], { pitch: 32, toes: -30, pivot: 'toe', yaw: 14 }),
    }),
  }
}
const rackSquat = pose({ hip: [0, 0.44, -0.16], lean: 20, bend: 2, look: -10, arms: inFront, legs: feet(0.17, 0.02, 20, [0.6, 0, 1]) })
const rackPower = pose({ hip: [0, 0.76, -0.09], lean: 12, look: -5, arms: inFront, legs: feet(0.17, 0.02, 20, [0.6, 0, 1]) })
const rackStand = pose({ hip: [0, 0.908, 0], arms: inFront, legs: feet(0.16, 0, 16) })
const above = (x: number, z = 0.02, y = 2.12) => straight(arm([x, y, z], IN, [1, -0.1, 0.1]), UP)
const overSquat = pose({
  hip: [0, 0.44, -0.2],
  lean: 32,
  bend: -4,
  look: -14,
  arms: straight(arm([0.42, 1.52, 0.08], IN, [1, 0, 0]), UP),
  legs: feet(0.17, 0.02, 20, [0.6, 0, 1]),
})
const overStand = pose({ hip: [0, 0.906, 0], arms: straight(arm([0.42, 2.09, 0.0], IN, [1, 0, 0]), UP), legs: feet(0.17, 0.02, 20) })
const deck: Prop = box([2.4, 0.02, 1.5], [0, -0.012, 0], 'wood')
const lift = (stops: Stop[], props: Prop[] = [bar(), deck], look = {}) => through(stops, props, { view: 50, ...look })
const dip = (arms: Arm) => pose({ hip: [0, 0.79, -0.02], arms, legs: feet(0.15, 0, 14) })
const burst = (arms: Arm) =>
  pose({ hip: [0, 0.955, 0.01], arms, legs: leg([0.15, 0, 0], [0.2, 0, 1], { pitch: 30, toes: -28, pivot: 'toe', yaw: 14 }) })

/* ---------- Kettlebell ---------- */
const bell = (on: 'L' | 'R' | 'hands', hangs: 'arm' | 'down' | 'rack' | 'up' = 'down'): Prop => ({ kind: 'kettlebell', on, hang: hangs })
const racked = palm([0.16, 1.36, 0.2], [-0.3, 1, 0], [0.6, 0, -0.7], [0.5, -1, 0.1], { on: CHEST, curl: 74 })
const free = palm([0.36, 0.95, 0.1], [0.5, -0.8, 0.3], FWD, [0.5, 0, -1])
const bellBack = pose({
  hip: [0, 0.76, -0.25],
  lean: 56,
  bend: 2,
  look: -26,
  armL: arm([0.03, 0.6, -0.04], IN, [0.6, 0, -1]),
  armR: free,
  legs: feet(0.23, 0, 22, [0.6, 0, 1]),
})
const bellOut = pose({
  hip: [0, 0.87, -0.06],
  lean: 14,
  armL: arm([0.13, 1.02, 0.5], IN, [0.6, 0, -1]),
  armR: free,
  legs: feet(0.23, 0, 22, [0.6, 0, 1]),
})
const wideStand = feet(0.23, 0, 22, [0.6, 0, 1])

/* ---------- Floor ---------- */
/** A lower leg that rests on the ground from the knee to the back of the foot. */
const shinDown = (x: number, z: number) => fly([x, 0.105, z], [0, -0.5, 1], 158)
const onBackFloor = (o: Parameters<typeof pose>[0]) => pose({ hip: [0, 0.14, 0], lean: -90, look: 8, ...o })
const allFours = (o: Parameters<typeof pose>[0]) =>
  pose({
    hip: [0, 0.43, -0.32],
    lean: 82,
    arms: flatHand(0.19, 0, 0.13, [0.3, 0, -1]),
    legs: shinDown(0.1, -0.77),
    ...o,
  })
/** The palm on the back of the head, the elbow out to the side. */
const behindHead = (elbow: V3) => palm([0.06, 1.725, -0.05], [-1, 0.25, 0], [0, -1, 0], elbow, { on: 'head' })
/** The palm on the front thigh, just above the knee. It stays there while the leg moves. */
const onThigh = {
  armL: palm([0.135, 0.655, 0.127], DOWN, IN, [0.9, -0.3, -0.5], { on: 'upperleg02L' }),
  armR: arm([0.26, 0.85, 0.03], FWD, [0.3, 0, -1], { on: 'root', long: DOWN }),
}
const kneel = (o: Parameters<typeof pose>[0]) => pose({ hip: [0, 0.43, 0], legs: shinDown(0.12, -0.45), ...o })
const halfKneel = (o: Parameters<typeof pose>[0]) =>
  pose({
    hip: [0, 0.42, 0],
    legL: leg([0.12, 0, 0.4], [0.05, 1, 1], { yaw: 0 }),
    legR: shinDown(0.1, -0.45),
    ...o,
  })

const elbowsDown: Arm = { hold: { at: [0.17, 0.05, 0.53], thumb: UP, spare: FWD }, elbow: [0.1, -1, -0.6] }
const mat3: Prop = box([1.95, 0.02, 0.75], [0.15, -0.012, 0.05], 'pad')
const free3 = palm([0.36, 0.95, 0.4], [0.5, -0.8, 0.3], FWD, [0.5, 0, -1])

/* ---------- Bikes and rowers ---------- */
const bike = (rate: number, cues: string[]): Motion => {
  const crank: V3 = [0, 0.32, 0.12]
  const at = (p: number): Pose => {
    const foot = (off: number): Leg => {
      const a = (p + off) * 2 * Math.PI
      const c = Math.cos(a)
      return fly([0.1, crank[1] + 0.165 * c + 0.1, crank[2] + 0.165 * Math.sin(a) - 0.12], [0.05, 0.3, 1], 14 - 12 * c)
    }
    return pose({
      hip: [0, 1.0, -0.19],
      lean: 36,
      bend: 8,
      look: -28,
      arms: arm([0.2, 1.05, 0.44], [0, 0.35, 1], [0.6, -1, -0.2]),
      legL: foot(0),
      legR: foot(0.5),
    })
  }
  const props: Prop[] = [
    box([0.15, 0.06, 0.26], [0, 0.89, -0.22]),
    tube(0.025, 0.62, [0, 0.58, -0.16], [0, 0, 90]),
    tube(0.03, 0.72, [0, 0.3, 0.12], [0, 90, 0]),
    { kind: 'ring', radius: 0.22, tube: 0.035, at: [0, 0.3, 0.52], turn: [0, 90, 0], finish: 'rubber' },
    tube(0.17, 0.03, [0, 0.32, 0.12], undefined, 'metal'),
    tube(0.025, 0.72, [0, 0.66, 0.44], [0, 0, 90]),
    tube(0.014, 0.42, [0, 1.02, 0.44]),
    tube(0.014, 0.16, [0.2, 1.05, 0.44], [0, 90, 0], 'rubber'),
    tube(0.014, 0.16, [-0.2, 1.05, 0.44], [0, 90, 0], 'rubber'),
    box([0.5, 0.04, 0.07], [0, 0.02, -0.25], 'metal'),
    box([0.5, 0.04, 0.07], [0, 0.02, 0.6], 'metal'),
    box([0.05, 0.04, 0.85], [0, 0.03, 0.17], 'metal'),
  ]
  return cycle(
    rate * 4,
    (p) => at((p * 4) % 1),
    cues.map((text, i) => ({ at: (i * rate * 4) / cues.length, text })),
    props,
    { view: 72 },
  )
}

/* ---------- Machines ---------- */
const machineSeat = (back = 82): Prop[] => [...seat(back, 0.42, 0.7), box([0.09, 1.5, 0.09], [0, 0.75, -0.42], 'metal')]

const legPress = (() => {
  const at = (d: number, h: number, lean: number) =>
    pose({
      hip: [0, 0.3, 0.02],
      lean,
      look: 18,
      arms: arm([0.35, 0.33, 0.02], FWD, [0.6, 0, -1]),
      legs: fly([0.15, h, d], [0.35, 1, 0], -118),
    })
  return through(
    [
      { to: at(0.6, 0.92, -42), take: 1.3, hold: 0.3, cue: 'Press through the whole foot. Keep a slight bend in the knees.' },
      { to: at(0.31, 0.68, -42), take: 1.8, hold: 0.15, cue: 'Let the knees come toward the chest. Keep the lower back on the pad.' },
    ],
    [
      box([0.4, 0.09, 0.34], [0, 0.2, 0.0], 'pad', [-14, 0, 0]),
      box([0.4, 0.09, 0.8], [0, 0.44, -0.44], 'pad', [41, 0, 0]),
      { kind: 'box', size: [0.62, 0.05, 0.5], at: [0, -0.115, 0.05], finish: 'metal', on: 'feet' },
      box([0.1, 0.08, 1.25], [0, 0.47, 0.72], 'metal', [-39, 0, 0]),
      box([0.1, 0.75, 0.1], [0, 0.42, 1.1], 'metal'),
      box([0.95, 0.05, 1.7], [0, 0.03, 0.2], 'metal'),
    ],
    { view: 68 },
  )
})()

const curlSeat = (legs: Leg) => pose({ hip: [0, 0.62, 0], lean: -12, arms: arm([0.26, 0.57, 0.02], FWD, [0.5, 0, -1]), legs })
const M: Record<string, Motion> = {
  /* Squats and legs */
  'Back squat': squat(onBack, {
    cues: ['Breathe in, brace and sit down between your hips.', 'Push the whole foot into the floor and stand up.'],
  }),
  'Paused squat': squat(onBack, { hold: 2, cues: ['Sit down and stay there for two seconds. Stay tight.', 'Drive up without bouncing.'] }),
  'Front squat': squat(crossed, {
    props: [bar(0.225, { on: CHEST, at: [0, 1.48, 0.21] })],
    lean: 20,
    hip: [0, 0.45, -0.15],
    cues: ['Elbows high, chest up, sit straight down.', 'Stand up and keep the elbows up.'],
  }),
  'Goblet squat': squat(goblet, {
    lean: 18,
    hip: [0, 0.43, -0.13],
    wide: 0.19,
    props: [bell('hands', 'up')],
    cues: ['Hold the weight to your chest and sit between your knees.', 'Stand up tall. Squeeze your glutes.'],
  }),
  'Bodyweight squat': through(
    [
      {
        to: pose({ legs: feet(0.17, 0, 20, [0.3, 0, 1]), arms: ahead(1.33) }),
        take: 1.2,
        hold: 0.3,
        cue: 'Push through the whole foot and stand up.',
      },
      {
        to: pose({
          hip: [0, 0.475, -0.25],
          lean: 38,
          bend: 1,
          look: -20,
          legs: feet(0.17, 0, 20, [0.3, 0, 1]),
          arms: ahead(1.02),
        }),
        take: 1.6,
        hold: 0.15,
        cue: 'Reach forward and sit back and down. Heels stay down.',
      },
    ],
    [],
    { view: 50 },
  ),
  'Pistol squat': through(
    [
      {
        to: pose({
          hip: [0.05, 0.9, 0],
          arms: ahead(1.33),
          legL: leg([0.07, 0, 0], [0.1, 0, 1], { yaw: 5 }),
          legR: fly([0.06, 0.35, 0.46], [0, 0.2, 1], -15),
        }),
        take: 1.8,
        hold: 0.4,
        cue: 'Drive through the whole foot to stand.',
      },
      {
        to: pose({
          hip: [0.05, 0.31, -0.17],
          lean: 40,
          bend: 14,
          look: -28,
          arms: ahead(0.86),
          legL: leg([0.07, 0, 0], [0.15, 0, 1], { yaw: 5 }),
          legR: fly([0.06, 0.2, 0.62], [0, 0.4, 1], -50),
        }),
        take: 2,
        hold: 0.2,
        cue: 'Lower on one leg. Keep the other leg off the floor.',
      },
    ],
    [],
    { view: 60 },
  ),
  'Leg press': legPress,
  'Hack squat': through(
    [
      {
        to: pose({
          hip: [0, 0.98, -0.13],
          lean: -20,
          arms: palm([0.26, 1.5, 0.17], [0, 1, -0.2], IN, [0.6, -1, 0.3], { on: CHEST, curl: 74 }),
          legs: leg([0.15, 0.105, 0.22], [0.3, 0.3, 1], { pitch: -18 }),
        }),
        take: 1.4,
        hold: 0.3,
        cue: 'Press up through mid-foot. Do not lock the knees hard.',
      },
      {
        to: pose({
          hip: [0, 0.57, 0.02],
          lean: -20,
          arms: palm([0.26, 1.5, 0.17], [0, 1, -0.2], IN, [0.6, -1, 0.3], { on: CHEST, curl: 74 }),
          legs: leg([0.15, 0.105, 0.22], [0.4, 0.3, 1], { pitch: -18 }),
        }),
        take: 1.8,
        hold: 0.15,
        cue: 'Slide down with your back flat on the pad.',
      },
    ],
    [
      box([0.4, 0.8, 0.08], [0, 1.18, -0.14], 'pad', undefined, CHEST),
      box([0.6, 0.05, 0.45], [0, 0.09, 0.27], 'metal', [-18, 0, 0]),
      box([0.07, 0.07, 1.9], [0.38, 0.92, -0.32], 'metal', [70, 0, 0]),
      box([0.07, 0.07, 1.9], [-0.38, 0.92, -0.32], 'metal', [70, 0, 0]),
      box([0.09, 0.06, 0.2], [0.13, 1.45, 0.01], 'pad', undefined, CHEST),
      box([0.09, 0.06, 0.2], [-0.13, 1.45, 0.01], 'pad', undefined, CHEST),
      box([0.9, 0.05, 1.3], [0, 0.025, -0.15], 'metal'),
    ],
    { view: 62 },
  ),
  'Bulgarian split squat': through(
    [
      {
        to: pose({
          hip: [0, 0.83, -0.04],
          lean: 10,
          legL: leg([0.1, 0, 0.2], [0.1, 0, 1], { yaw: 4 }),
          legR: fly([0.1, 0.525, -0.55], [0.05, -0.6, 1], 152),
          arms: straight(arm([0.27, 0.77, 0.05], FWD, [0.3, 0, -1]), DOWN),
        }),
        take: 1.4,
        hold: 0.3,
        cue: 'Push through the front heel to come up.',
      },
      {
        to: pose({
          hip: [0, 0.46, -0.08],
          lean: 20,
          look: -10,
          legL: leg([0.1, 0, 0.2], [0.1, 0, 1], { yaw: 4 }),
          legR: fly([0.1, 0.525, -0.55], [0.05, -1, 0.7], 158),
          arms: straight(arm([0.27, 0.39, 0.12], FWD, [0.3, 0, -1]), DOWN),
        }),
        take: 1.7,
        hold: 0.15,
        cue: 'Drop straight down until the back knee is near the floor.',
      },
    ],
    [
      ...dumbbells,
      box([1.0, 0.08, 0.32], [0, 0.4, -0.66]),
      box([0.06, 0.36, 0.06], [0.4, 0.18, -0.66], 'metal'),
      box([0.06, 0.36, 0.06], [-0.4, 0.18, -0.66], 'metal'),
    ],
    { view: 65 },
  ),
  'Walking lunge': (() => {
    const d = (y: number, z: number) => straight(arm([0.31, y, z], FWD, [0.3, 0, -1]), DOWN)
    const up = pose({ hip: [0, 0.911, 0], arms: d(0.85, 0.03) })
    const low = (left: boolean) => {
      const front = leg([0.1, 0, 0.36], [0.05, 0, 1], { yaw: 3 })
      const back = leg([0.1, 0, -0.62], [0, -0.6, 1], { pitch: 55, toes: -50, pivot: 'toe', yaw: 0 })
      return pose({ hip: [0, 0.5, -0.04], lean: 7, arms: d(0.45, 0.05), legL: left ? front : back, legR: left ? back : front })
    }
    return through(
      [
        { to: up, take: 1.1, cue: 'Push off and bring the feet together.' },
        { to: low(true), take: 1.2, hold: 0.15, cue: 'Step forward and lower the back knee toward the floor.' },
        { to: up, take: 1.1, cue: 'Push off the front foot.' },
        { to: low(false), take: 1.2, hold: 0.15, cue: 'Now the other leg.' },
      ],
      dumbbells,
      { view: 60 },
    )
  })(),
  'Leg extension': pair(
    curlSeat(fly([0.11, 0.19, 0.33], [0.05, 1, 0.6], -5)),
    curlSeat(fly([0.11, 0.62, 0.82], [0, 1, 0.1], -75)),
    ['Straighten the knees until the legs are level.', 'Lower slowly. Keep the thighs on the seat.'],
    [
      box([0.42, 0.09, 0.42], [0, 0.48, 0.07]),
      box([0.4, 0.7, 0.08], [0, 0.88, -0.24], 'pad', [-10, 0, 0]),
      box([0.1, 0.44, 0.1], [0, 0.22, 0.05], 'metal'),
      box([0.7, 0.05, 0.9], [0, 0.025, 0], 'metal'),
      tube(0.05, 0.44, [0, 0.19, 0.125], undefined, 'pad', 'lowerleg01L'),
    ],
    { view: 65 },
  ),
  'Seated leg curl': pair(
    curlSeat(fly([0.11, 0.6, 0.82], [0, 1, 0.1], -72)),
    curlSeat(fly([0.11, 0.24, 0.17], [0.05, 1, 0.6], 10)),
    ['Pull the heels down and under the seat.', 'Let the legs rise slowly until nearly straight.'],
    [
      box([0.42, 0.09, 0.36], [0, 0.48, 0.02]),
      box([0.4, 0.7, 0.08], [0, 0.88, -0.24], 'pad', [-10, 0, 0]),
      box([0.1, 0.44, 0.1], [0, 0.22, 0.02], 'metal'),
      box([0.7, 0.05, 0.9], [0, 0.025, 0], 'metal'),
      tube(0.05, 0.44, [0, 0.19, -0.1], undefined, 'pad', 'lowerleg01L'),
    ],
    { view: 65 },
  ),
  'Lying leg curl': (() => {
    const at = (l: Leg) =>
      pose({ hip: [0, 0.672, -0.05], lean: 90, look: -14, arms: arm([0.22, 0.43, 0.56], [0, 0.2, 1], [1, 0, 0.3]), legs: l })
    return pair(
      at(fly([0.1, 0.62, -0.88], [0, -1, 0.1], 88)),
      at(fly([0.1, 0.98, -0.32], [0, -1, 0], 185)),
      ['Curl the heels toward your glutes. Hips stay down.', 'Lower slowly until the legs are nearly straight.'],
      [
        box([0.4, 0.09, 1.25], [0, 0.5, 0.1]),
        box([0.08, 0.45, 0.08], [0, 0.23, 0.5], 'metal'),
        box([0.08, 0.45, 0.08], [0, 0.23, -0.35], 'metal'),
        box([0.6, 0.05, 1.2], [0, 0.025, 0.1], 'metal'),
        tube(0.05, 0.42, [0, 0.19, -0.1], undefined, 'pad', 'lowerleg01L'),
      ],
      { view: 70, tilt: 14 },
    )
  })(),
  'Nordic curl': through(
    [
      {
        to: kneel({ arms: palm([0.2, 1.12, 0.3], [0, 0.6, 1], UP, [0.5, -1, 0]) }),
        take: 1.8,
        hold: 0.4,
        cue: 'Pull back up with your hamstrings, or push off the floor to help.',
      },
      {
        to: kneel({ hip: [0, 0.27, 0.33], lean: 64, look: -20, arms: palm([0.26, 0.05, 0.86], FWD, IN, [0.8, 0, -1]) }),
        take: 2.8,
        hold: 0.2,
        cue: 'Lower as slowly as you can. Keep a straight line from knees to shoulders.',
      },
    ],
    [tube(0.05, 0.5, [0, 0.215, -0.37], undefined, 'pad'), box([0.5, 0.03, 0.9], [0, 0.0, -0.15])],
    { view: 72 },
  ),
  'Standing calf raise': (() => {
    const at = (h: number, p: number) =>
      pose({
        hip: [0, 0.99 + h, 0],
        arms: palm([0.25, 1.48, 0.19], [0, 1, -0.2], IN, [0.7, -1, 0.3], { on: CHEST, curl: 74 }),
        legs: leg([0.1, 0.1, 0], [0.1, 0, 1], { pitch: p, toes: -p * 0.8, pivot: 'toe', yaw: 4 }),
      })
    return pair(
      at(-0.03, -14),
      at(0.075, 40),
      ['Rise as high as you can onto the balls of the feet.', 'Lower the heels below the step for a stretch.'],
      [
        box([0.55, 0.1, 0.24], [0, 0.05, 0.17], 'metal'),
        box([0.1, 0.07, 0.26], [0.14, 1.46, 0.01], 'pad', undefined, CHEST),
        box([0.1, 0.07, 0.26], [-0.14, 1.46, 0.01], 'pad', undefined, CHEST),
        ...post(0, 0.5, 1.7),
      ],
      { view: 70 },
    )
  })(),
  'Seated calf raise': (() => {
    const at = (h: number, p: number) =>
      pose({
        hip: [0, 0.545, -0.02],
        arms: arm([0.13, 0.715 + h, 0.36], IN, [0.7, -0.6, -1]),
        legs: leg([0.12, 0.1, 0.42], [0.1, 1, 0.8], { pitch: p, toes: -p * 0.8, pivot: 'toe', yaw: 4 }),
      })
    return pair(
      at(-0.02, -16),
      at(0.07, 36),
      ['Push up onto the balls of the feet.', 'Lower the heels slowly past the step.'],
      [
        box([0.4, 0.09, 0.36], [0, 0.42, -0.02]),
        box([0.08, 0.36, 0.08], [0, 0.18, -0.05], 'metal'),
        box([0.55, 0.1, 0.22], [0, 0.05, 0.6], 'metal'),
        tube(0.05, 0.44, [0, -0.045, 0.0], undefined, 'pad', 'hands'),
      ],
      { view: 68 },
    )
  })(),
  'Tibialis raise': pair(
    pose({
      hip: [0, 0.86, -0.36],
      lean: -10,
      legs: leg([0.1, 0, 0.0], [0.1, 0, 1], { yaw: 4 }),
      arms: arm([0.25, 0.83, -0.32], FWD, [0.4, 0, -1]),
    }),
    pose({
      hip: [0, 0.86, -0.36],
      lean: -10,
      legs: leg([0.1, 0, 0], [0.1, 0, 1], { pitch: -30, pivot: 'heel', yaw: 4 }),
      arms: arm([0.25, 0.83, -0.32], FWD, [0.4, 0, -1]),
    }),
    ['Pull the toes up toward your shins.', 'Lower them slowly.'],
    [box([1.3, 2, 0.06], [0, 1, -0.6], 'cloth')],
    { view: 60 },
  ),
  'Hip abduction machine': (() => {
    const at = (x: number) =>
      seated(arm([0.27, 0.5, 0.02], FWD, [0.6, 0, -1]), {
        lean: -14,
        hip: [0, 0.505, 0.02],
        legs: leg([x, 0.1, 0.42], [x * 1.6, 1, 0.8], { yaw: x * 60 }),
      })
    return pair(
      at(0.1),
      at(0.42),
      ['Push the knees apart.', 'Bring them back slowly.'],
      [
        ...machineSeat(76),
        box([0.04, 0.16, 0.2], [0.2, 0.42, 0.02], 'pad', undefined, 'lowerleg01L'),
        box([0.04, 0.16, 0.2], [-0.2, 0.42, 0.02], 'pad', undefined, 'lowerleg01R'),
      ],
      { view: 20, tilt: 16 },
    )
  })(),
  'Hip adduction machine': (() => {
    const at = (x: number) =>
      seated(arm([0.27, 0.5, 0.02], FWD, [0.6, 0, -1]), {
        lean: -14,
        hip: [0, 0.505, 0.02],
        legs: leg([x, 0.1, 0.42], [x * 1.6, 1, 0.8], { yaw: x * 60 }),
      })
    return pair(
      at(0.42),
      at(0.12),
      ['Squeeze the knees together.', 'Let them open slowly.'],
      [
        ...machineSeat(76),
        box([0.04, 0.16, 0.2], [0.045, 0.42, 0.02], 'pad', undefined, 'lowerleg01L'),
        box([0.04, 0.16, 0.2], [-0.045, 0.42, 0.02], 'pad', undefined, 'lowerleg01R'),
      ],
      { view: 20, tilt: 16 },
    )
  })(),

  /* Hinges */
  'Conventional deadlift': through(
    [
      { to: deadTop, take: 0.9, hold: 0.6, cue: 'Stand tall. Squeeze the glutes, do not lean back.' },
      { to: deadKnee, take: 1, cue: 'Push the hips back and slide the bar down the thighs.' },
      { to: deadLow, take: 0.8, hold: 0.6, cue: 'Bar over mid-foot, back flat, take the slack out.' },
      { to: deadKnee, take: 0.9, cue: 'Push the floor away. Keep the bar close.' },
    ],
    [bar()],
    { view: 58, still: 2.9 },
  ),
  'Sumo deadlift': (() => {
    const l = (k: V3 = [1, 0, 0.6]) => leg([0.48, 0, 0], k, { yaw: 44 })
    return through(
      [
        {
          to: pose({ hip: [0, 0.76, -0.03], arms: hung(0.1, 0.735, 0.16), legs: l() }),
          take: 1.4,
          hold: 0.5,
          cue: 'Push the knees out and stand up. Lock out tall.',
        },
        {
          to: pose({ hip: [0, 0.46, -0.2], lean: 42, bend: 3, look: -20, arms: grip(0.1, 0.225, 0.16), legs: l() }),
          take: 1.8,
          hold: 0.6,
          cue: 'Wide feet, hands inside the knees, chest up.',
        },
      ],
      [bar()],
      { view: 35 },
    )
  })(),
  'Romanian deadlift': pair(
    deadTop,
    hingeLow(hung(0.265, 0.42, 0.1)),
    ['Push the hips straight back. Slight bend in the knees.', 'Drive the hips forward to stand.'],
    [bar()],
    { view: 65 },
    1.9,
  ),
  'Dumbbell Romanian deadlift': pair(
    pose({ arms: straight(arm([0.22, 0.855, 0.14], [-1, 0, 0.3], [0.6, 0, -1]), DOWN), legs: feet(0.11) }),
    hingeLow(straight(arm([0.22, 0.46, 0.16], [-1, 0, 0.3], [0.6, 0, -1]), DOWN)),
    ['Push the hips back. Keep the weights close to your legs.', 'Drive the hips forward to stand.'],
    dumbbells,
    { view: 60 },
    1.9,
  ),
  'Trap-bar deadlift': (() => {
    const a = (y: number, z: number) => arm([0.33, y, z], FWD, [0.6, 0, -1])
    return pair(
      pose({ arms: straight(a(0.85, 0.02), DOWN), legs: feet(0.12) }),
      pose({ hip: [0, 0.5, -0.25], lean: 46, bend: 3, look: -22, settle: UP, arms: a(0.27, 0.05), legs: feet(0.12, 0, 12, [0.3, 0, 1]) }),
      ['Sit back and down, chest up.', 'Push the floor away and stand tall.'],
      [
        // The frame goes around the legs, so nothing runs through the middle.
        ...[1, -1].flatMap((k): Prop[] => [
          tube(0.014, 0.16, [k * 0.33, 0, 0], [0, 90, 0], 'rubber', 'hands'),
          tube(0.016, 0.66, [k * 0.4, -0.045, 0], [0, 90, 0], 'metal', 'hands'),
          tube(0.026, 0.58, [k * 0.69, -0.045, 0], undefined, 'metal', 'hands'),
          tube(0.225, 0.06, [k * 0.7, -0.045, 0], undefined, 'rubber', 'hands'),
          tube(0.16, 0.066, [k * 0.7, -0.045, 0], undefined, 'accent', 'hands'),
          tube(0.15, 0.07, [k * 0.7, -0.045, 0], undefined, 'rubber', 'hands'),
          tube(0.016, 0.82, [0, -0.045, k * 0.33], undefined, 'metal', 'hands'),
        ]),
      ],
      { view: 50 },
    )
  })(),
  'Good morning': pair(
    pose({ arms: onBack, legs: feet(0.13) }),
    pose({ hip: [0, 0.84, -0.24], lean: 68, bend: 2, look: -26, arms: onBack, legs: feet(0.13) }),
    ['Push the hips back and bow forward with a flat back.', 'Drive the hips forward to stand.'],
    [bar(0.17)],
    { view: 60 },
    1.9,
  ),
  'Back extension': (() => {
    const at = (lean: number, bend: number, y: number, z: number) =>
      pose({
        hip: [0, y, z],
        lean,
        bend,
        look: -6,
        arms: palm([0.1, 1.27, 0.19], [-1, 0.25, 0.1], UP, [0.8, -1, 0.3], { on: CHEST }),
        legs: fly([0.09, 0.45, -0.68], [0, -0.7, 1], 48),
      })
    return pair(
      at(122, 14, 0.96, -0.02),
      at(52, 0, 0.962, -0.02),
      ['Raise the trunk until the body is one straight line.', 'Bend at the hips and lower the trunk.'],
      [
        box([0.4, 0.12, 0.2], [0, 0.729, -0.056], 'pad', [-38, 0, 0]),
        box([0.09, 0.68, 0.09], [0, 0.34, -0.09], 'metal'),
        tube(0.05, 0.42, [0, 0.555, -0.75], undefined, 'pad'),
        box([0.45, 0.04, 0.3], [0, 0.3, -0.75], 'metal', [52, 0, 0]),
        box([0.6, 0.05, 1.1], [0, 0.025, -0.3], 'metal'),
      ],
      { view: 70 },
    )
  })(),
  'Hip thrust': (() => {
    const at = (hip: V3, lean: number, y: number) =>
      pose({
        hip,
        lean,
        look: 22,
        arms: arm([0.3, y, hip[2] + 0.03], IN, [1, 0.4, 0]),
        legs: leg([0.16, 0, 0.42], [0.25, 1, 0.4], { yaw: 10 }),
      })
    return pair(
      at([0, 0.18, -0.03], -42, 0.34),
      at([0, 0.5, 0.0], -90, 0.65),
      ['Push the hips up until the body is level. Squeeze the glutes.', 'Lower under control.'],
      [
        bar(),
        box([1.1, 0.12, 0.36], [0, 0.34, -0.54]),
        box([0.9, 0.28, 0.26], [0, 0.14, -0.54], 'metal'),
        tube(0.05, 0.4, [0, 0, 0], undefined, 'pad', 'hands'),
      ],
      { view: 60, tilt: 12 },
    )
  })(),
  'Glute bridge': (() => {
    const at = (y: number, lean: number) =>
      onBackFloor({
        hip: [0, y, 0],
        lean,
        look: 6 + (lean + 90) * -0.85,
        bend: (lean + 90) * -0.5,
        arms: straight(palm([0.3, 0.03, -0.06], FWD, OUT, [1, 0, 0]), FWD),
        legs: leg([0.13, 0, 0.36], [0.1, 1, 0.3]),
      })
    return pair(at(0.14, -90), at(0.35, -124), ['Push through the heels and lift the hips.', 'Lower slowly.'], [mat], {
      view: 65,
      tilt: 14,
    })
  })(),
  'Kettlebell swing': through(
    [
      {
        to: pose({
          hip: [0, 0.77, -0.25],
          lean: 52,
          bend: 2,
          look: -24,
          arms: arm([0.035, 0.6, -0.03], IN, [0.6, 0, -1]),
          legs: wideStand,
        }),
        take: 0.75,
        cue: 'Hike it back between the legs. Hips go back.',
      },
      {
        to: pose({ hip: [0, 0.9, 0.02], lean: -3, arms: straight(arm([0.035, 1.3, 0.57], IN, [0.6, -0.6, 0]), FWD), legs: wideStand }),
        take: 0.65,
        hold: 0.1,
        snap: true,
        cue: 'Snap the hips. The arms only guide it.',
      },
    ],
    [bell('hands', 'arm')],
    { view: 62, still: 0.65 },
  ),

  /* Presses */
  'Bench press': press(
    arm([0.4, 0.72, -0.42], IN, [1, -1, 0.4]),
    straight(arm([0.4, 1.13, -0.51], IN, [1, -0.3, 0.4]), UP),
    ['Lower to the lower chest. Elbows about 45 to 70 degrees.', 'Press up and slightly back.'],
    [bar()],
  ),
  'Paused bench press': press(
    arm([0.4, 0.72, -0.42], IN, [1, -1, 0.4]),
    straight(arm([0.4, 1.13, -0.51], IN, [1, -0.3, 0.4]), UP),
    ['Lower and hold it still on the chest.', 'Press when it has stopped completely.'],
    [bar()],
    1.3,
  ),
  'Close-grip bench press': press(
    arm([0.2, 0.72, -0.37], IN, [0.35, -1, 0.7]),
    straight(arm([0.2, 1.16, -0.51], IN, [0.4, -0.3, 0.7]), UP),
    ['Hands shoulder width. Elbows stay near the body.', 'Press up until the arms are straight.'],
    [bar(0.17)],
  ),
  'Dumbbell bench press': press(
    arm([0.38, 0.77, -0.45], [-1, 0, -0.35], [1, -1, 0.4]),
    straight(arm([0.2, 1.16, -0.51], [-1, 0, -0.35], [1, -0.3, 0.4]), UP),
    ['Lower beside the chest with the wrists over the elbows.', 'Press up and together.'],
    dumbbells,
  ),
  'Incline bench press': through(
    [
      { to: inclined(straight(arm([0.38, 1.45, -0.27], IN, [1, -0.4, 0.3]), UP)), take: 1.1, hold: 0.4, cue: 'Press straight up.' },
      { to: inclined(arm([0.38, 1.07, -0.17], IN, [1, -1, 0.1])), take: 1.6, hold: 0.1, cue: 'Lower to the upper chest.' },
    ],
    [...seat(42), bar(0.17)],
    { view: 55, tilt: 12 },
  ),
  'Incline dumbbell press': through(
    [
      {
        to: inclined(straight(arm([0.19, 1.49, -0.28], [-1, 0, -0.3], [1, -0.4, 0.3]), UP)),
        take: 1.1,
        hold: 0.4,
        cue: 'Press up and together over the upper chest.',
      },
      {
        to: inclined(arm([0.38, 1.08, -0.24], [-1, 0, -0.3], [1, -1, 0.1])),
        take: 1.6,
        hold: 0.1,
        cue: 'Lower until you feel a stretch in the chest.',
      },
    ],
    [...seat(42), ...dumbbells],
    { view: 45, tilt: 12 },
  ),
  'Machine chest press': pair(
    seated(arm([0.33, 1.0, 0.2], IN, [1, -0.25, -0.6])),
    seated(straight(arm([0.24, 1.03, 0.53], IN, [1, -0.3, 0]), FWD)),
    ['Push the handles forward. Shoulders stay down.', 'Come back until the hands are level with the chest.'],
    [
      ...machineSeat(),
      ...handle(0.16),
      { kind: 'line', from: [0.42, 1.5, -0.36], on: 'L', thick: 0.018 },
      { kind: 'line', from: [-0.42, 1.5, -0.36], on: 'R', thick: 0.018 },
    ],
    { view: 50 },
  ),
  'Pec deck': pair(
    seated(arm([0.66, 1.05, 0.13], UP, [1, -0.2, -0.6]), { lean: -4 }),
    seated(arm([0.07, 1.05, 0.56], UP, [1, -0.2, 0]), { lean: -4 }),
    ['Bring the handles together in front of the chest.', 'Open slowly until you feel a light stretch.'],
    [
      ...machineSeat(),
      ...handle(0.22),
      { kind: 'line', from: [0.2, 1.6, -0.38], on: 'L', thick: 0.018 },
      { kind: 'line', from: [-0.2, 1.6, -0.38], on: 'R', thick: 0.018 },
    ],
    { view: 28, tilt: 14 },
  ),
  'Cable fly': (() => {
    const at = (a: Arm) =>
      pose({
        hip: [0, 0.875, 0.05],
        lean: 12,
        arms: a,
        legL: leg([0.1, 0, 0.26], [0.1, 0, 1]),
        legR: leg([0.1, 0, -0.24], [0.1, 0, 1], { pitch: 25, toes: -25, pivot: 'toe' }),
      })
    return pair(
      at(arm([0.66, 1.34, 0.32], UP, [0.8, -0.2, -1])),
      at(arm([0.06, 1.22, 0.58], UP, [0.5, -1, 0])),
      ['Sweep the arms together as if hugging a tree.', 'Open until the chest stretches. Elbows stay slightly bent.'],
      [...post(1.25, 0.15), ...post(-1.25, 0.15), line([1.2, 1.5, 0.3], 'L'), line([-1.2, 1.5, 0.3], 'R'), ...handle()],
      { view: 22 },
    )
  })(),
  'Push-up': pair(
    plank(-1.16, 0.2, 16, { arms: flatHand(0.28, 0, 0.09) }),
    plank(-1.16, 0.2, 4.5, { arms: flatHand(0.28, 0, 0.09, [0.8, 0.6, -1]) }),
    ['Lower until the chest is just off the floor. Body stays straight.', 'Push the floor away.'],
    [mat],
    { view: 62, tilt: 14 },
  ),
  Dip: (() => {
    const l = (y: number) => fly([0.07, y, -0.27], [0, -0.2, 1], 45)
    const a = (e: V3) => arm([0.3, 1.12, 0], FWD, e)
    return pair(
      pose({ hip: [0, 1.19, -0.02], lean: 4, arms: a([0.2, 0, -1]), legs: l(0.385) }),
      pose({ hip: [0, 0.89, -0.13], lean: 20, look: -8, arms: a([0.25, 0.4, -1]), legs: fly([0.07, 0.25, -0.44], [0, -0.2, 1], 60) }),
      ['Lower until the shoulders are level with the elbows.', 'Push up until the arms are straight.'],
      [
        tube(0.018, 0.75, [0.3, 1.09, 0], [0, 90, 0]),
        tube(0.018, 0.75, [-0.3, 1.09, 0], [0, 90, 0]),
        ...[0.3, -0.3].flatMap((x) => [-0.34, 0.34].map((z) => box([0.05, 1.09, 0.05], [x, 0.54, z], 'metal'))),
      ],
      { view: 55 },
    )
  })(),
  'Overhead press': pair(
    upright(arm([0.27, 1.43, 0.18], IN, [0.5, -1, 0.35])),
    upright(above(0.27, 0)),
    ['Press straight up. Move the head back, then through.', 'Lower to the collarbone.'],
    [bar(0.17)],
    { view: 35 },
  ),
  'Push press': through(
    [
      {
        to: pose({ arms: inFront, legs: feet(0.15, 0, 14) }),
        take: 1.4,
        hold: 0.5,
        cue: 'Bring it back to the shoulders. Soften the knees.',
      },
      { to: dip(inFront), take: 0.45, cue: 'Dip straight down a little.' },
      { to: burst(arm([0.27, 1.82, 0.1], IN, [0.8, -0.6, 0.5])), take: 0.25, snap: true, cue: 'Drive up with the legs.' },
      { to: pose({ arms: above(0.27), legs: feet(0.15, 0, 14) }), take: 0.35, hold: 0.6, cue: 'Finish with the arms locked.' },
    ],
    [bar(0.17)],
    { view: 40, still: 2.95 },
  ),
  'Dumbbell shoulder press': pair(
    seated(arm([0.37, 1.24, 0.05], [-1, 0, 0.25], [1, -1, 0.1]), { lean: -4 }),
    seated(straight(arm([0.2, 1.74, 0], [-1, 0, 0.25], [1, -0.1, 0.2]), UP), { lean: -4 }),
    ['Press up until the arms are nearly straight.', 'Lower to ear height.'],
    [...seat(84), ...dumbbells],
    { view: 28 },
  ),
  'Pike push-up': (() => {
    const at = (hip: V3, lean: number, e: V3) =>
      pose({
        hip,
        lean,
        look: 5,
        arms: flatHand(0.27, 0, 0.2, e),
        legs: leg([0.1, 0, -0.84], [0, -0.3, 1], { pitch: 45, toes: -40, pivot: 'toe', yaw: 0 }),
      })
    return pair(
      at([0, 0.9, -0.47], 150, [0.7, 0, -1]),
      at([0, 0.835, -0.32], 150, [0.8, 0.4, -0.8]),
      ['Hips high. Lower the head toward the floor.', 'Push back up.'],
      [mat],
      { view: 70 },
    )
  })(),
  Handstand: (() => {
    const at = (s: number) =>
      pose({
        settle: UP,
        hip: [0, 1.225, 0.0 + s * 0.012],
        lean: 180 + s,
        look: -18,
        arms: palm([0.2, 0.022, 0.03], [0, 0, -1], OUT, [0.8, 0, 0.6]),
        legs: fly([0.06, 2.045, s * 0.012], [0, 0, -1], 235),
      })
    return through(
      [
        { to: at(-1), take: 1.6, cue: 'Push the floor away and squeeze the glutes.' },
        { to: at(1.2), take: 1.6, cue: 'Steer the balance with your fingertips.' },
      ],
      [mat],
      { view: 55 },
    )
  })(),
  'Log press': (() => {
    // The hands hold bars inside two openings of the log.
    const log = [
      tube(0.12, 0.34, [0, 0, 0.05], undefined, 'wood', 'hands'),
      ...[1, -1].flatMap((k) => [
        tube(0.12, 0.27, [k * 0.51, 0, 0.05], undefined, 'wood', 'hands'),
        tube(0.022, 0.24, [k * 0.27, 0.07, 0.13], undefined, 'wood', 'hands'),
        tube(0.022, 0.24, [k * 0.27, -0.07, 0.13], undefined, 'wood', 'hands'),
        tube(0.05, 0.5, [k * 0.8, 0, 0.05], undefined, 'metal', 'hands'),
        tube(0.2, 0.06, [k * 0.76, 0, 0.05], undefined, 'rubber', 'hands'),
        tube(0.14, 0.066, [k * 0.76, 0, 0.05], undefined, 'accent', 'hands'),
        tube(0.13, 0.07, [k * 0.76, 0, 0.05], undefined, 'rubber', 'hands'),
      ]),
    ]
    const neutral = (at: V3, e: V3) => palm(at, [0, 1, 0], [0, 0, -1], e, { curl: 74 })
    return through(
      [
        {
          to: pose({ hip: [0, 0.89, 0.02], lean: -10, arms: neutral([0.27, 1.41, 0.23], [0.5, -0.6, 0.6]), legs: feet(0.15, 0, 14) }),
          take: 1.4,
          hold: 0.5,
          cue: 'Log on the upper chest, elbows up.',
        },
        {
          to: pose({ hip: [0, 0.79, 0], lean: -10, arms: neutral([0.27, 1.31, 0.22], [0.5, -0.6, 0.6]), legs: feet(0.15, 0, 14) }),
          take: 0.45,
          cue: 'Dip.',
        },
        { to: burst(neutral([0.27, 1.8, 0.16], [0.8, -0.6, 0.5])), take: 0.25, snap: true, cue: 'Drive with the legs.' },
        {
          to: pose({ arms: straight(neutral([0.27, 2.1, 0], [1, -0.1, 0.3]), UP), legs: feet(0.15, 0, 14) }),
          take: 0.4,
          hold: 0.8,
          cue: 'Lock out and hold still for the judge.',
        },
      ],
      log,
      { view: 35, still: 2.95 },
    )
  })(),

  /* Shoulders */
  'Lateral raise': pair(
    upright(straight(arm([0.27, 0.86, 0.06], FWD, [0.3, 0, -1]), DOWN)),
    upright(straight(arm([0.76, 1.46, 0.1], FWD, [0.2, 0.1, -1]), OUT)),
    ['Lift out to the side to shoulder height.', 'Lower slowly.'],
    dumbbells,
    { view: 15 },
  ),
  'Cable lateral raise': pair(
    upright(HANG, sides2(straight(arm([0.12, 0.88, 0.21], FWD, [0.5, 0, -1]), DOWN), HANG)),
    upright(HANG, sides2(straight(arm([0.76, 1.46, 0.12], FWD, [0.2, 0.1, -1]), OUT), HANG)),
    ['Raise the arm out to shoulder height.', 'Lower slowly against the cable.'],
    [...post(-1, 0.28), line([-0.94, 0.12, 0.3], 'L'), handle()[0]!],
    { view: 15 },
  ),
  'Rear delt fly': (() => {
    const at = (a: Arm) => pose({ hip: [0, 0.8, -0.24], lean: 74, bend: 2, look: -20, arms: a, legs: feet(0.13) })
    return pair(
      at(straight(arm([0.12, 0.42, 0.3], FWD, [1, 0.2, 0]), [0, -0.8, 0])),
      at(arm([0.79, 1.0, 0.24], FWD, [0.2, 1, 0])),
      ['Open the arms wide and squeeze the upper back.', 'Lower slowly.'],
      dumbbells,
      { view: 25 },
    )
  })(),
  'Face pull': pair(
    upright(straight(arm([0.06, 1.55, 0.6], IN, [1, -0.1, 0]), FWD)),
    upright(palm([0.34, 1.66, 0.12], [0, 1, 0.2], [-0.4, 0, -1], [1, 0, -0.3], { curl: 74 })),
    ['Pull toward the forehead and spread the hands.', 'Let the arms go forward slowly.'],
    [...post(0, 1.15), line([0, 1.55, 1.08], 'L'), line([0, 1.55, 1.08], 'R'), ...handle(0.1)],
    { view: 145 },
  ),
  'Cable external rotation': pair(
    upright(HANG, sides2(arm([-0.02, 1.17, 0.29], UP, [0.2, -1, -0.3]), HANG)),
    upright(HANG, sides2(arm([0.52, 1.17, 0.16], UP, [0.2, -1, -0.3]), HANG)),
    ['Elbow at your side. Turn the forearm outward.', 'Return slowly.'],
    [...post(-1, 0.28), line([-0.94, 1.17, 0.28], 'L'), handle()[0]!],
    { view: 15 },
  ),
  Shrug: pair(
    upright(hung(0.26, 0.85, 0.1)),
    upright(hung(0.26, 0.905, 0.1), { shrug: 11 }),
    ['Lift the shoulders straight up toward the ears.', 'Lower slowly. Do not roll them.'],
    [bar()],
    { view: 25 },
    1.1,
  ),

  /* Pulls */
  'Pull-up': pair(
    hang(0.36, IN),
    pulled(0.36, IN, [1, -1, 0.1]),
    ['Pull the elbows down until the chin passes the bar.', 'Lower to straight arms.'],
    pullBar(HIGH),
    { view: 155 },
    1.8,
  ),
  'Chin-up': pair(
    hang(0.2, OUT),
    pulled(0.2, OUT, [0.25, -1, 0.7]),
    ['Palms toward you. Pull the chest to the bar.', 'Lower to straight arms.'],
    pullBar(HIGH),
    { view: 40 },
    1.8,
  ),
  'Assisted pull-up': (() => {
    const l = (y: number) => leg([0.1, y, -0.62], [0, -0.35, 1], { pitch: 88, pivot: 'toe', yaw: 0 })
    return pair(
      hang(0.34, IN, { legs: l(0.59) }),
      pulled(0.34, IN, [1, -1, 0.1], { legs: l(1.18), hip: [0, 1.7, -0.12] }),
      ['The pad pushes you up. Pull the elbows down.', 'Lower to straight arms.'],
      [
        ...pullBar(HIGH),
        box([0.4, 0.42, 0.09], [0, 0.28, 0.13], 'pad', undefined, 'lowerleg01L'),
        box([0.12, 1.9, 0.12], [0, 0.95, 0.6], 'metal'),
      ],
      { view: 140 },
      1.8,
    )
  })(),
  'Lat pulldown': (() => {
    const at = (a: Arm, lean: number) =>
      pose({ hip: [0, 0.515, 0], lean, bend: -4, look: -4, arms: a, legs: leg([0.16, 0, 0.36], [0.2, 1, 0.8]) })
    return pair(
      at(straight(arm([0.36, 1.71, 0.13], IN, [1, 0.2, 0.3]), UP), -4),
      at(arm([0.39, 1.2, 0.19], IN, [1, -1, -0.2]), -14),
      ['Pull the bar to the upper chest. Elbows go down.', 'Let it rise until the arms are straight.'],
      [
        box([0.38, 0.08, 0.36], [0, 0.38, 0.02]),
        box([0.08, 0.36, 0.08], [0, 0.18, 0], 'metal'),
        tube(0.055, 0.5, [0, 0.67, 0.3], undefined, 'pad'),
        ...post(0, 0.75, 2.2),
        box([0.08, 0.08, 0.7], [0, 2.18, 0.45], 'metal'),
        tube(0.014, 1.05, [0, 0, 0], undefined, 'metal', 'hands'),
        line([0, 2.14, 0.14], 'hands'),
      ],
      { view: 150 },
    )
  })(),
  'Straight-arm pulldown': pair(
    pose({
      hip: [0, 0.89, -0.1],
      lean: 22,
      look: -10,
      arms: straight(arm([0.2, 1.7, 0.6], IN, [1, 0.1, 0]), [0, 0.5, 0.86]),
      legs: feet(0.11),
    }),
    pose({ hip: [0, 0.89, -0.1], lean: 14, arms: straight(arm([0.2, 0.83, 0.22], IN, [1, 0, -0.4]), DOWN), legs: feet(0.11) }),
    ['Sweep the bar down to your thighs with straight arms.', 'Let it rise until you feel the lats stretch.'],
    [...post(0, 1.0, 2.2), line([0, 2.05, 0.92], 'hands'), tube(0.014, 0.6, [0, 0, 0], undefined, 'metal', 'hands')],
    { view: 70 },
  ),
  'Barbell row': (() => {
    const at = (a: Arm) => pose({ hip: [0, 0.77, -0.24], lean: 62, bend: 2, look: -24, arms: a, legs: feet(0.13) })
    return pair(
      at(hung(0.3, 0.44, 0.21)),
      at(arm([0.3, 0.85, 0.09], IN, [0.6, 0.5, -1])),
      ['Pull the bar to the lower ribs. Back stays flat.', 'Lower until the arms are straight.'],
      [bar()],
      { view: 60 },
    )
  })(),
  'Dumbbell row': (() => {
    const at = (l: Arm, tw: number) =>
      pose({
        hip: [0, 0.75, -0.18],
        lean: 80,
        look: -16,
        twist: tw,
        armL: l,
        armR: palm([0.12, 0.46, 0.38], FWD, IN, [0.4, 0, -1]),
        legL: leg([0.34, 0, -0.27], [0.3, 0, 1]),
        legR: fly([0.1, 0.52, -0.52], [0, -0.7, 0.6], 85),
      })
    return pair(
      at(straight(arm([0.26, 0.26, 0.36], FWD, [0.4, 0, -1]), DOWN), -5),
      at(arm([0.29, 0.74, 0.09], FWD, [0.25, 1, -0.8]), 6),
      ['Pull the elbow toward your hip.', 'Lower until the arm hangs straight.'],
      [
        box([0.32, 0.08, 1.15], [-0.12, 0.4, 0.05]),
        box([0.06, 0.36, 0.06], [-0.12, 0.18, 0.42], 'metal'),
        box([0.06, 0.36, 0.06], [-0.12, 0.18, -0.42], 'metal'),
        { kind: 'dumbbell', on: 'L' },
      ],
      { view: 65, tilt: 12 },
    )
  })(),
  'Seated cable row': (() => {
    const at = (a: Arm, lean: number) =>
      pose({ hip: [0, 0.382, -0.2], lean, bend: 2, arms: a, legs: leg([0.12, 0.17, 0.5], [0.2, 1, 0], { pitch: -28, yaw: 4 }) })
    return pair(
      at(straight(arm([0.05, 0.92, 0.5], UP, [0.5, -1, 0]), FWD), 14),
      at(arm([0.07, 0.78, 0.08], UP, [0.3, -0.2, -1]), -4),
      ['Pull the handle to your stomach and squeeze the shoulder blades.', 'Reach forward slowly. Do not round the back.'],
      [
        box([0.36, 0.08, 0.9], [0, 0.27, -0.05]),
        box([0.08, 0.24, 0.08], [0, 0.12, -0.35], 'metal'),
        box([0.55, 0.3, 0.04], [0, 0.26, 0.66], 'metal', [-28, 0, 0]),
        ...post(0, 1.1, 1.8),
        line([0, 0.66, 1.04], 'hands'),
        ...handle(),
      ],
      { view: 65 },
    )
  })(),
  'Chest-supported row': (() => {
    const at = (a: Arm) =>
      pose({
        hip: [0, 0.632, -0.255],
        lean: 45,
        look: -20,
        arms: a,
        legs: leg([0.16, 0, -0.52], [0.1, -0.2, 1], { pitch: 40, toes: -36, pivot: 'toe' }),
      })
    return pair(
      at(straight(arm([0.26, 0.47, 0.35], [-0.3, 0, 1], [0.6, 0, -1]), DOWN)),
      at(arm([0.3, 0.8, 0.12], [-0.3, 0, 1], [0.7, 0.4, -1])),
      ['Pull the elbows back. Chest stays on the pad.', 'Lower until the arms are straight.'],
      [
        box([0.3, 0.09, 0.62], [0, 0.7, 0.05], 'pad', [-45, 0, 0]),
        box([0.08, 0.62, 0.08], [0, 0.31, 0.1], 'metal'),
        box([0.6, 0.05, 0.9], [0, 0.025, -0.05], 'metal'),
        ...handle(0.16),
        line([0.4, 0.1, 0.45], 'L'),
        line([-0.4, 0.1, 0.45], 'R'),
      ],
      { view: 62 },
    )
  })(),
  'Inverted row': (() => {
    const at = (y: number, lean: number, e: V3, hy: number, settle?: V3) =>
      pose({
        ...(settle && { settle }),
        hip: [0, hy, 0],
        lean,
        look: 8,
        arms: arm([0.25, 1.13, y], IN, e),
        legs: leg([0.09, 0, 0.73], [0, 1, 0.2], { pitch: -42, pivot: 'heel', yaw: 4 }),
      })
    return pair(
      at(-0.48, -72, [1, 0, 0.4], 0.37, DOWN),
      at(-0.48, -66, [1, -0.6, 0.6], 0.62),
      ['Pull the chest to the rings. Body stays straight.', 'Lower to straight arms.'],
      [
        ...[0.25, -0.25].flatMap((x): Prop[] => [
          { kind: 'ring', radius: 0.09, tube: 0.014, at: [x, 1.2, -0.48], finish: 'wood' },
          { kind: 'line', from: [x, 2.1, -0.48], on: x > 0 ? 'L' : 'R', at: [0, 0, 0], thick: 0.008 },
        ]),
      ],
      { view: 62 },
    )
  })(),

  /* Arms */
  'Barbell curl': pair(
    upright(straight(arm([0.24, 0.85, 0.1], OUT, [0.15, -0.3, -1]), DOWN)),
    upright(arm([0.24, 1.38, 0.25], OUT, [0.1, -1, -0.1])),
    ['Curl up. The elbows stay beside the ribs.', 'Lower all the way.'],
    [bar(0.14)],
    { view: 40 },
  ),
  'Dumbbell curl': pair(
    upright(straight(arm([0.27, 0.85, 0.08], [1, 0, 0.3], [0.15, -0.3, -1]), DOWN)),
    upright(arm([0.27, 1.38, 0.25], [1, 0, 0.1], [0.1, -1, -0.1])),
    ['Curl up with the palms facing up.', 'Lower all the way.'],
    dumbbells,
    { view: 40 },
  ),
  'Hammer curl': pair(
    upright(straight(arm([0.27, 0.85, 0.05], FWD, [0.15, -0.3, -1]), DOWN)),
    upright(arm([0.27, 1.38, 0.24], [0, 1, -0.4], [0.1, -1, -0.1])),
    ['Curl up with the thumbs on top.', 'Lower all the way.'],
    dumbbells,
    { view: 40 },
  ),
  'Triceps pushdown': (() => {
    const at = (a: Arm) => pose({ hip: [0, 0.9, -0.05], lean: 10, arms: a, legs: feet(0.11) })
    return pair(
      at(arm([0.13, 1.3, 0.36], IN, [0.3, -1, -0.4])),
      at(straight(arm([0.15, 0.87, 0.25], IN, [0.3, -0.2, -1]), DOWN)),
      ['Push down until the arms are straight.', 'Let it rise until the forearms pass level. Elbows still.'],
      [...post(0, 0.85, 2.2), line([0, 2.05, 0.77], 'hands'), tube(0.014, 0.42, [0, 0, 0], undefined, 'metal', 'hands')],
      { view: 60 },
    )
  })(),
  'Overhead triceps extension': pair(
    upright(arm([0.05, 1.6, -0.2], [-0.3, 1, 0], [0.45, 1, 0.5])),
    upright(straight(arm([0.05, 2.1, -0.03], [-0.3, 0.2, 1], [0.7, 0.4, 1]), UP)),
    ['Straighten the elbows until the weight is overhead.', 'Lower behind the head. Elbows point up.'],
    [{ kind: 'dumbbell', on: 'hands' }],
    { view: 65 },
  ),
  'Lying triceps extension': press(
    arm([0.17, 0.87, -0.84], IN, [0.3, 1, 0.3]),
    straight(arm([0.17, 1.15, -0.62], IN, [0.3, 0.6, 1]), UP),
    ['Bend only the elbows. Lower toward the forehead.', 'Straighten the arms.'],
    [bar(0.11, { length: 1.3 })],
  ),
  'Wrist curl': wrist(OUT, ['Curl the wrists up.', 'Let the weight roll down slowly.']),
  'Reverse wrist curl': wrist(IN, ['Lift the back of the hands up.', 'Lower slowly.']),

  /* Trunk */
  'Hanging leg raise': pair(
    hang(0.3, IN, { legs: fly([0.06, 0.275, 0.03], [0, 0, 1], 35) }),
    hang(0.3, IN, { hip: [0, 1.16, -0.02], lean: -26, bend: 28, look: 4, legs: fly([0.06, 1.25, 0.79], [0, 1, 0.2], -50) }),
    ['Raise the legs in front and tuck the hips under.', 'Lower slowly without swinging.'],
    pullBar(HIGH),
    { view: 65 },
    1.8,
  ),
  'Cable crunch': (() => {
    const a = arm([0.13, 1.6, 0.19], [-0.1, 1, 0.2], [0.5, -1, 0.3], { on: 'head' })
    return pair(
      kneel({ hip: [0, 0.415, -0.09], lean: 12, look: 8, arms: a }),
      kneel({ hip: [0, 0.385, -0.15], lean: 30, bend: 58, look: 20, arms: a }),
      ['Curl the ribs toward the hips.', 'Uncurl slowly.'],
      [mat, ...post(0, 0.95, 2.2), line([0, 2.05, 0.87], 'L'), line([0, 2.05, 0.87], 'R')],
      { view: 65 },
    )
  })(),
  Plank: (() => {
    const at = (s: number) => plank(-1.15, 0.2, 8 + s, { arms: elbowsDown })
    return through(
      [
        { to: at(0), take: 1.6, cue: 'Elbows under the shoulders. Squeeze the glutes.' },
        { to: at(0.7), take: 1.6, cue: 'Hold one straight line and keep breathing.' },
      ],
      [mat],
      { view: 62, tilt: 12 },
    )
  })(),
  'Side plank': (() => {
    const at = (s: number) =>
      pose({
        hip: [0, 0.33 + s, 0],
        lean: 0,
        roll: -72,
        look: 0,
        armL: palm([0.42, 0.93, 0.05], [0, 1, 0], OUT, [0, 1, 0]),
        armR: HANG,
        legs: leg([0.06, 0.05, 0], [0, 0, 1], { pitch: 0 }),
      })
    const p = at(0)
    const q = (s: number): Pose => ({
      ...p,
      hip: [0, 0.33 + s, 0],
      roll: 72,
      side: 0,
      footL: { ...p.footL, at: [0.8, 0.17 - 0.03, 0.02], roll: 72, yaw: 0, pivot: 'air' },
      footR: { ...p.footR, at: [0.79, 0.06, 0], roll: 72, yaw: 0, pivot: 'air' },
      handR: { at: [-0.44, 0.045, 0.27], thumb: [0, 1, 0] },
      elbowR: [0, -1, -0.4],
      handL: { at: [-0.46, 1.27, 0.02], thumb: [-1, 0, 0], fingers: [0, 1, 0], long: UP },
      elbowL: [1, 0, -0.5],
    })
    return through(
      [
        { to: q(0), take: 1.6, cue: 'Elbow under the shoulder. Lift the hips.' },
        { to: q(0.02), take: 1.6, cue: 'Keep the body straight from head to feet.' },
      ],
      [mat3],
      { view: 0, tilt: 10 },
    )
  })(),
  'Pallof press': pair(
    upright(arm([0.03, 1.24, 0.24], [-0.4, 1, 0], [1, -0.7, 0]), { legs: feet(0.18) }),
    upright(straight(arm([0.03, 1.28, 0.56], [-0.4, 1, 0], [1, -0.7, 0]), FWD), { legs: feet(0.18) }),
    ['Press straight out. Do not let the cable turn you.', 'Bring the hands back to the chest.'],
    [...post(1.15, 0.2), line([1.08, 1.25, 0.2], 'hands')],
    { view: -25 },
  ),
  'Dead bug': (() => {
    const up = straight(palm([0.2, 0.73, -0.53], [0, 1, 0], [0, 0, -1], [1, 0, 0]), UP)
    const away = straight(palm([0.2, 0.2, -1.13], [0, 0.1, -1], IN, [1, 0.2, 0]), [0, 0, -1])
    const bent = fly([0.11, 0.53, 0.44], [0, 1, 0], -78)
    const long = fly([0.11, 0.14, 0.84], [0, 1, 0], -66)
    const rest = onBackFloor({ arms: up, legs: bent })
    return through(
      [
        { to: rest, take: 1.3, cue: 'Come back to the middle. Lower back stays down.' },
        {
          to: onBackFloor({ armL: up, armR: away, legL: long, legR: bent }),
          take: 1.5,
          hold: 0.2,
          cue: 'Lower one arm and the opposite leg.',
        },
        { to: rest, take: 1.3, cue: 'Come back slowly.' },
        { to: onBackFloor({ armL: away, armR: up, legL: bent, legR: long }), take: 1.5, hold: 0.2, cue: 'Now the other side.' },
      ],
      [mat],
      { view: 60, tilt: 18 },
    )
  })(),
  'Front lever': (() => {
    const at = (s: number) =>
      pose({
        settle: DOWN,
        hip: [0, 1.76 + s, 0.42],
        lean: -91,
        look: 12,
        arms: arm([0.24, HIGH, 0.02], IN, [1, 0, 0]),
        legs: fly([0.06, 1.76 + s, 1.25], [0, 1, 0], -38),
      })
    return through(
      [
        { to: at(0), take: 1.5, cue: 'Straight arms. Pull the bar toward your hips.' },
        { to: at(0.012), take: 1.5, cue: 'Hold the body level and breathe.' },
      ],
      pullBar(HIGH),
      { view: 65 },
    )
  })(),
  'Back lever': (() => {
    const at = (s: number) =>
      pose({
        settle: DOWN,
        hip: [0, 1.49 + s, -0.42],
        lean: 90,
        look: -14,
        arms: arm([0.24, 2.08, 0.05], IN, [1, 0, 0]),
        legs: fly([0.06, 1.49 + s, -1.25], [0, -1, 0], 128),
      })
    return through(
      [
        { to: at(0), take: 1.5, cue: 'Face down, arms straight behind you.' },
        { to: at(0.012), take: 1.5, cue: 'Hold the body level and breathe.' },
      ],
      [0.24, -0.24].flatMap((x): Prop[] => [
        { kind: 'ring', radius: 0.09, tube: 0.014, at: [x, 2.15, 0.05], finish: 'wood' },
        tube(0.006, 0.5, [x, 2.49, 0.05], [0, 0, 90], 'cloth'),
      ]),
      { view: 65 },
    )
  })(),
  'L-sit': (() => {
    const at = (s: number) =>
      pose({
        hip: [0, 0.68 + s, 0.05],
        lean: -6,
        bend: 8,
        arms: arm([0.28, 0.6, 0.05], FWD, [0.3, 0, -1]),
        legs: fly([0.06, 0.7 + s, 0.88], [0, 1, 0], -38),
      })
    return through(
      [
        { to: at(0), take: 1.4, cue: 'Push the shoulders down and lift the hips.' },
        { to: at(0.012), take: 1.4, cue: 'Hold the legs straight out in front.' },
      ],
      [0.28, -0.28].flatMap((x) => [
        tube(0.018, 0.5, [x, 0.57, 0.05], [0, 90, 0]),
        box([0.05, 0.56, 0.05], [x, 0.28, 0.25], 'metal'),
        box([0.05, 0.56, 0.05], [x, 0.28, -0.15], 'metal'),
      ]),
      { view: 60 },
    )
  })(),
  'Muscle-up': (() => {
    const l = (y: number, z: number) => fly([0.06, y, z], [0, 0, 1], 35)
    const a = (e: V3) => arm([0.3, HIGH, 0], IN, e)
    return through(
      [
        { to: hang(0.3, IN, { legs: l(0.28, -0.08) }), take: 2, hold: 0.4, cue: 'Lower back to a hang.' },
        {
          to: pose({ hip: [0, 1.86, -0.34], lean: -16, arms: a([1, -1, 0]), legs: l(1.05, -0.16) }),
          take: 0.8,
          snap: true,
          cue: 'Pull fast and high, toward the waist.',
        },
        {
          to: pose({ hip: [0, 2.17, -0.3], lean: 32, look: -10, arms: a([0.4, 0.8, -1]), legs: l(1.34, -0.35) }),
          take: 0.45,
          cue: 'Throw the chest over the bar.',
        },
        {
          to: pose({ settle: UP, hip: [0, 2.4, -0.13], lean: 8, arms: a([0.4, 0, -1]), legs: l(1.57, -0.15) }),
          take: 0.9,
          hold: 0.5,
          cue: 'Press to straight arms.',
        },
        {
          to: pose({ hip: [0, 2.17, -0.3], lean: 32, look: -10, arms: a([0.4, 0.8, -1]), legs: l(1.34, -0.35) }),
          take: 0.9,
          cue: 'Lower to the chest.',
        },
        {
          to: pose({ hip: [0, 1.84, -0.4], lean: -14, arms: a([1, -1, 0]), legs: l(1.03, -0.24) }),
          take: 0.6,
          cue: 'Drop back under the bar.',
        },
      ],
      pullBar(HIGH),
      { view: 55, still: 3.6 },
    )
  })(),
  'Dead hang': through(
    [
      { to: hang(0.3, IN), take: 1.8, cue: 'Hang with straight arms and a firm grip.' },
      { to: hang(0.3, IN, { hip: [0, 1.1, 0.01] }), take: 1.8, cue: 'Relax the neck and breathe slowly.' },
    ],
    pullBar(HIGH),
    { view: 40 },
  ),

  /* Olympic lifts */
  Snatch: (() => {
    const o = olympic(0.42)
    return lift(
      [
        { to: o.floor, take: 1.6, hold: 0.6, cue: 'Wide grip, back flat, chest up.' },
        { to: o.knee, take: 0.7, cue: 'Push the floor away. Bar stays close.' },
        { to: o.power, take: 0.4, cue: 'Bring the bar to the hips.' },
        { to: o.drive, take: 0.22, snap: true, cue: 'Jump and shrug.' },
        { to: overSquat, take: 0.42, hold: 0.35, cue: 'Drop under and catch it overhead.' },
        { to: overStand, take: 1.1, hold: 0.7, cue: 'Stand up with it.' },
        { to: o.power, take: 0.9, cue: 'Bring it down to the hips, then the floor.' },
      ],
      undefined,
      { still: 4 },
    )
  })(),
  'Clean and jerk': (() => {
    const o = olympic(0.275)
    const split = pose({
      hip: [0, 0.76, 0],
      arms: above(0.26, 0, 1.97),
      legL: leg([0.1, 0, 0.36], [0.1, 0, 1], { yaw: 0 }),
      legR: leg([0.1, 0, -0.46], [0.05, -0.3, 1], { pitch: 42, toes: -40, pivot: 'toe', yaw: 0 }),
    })
    return lift(
      [
        { to: o.floor, take: 1.7, hold: 0.5, cue: 'Hands just outside the legs, back flat.' },
        { to: o.knee, take: 0.7, cue: 'Push the floor away.' },
        { to: o.power, take: 0.35, cue: 'Bar to the upper thigh.' },
        { to: o.drive, take: 0.22, snap: true, cue: 'Jump and shrug.' },
        { to: rackSquat, take: 0.42, hold: 0.2, cue: 'Pull under and catch on the shoulders.' },
        { to: rackStand, take: 1.1, hold: 0.5, cue: 'Stand up. Breathe.' },
        { to: dip(inFront), take: 0.4, cue: 'Dip.' },
        { to: burst(arm([0.27, 1.82, 0.1], IN, [0.8, -0.6, 0.5])), take: 0.22, snap: true, cue: 'Drive.' },
        { to: split, take: 0.3, hold: 0.4, cue: 'Split the feet and lock the arms.' },
        { to: pose({ arms: above(0.27), legs: feet(0.12) }), take: 0.9, hold: 0.6, cue: 'Bring the feet together and hold.' },
        { to: rackStand, take: 0.7, cue: 'Back to the shoulders.' },
        { to: o.power, take: 0.6, cue: 'Then down to the thighs and the floor.' },
      ],
      undefined,
      { still: 7.1 },
    )
  })(),
  'Hang power clean': (() => {
    const o = olympic(0.275)
    return lift(
      [
        { to: deadTop, take: 1.1, hold: 0.3, cue: 'Lower the bar to the thighs.' },
        { to: o.knee, take: 0.7, cue: 'Hips back, bar just above the knees.' },
        { to: o.power, take: 0.35, cue: 'Bar to the upper thigh.' },
        { to: o.drive, take: 0.22, snap: true, cue: 'Jump and shrug.' },
        { to: rackPower, take: 0.32, hold: 0.25, cue: 'Catch on the shoulders in a quarter squat.' },
        { to: rackStand, take: 0.6, hold: 0.5, cue: 'Stand up.' },
      ],
      undefined,
      { still: 3.05 },
    )
  })(),
  'Clean complex': (() => {
    const o = olympic(0.275)
    return lift(
      [
        { to: o.floor, take: 1.7, hold: 0.4, cue: 'Set your back and grip.' },
        { to: o.knee, take: 0.6, cue: 'First a pull.' },
        { to: o.power, take: 0.35 },
        { to: o.drive, take: 0.25, snap: true, cue: 'Jump and shrug.' },
        { to: o.knee, take: 0.9, cue: 'Back to the knees for a hang clean.' },
        { to: o.power, take: 0.35 },
        { to: o.drive, take: 0.22, snap: true, cue: 'Jump and shrug again.' },
        { to: rackSquat, take: 0.42, hold: 0.2, cue: 'Catch, then front squat.' },
        { to: rackStand, take: 1, hold: 0.5, cue: 'Stand up without letting go.' },
      ],
      undefined,
      { still: 5.3 },
    )
  })(),
  'Snatch pull': pull(olympic(0.42)),
  'Clean pull': pull(olympic(0.275)),

  /* Carries */
  "Farmer's walk": walk(
    loaded,
    carry(straight(arm([0.31, 0.82, 0.03], FWD, [0.3, 0, -1]), DOWN)),
    ['Stand tall and grip hard.', 'Take short, quick steps.', 'Keep the handles from swinging.'],
    [
      tube(0.02, 1.2, [0, -0.02, 0], [0, 0, 0], 'metal', 'L'),
      tube(0.02, 1.2, [0, -0.02, 0], undefined, 'metal', 'R'),
      ...(['L', 'R'] as const).flatMap((s): Prop[] => [
        tube(0.19, 0.09, [0.46, -0.1, 0], undefined, 'rubber', s),
        tube(0.19, 0.09, [-0.46, -0.1, 0], undefined, 'rubber', s),
      ]),
    ],
    { step: 0.95 },
  ),
  'Dumbbell carry': walk(
    loaded,
    carry(straight(arm([0.28, 0.83, 0.03], FWD, [0.3, 0, -1]), DOWN)),
    ['Shoulders down, ribs down.', 'Walk in a straight line.', 'Do not lean to one side.'],
    dumbbells,
  ),
  'Yoke walk': walk(
    { ...loaded, stride: 0.14, lean: 7 },
    carry(arm([0.665, 1.36, -0.1], [0, 1, 0], [0.4, -1, -0.5], { on: CHEST })),
    ['Bar high on the back, brace hard.', 'Lift it just off the floor.', 'Very short, quick steps.'],
    [
      tube(0.035, 1.45, [0, 1.43, -0.1], undefined, 'metal', CHEST),
      box([0.07, 1.45, 0.07], [0.7, 0.75, -0.1], 'metal', undefined, CHEST),
      box([0.07, 1.45, 0.07], [-0.7, 0.75, -0.1], 'metal', undefined, CHEST),
      box([0.07, 0.07, 1.1], [0.7, 0.12, -0.1], 'metal', undefined, CHEST),
      box([0.07, 0.07, 1.1], [-0.7, 0.12, -0.1], 'metal', undefined, CHEST),
      ...[0.7, -0.7].flatMap((x) => [0.38, -0.58].map((z) => tube(0.17, 0.12, [x * 1.1, 0.32, z], undefined, 'rubber', CHEST))),
    ],
    { step: 0.85, view: 38 },
  ),
  'Sandbag carry': walk(
    { ...loaded, lean: -6, stride: 0.15 },
    carry(palm([0.05, 1.18, 0.41], [-1, 0.1, 0.05], UP, [1, -0.6, 0])),
    ['Hug it high against your chest.', 'Lean back a little.', 'Short steps, keep breathing.'],
    [tube(0.115, 0.5, [0, 1.2, 0.265], [0, 0, 90], 'cloth', CHEST)],
  ),
  'Sled push': walk(
    { ...loaded, stride: 0.24, hip: 0.72, lean: 47, lift: 0.08 },
    carry(palm([0.24, 1.0, 0.94], [0, 1, 0.3], IN, [0.6, -1, 0])),
    ['Lean in with straight arms.', 'Push the floor behind you.', 'Keep the hips low.'],
    [
      box([0.7, 0.06, 0.95], [0, 0.07, 1.4], 'metal'),
      box([0.06, 1.05, 0.06], [0.26, 0.6, 1.03], 'metal'),
      box([0.06, 1.05, 0.06], [-0.26, 0.6, 1.03], 'metal'),
      tube(0.2, 0.16, [0, 0.2, 1.45], [0, 0, 90], 'rubber'),
      tube(0.2, 0.05, [0, 0.31, 1.45], [0, 0, 90], 'accent'),
    ],
    { view: 65, more: { look: -30 } },
  ),
  'Sled drag': walk(
    { ...loaded, stride: -0.17, hip: 0.8, lean: -22, lift: 0.05 },
    carry(arm([0.12, 0.98, 0.31], UP, [0.6, -0.6, -0.3])),
    ['Sit back against the straps.', 'Step backward, toes first.', 'Keep constant tension.'],
    [
      box([0.7, 0.06, 0.95], [0, 0.07, 1.9], 'metal'),
      tube(0.2, 0.16, [0, 0.2, 1.9], [0, 0, 90], 'rubber'),
      line([0, 0.14, 1.45], 'L'),
      line([0, 0.14, 1.45], 'R'),
    ],
    { view: 65, more: { look: 10 } },
  ),

  /* Strongman loading */
  'Axle clean and press': (() => {
    const o = olympic(0.28)
    return through(
      [
        { to: o.floor, take: 1.7, hold: 0.4, cue: 'Hips low, back flat.' },
        { to: o.knee, take: 0.8, cue: 'Pull it up close to the body.' },
        { to: o.drive, take: 0.6, snap: true, cue: 'Drive the hips through.' },
        { to: rackPower, take: 0.4, cue: 'Catch it on the chest.' },
        { to: rackStand, take: 0.7, hold: 0.4, cue: 'Stand and reset the breath.' },
        { to: dip(inFront), take: 0.4, cue: 'Dip.' },
        { to: burst(arm([0.27, 1.82, 0.1], IN, [0.8, -0.6, 0.5])), take: 0.25, snap: true, cue: 'Drive with the legs.' },
        { to: pose({ arms: above(0.28), legs: feet(0.14) }), take: 0.4, hold: 0.7, cue: 'Lock out and hold still.' },
        { to: rackStand, take: 0.7, cue: 'Back to the chest.' },
        { to: o.power, take: 0.6, cue: 'Then down to the thighs and the floor.' },
      ],
      [bar(0.225, { bar: 0.026 })],
      { view: 45, still: 5.9 },
    )
  })(),
  'Atlas stone load': load('ball'),
  'Sandbag load': load('bag'),
  'Tire flip': (() => {
    const t = tube(0.52, 0.3, [0, 0, 0], undefined, 'rubber', 'tire')
    return through(
      [
        {
          to: pose({
            hip: [0, 0.39, -0.41],
            lean: 70,
            look: -30,
            arms: palm([0.28, 0.06, 0.22], FWD, OUT, [0.6, 0.2, -1]),
            legs: feet(0.2, -0.25, 14, [0.4, 0, 1]),
          }),
          take: 1.8,
          hold: 0.5,
          cue: 'Hands under the edge, chest against the tire, hips low.',
        },
        {
          to: pose({
            hip: [0, 0.74, 0.06],
            lean: 48,
            look: -20,
            arms: palm([0.28, 0.56, 0.46], [0, -0.5, 0.85], OUT, [0.6, -0.4, -1]),
            legL: leg([0.13, 0, 0.12], [0.2, 0, 1]),
            legR: leg([0.13, 0, -0.32], [0.1, 0, 1], { pitch: 38, toes: -34, pivot: 'toe' }),
          }),
          take: 0.9,
          cue: 'Drive forward and up with the legs.',
        },
        {
          to: pose({
            hip: [0, 0.84, 0.36],
            lean: 36,
            look: -16,
            arms: palm([0.3, 0.76, 0.7], [0, 0.3, 1], [0, 1, -0.3], [0.8, -1, 0]),
            legL: leg([0.13, 0, 0.36], [0.2, 0, 1]),
            legR: leg([0.13, 0, -0.1], [0.1, 0, 1], { pitch: 38, toes: -34, pivot: 'toe' }),
          }),
          take: 0.4,
          cue: 'Step in and turn the hands.',
        },
        {
          to: pose({
            hip: [0, 0.82, 0.54],
            lean: 32,
            look: -12,
            arms: palm([0.26, 0.92, 0.98], [0, 1, -0.25], IN, [0.6, -1, 0]),
            legL: leg([0.13, 0, 0.62], [0.2, 0, 1]),
            legR: leg([0.13, 0, 0.12], [0.1, 0, 1], { pitch: 38, toes: -34, pivot: 'toe' }),
          }),
          take: 0.8,
          cue: 'Push it over.',
        },
        {
          to: pose({
            hip: [0, 0.86, 0.66],
            lean: 26,
            look: -4,
            arms: palm([0.26, 0.95, 1.17], [0, 1, -0.1], IN, [0.6, -1, 0]),
            legL: leg([0.13, 0, 0.68], [0.2, 0, 1]),
            legR: leg([0.13, 0, 0.4], [0.1, 0, 1], { pitch: 20, toes: -20, pivot: 'toe' }),
          }),
          take: 0.5,
          hold: 0.5,
          cue: 'Follow it down safely.',
        },
      ],
      [t],
      { view: 72, still: 3.2 },
    )
  })(),

  /* Kettlebell and mixed work */
  'Kettlebell clean and press': through(
    [
      { to: bellOut, take: 0.55, cue: 'Let it fall in front of you.' },
      { to: bellBack, take: 0.6, cue: 'Swing it back between the legs.' },
      { to: bellOut, take: 0.45, cue: 'Hips forward.' },
      {
        to: pose({ hip: [0, 0.89, 0], armL: racked, armR: free, legs: wideStand }),
        take: 0.7,
        hold: 0.5,
        cue: 'Hips forward. Guide it softly to the chest.',
      },
      {
        to: pose({
          hip: [0, 0.895, 0],
          side: -4,
          armL: straight(arm([0.22, 2.11, 0], IN, [1, -0.3, 0.3]), UP),
          armR: free,
          legs: wideStand,
        }),
        take: 1,
        hold: 0.5,
        cue: 'Press straight up.',
      },
      { to: pose({ hip: [0, 0.89, 0], armL: racked, armR: free, legs: wideStand }), take: 1, hold: 0.1, cue: 'Lower to the chest.' },
    ],
    [bell('L', 'rack')],
    { view: 40, still: 3.45 },
  ),
  'Kettlebell snatch': through(
    [
      { to: bellOut, take: 0.55, cue: 'Let it fall in front of you.' },
      { to: bellBack, take: 0.6, cue: 'Swing it back between the legs.' },
      { to: bellOut, take: 0.4, cue: 'Snap the hips.' },
      {
        to: pose({ hip: [0, 0.9, 0.01], armL: arm([0.18, 1.42, 0.38], IN, [1, 0.2, -0.3]), armR: free, legs: wideStand }),
        take: 0.45,
        snap: true,
        cue: 'Snap the hips and pull high.',
      },
      {
        to: pose({ hip: [0, 0.895, 0], armL: straight(arm([0.22, 2.11, 0], IN, [1, -0.3, 0.3]), UP), armR: free, legs: wideStand }),
        take: 0.45,
        hold: 0.7,
        cue: 'Punch the hand through to a straight arm.',
      },
    ],
    [bell('L', 'rack')],
    { view: 45, still: 2.35 },
  ),
  'Turkish get-up': getUp(),
  Thruster: (() => {
    const s = palm([0.255, 1.495, 0.212], [0, 1, 0], [-0.3, 0, -1], [0.35, -1, 0.6], { on: CHEST, curl: 74 })
    const l = feet(0.17, 0, 16, [0.5, 0, 1])
    return through(
      [
        {
          to: pose({ hip: [0, 0.908, 0], arms: straight(arm([0.22, 2.11, 0], [-0.3, 0, -1], [1, -0.2, 0.3]), UP), legs: l }),
          take: 0.55,
          hold: 0.35,
          snap: true,
          cue: 'Stand up fast and press overhead.',
        },
        { to: pose({ hip: [0, 0.89, 0], arms: s, legs: l }), take: 0.7, cue: 'Bring the weights to the shoulders.' },
        {
          to: pose({ hip: [0, 0.45, -0.17], lean: 24, look: -12, arms: s, legs: l }),
          take: 1.1,
          hold: 0.1,
          cue: 'Squat down with the chest up.',
        },
        { to: pose({ hip: [0, 0.89, 0], arms: s, legs: l }), take: 0.7, cue: 'Drive up.' },
      ],
      dumbbells,
      { view: 45, still: 2.75 },
    )
  })(),
  Burpee: burpee(),
  'Box jump': through(
    [
      {
        to: pose({ legs: feet(0.13, -0.5), hip: [0, 0.9, -0.5], arms: arm([0.27, 0.86, -0.42], FWD, [0.3, 0, -1]) }),
        take: 1.2,
        hold: 0.3,
        cue: 'Step down, do not jump down.',
      },
      {
        to: pose({
          hip: [0, 0.68, -0.66],
          lean: 42,
          look: -20,
          legs: feet(0.13, -0.5),
          arms: arm([0.27, 0.87, -0.78], FWD, [0.4, 0.2, -1]),
        }),
        take: 0.55,
        cue: 'Swing the arms back and bend.',
      },
      {
        to: pose({
          hip: [0, 1.2, -0.2],
          lean: 14,
          arms: arm([0.25, 1.55, 0.36], UP, [0.5, -1, 0]),
          legs: leg([0.13, 0.56, -0.27], [0.2, 0, 1], { pitch: 45, toes: -10, pivot: 'toe' }),
        }),
        take: 0.3,
        snap: true,
        cue: 'Jump and swing the arms up.',
      },
      {
        to: pose({
          hip: [0, 1.02, 0.02],
          lean: 36,
          look: -18,
          arms: arm([0.24, 1.25, 0.57], UP, [0.5, -1, 0]),
          legs: leg([0.14, 0.5, 0.16], [0.3, 0.2, 1], { yaw: 10 }),
        }),
        take: 0.32,
        hold: 0.2,
        cue: 'Land softly on the whole foot.',
      },
      {
        to: pose({
          hip: [0, 1.4, 0.14],
          arms: arm([0.27, 1.35, 0.16], FWD, [0.3, 0, -1]),
          legs: leg([0.14, 0.5, 0.16], [0.2, 0, 1], { yaw: 10 }),
        }),
        take: 0.7,
        hold: 0.4,
        cue: 'Stand up tall.',
      },
      {
        to: pose({
          hip: [0, 1.03, -0.27],
          lean: 16,
          arms: arm([0.27, 0.95, -0.18], FWD, [0.3, 0, -1]),
          legL: leg([0.13, 0.5, 0.12], [0.1, 0.2, 1]),
          legR: leg([0.13, 0.12, -0.5], [0.1, 0, 1], { pitch: 25, toes: -20, pivot: 'toe' }),
        }),
        take: 0.8,
        cue: 'Step down one foot at a time.',
      },
      {
        to: pose({
          hip: [0, 0.93, -0.48],
          lean: 10,
          arms: arm([0.31, 0.84, -0.44], FWD, [0.3, 0, -1]),
          legL: leg([0.13, 0.54, -0.33], [0.1, 0.2, 1]),
          legR: leg([0.13, 0, -0.5]),
        }),
        take: 0.5,
      },
    ],
    [box([0.75, 0.5, 0.6], [0, 0.25, 0.24], 'wood')],
    { view: 65, still: 2.2 },
  ),
  'Circuit rounds': (() => {
    const l = feet(0.16, 0, 16, [0.5, 0, 1])
    return through(
      [
        {
          to: pose({ legs: l, arms: ahead(1.33) }),
          take: 0.8,
          cue: 'Do each exercise in turn with little rest.',
        },
        {
          to: pose({ hip: [0, 0.46, -0.21], lean: 36, look: -20, legs: l, arms: ahead(1.02) }),
          take: 0.9,
          cue: 'Keep a pace you can repeat.',
        },
        { to: pose({ legs: l, arms: ahead(1.33) }), take: 0.8 },
        {
          to: pose({
            hip: [0, 0.9, 0],
            legL: fly([0.1, 0.6, 0.18], [0, 0.5, 1], 20),
            legR: leg([0.1, 0, 0]),
            armL: arm([0.2, 1.13, -0.14], UP, [0.3, 0, -1]),
            armR: arm([0.17, 1.28, 0.3], UP, [0.3, -1, 0]),
          }),
          take: 0.5,
          cue: 'Rest only when the round is done.',
        },
        {
          to: pose({
            hip: [0, 0.9, 0],
            legR: fly([0.1, 0.6, 0.18], [0, 0.5, 1], 20),
            legL: leg([0.1, 0, 0]),
            armR: arm([0.2, 1.13, -0.14], UP, [0.3, 0, -1]),
            armL: arm([0.17, 1.28, 0.3], UP, [0.3, -1, 0]),
          }),
          take: 0.55,
        },
      ],
      [],
      { view: 45, still: 1.7 },
    )
  })(),

  /* Endurance */
  Run: run(
    {
      land: 0.17,
      leave: -0.5,
      hip: 0.872,
      bob: 0.022,
      lean: 10,
      arms: 1.15,
      thigh: [
        [0.45, -12],
        [0.54, 6],
        [0.63, 27],
        [0.72, 43],
        [0.81, 47],
        [0.9, 38],
        [0.96, 29],
      ],
      knee: [
        [0.45, 58],
        [0.54, 92],
        [0.63, 101],
        [0.72, 88],
        [0.81, 60],
        [0.9, 30],
        [0.96, 19],
      ],
    },
    0.7,
    ['Stand tall and lean slightly forward.', 'Land under your body, not in front.', 'Relax the shoulders and hands.'],
  ),
  'Run intervals': run(
    {
      land: 0.17,
      leave: -0.56,
      hip: 0.868,
      bob: 0.028,
      lean: 19,
      arms: 1.5,
      thigh: [
        [0.45, -16],
        [0.54, 8],
        [0.63, 38],
        [0.72, 70],
        [0.81, 76],
        [0.9, 52],
        [0.96, 32],
      ],
      knee: [
        [0.45, 66],
        [0.54, 108],
        [0.63, 116],
        [0.72, 108],
        [0.81, 84],
        [0.9, 36],
        [0.96, 21],
      ],
    },
    0.58,
    ['Run the fast part at a hard, even effort.', 'Drive the knees and arms.', 'Jog or walk the easy part.'],
  ),
  Walk: walk(
    { stride: 0.27, lift: 0.08, hip: 0.89, bob: 0.012 },
    swing(0.8),
    ['Stand tall and look ahead.', 'Land on the heel, push off the toes.', 'Let the arms swing.'],
    [],
    { step: 1.05, view: 65 },
  ),
  Cycle: bike(0.85, ['Push down, then pull through the bottom.', 'Keep the hips still and shoulders loose.']),
  'Bike intervals': bike(0.55, ['Work part: pedal hard and fast.', 'Easy part: spin lightly to recover.']),
  Row: rower(),
  'Ski erg': (() => {
    const at = (a: Arm, o: Partial<Pose>) => pose({ arms: a, legs: feet(0.12), ...o })
    return through(
      [
        {
          to: at(straight(arm([0.2, 1.9, 0.42], IN, [0.6, -0.3, 0.6]), [0, 0.5, 0.5]), { hip: [0, 0.9, -0.05], lean: 5 }),
          take: 0.9,
          cue: 'Stand up tall and reach high.',
        },
        {
          to: at(arm([0.24, 1.18, 0.4], IN, [0.6, -0.7, -0.3]), { hip: [0, 0.82, -0.17], lean: 32, bend: 14 }),
          take: 0.45,
          cue: 'Crunch and pull down.',
        },
        {
          to: at(arm([0.29, 0.74, 0.08], IN, [0.1, 0.5, -1]), { hip: [0, 0.77, -0.22], lean: 40, bend: 14, look: -14 }),
          take: 0.45,
          hold: 0.1,
          cue: 'Finish with the hands past the thighs.',
        },
      ],
      [
        ...post(0, 0.75, 2.1),
        line([0.32, 2.02, 0.7], 'L'),
        line([-0.32, 2.02, 0.7], 'R'),
        box([0.7, 0.06, 0.06], [0, 2.04, 0.72], 'metal'),
        ...handle(0.12),
        { kind: 'ring', radius: 0.17, tube: 0.05, at: [0, 1.3, 0.72], finish: 'rubber' },
      ],
      { view: 65 },
    )
  })(),
  Swim: swim(),

  /* Mobility and neck */
  'Ankle rocks': pair(
    halfKneel(onThigh),
    halfKneel({ hip: [0, 0.378, 0.13], lean: 10, ...onThigh }),
    ['Push the knee past the toes. Heel stays down.', 'Rock back.'],
    [mat],
    { view: 70 },
  ),
  'Half-kneeling hip flexor stretch': pair(
    halfKneel(onThigh),
    halfKneel({ hip: [0, 0.378, 0.13], lean: -4, ...onThigh }),
    ['Tuck the hips under, then shift forward.', 'Ease out of the stretch.'],
    [mat],
    { view: 70 },
    2.2,
  ),
  'Hip 90/90 rotation': (() => {
    const at = (left: boolean) => {
      const bent = (s: boolean): Leg =>
        s
          ? fly([0.1, 0.075, 0.45], [1, 0.05, -0.2], 0, { yaw: 49, roll: -78 })
          : fly([0.36, 0.075, 0.36], [-1, 0.1, 0.3], 0, { yaw: -20, roll: 78 })
      return pose({
        hip: [0, 0.084, -0.12],
        lean: -27,
        legL: bent(left),
        legR: bent(!left),
        arms: palm([0.24, 0.022, -0.27], [0.4, 0, -1], OUT, [0.6, 0.3, -1]),
      })
    }
    const mid = pose({
      hip: [0, 0.056, -0.12],
      lean: -27,
      legs: leg([0.26, 0, 0.42], [0.35, 1, 0.5], { pitch: -10, pivot: 'heel', yaw: 15 }),
      arms: palm([0.24, 0.022, -0.27], [0.4, 0, -1], OUT, [0.6, 0.3, -1]),
    })
    return through(
      [
        { to: mid, take: 1.2, cue: 'Heels stay on the floor.' },
        { to: at(true), take: 1.3, hold: 0.4, cue: 'Let both knees drop to one side.' },
        { to: mid, take: 1.2, cue: 'Come up slowly.' },
        { to: at(false), take: 1.3, hold: 0.4, cue: 'Drop them to the other side.' },
      ],
      [mat],
      { view: 30, tilt: 18 },
    )
  })(),
  'Hamstring stretch': pair(
    pose({
      hip: [0, 0.79, 0.0],
      lean: 8,
      legL: leg([0.09, 0, 0.46], [0, 0, 1], { pitch: -22, pivot: 'heel', yaw: 0 }),
      legR: leg([0.1, 0, -0.12], [0.1, 0, 1]),
      arms: palm([0.31, 0.76, 0.06], [0.1, -1, 0.2], FWD, [0.5, 0, -1]),
    }),
    pose({
      hip: [0, 0.745, -0.06],
      lean: 50,
      look: -20,
      legL: leg([0.09, 0, 0.46], [0, 0, 1], { pitch: -28, pivot: 'heel', yaw: 0 }),
      legR: leg([0.13, 0, -0.12], [0.4, 0, 1]),
      arms: palm([0.12, 0.75, 0.21], [0, -0.6, 1], IN, [0.8, 0.2, -1]),
    }),
    ['Push the hips back over a straight leg until you feel a stretch.', 'Come up slowly.'],
    [],
    { view: 72 },
    2.2,
  ),
  'Adductor rock-back': (() => {
    const l = fly([0.3, 0.105, -0.77], [0, -0.5, 1], 158, { yaw: -35 })
    return pair(
      allFours({ hip: [0, 0.38, -0.32], legs: l, arms: flatHand(0.19, 0, 0.22, [0.3, 0, -1]) }),
      allFours({ hip: [0, 0.315, -0.56], lean: 82, look: -14, legs: l, arms: flatHand(0.19, 0, 0.22, [0.3, 0, -1]) }),
      ['Knees wide. Sit the hips back toward the heels.', 'Rock forward again.'],
      [mat],
      { view: 45, tilt: 16 },
      1.9,
    )
  })(),
  'Thoracic rotation': pair(
    allFours({ lean: 80, armL: behindHead([0.8, -0.8, 0.1]), twist: -12, gaze: -4 }),
    allFours({ lean: 75, armL: behindHead([0.7, 0.9, 0.1]), twist: 42, gaze: 10 }),
    ['Turn the chest open and follow the hand with your eyes.', 'Turn back down.'],
    [mat],
    { view: 40, tilt: 12 },
    2,
  ),
  'Cat-cow': pair(
    allFours({ bend: -30, lean: 94, look: -34 }),
    allFours({ bend: 42, lean: 50, look: 34, arms: flatHand(0.17, 0, 0.1, [0.3, 0, -1]) }),
    ['Round the back up toward the ceiling.', 'Let the belly drop and look up.'],
    [mat],
    { view: 72, tilt: 10 },
    2.1,
  ),
  'Shoulder dislocates': through(
    [
      { to: upright(straight(arm([0.56, 0.96, 0.22], IN, [1, 0, -0.2]), DOWN)), take: 1.6, cue: 'Bring it back over with straight arms.' },
      { to: upright(straight(arm([0.56, 2.0, 0.05], IN, [1, 0, 0]), UP)), take: 1.4, cue: 'Raise it overhead. Hands wide.' },
      {
        to: upright(straight(arm([0.56, 1.14, -0.36], IN, [1, 0.3, 0]), [0, -0.7, -0.7])),
        take: 1.4,
        hold: 0.2,
        cue: 'Lower it behind you as far as it is easy.',
      },
      { to: upright(straight(arm([0.56, 2.0, 0.05], IN, [1, 0, 0]), UP)), take: 1.4, cue: 'Up and over again.' },
    ],
    [tube(0.014, 1.5, [0, 0, 0], undefined, 'accent', 'hands')],
    { view: 40, still: 3 },
  ),
  'Doorway pec stretch': (() => {
    const l = { legL: leg([0.1, 0, 0.24], [0.1, 0, 1]), legR: leg([0.1, 0, -0.2], [0.1, 0, 1], { pitch: 15, toes: -14, pivot: 'toe' }) }
    const at = (z: number, t: number) =>
      pose({ hip: [0, 0.87, z], turn: t, armL: palm([0.435, 1.62, 0.1], UP, IN, [1, -0.4, 0]), armR: HANG, ...l })
    return pair(
      at(-0.02, 0),
      at(0.15, -14),
      ['Forearm on the frame. Lean through until the chest stretches.', 'Ease back.'],
      [
        box([0.1, 2.15, 0.16], [0.5, 1.07, 0.2], 'wood'),
        box([0.1, 2.15, 0.16], [-0.62, 1.07, 0.2], 'wood'),
        box([1.24, 0.1, 0.16], [-0.06, 2.18, 0.2], 'wood'),
      ],
      { view: 25 },
      2.2,
    )
  })(),
  'Neck curl': (() => {
    const at = (k: number) =>
      pose({
        hip: [0, 0.545, 0.02],
        lean: -90,
        look: k,
        arms: arm([0.09, 1.68, 0.17], [-0.2, 1, 0], [1, 0.2, 0.3], { on: 'head' }),
        legs: flatLegs,
      })
    return pair(
      at(-14),
      at(40),
      ['Curl the chin toward the chest.', 'Lower slowly.'],
      [...bench, tube(0.1, 0.03, [0, 1.69, 0.15], [0, 90, 0], 'rubber', 'head')],
      { view: 70, tilt: 14 },
      1.4,
    )
  })(),
  'Neck extension': (() => {
    const at = (k: number) =>
      pose({
        hip: [0, 0.545, -0.3],
        lean: 90,
        look: k,
        arms: arm([0.09, 1.66, -0.15], [-0.2, 1, 0], [1, 0.2, 0.2], { on: 'head' }),
        legs: leg([0.12, 0, -0.98], [0.1, -1, 0], { pitch: 60, toes: -50, pivot: 'toe', yaw: 0 }),
      })
    return pair(
      at(38),
      at(-28),
      ['Lift the head until it is level or just above.', 'Lower the chin toward the floor.'],
      [
        box([0.3, 0.08, 1.05], [0, 0.39, -0.28]),
        box([0.06, 0.35, 0.06], [0, 0.175, 0.1], 'metal'),
        box([0.06, 0.35, 0.06], [0, 0.175, -0.7], 'metal'),
        tube(0.1, 0.03, [0, 1.67, -0.13], [0, 90, 0], 'rubber', 'head'),
      ],
      { view: 70, tilt: 14 },
      1.4,
    )
  })(),
}
M['Overhead squat'] = through(
  [
    { to: overStand, take: 1.5, hold: 0.4, cue: 'Stand up and keep pushing the bar up.' },
    { to: overSquat, take: 1.9, hold: 0.2, cue: 'Arms locked, bar over mid-foot, sit down.' },
  ],
  [bar(0.17), deck],
  { view: 50 },
)
M.Medley = M["Farmer's walk"]!

function sides2(l: Arm, r: Arm) {
  return { armL: l, armR: r }
}
function wrist(thumb: V3, cues: [string, string]): Motion {
  // The forearms rest on the thighs, so only the hands move.
  const at = (y: number, z: number, f: V3) =>
    pose({
      hip: [0, 0.53, 0],
      lean: 34,
      bend: 12,
      look: 8,
      arms: { hold: { at: [0.15, y, z], thumb, spare: f }, elbow: [0.5, 0.2, -1] },
      legs: leg([0.14, 0, 0.4], [0.1, 1, 0.8]),
    })
  return pair(at(0.6, 0.555, [0, -0.6, 1]), at(0.7, 0.53, [0, 0.8, 0.6]), cues, [...bench, ...dumbbells], { view: 55 }, 1.1)
}
function pull(o: ReturnType<typeof olympic>): Motion {
  return lift(
    [
      { to: o.floor, take: 1.5, hold: 0.5, cue: 'Back flat, chest up, arms long.' },
      { to: o.knee, take: 0.7, cue: 'Push the floor away.' },
      { to: o.power, take: 0.4, cue: 'Bring the bar to the hips.' },
      { to: o.drive, take: 0.25, hold: 0.25, snap: true, cue: 'Extend and shrug. The arms stay long.' },
      { to: o.knee, take: 0.8, cue: 'Lower it under control.' },
    ],
    undefined,
    { still: 3.5 },
  )
}
function load(kind: 'ball' | 'bag'): Motion {
  const r = kind === 'ball' ? 0.19 : 0.15
  const item: Prop =
    kind === 'ball'
      ? { kind: 'ball', radius: r, at: [0, 0, 0], finish: 'stone', on: 'hands' }
      : tube(r, 0.42, [0, 0, 0], undefined, 'cloth', 'hands')
  const half = kind === 'ball' ? r : 0.21
  const hug = (y: number, z: number, e: V3 = [1, -0.2, 0]) => palm([half + 0.02, y, z], [-0.15, -0.9, 0.3], FWD, e)
  const wide = feet(0.31, -0.05, 14, [0.5, 0, 1])
  return through(
    [
      {
        to: pose({ hip: [0, 0.58, -0.36], lean: 84, bend: 12, look: -16, arms: hug(r, 0.07), legs: wide }),
        take: 1.4,
        hold: 0.4,
        cue: 'Straddle it and squeeze it between the arms.',
      },
      {
        to: pose({ hip: [0, 0.47, -0.33], lean: 28, bend: 18, look: -18, arms: hug(0.7, 0.29), legs: wide }),
        take: 1.1,
        hold: 0.3,
        cue: 'Roll it into your lap. Hug it tight.',
      },
      {
        to: pose({ hip: [0, 0.86, -0.05], lean: -8, bend: 4, arms: hug(1.08, 0.36, [1, -0.6, 0]), legs: wide }),
        take: 0.9,
        hold: 0.15,
        cue: 'Stand up fast and push the hips through.',
      },
      {
        to: pose({
          hip: [0, 0.87, 0.14],
          lean: 14,
          arms: hug(1.01 + r, 0.68, [1, -0.6, 0]),
          legL: leg([0.24, 0, 0.2], [0.3, 0, 1]),
          legR: leg([0.31, 0, -0.05], [0.2, 0, 1], { pitch: 24, toes: -24, pivot: 'toe' }),
        }),
        take: 0.6,
        hold: 0.6,
        cue: 'Slide it onto the platform.',
      },
    ],
    [item, box([0.6, 1.0, 0.5], [0, 0.5, 0.88], 'wood')],
    { view: 68, still: 4.1 },
  )
}
function getUp(): Motion {
  const b = (at: V3): Arm => straight(arm(at, [-0.8, 0, -0.6], [1, 0, 0.4]), UP)
  const legL = leg([0.18, 0, 0.36], [0.1, 1, 0.4])
  const flat = fly([0.2, 0.1, 0.8], [0, 1, 0], -30)
  const stops: Stop[] = [
    {
      to: pose({
        hip: [0, 0.14, 0],
        lean: -90,
        look: 8,
        armL: b([0.22, 0.73, -0.53]),
        armR: palm([0.62, 0.03, -0.2], [1, 0, 0.6], FWD, [0, 0, -1]),
        legL,
        legR: flat,
      }),
      take: 1.4,
      hold: 0.5,
      cue: 'Lie down. Arm straight up, eyes on the weight.',
    },
    {
      to: pose({
        hip: [0, 0.12, 0],
        lean: -48,
        turn: -22,
        bend: 10,
        twist: -12,
        armL: b([-0.02, 1.08, -0.34]),
        armR: arm([0.42, 0.085, -0.18], UP, [0, -0.6, -1]),
        legL,
        legR: flat,
      }),
      take: 1.3,
      hold: 0.2,
      cue: 'Roll up onto the elbow.',
    },
    {
      to: pose({
        hip: [0, 0.13, 0],
        lean: -22,
        turn: -18,
        roll: 13,
        twist: -8,
        armL: b([0.02, 1.25, -0.22]),
        armR: palm([0.36, 0.025, -0.24], [0.8, 0, -0.6], FWD, [0.3, 0, -1]),
        legL,
        legR: flat,
      }),
      take: 0.9,
      hold: 0.2,
      cue: 'Push up onto the hand.',
    },
    {
      to: pose({
        hip: [-0.02, 0.41, -0.12],
        lean: 24,
        turn: -10,
        roll: 68,
        armL: b([-0.2, 1.34, -0.08]),
        armR: palm([0.36, 0.025, -0.06], [0.8, 0, 0.2], FWD, [0.3, 0, -1]),
        legL: leg([0.18, 0, 0.36], [0.4, 0.4, 1]),
        legR: leg([0.05, 0, -0.5], [0, -0.5, 1], { pitch: 85, pivot: 'toe', yaw: 0 }),
      }),
      take: 1.4,
      hold: 0.2,
      cue: 'Lift the hips and sweep the leg under you.',
    },
    {
      to: halfKneel({ armL: b([0.2, 1.7, 0]), armR: palm([0.36, 0.52, 0.06], [0.5, -0.8, 0.2], FWD, [0.4, 0, -1]) }),
      take: 1.2,
      hold: 0.2,
      cue: 'Take the hand off the floor and kneel tall.',
    },
    {
      to: pose({ hip: [0, 0.9, 0.3], armL: b([0.2, 2.11, 0.3]), armR: free3, legs: feet(0.13, 0.32) }),
      take: 1.3,
      hold: 0.7,
      cue: 'Stand up tall.',
    },
  ]
  // Down again the same way, so that nobody falls from standing to lying.
  const back = stops.slice(1, -1).reverse()
  return through(
    [...stops, ...back.map((s, i) => ({ to: s.to, take: s.take, ...(!i && { cue: 'Go down the same way, one step at a time.' }) }))],
    [bell('L', 'rack'), mat],
    { view: 45, tilt: 12, still: 6.4 },
  )
}
function burpee(): Motion {
  const crouch = pose({
    hip: [0, 0.4, -0.2],
    lean: 82,
    bend: 14,
    look: -20,
    arms: flatHand(0.27, 0, 0.37),
    legs: leg([0.14, 0, -0.08], [0.3, 0.2, 1], { pitch: 28, toes: -26, pivot: 'toe' }),
  })
  return through(
    [
      { to: pose({ arms: HANG }), take: 0.5, hold: 0.15, cue: 'Land softly.' },
      { to: crouch, take: 0.65, cue: 'Hands to the floor.' },
      { to: plank(-0.88, 0.2, 16, { arms: flatHand(0.27, 0, 0.37) }), take: 0.45, cue: 'Jump the feet back.' },
      { to: plank(-0.88, 0.2, 4.5, { arms: flatHand(0.27, 0, 0.37, [0.8, 0.6, -1]) }), take: 0.5, cue: 'Lower the chest.' },
      { to: plank(-0.88, 0.2, 16, { arms: flatHand(0.27, 0, 0.37) }), take: 0.5, cue: 'Push up.' },
      { to: crouch, take: 0.45, cue: 'Jump the feet in.' },
      {
        to: pose({
          hip: [0, 1.09, 0.02],
          arms: straight(palm([0.18, 2.28, 0.03], UP, [0, 0, -1], [1, 0, 0.3]), UP),
          legs: leg([0.1, 0.15, 0], [0.1, 0, 1], { pitch: 50, pivot: 'toe' }),
        }),
        take: 0.5,
        hold: 0.05,
        snap: true,
        cue: 'Jump and reach up.',
      },
    ],
    [mat],
    { view: 62, still: 2.2 },
  )
}
function rower(): Motion {
  const at = (z: number, lean: number, bend: number, a: Arm) =>
    pose({ hip: [0, 0.39, z], lean, bend, arms: a, legs: leg([0.09, 0.16, 0.42], [0.12, 1, 0.1], { pitch: -34, yaw: 2 }) })
  const h = (y: number, z: number, e: V3) => arm([0.16, y, z], IN, e)
  return through(
    [
      { to: at(0.1, 12, 26, straight(h(0.74, 0.86, [0.8, -0.4, 0]), FWD)), take: 0.8, hold: 0.05, cue: 'Catch: shins upright, arms long.' },
      { to: at(-0.26, 10, 16, straight(h(0.74, 0.5, [0.8, -0.4, 0]), FWD)), take: 0.5, cue: 'Push with the legs first.' },
      { to: at(-0.36, -18, 2, h(0.82, -0.18, [0.7, -0.2, -1])), take: 0.4, hold: 0.1, cue: 'Lean back and pull to the lower ribs.' },
      {
        to: at(-0.36, 8, 18, straight(h(0.74, 0.36, [0.8, -0.4, 0]), FWD)),
        take: 0.55,
        cue: 'Arms away, body over, then bend the knees.',
      },
    ],
    [
      box([0.3, 0.05, 0.24], [0, 0.846, -0.02], 'pad', undefined, 'root'),
      box([0.09, 0.07, 2.1], [0, 0.22, 0.15], 'metal'),
      box([0.5, 0.05, 0.08], [0, 0.03, -0.85], 'metal'),
      box([0.06, 0.2, 0.06], [0, 0.1, -0.85], 'metal'),
      tube(0.26, 0.14, [0, 0.42, 1.05], undefined, 'rubber'),
      tube(0.012, 0.5, [0, 0, 0], undefined, 'rubber', 'hands'),
      line([0, 0.6, 0.95], 'hands'),
      box([0.42, 0.28, 0.03], [0, 0.22, 0.56], 'metal', [-34, 0, 0]),
    ],
    { view: 72 },
  )
}
function swim(): Motion {
  const y = 0.82
  const at = (p: number): Pose => {
    const one = (off: number): Arm => {
      const q = (p + off) % 1
      // Under water the hand pulls back below the body, then it travels forward above it.
      if (q < 0.55) {
        const t = q / 0.55
        return palm(
          [0.2 - 0.09 * Math.sin(Math.PI * t), y - 0.05 - 0.5 * Math.sin(Math.PI * Math.min(1, t * 1.02)), 1.14 - 1.1 * t],
          [0, -1 + 0.9 * (1 - t) ** 3, 0.9 * (1 - t) ** 2 - 0.4 * t],
          IN,
          [1, 0.4, 0],
        )
      }
      const t = (q - 0.55) / 0.45
      return palm(
        [0.24 + 0.22 * Math.sin(Math.PI * t), y - 0.02 + 0.3 * Math.sin(Math.PI * t), 0.04 + 1.1 * t],
        [0, -0.5, -0.4 + 1.4 * t],
        IN,
        [1, 1, 0],
      )
    }
    const kick = (off: number) => fly([0.08, y - 0.04 + 0.09 * Math.sin((p * 3 + off) * 2 * Math.PI), -0.83], [0, -1, 0], 138)
    return pose({
      hip: [0, y, 0],
      lean: 90,
      roll: 0,
      twist: -24 * Math.cos((p - 0.02) * 2 * Math.PI),
      look: -4,
      gaze: 46 * Math.max(0, Math.sin((p - 0.45) * 2 * Math.PI)),
      armL: one(0),
      armR: one(0.5),
      legL: kick(0),
      legR: kick(0.5),
    })
  }
  return cycle(
    5.4,
    (p) => at((p * 3) % 1),
    [
      { at: 0, text: 'Reach long in front of the shoulder.' },
      { at: 1.8, text: 'Pull back under the body.' },
      { at: 3.6, text: 'Turn the head to breathe. Kick lightly.' },
    ],
    [box([2.2, 0.01, 3], [0, y + 0.02, 0.1], 'water')],
    { view: 65, tilt: 14 },
  )
}
export const motionFor = (name: string): Motion | undefined => (Object.hasOwn(M, name) ? M[name] : undefined)
export const motionNames = () => Object.keys(M)
