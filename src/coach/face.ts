import type { Who } from './figure.ts'

/** The 478 points of the face finder on a head, in metres, with the triangles between them and the colour of its cheeks. */
export interface Head {
  points: number[]
  index: number[]
  skin: number[]
  /** Points that have no own place on the head. They follow their neighbours. */
  loose?: number[]
}
/** One picture with the points found in it. Points are parts of the width and height, and depth in parts of the width. */
export interface Photo {
  width: number
  height: number
  /** RGBA */
  pixels: Uint8ClampedArray
  marks: { x: number; y: number; z: number }[]
}
/** What is kept of a face. The pictures themselves are not. */
export interface Face {
  who: Who
  /** How far each point of the head moves, in tenths of a millimetre. */
  moves: Int16Array
  /** A flat picture of the skin of the face, SIDE by SIDE, RGBA. */
  pixels: Uint8ClampedArray
  /** Colour of the cheeks, as parts of full light. */
  tone: [number, number, number]
}
export const SIDE = 640
/** The inner edge of the lips, all the way round. */
const MOUTH = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]
/**
 * The mouth of the model is closed, and some points of the inner lips were found on the back of it. They are put between
 * their neighbours on the lips, or a line in the colour of the lips would cross the cheek.
 */
export async function headOf(who: Who): Promise<Head> {
  const head: Head = who === 'man' ? (await import('./face-man.json')).default : (await import('./face-woman.json')).default
  const points = head.points.slice()
  const depth = (m: number) => head.points[3 * m + 2]!
  const front = Math.max(...MOUTH.map(depth))
  const loose: number[] = []
  const settle = (m: number, a: number, b: number, t: number) => {
    loose.push(m)
    for (let k = 0; k < 3; k++) points[3 * m + k] = head.points[3 * a + k]! * (1 - t) + head.points[3 * b + k]! * t
  }
  const ok = (m: number) => depth(m) > front - 0.04
  MOUTH.forEach((m, i) => {
    if (ok(m)) return
    const way = (by: number) => {
      let n = 1
      while (!ok(MOUTH[(i + by * n + MOUTH.length * n) % MOUTH.length]!)) n++
      return [MOUTH[(i + by * n + MOUTH.length * n) % MOUTH.length]!, n] as const
    }
    const [[a, before], [b, after]] = [way(-1), way(1)]
    settle(m, a, b, before / (before + after))
  })
  // The corner next to the inner lips, on both sides.
  for (const [m, a, b] of [
    [407, 270, 291],
    [183, 40, 61],
  ] as const)
    if (!ok(m)) settle(m, a, b, 0.5)
  return { ...head, points, loose }
}

const MARKS = 478
const CHEEKS = [50, 280, 205, 425, 101, 330, 118, 347]
export const LIDS = [
  [33, 133, 159, 145, 153, 158, 144, 160, 161, 163, 7, 173, 157, 154, 155, 246],
  [263, 362, 386, 374, 380, 385, 373, 387, 388, 390, 249, 398, 384, 381, 382, 466],
]
const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const light = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)

/** The skin of a head rolled out flat, like the label of a bottle. Gives a place in the flat picture, in pixels. */
export function unroll(head: Head) {
  const p = head.points
  const back = (p[3 * 234 + 2]! + p[3 * 454 + 2]!) / 2
  const top = p[3 * 10 + 1]! + 0.012
  const scale = SIDE / (top - p[3 * 152 + 1]! + 0.024)
  return (x: number, y: number, z: number): [number, number] => [SIDE / 2 + Math.atan2(x, z - back) * (SIDE / 3.3), (top - y) * scale]
}

