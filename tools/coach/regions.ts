/**
 * Works out which part of the person's skin lies over each muscle of the anatomical model.
 * Every skin point is carried to the matching place on the anatomical model, bone by bone,
 * and then measured against all muscles there. A deep muscle gets the skin directly above it.
 */
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import * as THREE from 'three'
import { readTsv, root } from '../seed/tsv.ts'
import type { Part } from './build.ts'

type P3 = [number, number, number]
const V = (p: P3) => new THREE.Vector3(...p)

/** Joints of the anatomical model on its left side, read off cross-sections of its skeleton. */
const ATLAS: Record<string, P3> = {
  hip: [0.088, 0.875, -0.005],
  knee: [0.075, 0.45, -0.02],
  ankle: [0.08, 0.075, -0.04],
  toe: [0.095, 0.03, 0.06],
  shoulder: [0.166, 1.385, -0.03],
  elbow: [0.222, 1.095, -0.038],
  wrist: [0.265, 0.862, 0.018],
  knuckle: [0.278, 0.778, 0.05],
  neck: [0, 1.43, -0.045],
  skull: [0, 1.57, -0.005],
}
const TOP = 1.706

export interface Muscle {
  key: string
  /** Null for muscles that cover both the trunk and the arm. */
  arm: boolean | null
  points: Float32Array
  /** Corners of all triangles, nine numbers each. */
  tris: Float32Array
  box: THREE.Box3
}
export async function muscles() {
  await MeshoptDecoder.ready
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
  const dir = join(root, 'public/atlas')
  const doc = await io.read(
    join(
      dir,
      readdirSync(dir).find((f) => f.startsWith('atlas-full'))!,
    ),
  )
  const region = new Map(readTsv('muscles.tsv').map((m) => [m.id!, m.region!]))
  const out: Muscle[] = []
  let bones = new Float32Array()
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const x = { ...node.getParentNode()?.getExtras(), ...node.getExtras(), ...mesh.getExtras() } as { muscle?: string; side?: string }
    const world = new THREE.Matrix4().fromArray(node.getWorldMatrix())
    const pts: number[] = []
    const tris: number[] = []
    for (const prim of mesh.listPrimitives()) {
      const a = prim.getAttribute('POSITION')!
      const v = Array.from({ length: a.getCount() }, (_, i) => V(a.getElement(i, [0, 0, 0]) as P3).applyMatrix4(world))
      const idx = prim.getIndices()!.getArray()!
      for (let i = 0; i < idx.length; i += 3) {
        const [p, q, r] = [v[idx[i]!]!, v[idx[i + 1]!]!, v[idx[i + 2]!]!]
        tris.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z)
        const n = Math.min(8, Math.max(1, Math.ceil(Math.max(p.distanceTo(q), q.distanceTo(r), r.distanceTo(p)) / 0.005)))
        for (let s = 0; s <= n; s++)
          for (let t = 0; t <= n - s; t++) {
            const w = [1 - (s + t) / n, s / n, t / n] as const
            pts.push(p.x * w[0] + q.x * w[1] + r.x * w[2], p.y * w[0] + q.y * w[1] + r.y * w[2], p.z * w[0] + q.z * w[1] + r.z * w[2])
          }
      }
    }
    if (!x.muscle) {
      // The skeleton only matters where bone lies right under the skin, such as the breastbone and the shins.
      bones = new Float32Array(tris)
      continue
    }
    const points = new Float32Array(pts)
    out.push({
      key: `${x.muscle}|${x.side ?? 'midline'}`,
      arm:
        ({ arm: true, forearm: true, hand: true, shoulder: null } as Record<string, boolean | null>)[region.get(x.muscle)!] ??
        (region.get(x.muscle) === 'shoulder' ? null : false),
      points,
      tris: new Float32Array(tris),
      box: new THREE.Box3().setFromArray(points),
    })
  }
  return { list: out, bones }
}

const frame = (a: THREE.Vector3, b: THREE.Vector3) => {
  const x = a.clone().normalize()
  const z = new THREE.Vector3().crossVectors(x, b).normalize()
  return new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z)
}

