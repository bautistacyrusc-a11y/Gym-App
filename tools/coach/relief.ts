/**
 * Makes the person look trained. The surface of the real muscles from the anatomical model is
 * measured under every point of the skin and becomes a relief map, so that every visible line
 * lies where a muscle really ends.
 */
import sharp from 'sharp'
import * as THREE from 'three'
import type { Part } from './build.ts'
import { carrier, type Muscle } from './regions.ts'

const CELL = 0.01
const smooth = THREE.MathUtils.smoothstep

/** Triangles sorted into small boxes, for quick rays. */
function grid(list: Float32Array[]) {
  const size = list.reduce((s, m) => s + m.length, 0)
  const t = new Float32Array(size)
  let o = 0
  for (const m of list) {
    t.set(m, o)
    o += m.length
  }
  const cells = new Map<number, number[]>()
  const id = (x: number, y: number, z: number) => (x + 128) * 65536 + y * 256 + z + 128
  for (let i = 0; i < t.length; i += 9) {
    const lo = [0, 1, 2].map((k) => Math.floor(Math.min(t[i + k]!, t[i + 3 + k]!, t[i + 6 + k]!) / CELL))
    const hi = [0, 1, 2].map((k) => Math.floor(Math.max(t[i + k]!, t[i + 3 + k]!, t[i + 6 + k]!) / CELL))
    for (let x = lo[0]!; x <= hi[0]!; x++)
      for (let y = lo[1]!; y <= hi[1]!; y++)
        for (let z = lo[2]!; z <= hi[2]!; z++) {
          const k = id(x, y, z)
          const c = cells.get(k)
          if (c) c.push(i)
          else cells.set(k, [i])
        }
  }
  /** Distance to the first triangle along a direction, or null. */
  return (p: number[], d: number[], far: number) => {
    let best = far
    let last = -1
    for (let s = 0; s <= far + CELL; s += CELL / 2) {
      if (s > best + CELL) break
      const k = id(Math.floor((p[0]! + d[0]! * s) / CELL), Math.floor((p[1]! + d[1]! * s) / CELL), Math.floor((p[2]! + d[2]! * s) / CELL))
      if (k === last) continue
      last = k
      for (const i of cells.get(k) ?? []) {
        const [ax, ay, az] = [t[i]!, t[i + 1]!, t[i + 2]!]
        const [e1x, e1y, e1z] = [t[i + 3]! - ax, t[i + 4]! - ay, t[i + 5]! - az]
        const [e2x, e2y, e2z] = [t[i + 6]! - ax, t[i + 7]! - ay, t[i + 8]! - az]
        const hx = d[1]! * e2z - d[2]! * e2y
        const hy = d[2]! * e2x - d[0]! * e2z
        const hz = d[0]! * e2y - d[1]! * e2x
        const a = e1x * hx + e1y * hy + e1z * hz
        if (Math.abs(a) < 1e-14) continue
        const [sx, sy, sz] = [p[0]! - ax, p[1]! - ay, p[2]! - az]
        const u = (sx * hx + sy * hy + sz * hz) / a
        if (u < 0 || u > 1) continue
        const qx = sy * e1z - sz * e1y
        const qy = sz * e1x - sx * e1z
        const qz = sx * e1y - sy * e1x
        const v = (d[0]! * qx + d[1]! * qy + d[2]! * qz) / a
        if (v < 0 || u + v > 1) continue
        const w = (e2x * qx + e2y * qy + e2z * qz) / a
        if (w > 0 && w < best) best = w
      }
    }
    return best < far ? best : null
  }
}

/** Rows of the abdominal muscle on the anatomical model. The model lacks the tendon bands between them, so they are drawn at their usual heights. */
const BANDS = [
  [1.04, 0.95],
  [1.106, 0.85],
  [1.17, 0.6],
] as const
function abs(p: number[], front: number) {
  const [x, y] = [Math.abs(p[0]!), p[1]!]
  const edge = 0.066 + 0.012 * smooth(y, 0.98, 1.18)
  const there = smooth(front, 0.45, 0.8) * smooth(y, 0.87, 0.97) * (1 - smooth(y, 1.19, 1.235)) * (1 - smooth(x, edge + 0.012, edge + 0.03))
  if (!there) return 0
  const line = (d: number, w: number) => Math.exp(-((d / w) ** 2))
  let furrow = Math.max(line(x, 0.0055), 0.9 * line(x - edge, 0.009))
  // The bands sit a touch higher toward the outside.
  // No two sides are quite level, and the bands thin out toward the outside.
  const side = p[0]! > 0 ? 0.004 : -0.002
  BANDS.forEach(([b, deep], i) => {
    const bow = 0.0035 * Math.sin(x * 70 + i * 2.1)
    furrow = Math.max(furrow, deep * line(y - b - side - x * 0.1 - bow, 0.0065) * (1 - 0.5 * smooth(x, 0.045, 0.08)))
  })
  return there * (0.002 - 0.0056 * furrow)
}