type Mat = number[]
const times = (m: Mat, v: number[]) => [0, 1, 2].map((r) => m[3 * r]! * v[0]! + m[3 * r + 1]! * v[1]! + m[3 * r + 2]! * v[2]!)
/** The turn, size and place that lay one set of points on another best (Horn's method with quaternions). */
export function align(from: number[][], to: number[][], weight: (i: number) => number = () => 1) {
  const mid = (l: number[][]) => {
    let sum = 0
    const c = [0, 0, 0]
    l.forEach((p, i) => {
      sum += weight(i)
      for (let k = 0; k < 3; k++) c[k]! += weight(i) * p[k]!
    })
    return c.map((v) => v / sum)
  }
  const [a, b] = [mid(from), mid(to)]
  const s: Mat = Array(9).fill(0)
  let [size, other] = [0, 0]
  from.forEach((p, i) => {
    for (let r = 0; r < 3; r++) {
      size += weight(i) * (p[r]! - a[r]!) ** 2
      other += weight(i) * (to[i]![r]! - b[r]!) ** 2
      for (let c = 0; c < 3; c++) s[3 * r + c]! += weight(i) * (p[r]! - a[r]!) * (to[i]![c]! - b[c]!)
    }
  })
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = s as [number, number, number, number, number, number, number, number, number]
  const n = [
    [xx + yy + zz, yz - zy, zx - xz, xy - yx],
    [yz - zy, xx - yy - zz, xy + yx, zx + xz],
    [zx - xz, xy + yx, yy - xx - zz, yz + zy],
    [xy - yx, zx + xz, yz + zy, zz - xx - yy],
  ]
  // The strongest direction of a four by four matrix, shifted so that it is the largest one.
  const shift = Math.sqrt(size * other) * 2 + 1e-12
  let q = [1, 0.01, 0.01, 0.01]
  for (let i = 0; i < 200; i++) {
    const next = n.map((row, r) => row.reduce((t, v, c) => t + v * q[c]!, 0) + shift * q[r]!)
    const len = Math.hypot(...next)
    q = next.map((v) => v / len)
  }
  const [w, x, y, z] = q as [number, number, number, number]
  const turn = [
    1 - 2 * (y * y + z * z),
    2 * (x * y - w * z),
    2 * (x * z + w * y),
    2 * (x * y + w * z),
    1 - 2 * (x * x + z * z),
    2 * (y * z - w * x),
    2 * (x * z - w * y),
    2 * (y * z + w * x),
    1 - 2 * (x * x + y * y),
  ]
  const scale = Math.sqrt(other / size)
  const moved = times(turn, a)
  return { turn, scale, shift: b.map((v, k) => v - scale * moved[k]!) }
}
/** Points of a picture with y up and z towards the viewer, all in the same unit. */
const spread = (p: Photo) => p.marks.slice(0, MARKS).map((m) => [m.x * p.width, -m.y * p.height, -m.z * p.width])
const rows = (head: Head) => Array.from({ length: MARKS }, (_, i) => head.points.slice(3 * i, 3 * i + 3))

/** How far the head in a picture is turned, in degrees: sideways, up, and tilted. */
export function turnOf(head: Head, photo: Photo) {
  const { turn: r } = align(rows(head), spread(photo))
  const deg = 180 / Math.PI
  return {
    side: Math.atan2(r[2]!, r[8]!) * deg,
    up: Math.asin(Math.max(-1, Math.min(1, r[5]!))) * -deg,
    tilt: Math.atan2(r[3]!, r[0]!) * deg,
  }
}

/**
 * The shape of the face. A picture shows width and height well and depth badly, so a point gets its depth mostly from
 * pictures that were taken from the side, and otherwise stays near the depth of the head.
 */