interface Body {
  bones: string[]
  at: (bone: string) => P3
  skin: Part
}
/** Carries a point of the resting person to the matching point of the anatomical model. */
export function carrier(list: Muscle[], o: Body) {
  const at = (n: string) => V(o.at(n))
  const skin = o.skin
  let top = -Infinity
  for (let i = 1; i < skin.pos.length; i += 3) top = Math.max(top, skin.pos[i]!)

  /* One transform for every bone of the person. */
  const moves = new Map<string, (p: THREE.Vector3) => THREE.Vector3>()
  const limb = (
    from: THREE.Vector3,
    dir: THREE.Vector3,
    ref: THREE.Vector3,
    to: THREE.Vector3,
    dir2: THREE.Vector3,
    ref2: THREE.Vector3,
  ) => {
    const along = dir2.length() / dir.length()
    const m = frame(dir2, ref2)
      .multiply(new THREE.Matrix4().makeScale(along, 0.92, 0.92))
      .multiply(frame(dir, ref).transpose())
    return (p: THREE.Vector3) => p.clone().sub(from).applyMatrix4(m).add(to)
  }
  const mirror = (p: THREE.Vector3, k: number) => new THREE.Vector3(p.x * k, p.y, p.z)
  const Z = new THREE.Vector3(0, 0, 1)
  for (const [s, k] of [['L', 1] as const, ['R', -1] as const]) {
    const A = (n: string) => mirror(V(ATLAS[n]!), k)
    const B = (n: string) => at(`${n}.${s}`)
    const span = (a: THREE.Vector3, b: THREE.Vector3) => b.clone().sub(a)
    const thigh = limb(B('upperleg02'), span(B('upperleg02'), B('lowerleg01')), Z, A('hip'), span(A('hip'), A('knee')), Z)
    const shin = limb(B('lowerleg01'), span(B('lowerleg01'), B('foot')), Z, A('knee'), span(A('knee'), A('ankle')), Z)
    const up = new THREE.Vector3(0, 1, 0)
    const foot = limb(B('foot'), span(B('foot'), B('toe1-1')), up, A('ankle'), span(A('ankle'), A('toe')), up)
    moves.set(`upperleg01.${s}`, thigh).set(`upperleg02.${s}`, thigh).set(`lowerleg01.${s}`, shin)
    moves.set(`foot.${s}`, foot).set(`toe1-1.${s}`, foot)
    const u = span(B('upperarm01'), B('lowerarm01'))
    const l = span(B('lowerarm01'), B('wrist'))
    const hinge = new THREE.Vector3().crossVectors(u, l)
    const hinge2 = new THREE.Vector3(-1, 0, 0)
    const upper = limb(B('upperarm01'), u, hinge, A('shoulder'), span(A('shoulder'), A('elbow')), hinge2)
    const fore = limb(B('lowerarm01'), l, hinge, A('elbow'), span(A('elbow'), A('wrist')), hinge2)
    // The hand is matched by its thumb, which the anatomical position turns outward.
    const thumb = B('finger2-1').sub(B('finger5-1'))
    const out = new THREE.Vector3(k, 0, 0)
    const palm = span(B('wrist'), B('finger3-1'))
    const hand = limb(B('wrist'), palm, thumb, A('wrist'), span(A('wrist'), A('knuckle')), out)
    const turned = limb(B('lowerarm01'), l, thumb, A('elbow'), span(A('elbow'), A('wrist')), out)
    const between = (t: number) => (p: THREE.Vector3) => fore(p).lerp(turned(p), t)
    moves.set(`upperarm01.${s}`, upper).set(`upperarm02.${s}`, upper)
    moves.set(`lowerarm01.${s}`, between(0.25)).set(`lowerarm02.${s}`, between(0.75))
    for (const b of o.bones) if (b.endsWith(`.${s}`) && /^(wrist|finger)/.test(b)) moves.set(b, hand)
  }

  /* The trunk is matched slice by slice, so that front and back line up. */
  const hipY = at('upperleg02.L').y
  const levels: [number, number][] = [
    [hipY - 0.2, 0.675],
    [hipY, ATLAS.hip![1]],
    [at('neck01').y, ATLAS.neck![1]],
    [at('head').y, ATLAS.skull![1]],
    [top, TOP + 0.006],
  ]
  const height = (y: number) => {
    let i = 1
    while (i < levels.length - 1 && y > levels[i]![0]) i++
    const [a, b] = [levels[i - 1]!, levels[i]!]
    return a[1] + ((y - a[0]) / (b[0] - a[0])) * (b[1] - a[1])
  }
  const slices = (each: (use: (y: number, z: number) => void) => void) => {
    const lo = new Map<number, number>()
    const hi = new Map<number, number>()
    each((y, z) => {
      const k = Math.round(y / 0.02)
      lo.set(k, Math.min(lo.get(k) ?? 9, z))
      hi.set(k, Math.max(hi.get(k) ?? -9, z))
    })
    const smooth = (m: Map<number, number>, y: number) => {
      let [s, w] = [0, 0]
      for (let d = -2; d <= 2; d++) {
        const v = m.get(Math.round(y / 0.02) + d)
        if (v !== undefined) [s, w] = [s + v * (3 - Math.abs(d)), w + 3 - Math.abs(d)]
      }
      return w ? s / w : null
    }
    return (y: number) => [smooth(lo, y), smooth(hi, y)] as const
  }
  const mine = slices((use) => {
    for (let i = 0; i < skin.pos.length; i += 3) if (Math.abs(skin.pos[i]!) < 0.13) use(height(skin.pos[i + 1]!), skin.pos[i + 2]!)
  })
  const theirs = slices((use) => {
    for (const m of list)
      if (!m.arm) for (let i = 0; i < m.points.length; i += 3) if (Math.abs(m.points[i]!) < 0.13) use(m.points[i + 1]!, m.points[i + 2]!)
  })
  const wide = [ATLAS.hip![0] / at('upperleg02.L').x, ATLAS.shoulder![0] / at('upperarm01.L').x] as const
  const trunk = (p: THREE.Vector3) => {
    const y = height(p.y)
    const t = THREE.MathUtils.clamp((y - ATLAS.hip![1]) / (ATLAS.shoulder![1] - ATLAS.hip![1]), 0, 1)
    const x = p.x * (y > ATLAS.neck![1] ? 0.95 : wide[0] + (wide[1] - wide[0]) * t)
    const [a, b] = mine(y)
    const [c, d] = theirs(y)
    const z = a === null || b === null || c === null || d === null ? p.z - 0.02 : c - 0.007 + ((p.z - a) / (b - a)) * (d - c + 0.014)
    return new THREE.Vector3(x, y, z)
  }

  return (p: THREE.Vector3, joints: ArrayLike<number>, weights: ArrayLike<number>) => {
    const s = new THREE.Vector3()
    for (let j = 0; j < 4; j++) if (weights[j]) s.addScaledVector((moves.get(o.bones[joints[j]!]!) ?? trunk)(p), weights[j]!)
    return s
  }
}