/** Blur that only mixes points inside the mask. */
function blur(src: Float32Array, mask: Float32Array, n: number, radius: number) {
  const pass = (a: Float32Array, step: number, line: number) => {
    const out = new Float32Array(a.length)
    for (let l = 0; l < n; l++) {
      let sum = 0
      const at = (i: number) => l * line + i * step
      for (let i = 0; i < radius; i++) sum += a[at(i)]!
      for (let i = 0; i < n; i++) {
        if (i + radius < n) sum += a[at(i + radius)]!
        if (i - radius - 1 >= 0) sum -= a[at(i - radius - 1)]!
        out[at(i)] = sum
      }
    }
    return out
  }
  let v = src.map((x, i) => x * mask[i]!)
  let w = Float32Array.from(mask)
  for (let k = 0; k < 2; k++) {
    v = pass(pass(v, 1, n), n, 1)
    w = pass(pass(w, 1, n), n, 1)
    const top = (2 * radius + 1) ** 2
    v = v.map((x) => x / top)
    w = w.map((x) => x / top)
  }
  return v.map((x, i) => (w[i]! > 1e-6 ? x / w[i]! : 0))
}

export async function relief(
  list: Muscle[],
  bones: Float32Array,
  body: { bones: string[]; at: (b: string) => [number, number, number]; skin: Part },
  o: {
    bones: string[]
    skin: string
    bare: string
    size: number
    tan: number[]
    hair: number[]
    /** How deep the lines between the muscles are. */
    strength: number
    abs: number
    /** How far inside the edge of a painted top a point of the body lies, in metres. */
    top?: (p: number[]) => number
  },
) {
  const N = 1024
  const p = body.skin
  const count = p.key.length
  const carry = carrier(list, body)
  const V = (a: number[], i: number) => new THREE.Vector3(a[3 * i], a[3 * i + 1], a[3 * i + 2])
  const spots = Array.from({ length: count }, (_, i) =>
    carry(V(p.pos, i), p.joints.slice(4 * i, 4 * i + 4), p.weights.slice(4 * i, 4 * i + 4)),
  )
  // Surface directions on the anatomical side, shared across texture seams.
  const dir = new Map<number, THREE.Vector3>()
  for (let i = 0; i < p.index.length; i += 3) {
    const [a, b, c] = [p.index[i]!, p.index[i + 1]!, p.index[i + 2]!]
    const n = new THREE.Vector3().crossVectors(spots[b]!.clone().sub(spots[a]!), spots[c]!.clone().sub(spots[a]!))
    for (const x of [a, b, c]) dir.set(p.key[x]!, (dir.get(p.key[x]!) ?? new THREE.Vector3()).add(n))
  }
  for (const d of dir.values()) d.normalize()
  const plain = p.key.map((_, i) => {
    // Hands, feet, face and neck keep their own shape.
    let s = 0
    for (let j = 0; j < 4; j++) if (/finger|wrist|foot|toe|head|neck/.test(o.bones[p.joints[4 * i + j]!]!)) s += p.weights[4 * i + j]!
    return s
  })

  const ray = grid([...list.map((m) => m.tris), bones])
  const raw = new Float32Array(N * N)
  const inside = new Float32Array(N * N)
  const drawn = new Float32Array(N * N)
  const keep = new Float32Array(N * N)
  const head = new Float32Array(N * N)
  const cloth = new Float32Array(N * N)
  const perU = new Float32Array(N * N).fill(1)
  const perV = new Float32Array(N * N).fill(1)
  const OUT = 0.03
  for (let i = 0; i < p.index.length; i += 3) {
    const t = [p.index[i]!, p.index[i + 1]!, p.index[i + 2]!]
    const uv = t.map((v) => [p.uv[2 * v]! * N, p.uv[2 * v + 1]! * N] as const)
    const [a, b, c] = uv as [readonly [number, number], readonly [number, number], readonly [number, number]]
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
    if (Math.abs(area) < 1e-9) continue
    // Metres per texel along both directions of the picture.
    const e1 = V(p.pos, t[1]!).sub(V(p.pos, t[0]!))
    const e2 = V(p.pos, t[2]!).sub(V(p.pos, t[0]!))
    const pu = e1
      .clone()
      .multiplyScalar(c[1] - a[1])
      .addScaledVector(e2, -(b[1] - a[1]))
      .divideScalar(area)
      .length()
    const pv = e2
      .clone()
      .multiplyScalar(b[0] - a[0])
      .addScaledVector(e1, -(c[0] - a[0]))
      .divideScalar(area)
      .length()
    const xs = uv.map((q) => q[0])
    const ys = uv.map((q) => q[1])
    for (let y = Math.max(0, Math.floor(Math.min(...ys)) - 1); y <= Math.min(N - 1, Math.ceil(Math.max(...ys)) + 1); y++)
      for (let x = Math.max(0, Math.floor(Math.min(...xs)) - 1); x <= Math.min(N - 1, Math.ceil(Math.max(...xs)) + 1); x++) {
        const [px, py] = [x + 0.5, y + 0.5]
        const w1 = ((px - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (py - a[1])) / area
        const w2 = ((b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1])) / area
        const w = [1 - w1 - w2, w1, w2]
        const slack = -0.02
        if (w.some((q) => q < slack)) continue
        const k = y * N + x
        if (inside[k] && w.some((q) => q < 0)) continue
        const mix = (f: (v: number) => number) => w.reduce((s, q, j) => s + q * f(t[j]!), 0)
        inside[k] = 1
        perU[k] = pu
        perV[k] = pv
        const still = mix((v) => plain[v]!)
        if (o.top) cloth[k] = o.top([0, 1, 2].map((j) => mix((v) => p.pos[3 * v + j]!)))
        head[k] = mix((v) => {
          let s = 0
          for (let j = 0; j < 4; j++) if (/head|neck0[23]/.test(o.bones[p.joints[4 * v + j]!]!)) s += p.weights[4 * v + j]!
          return s
        })
        if (still > 0.98) continue
        const d = [0, 1, 2].map((j) => mix((v) => dir.get(p.key[v]!)!.getComponent(j)))
        const l = Math.hypot(...d) || 1
        const spot = [0, 1, 2].map((j) => mix((v) => spots[v]!.getComponent(j)))
        drawn[k] = o.abs * abs(spot, d[2]! / l)
        const from = [0, 1, 2].map((j) => mix((v) => spots[v]!.getComponent(j)) + (d[j]! / l) * OUT)
        const hit = ray(
          from,
          d.map((q) => -q / l),
          OUT + 0.035,
        )
        if (hit === null) continue
        raw[k] = OUT - hit
        // The pelvis lies right under the skin of the lower back, where a fit person shows no ridges. Thighs are smoother than the trunk.
        const loin =
          smooth(-d[2]! / l, 0.1, 0.5) *
          smooth(spot[1]!, 0.86, 0.92) *
          (1 - smooth(spot[1]!, 1.06, 1.14)) *
          (1 - smooth(Math.abs(spot[0]!), 0.2, 0.24))
        keep[k] =
          (1 - smooth(still, 0.3, 0.95)) *
          (1 - 0.75 * loin) *
          (1 - 0.8 * smooth(spot[1]!, 1.36, 1.42) * (1 - smooth(Math.abs(spot[0]!), 0.05, 0.1))) *
          (spot[1]! < 0.84 && Math.abs(spot[0]!) < 0.26 ? 0.72 : 1)
      }
  }
  const known = inside.map((x, i) => (x && keep[i]! > 0 ? 1 : 0))
  const fine = blur(raw, known, N, 4)
  const wide = blur(raw, known, N, 24)
  const high = fine.map((h, i) =>
    known[i] ? THREE.MathUtils.clamp(h - wide[i]!, -0.006, 0.006) * o.strength * keep[i]! * (drawn[i] ? 0.4 : 1) + drawn[i]! : 0,
  )
  // Cloth spans the hollows below it.
  const soft = blur(high, inside, N, 3).map((h, i) => h * (1 - 0.85 * (o.top ? smooth(cloth[i]!, 0, 0.012) : 0)))
  // Only narrow furrows get darker. Wide hollows are left to the light.
  const broad = blur(soft, inside, N, 9)

  const normal = Buffer.alloc(N * N * 3)
  const DEEP = 1.1
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const k = y * N + x
      const get = (xx: number, yy: number) => {
        const q = Math.min(N - 1, Math.max(0, yy)) * N + Math.min(N - 1, Math.max(0, xx))
        return inside[q] ? soft[q]! : soft[k]!
      }
      const du = ((get(x + 1, y) - get(x - 1, y)) / 2 / perU[k]!) * DEEP
      const dv = ((get(x, y + 1) - get(x, y - 1)) / 2 / perV[k]!) * DEEP
      const lim = (g: number) => THREE.MathUtils.clamp(inside[k] ? g : 0, -1.1, 1.1)
      const n = [-lim(du), lim(dv), 1]
      const l = Math.hypot(...n)
      n.forEach((v, j) => (normal[3 * k + j] = Math.round((v / l) * 127.5 + 127.5)))
    }

  /* Colour: an even tan, darker in the hollows, and short dark hair where the source has stubble. */
  const S = o.size
  const read = (f: string) => sharp(f).resize(S, S).removeAlpha().raw().toBuffer()
  const [skin, bare] = await Promise.all([read(o.skin), read(o.bare)])
  const small = await sharp(o.bare).resize(N, N).removeAlpha().raw().toBuffer()
  const torso = inside.map((x, i) => (x && head[i]! < 0.5 ? 1 : 0))
  const goal = o.tan
  const local = [0, 1, 2].map((c) =>
    blur(
      Float32Array.from({ length: N * N }, (_, i) => small[3 * i + c]!),
      torso,
      N,
      12,
    ),
  )
  const mean = [0, 1, 2].map((c) => {
    let [s, w] = [0, 0]
    for (let i = 0; i < N * N; i++) if (torso[i]) [s, w] = [s + small[3 * i + c]!, w + 1]
    return s / w
  })
  // The stubble of the source, spread a little so that it closes over the seam at the back of the head.
  const tiny = await sharp(o.skin).resize(N, N).removeAlpha().raw().toBuffer()
  const lum = (b: Buffer, i: number) => 0.3 * b[3 * i]! + 0.59 * b[3 * i + 1]! + 0.11 * b[3 * i + 2]!
  const stubble = Float32Array.from({ length: N * N }, (_, i) => (head[i]! > 0.3 ? smooth(lum(small, i) - lum(tiny, i), 4, 24) : 0))
  let grown = stubble
  for (let r = 0; r < 4; r++) {
    const was = grown
    grown = was.map((v, i) => Math.max(v, 0.97 * Math.max(was[i - 1] ?? 0, was[i + 1] ?? 0, was[i - N] ?? 0, was[i + N] ?? 0)))
  }
  grown = blur(grown, new Float32Array(N * N).fill(1), N, 2)
  // Texels just outside a patch copy the nearest one inside, so no seam shows.
  const near = Int32Array.from(inside, (v, i) => (v ? i : -1))
  for (let r = 0; r < 8; r++) {
    const was = near.slice()
    for (let i = 0; i < N * N; i++)
      if (was[i]! < 0) near[i] = [i - 1, i + 1, i - N, i + N].map((q) => was[q] ?? -1).find((q) => q >= 0) ?? -1
  }
  const edge = (x: number, y: number) => {
    const [u, v] = [Math.max(0, ((x + 0.5) * N) / S - 0.5), Math.max(0, ((y + 0.5) * N) / S - 0.5)]
    const [i, j] = [Math.floor(u), Math.floor(v)]
    const get = (a: number, b: number) => {
      const q = near[Math.min(N - 1, b) * N + Math.min(N - 1, a)]!
      return q < 0 ? 0 : cloth[q]!
    }
    const mix = THREE.MathUtils.lerp
    return mix(mix(get(i, j), get(i + 1, j), u - i), mix(get(i, j + 1), get(i + 1, j + 1), u - i), v - j)
  }
  const color = Buffer.alloc(S * S * 3)
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x
      const own = Math.floor((y * N) / S) * N + Math.floor((x * N) / S)
      const k = near[own]! < 0 ? own : near[own]!
      const isHead = head[k]!
      // Differences in tone between the parts of the source are halved, so that legs and trunk belong together.
      const even = 0.65 * (1 - smooth(isHead, 0, 0.5))
      const h = soft[k]!
      const shade = 1 - 0.13 * smooth(broad[k]! - h, 0.0003, 0.003)
      const hair = isHead > 0.3 ? grown[k]! : 0
      const worn = o.top ? smooth(edge(x, y), -0.0008, 0.0008) : 0
      const seam = o.top ? 1 - Math.min(1, Math.abs(edge(x, y) - 0.008) / 0.002) : 0
      for (let c = 0; c < 3; c++) {
        const src = isHead > 0.5 ? bare[3 * i + c]! : skin[3 * i + c]!
        const from = torso[k] ? even * local[c]![k]! + (1 - even) * mean[c]! : mean[c]!
        let v = src * (goal[c]! / from) * shade
        const grain = skin[3 * i + c]! / Math.max(40, bare[3 * i + c]!)
        v = v * (1 - 0.9 * hair) + o.hair[c]! * grain * 0.9 * hair
        v = v * (1 - worn) + worn * ([27, 33, 35][c]! + 32 * Math.max(0, seam))
        color[3 * i + c] = Math.min(255, Math.max(0, Math.round(v)))
      }
    }
  return {
    color: sharp(color, { raw: { width: S, height: S, channels: 3 } }).resize(1536, 1536),
    normal: sharp(normal, { raw: { width: N, height: N, channels: 3 } }),
  }
}