export function measureFace(head: Head, photos: Photo[]) {
  const start = rows(head)
  let now = start
  const seen = photos.map(spread)
  let poses: ReturnType<typeof align>[] = []
  for (let round = 0; round < 6; round++) {
    poses = seen.map((s) => align(now, s))
    const next = start.map((home, i) => {
      // Least squares for three unknowns.
      const a = [0, 0, 0, 0, 0, 0, 0, 0, 0]
      const b = [0, 0, 0]
      const add = (d: number[], v: number, w: number) => {
        for (let r = 0; r < 3; r++) {
          b[r]! += w * d[r]! * v
          for (let c = 0; c < 3; c++) a[3 * r + c]! += w * d[r]! * d[c]!
        }
      }
      const out = Math.atan2(home[0]!, home[2]! - start[234]![2]!)
      poses.forEach((p, k) => {
        const side = Math.atan2(p.turn[6]!, p.turn[8]!)
        // The edge of a face is seen well from the front, the far side of it not at all.
        const clear = 0.03 + smooth(-0.3, 0.15, Math.cos(out - side))
        for (let r = 0; r < 3; r++)
          add(p.turn.slice(3 * r, 3 * r + 3), (seen[k]![i]![r]! - p.shift[r]!) / p.scale, clear * (r === 2 ? 0.12 : 1))
      })
      add([0, 0, 1], home[2]!, 0.35)
      add([1, 0, 0], home[0]!, 0.04)
      add([0, 1, 0], home[1]!, 0.04)
      const det = (m: number[]) =>
        m[0]! * (m[4]! * m[8]! - m[5]! * m[7]!) - m[1]! * (m[3]! * m[8]! - m[5]! * m[6]!) + m[2]! * (m[3]! * m[7]! - m[4]! * m[6]!)
      const whole = det(a)
      return [0, 1, 2].map((c) => det(a.map((v, j) => (j % 3 === c ? b[(j - c) / 3]! : v))) / whole)
    })
    // The size and place of the head stay, only the shape counts.
    const home = align(next, start)
    now = next.map((p) => times(home.turn, p).map((v, k) => v * home.scale + home.shift[k]!))
  }
  return { points: now, sides: poses.map((p) => Math.atan2(p.turn[6]!, p.turn[8]!)) }
}

/** Lays the pictures on the rolled out head and joins them to one. */
export function paintFace(head: Head, photos: Photo[], sides: number[]) {
  const flat = unroll(head)
  const spots = rows(head).map((p) => flat(p[0]!, p[1]!, p[2]!))
  const n = SIDE * SIDE
  const layers = photos.map((photo) => {
    const out = new Float32Array(n * 3)
    const marks = photo.marks.map((m) => [m.x * photo.width - 0.5, m.y * photo.height - 0.5] as const)
    const pick = (x: number, y: number, at: number) => {
      const [cx, cy] = [Math.min(photo.width - 1.001, Math.max(0, x)), Math.min(photo.height - 1.001, Math.max(0, y))]
      const [ix, iy] = [Math.floor(cx), Math.floor(cy)]
      const [fx, fy] = [cx - ix, cy - iy]
      const o = 4 * (iy * photo.width + ix)
      const d = photo.pixels
      for (let k = 0; k < 3; k++)
        out[at + k] =
          (d[o + k]! * (1 - fx) + d[o + 4 + k]! * fx) * (1 - fy) +
          (d[o + 4 * photo.width + k]! * (1 - fx) + d[o + 4 * photo.width + 4 + k]! * fx) * fy
    }
    for (let t = 0; t < head.index.length; t += 3) {
      const [a, b, c] = [head.index[t]!, head.index[t + 1]!, head.index[t + 2]!]
      const [p, q, r] = [spots[a]!, spots[b]!, spots[c]!]
      const area = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
      if (Math.abs(area) < 1e-6) continue
      const range = (k: 0 | 1) =>
        [Math.max(0, Math.floor(Math.min(p[k], q[k], r[k]))), Math.min(SIDE - 1, Math.ceil(Math.max(p[k], q[k], r[k])))] as const
      const [[x0, x1], [y0, y1]] = [range(0), range(1)]
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const v = ((x - p[0]) * (r[1] - p[1]) - (y - p[1]) * (r[0] - p[0])) / area
          const w = ((q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0])) / area
          if (v < -0.001 || w < -0.001 || v + w > 1.001) continue
          const u = 1 - v - w
          const at = (k: 0 | 1) => marks[a]![k] * u + marks[b]![k] * v + marks[c]![k] * w
          pick(at(0), at(1), 3 * (y * SIDE + x))
        }
    }
    return out
  })
  const first = layers[0]!
  const inside = new Uint8Array(n)
  for (let i = 0; i < n; i++) inside[i] = first[3 * i]! + first[3 * i + 1]! + first[3 * i + 2]! > 0 ? 1 : 0
  const share = (k: number, x: number) => {
    const out = ((x - SIDE / 2) / SIDE) * 3.3
    return Math.max(0.0001, Math.cos(out - sides[k]!)) ** 10 * (k ? 0.6 : 1)
  }
  // The other pictures get the brightness of the first one.
  const gains = layers.map((l, k) => {
    if (!k) return [1, 1, 1]
    return [0, 1, 2].map((c) => {
      let [a, b] = [0, 0]
      for (let i = 0; i < n; i += 7) {
        if (!inside[i]) continue
        const w = Math.min(share(0, i % SIDE), share(k, i % SIDE))
        a += w * first[3 * i + c]!
        b += w * l[3 * i + c]!
      }
      return Math.min(1.6, Math.max(0.6, a / (b || 1)))
    })
  })
  const mixed = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) {
    if (!inside[i]) continue
    let sum = 0
    layers.forEach((l, k) => {
      const w = share(k, i % SIDE)
      sum += w
      for (let c = 0; c < 3; c++) mixed[3 * i + c]! += w * gains[k]![c]! * l[3 * i + c]!
    })
    for (let c = 0; c < 3; c++) mixed[3 * i + c]! /= sum
  }
  even(mixed, inside)
  const edge = depthInside(inside)
  const pixels = new Uint8ClampedArray(n * 4)
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) pixels[4 * i + c] = mixed[3 * i + c]!
    pixels[4 * i + 3] = 255 * smooth(4, 62, edge[i]!)
  }
  const tone: [number, number, number] = [0, 0, 0]
  let count = 0
  for (const m of CHEEKS) {
    const [x, y] = spots[m]!.map(Math.round) as [number, number]
    for (let dy = -12; dy <= 12; dy += 2)
      for (let dx = -12; dx <= 12; dx += 2) {
        const i = 4 * ((y + dy) * SIDE + x + dx)
        if (!pixels[i + 3]) continue
        count++
        for (let c = 0; c < 3; c++) tone[c]! += light(pixels[i + c]!)
      }
  }
  return { pixels, tone: tone.map((v) => Number((v / (count || 1)).toFixed(4))) as [number, number, number] }
}