export async function paint(list: Muscle[], o: Body & { parts: { part: Part; packed: P3[] }[] }) {
  const carry = carrier(list, o)
  const out: Record<string, Record<string, string>> = {}
  for (const { part, packed } of o.parts) {
    const n = part.key.length
    const spots: THREE.Vector3[] = []
    const arm: number[] = []
    for (let i = 0; i < n; i++) {
      const p = new THREE.Vector3(part.pos[3 * i], part.pos[3 * i + 1], part.pos[3 * i + 2])
      const joints = part.joints.slice(4 * i, 4 * i + 4)
      const weights = part.weights.slice(4 * i, 4 * i + 4)
      const s = carry(p, joints, weights)
      const a = joints.reduce((t, j, k) => t + (/arm|wrist|finger/.test(o.bones[j]!) ? weights[k]! : 0), 0)
      spots.push(s)
      arm.push(a)
    }
    const nearest = new Float32Array(n).fill(1)
    const found = list.map((m) => {
      const near: [number, number][] = []
      const box = m.box.clone().expandByScalar(0.075)
      for (let i = 0; i < n; i++) {
        // An arm hangs beside the trunk, so each only looks at its own muscles.
        if (m.arm === null) {
          // Shoulder muscles are looked for everywhere.
        } else if (m.arm ? arm[i]! < 0.25 : arm[i]! > 0.75) continue
        const p = spots[i]!
        if (!box.containsPoint(p)) continue
        let d = 1
        for (let k = 0; k < m.points.length; k += 3)
          d = Math.min(d, (m.points[k]! - p.x) ** 2 + (m.points[k + 1]! - p.y) ** 2 + (m.points[k + 2]! - p.z) ** 2)
        d = Math.sqrt(d)
        near.push([i, d])
        nearest[i] = Math.min(nearest[i]!, d)
      }
      return near
    })
    // Where each packed vertex came from.
    const range = (p: ArrayLike<number>[], k: number) => {
      let [lo, hi] = [Infinity, -Infinity]
      for (const v of p) [lo, hi] = [Math.min(lo, v[k]!), Math.max(hi, v[k]!)]
      return [lo, hi - lo] as const
    }
    const raw = Array.from({ length: n }, (_, i) => part.pos.slice(3 * i, 3 * i + 3))
    const unit = (p: ArrayLike<number>[]) => {
      const r = [0, 1, 2].map((k) => range(p, k))
      const size = Math.max(...r.map((x) => x[1]))
      return p.map((v) => r.map((x, k) => (v[k]! - x[0]) / size))
    }
    const cells = new Map<string, number[]>()
    const key = (v: number[], d = [0, 0, 0]) => v.map((x, k) => Math.round(x * 400) + d[k]!).join()
    const from = unit(raw)
    from.forEach((v, i) => cells.set(key(v), [...(cells.get(key(v)) ?? []), i]))
    let worst = 0
    const source = unit(packed).map((v) => {
      let best = -1
      let d = 1
      for (const x of [-1, 0, 1])
        for (const y of [-1, 0, 1])
          for (const z of [-1, 0, 1])
            for (const i of cells.get(key(v, [x, y, z])) ?? []) {
              const e = Math.hypot(...from[i]!.map((c, k) => c - v[k]!))
              if (e < d) [best, d] = [i, e]
            }
      worst = Math.max(worst, d)
      return best
    })
    if (worst > 0.001) throw new Error(`${part.name}: packed vertices do not match, off by ${worst}`)

    // Neighbours on the surface, across the seams of the texture. Averaging over them rounds off ragged edges.
    const at = new Map<number, number>()
    const point = part.key.map((k) => at.get(k) ?? at.set(k, at.size).get(k)!)
    const next = Array.from({ length: at.size }, () => new Set<number>())
    for (let i = 0; i < part.index.length; i += 3)
      for (let c = 0; c < 3; c++) {
        const [x, y] = [point[part.index[i + c]!]!, point[part.index[i + ((c + 1) % 3)]!]!]
        next[x]!.add(y)
        next[y]!.add(x)
      }
    const soften = (weight: Float32Array) => {
      let w = new Float32Array(at.size)
      point.forEach((x, i) => (w[x] = Math.max(w[x]!, weight[i]!)))
      for (let round = 0; round < 5; round++) {
        const to = new Float32Array(at.size)
        next.forEach((near, x) => {
          let sum = 0
          for (const y of near) sum += w[y]!
          to[x] = near.size ? w[x]! * 0.4 + (sum / near.size) * 0.6 : w[x]!
        })
        w = to
      }
      // Bring the edge back to a clear line after the averaging. Small areas are first raised to their old strength.
      const most = (v: Float32Array) => v.reduce((a, b) => Math.max(a, b), 0)
      const lift = most(weight) / (most(w) || 1)
      point.forEach((x, i) => (weight[i] = THREE.MathUtils.smoothstep(w[x]! * lift, 0.22, 0.68)))
    }

    const record: Record<string, string> = {}
    list.forEach((m, k) => {
      const near = found[k]!
      if (!near.length) return
      const floor = Math.min(...near.map((x) => x[1]))
      const cover = Math.min(...near.map(([i, d]) => d - nearest[i]!))
      if (floor > 0.055) return
      const weight = new Float32Array(n)
      for (const [i, d] of near) {
        const top1 = 1 - THREE.MathUtils.smoothstep(d - nearest[i]! - cover, 0.002, 0.012)
        weight[i] = top1 * (1 - THREE.MathUtils.smoothstep(d - floor, 0.018, 0.04))
      }
      soften(weight)
      const idx: number[] = []
      const val: number[] = []
      source.forEach((i, v) => {
        const w = Math.round(weight[i]! * 255)
        if (w > 12) {
          idx.push(v)
          val.push(w)
        }
      })
      if (!idx.length) return
      record[m.key] = Buffer.concat([Buffer.from(new Uint16Array(idx).buffer), Buffer.from(val)]).toString('base64')
    })
    out[part.name] = record
    console.log(part.name, Object.keys(record).length, 'muscle areas')
  }
  const all = new Set(Object.values(out).flatMap((r) => Object.keys(r)))
  const none = list.filter((m) => !all.has(m.key)).map((m) => m.key)
  console.log('no skin area:', none.length, none.join(' '))
  return out
}
