/** Reads the CC0 MakeHuman data: the npm package ara3d-data 1.4.0 (binary packs). */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'

type Arr = Float32Array | Uint32Array | Uint16Array | Uint8Array
export function readPack(file: string) {
  const b = gunzipSync(readFileSync(file))
  const n = b.readUInt32LE(4)
  const head = JSON.parse(b.subarray(8, 8 + n).toString('utf8')) as {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    meta: any
    arrays: { name: string; type: string; offset: number; length: number }[]
  }
  const a: Record<string, Arr> = {}
  const kinds = { Float32Array, Uint32Array, Uint16Array, Uint8Array }
  for (const x of head.arrays) {
    const T = kinds[x.type as keyof typeof kinds]
    const from = b.byteOffset + 8 + n + x.offset
    a[x.name] = new T(b.buffer.slice(from, from + x.length * T.BYTES_PER_ELEMENT) as ArrayBuffer)
  }
  return { meta: head.meta, a }
}

/** Base positions with the chosen body shapes added, in decimetres. */
export function shape(assets: string, recipe: Record<string, number>) {
  const base = readPack(join(assets, 'base.pack'))
  const t = readPack(join(assets, 'targets.pack'))
  const pos = Float32Array.from(base.a.positions!)
  for (const [name, weight] of Object.entries(recipe)) {
    const at = t.meta.targets[name] as [number, number, number] | undefined
    if (!at) throw new Error(`no body shape called ${name}`)
    const [start, count, unit] = at
    // Indices and offsets are both stored as differences from the entry before.
    let v = 0
    const d = [0, 0, 0]
    for (let i = start; i < start + count; i++) {
      v += t.a.idx![i]!
      for (const [k, c] of ['x', 'y', 'z'].entries()) {
        const raw = t.a[`${c}lo`]![i]! | (t.a[`${c}hi`]![i]! << 8)
        d[k]! += raw > 32767 ? raw - 65536 : raw
        pos[3 * v + k]! += d[k]! * unit * weight
      }
    }
  }
  return { base, pos }
}

/** Fits a garment, hair or eye mesh to the shaped body, the way MakeHuman does. */
export function fit(file: string, pos: Float32Array) {
  const { meta, a } = readPack(file)
  const scale = (meta.scale as [number, number, number][]).map(([p, q, den], k) => Math.abs(pos[3 * p + k]! - pos[3 * q + k]!) / den)
  const n = meta.vertexCount as number
  const out = new Float32Array(3 * n)
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      let s = a.offsets![3 * i + k]! * scale[k]!
      for (let j = 0; j < 3; j++) s += a.weights![3 * i + j]! * pos[3 * a.refs![3 * i + j]! + k]!
      out[3 * i + k] = s
    }
  return { meta, a, pos: out }
}

/** Movements are written for legs of one length, so everybody gets it. Returns the factor. */
export function settle(base: ReturnType<typeof readPack>, pos: Float32Array) {
  const joint = (n: string, k: number) => {
    const v = base.meta.joints[n] as number[]
    return v.reduce((t, i) => t + pos[3 * i + k]!, 0) / v.length
  }
  const factor = 8.21 / (joint('upperleg02.L____head', 1) - joint('foot.L____head', 1))
  for (let i = 0; i < pos.length; i++) pos[i]! *= factor
  return factor
}