const FLESH = [151, 9, 108, 337, 69, 299, 195, ...CHEEKS]
const dark = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
const bright = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b

/**
 * Makes a scanned face fit the body. The skin gets one colour, taken from the middle of the forehead, nose and cheeks, and
 * the light of the room and the hair at the edge of the face go. Works on a kept face, so nobody has to scan again.
 */
export function blendFace(head: Head, face: Pick<Face, 'pixels'>): Pick<Face, 'pixels' | 'tone'> {
  const from = face.pixels
  const n = SIDE * SIDE
  const flat = unroll(head)
  const samples: [number, number, number][] = []
  for (const m of FLESH) {
    const [x, y] = flat(head.points[3 * m]!, head.points[3 * m + 1]!, head.points[3 * m + 2]!).map(Math.round) as [number, number]
    for (let dy = -10; dy <= 10; dy += 2)
      for (let dx = -10; dx <= 10; dx += 2) {
        const i = 4 * ((y + dy) * SIDE + x + dx)
        if (from[i + 3]! > 128) samples.push([light(from[i]!), light(from[i + 1]!), light(from[i + 2]!)])
      }
  }
  if (!samples.length) return { pixels: from, tone: [0.4, 0.22, 0.15] }
  // The middle half by brightness, without shine, brows or hair.
  samples.sort((a, b) => bright(...a) - bright(...b))
  const some = samples.slice(Math.floor(samples.length * 0.25), Math.ceil(samples.length * 0.75))
  const tone = [0, 1, 2].map((c) => some.reduce((s, v) => s + v[c]!, 0) / some.length) as [number, number, number]
  const usual = bright(...tone)

  const cells = 32
  const size = SIDE / cells
  let grid = new Float32Array(cells * cells * 4)
  const inside = new Uint8Array(n)
  for (let i = 0; i < n; i++) {
    if (!from[4 * i + 3]) continue
    inside[i] = 1
    const rgb = [light(from[4 * i]!), light(from[4 * i + 1]!), light(from[4 * i + 2]!)] as const
    const part = bright(...rgb) / usual
    if (part < 0.2 || part > 2.5) continue
    const c = 4 * (Math.floor(Math.floor(i / SIDE) / size) * cells + Math.floor((i % SIDE) / size))
    for (let k = 0; k < 3; k++) grid[c + k]! += rgb[k]!
    grid[c + 3]!++
  }
  for (let round = 0; round < 5; round++) {
    const next = new Float32Array(grid.length)
    for (let y = 0; y < cells; y++)
      for (let x = 0; x < cells; x++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const [a, b] = [x + dx, y + dy]
            if (a < 0 || b < 0 || a >= cells || b >= cells) continue
            for (let k = 0; k < 4; k++) next[4 * (y * cells + x) + k]! += grid[4 * (b * cells + a) + k]! / 9
          }
    grid = next
  }
  const edge = depthInside(inside)
  const lips = flat(head.points[3 * 61]!, head.points[3 * 61 + 1]!, head.points[3 * 61 + 2]!)[1]
  const pixels = new Uint8ClampedArray(from)
  for (let i = 0; i < n; i++) {
    if (!inside[i]) continue
    const gx = Math.min(cells - 1.001, Math.max(0, ((i % SIDE) + 0.5) / size - 0.5))
    const gy = Math.min(cells - 1.001, Math.max(0, (Math.floor(i / SIDE) + 0.5) / size - 0.5))
    const [x, y] = [Math.floor(gx), Math.floor(gy)]
    const [fx, fy] = [gx - x, gy - y]
    const around = [0, 1, 2, 3].map((k) => {
      const at = (a: number, b: number) => grid[4 * ((y + b) * cells + x + a) + k]!
      return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy
    })
    // The middle keeps most of its own light, which gives the face its depth. The edge takes the colour of the body.
    const out = 1 - smooth(30, 120, edge[i]!)
    const rgb = [0, 1, 2].map((c) => {
      const near = around[3]! > 1e-3 ? Math.max(0.02, around[c]! / around[3]!) : tone[c]!
      return light(from[4 * i + c]!) * Math.min(4, Math.max(0.3, tone[c]! / near)) ** (0.5 + 0.5 * out)
    }) as [number, number, number]
    // Hair at the temples goes, as the head has its own. A beard stays.
    const hair = (1 - smooth(0.3, 0.75, bright(...rgb) / usual)) * (1 - smooth(lips - 60, lips - 20, Math.floor(i / SIDE)))
    for (let c = 0; c < 3; c++) pixels[4 * i + c] = dark(rgb[c]!)
    pixels[4 * i + 3] = from[4 * i + 3]! * smooth(6, 84, edge[i]!) * (1 - hair * out)
  }
  return { pixels, tone }
}

