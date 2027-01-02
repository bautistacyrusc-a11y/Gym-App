/**
 * How a pose is described. Metres and degrees, y up, the person faces +z and their left side is +x.
 * Hands and feet are given as points in the room, so they stay on the bar and on the floor.
 */
export type V3 = [number, number, number]

export interface Foot {
  /** 1 during ground contact. Fades smoothly during toe-off and landing. */
  contact?: number
  /** Ground point under the ankle. */
  at: V3
  /** Toes outward. */
  yaw: number
  /** Positive points the toes down. */
  pitch: number
  roll: number
  toes: number
  /** Point that stays put while the foot pitches. With "air", the point given is the ankle itself. */
  pivot: 'ankle' | 'toe' | 'heel' | 'air'
  /** Two ways of standing and how far the foot is from the first to the second. */
  between?: [Foot['pivot'], Foot['pivot'], number]
}
export interface Hold {
  /** Fit a rear rack to this athlete rather than using front-bar clearance. */
  backRack?: boolean
  /** Two grips and how far the hand is from the first to the second. */
  between?: [Hold, Hold, number]
  /** How far the hand has turned from a plain fist to the given finger direction. 1 unless it is on the way. */
  firm?: number
  /** Middle of the closed fist, or of the open palm. */
  at: V3
  /** Where the thumb side points. For a fist this is the direction of the bar. */
  thumb: V3
  /** Open hand: where the fingers point. */
  fingers?: V3
  /** Fist whose bar runs along the forearm: which way the knuckles face. */
  spare?: V3
  curl?: number
  /** Radius of what the fist is closed around. A plain bar unless given. */
  round?: number
  /** Bone that carries the hand, for a bar on the back or a weight at the chest. The point is then given for the upright body. */
  on?: string
  /**
   * Straight arm: the way the hand and what it holds move until the elbow is straight. Bodies differ in arm length, so
   * the point alone cannot say it. The length is how much of the way it goes.
   */
  long?: V3
}
export interface Pose {
  /** Keep a back-loaded bar centered above the feet during squats. */
  balanceBar?: boolean
  /** Midpoint between the hip joints. */
  hip: V3
  turn: number
  roll: number
  /** Pelvis tipped forward. 90 is face down, -90 is on the back. */
  lean: number
  /** Spine rounded forward (positive) or arched, spread over its length. */
  bend: number
  twist: number
  side: number
  /** Head tipped forward and turned. */
  look: number
  gaze: number
  shrug: number
  reach: number
  footL: Foot
  footR: Foot
  kneeL: V3
  kneeR: V3
  handL: Hold
  handR: Hold
  elbowL: V3
  elbowR: V3
  /** Thickness of a bar in the hands, which has to stay in front of the body. */
  bar?: number
  /** Straight arms with the hands staying put: the way the body moves instead, such as down from a bar. */
  settle?: V3
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const curlOf = (h: Hold) => h.curl ?? (h.fingers ? 6 : 74)
const firmOf = (h: Hold) => (h.fingers ? (h.firm ?? 1) : 0)
/** The hand on its way from one grip to another. */
export function mixHold(a: Hold, b: Hold, t: number): Hold {
  if (t <= 0) return a
  if (t >= 1) return b
  // Grips on different things, such as the chest and the room, are first worked out and then mixed.
  if (a.on !== b.on || a.between || b.between) return { ...a, between: [a, b, t] }
  const both = <T>(x: T | undefined, y: T | undefined) => (x === undefined ? y : y === undefined ? x : blend(x, y, t))
  const out: Hold = {
    at: blend(a.at, b.at, t),
    thumb: blend(a.thumb, b.thumb, t),
    curl: mix(curlOf(a), curlOf(b), t),
    firm: mix(firmOf(a), firmOf(b), t),
  }
  const round = both(a.round, b.round)
  if (round !== undefined) out.round = round
  const [fingers, spare] = [both(a.fingers, b.fingers), both(a.spare, b.spare)]
  if (fingers) out.fingers = fingers
  if (spare) out.spare = spare
  if (a.on) out.on = a.on
  if (a.backRack && b.backRack) out.backRack = true
  if (a.long || b.long) out.long = blend(a.long ?? [0, 0, 0], b.long ?? [0, 0, 0], t)
  return out
}

/** Blends two poses. Words such as the pivot switch halfway. */
export function blend<T>(a: T, b: T, t: number): T {
  if (typeof a === 'number' && typeof b === 'number') return mix(a, b, t) as T
  if (Array.isArray(a) && Array.isArray(b)) return a.map((x, i) => blend(x, b[i], t)) as T
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    if ('thumb' in a && 'thumb' in b) return mixHold(a as unknown as Hold, b as unknown as Hold, t) as T
    const out: Record<string, unknown> = {}
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const [x, y] = [(a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]]
      const none = k === 'settle' ? [0, 0, 0] : undefined
      out[k] = x === undefined && !none ? y : y === undefined && !none ? x : blend(x ?? none, y ?? none, t)
    }
    if ('pivot' in a && 'pivot' in b) out.between = [a.pivot, b.pivot, t]
    return out as T
  }
  return t < 0.5 ? a : b
}