/** Light from one side leaves half of the face dark. Both halves are brought together, as the app has a light of its own. */
function even(rgb: Float32Array, inside: Uint8Array) {
  const cells = 20
  const size = SIDE / cells
  let grid = new Float32Array(cells * cells)
  const count = new Float32Array(cells * cells)
  for (let i = 0; i < inside.length; i += 3) {
    if (!inside[i]) continue
    const c = Math.floor(Math.floor(i / SIDE) / size) * cells + Math.floor((i % SIDE) / size)
    grid[c]! += Math.log(8 + 0.3 * rgb[3 * i]! + 0.59 * rgb[3 * i + 1]! + 0.11 * rgb[3 * i + 2]!)
    count[c]!++
  }
  for (let c = 0; c < grid.length; c++) grid[c]! /= count[c]! || 1
  for (let round = 0; round < 3; round++) {
    const next = new Float32Array(grid.length)
    for (let y = 0; y < cells; y++)
      for (let x = 0; x < cells; x++) {
        let [sum, w] = [0, 0]
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const [a, b] = [x + dx, y + dy]
            if (a < 0 || b < 0 || a >= cells || b >= cells || !count[b * cells + a]) continue
            sum += grid[b * cells + a]!
            w++
          }
        next[y * cells + x] = w ? sum / w : 0
      }
    grid = next
  }
  const known = grid.filter((_, c) => count[c])
  const usual = known.reduce((s, v) => s + v, 0) / known.length
  const off = (x: number, y: number) => {
    const [a, b] = [grid[y * cells + x]!, grid[y * cells + cells - 1 - x]!]
    return a && b ? (b - a) / 2 + 0.45 * (usual - (a + b) / 2) : 0
  }
  for (let i = 0; i < inside.length; i++) {
    if (!inside[i]) continue
    const gx = Math.min(cells - 1.001, Math.max(0, ((i % SIDE) + 0.5) / size - 0.5))
    const gy = Math.min(cells - 1.001, Math.max(0, (Math.floor(i / SIDE) + 0.5) / size - 0.5))
    const [x, y] = [Math.floor(gx), Math.floor(gy)]
    const [fx, fy] = [gx - x, gy - y]
    const gain = Math.exp((off(x, y) * (1 - fx) + off(x + 1, y) * fx) * (1 - fy) + (off(x, y + 1) * (1 - fx) + off(x + 1, y + 1) * fx) * fy)
    for (let c = 0; c < 3; c++) rgb[3 * i + c]! *= gain
  }
}
/** Distance to the edge in pixels. */
function depthInside(inside: Uint8Array) {
  const d = new Float32Array(inside.length)
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= SIDE || y >= SIDE ? 0 : d[y * SIDE + x]!)
  for (let i = 0; i < d.length; i++) {
    const [x, y] = [i % SIDE, Math.floor(i / SIDE)]
    d[i] = inside[i] ? Math.min(at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.414, at(x + 1, y - 1) + 1.414) : 0
  }
  for (let i = d.length - 1; i >= 0; i--) {
    const [x, y] = [i % SIDE, Math.floor(i / SIDE)]
    d[i] = Math.min(d[i]!, at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.414, at(x - 1, y + 1) + 1.414)
  }
  return d
}

/** The first picture is taken from the front. More from the sides make the nose and the cheeks better. */
export function makeFace(who: Who, head: Head, photos: Photo[]): Face {
  const { points, sides } = measureFace(head, photos)
  const moves = new Int16Array(3 * MARKS)
  points.forEach((p, i) =>
    p.forEach((v, k) => (moves[3 * i + k] = Math.round(Math.max(-0.03, Math.min(0.03, v - head.points[3 * i + k]!)) * 1e4))),
  )
  return { who, moves, ...paintFace(head, photos, sides) }
}

/** Moves points of the head along with the face. It fades towards the back of the head and the neck. */
export function mould(head: Head, moves: Int16Array, name: string, home: Float32Array, points: Float32Array) {
  const from = head.points
  const loose = new Set(head.loose)
  if (name === 'eyes') {
    for (const side of [0, 1]) {
      const d = [0, 0, 0]
      for (const m of LIDS[side]!) for (let k = 0; k < 3; k++) d[k]! += moves[3 * m + k]! / 1e4 / LIDS[side]!.length
      for (let i = 0; i < home.length; i += 3) if (home[i]! < 0 === (side === 0)) for (let k = 0; k < 3; k++) points[i + k]! += d[k]!
    }
    return
  }
  const reach = 2 * 0.006 ** 2
  for (let i = 0; i < home.length; i += 3) {
    const far = new Float32Array(MARKS)
    let near = Infinity
    for (let m = 0; m < MARKS; m++) {
      if (loose.has(m)) {
        far[m] = 1
        continue
      }
      far[m] = (from[3 * m]! - home[i]!) ** 2 + (from[3 * m + 1]! - home[i + 1]!) ** 2 + (from[3 * m + 2]! - home[i + 2]!) ** 2
      near = Math.min(near, far[m]!)
    }
    const fade = 1 - smooth(0.01, 0.1, Math.sqrt(near))
    if (fade <= 0) continue
    // Farther away more points count, so that the edge of the face does not show as a step.
    const wide = reach + near
    let sum = 0
    const d = [0, 0, 0]
    for (let m = 0; m < MARKS; m++) {
      const w = Math.exp(-(far[m]! - near) / wide)
      if (w < 1e-4) continue
      sum += w
      for (let k = 0; k < 3; k++) d[k]! += w * moves[3 * m + k]!
    }
    for (let k = 0; k < 3; k++) points[i + k]! += (fade * d[k]!) / sum / 1e4
  }
}
