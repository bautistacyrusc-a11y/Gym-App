/**
 * The body shapes for "my 3D body": how every point and joint of the finished person moves between thin and heavy and
 * between little and much muscle, with what each shape weighs and measures. The shapes are those of MakeHuman (CC0).
 */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import * as THREE from 'three'
import { FAT, MUSCLE } from '../../src/coach/shape.ts'
import { root } from '../seed/tsv.ts'
import { PEOPLE } from './people.ts'
import { fit, settle, shape } from './source.ts'

const assets = process.argv[process.argv.indexOf('--assets') + 1]!
const STEP = 0.00005
// The shapes for average muscle hardly change with the weight, so the ones between are mixed from these two.
const MUSCLES = ['minmuscle', 'maxmuscle']
const WEIGHTS = ['minweight', 'averageweight', 'maxweight']
type Who = keyof typeof PEOPLE
const index = JSON.parse(readFileSync(join(root, 'src/coach/person.json'), 'utf8')) as Record<Who, Record<string, string | number>>

/** The recipe of a person with another amount of muscle and weight. Trained lines fade with the muscle and under fat. */
function recipeFor(who: Who, m: number, w: number) {
  const out: Record<string, number> = {}
  const athletic = [0, 1][m]! * [1, 1, 0.25][w]!
  for (const [name, v] of Object.entries(PEOPLE[who].recipe)) {
    if (name.includes('universal-')) continue
    const sculpted = /muscle-incr|tone-incr|vshape|dorsi|pectoral/.test(name)
    out[name] = sculpted ? v * athletic : v
  }
  // A heavy body carries a round belly, more so with little muscle.
  out['stomach/stomach-pregnant-incr'] = [
    [0, 0.08, 0.42],
    [0, 0, 0.3],
  ][m]![w]!
  out[`macrodetails/universal-${who === 'man' ? 'male' : 'female'}-young-${MUSCLES[m]}-${WEIGHTS[w]}`] = 1
  return out
}
function bodyOf(recipe: Record<string, number>) {
  const { base, pos } = shape(assets, recipe)
  settle(base, pos)
  return { base, pos }
}
const hull = (pts: [number, number][]) => {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: [number, number][]) => {
    const h: [number, number][] = []
    for (const p of list) {
      while (h.length > 1) {
        const [a, b] = [h.at(-2)!, h.at(-1)!]
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break
        h.pop()
      }
      h.push(p)
    }
    return h.slice(0, -1)
  }
  const all = [...half(pts), ...half([...pts].reverse())]
  return all.reduce((s, p, i) => s + Math.hypot(p[0] - all[(i + 1) % all.length]![0], p[1] - all[(i + 1) % all.length]![1]), 0)
}
/** Volume and girths for a height of one metre, the way a tape measures them. */
function measure(pos: Float32Array, base: ReturnType<typeof shape>['base']) {
  const f = base.a.faceVerts!
  let [volume, low, high] = [0, Infinity, -Infinity]
  const used = new Set<number>(f)
  for (const v of used) [low, high] = [Math.min(low, pos[3 * v + 1]!), Math.max(high, pos[3 * v + 1]!)]
  const at = (v: number) => [pos[3 * v]!, pos[3 * v + 1]!, pos[3 * v + 2]!] as const
  for (let i = 0; i < f.length; i += 4)
    for (const [a, b, c] of [
      [at(f[i]!), at(f[i + 1]!), at(f[i + 2]!)],
      [at(f[i]!), at(f[i + 2]!), at(f[i + 3]!)],
    ] as const)
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
  const tall = high - low
  const joint = (n: string, k: number) => {
    const v = base.meta.joints[n] as number[]
    return v.reduce((s, i) => s + pos[3 * i + k]!, 0) / v.length
  }
  const girth = (y: number, wide: number) => {
    const pts: [number, number][] = []
    for (let i = 0; i < f.length; i += 4)
      for (let k = 0; k < 4; k++) {
        const [a, b] = [at(f[i + k]!), at(f[i + ((k + 1) % 4)]!)]
        if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue
        const t = (y - a[1]) / (b[1] - a[1])
        const x = a[0] + (b[0] - a[0]) * t
        if (Math.abs(x) < wide) pts.push([x, a[2] + (b[2] - a[2]) * t])
      }
    return hull(pts) / tall
  }
  const [hip, chest] = [joint('upperleg02.L____head', 1), joint('spine01____head', 1)]
  const arm = joint('upperarm01.L____head', 0) * 1.25
  const between = (a: number, b: number) => Array.from({ length: 9 }, (_, i) => a + ((b - a) * i) / 8)
  const navel = hip + (chest - hip) * 0.33
  return {
    volume: Math.abs(volume) / tall ** 3,
    // Men measure at the navel, women at the narrowest place.
    waist: [girth(navel, arm), Math.min(...between(navel, hip + (chest - hip) * 0.75).map((y) => girth(y, arm)))],
    hips: Math.max(...between(hip - 0.9, hip + 0.5).map((y) => girth(y, arm * 1.3))),
  }
}

for (const who of ['man', 'woman'] as const) {
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, EXTTextureWebP])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
  await MeshoptDecoder.ready
  const doc = await io.read(join(root, 'public', String(index[who].file)))
  const standard = bodyOf(PEOPLE[who].recipe)
  const worn = {
    shoes: 'shoes_shoes05',
    eyes: 'eyes_high-poly',
    brows: `eyebrows_${PEOPLE[who].brows}`,
    lashes: `eyelashes_${PEOPLE[who].lashes}`,
    hair: PEOPLE[who].hair,
  }
  const dress = (pos: Float32Array) =>
    Object.fromEntries(Object.entries(worn).map(([n, f]) => [n, fit(join(assets, `proxies/${f}.pack`), pos).pos]))
  const groundOf = (p: Float32Array) => {
    let y = Infinity
    for (let i = 1; i < p.length; i += 3) y = Math.min(y, p[i]!)
    return y
  }
  const clothes = dress(standard.pos)
  const ground = groundOf(clothes.shoes!)
  const grid = MUSCLES.flatMap((_, m) => WEIGHTS.map((_, w) => ({ m, w })))
  const bodies = grid.map(({ m, w }) => {
    const b = bodyOf(recipeFor(who, m, w)).pos
    const d = dress(b)
    return { body: b, worn: d, ground: groundOf(d.shoes!) }
  })
  const move = (n: string | null, v: number, g: number) => {
    const from = n ? clothes[n]! : standard.pos
    const to = n ? bodies[g]!.worn[n]! : bodies[g]!.body
    return [0, 1, 2].map((k) => (to[3 * v + k]! - from[3 * v + k]! - (k === 1 ? bodies[g]!.ground - ground : 0)) / 10)
  }

  const joints = doc.getRoot().listSkins()[0]!.listJoints()
  const numbers: number[] = []
  const counts: Record<string, number> = {}
  // Places of the body, in cells, to find the nearest one.
  const cells = new Map<string, number[]>()
  const cell = (p: readonly number[]) => p.map((x) => Math.floor(x / 0.02))
  const used = new Set<number>(standard.base.a.faceVerts!)
  const place = (a: Float32Array, v: number) => [a[3 * v]! / 10, (a[3 * v + 1]! - ground) / 10, a[3 * v + 2]! / 10] as const
  for (const v of used) {
    const key = cell(place(standard.pos, v)).join()
    cells.set(key, [...(cells.get(key) ?? []), v])
  }
  let worst = 0
  for (const name of ['skin', 'shorts', 'shoes', 'eyes', 'brows', 'lashes', 'hair']) {
    const node = doc
      .getRoot()
      .listNodes()
      .find((n) => n.getMesh()?.getName() === name)!
    const mesh = node.getMesh()!
    const own = node.getSkin()!
    // Each part is packed to a scale of its own, which its skin undoes.
    const rest = new THREE.Matrix4()
      .fromArray(own.listJoints()[0]!.getWorldMatrix())
      .multiply(new THREE.Matrix4().fromArray(own.getInverseBindMatrices()!.getElement(0, [])))
    const at = mesh.listPrimitives()[0]!.getAttribute('POSITION')!
    counts[name] = at.getCount()
    const bodyPart = name === 'skin' || name === 'shorts'
    const moves: number[][] = []
    for (let i = 0; i < at.getCount(); i++) {
      const p = new THREE.Vector3().fromArray(at.getElement(i, [0, 0, 0])).applyMatrix4(rest)
      let refs: [number, number][]
      if (bodyPart) {
        const c = cell(p.toArray())
        const near: [number, number][] = []
        for (let x = -2; x <= 2; x++)
          for (let y = -2; y <= 2; y++)
            for (let z = -2; z <= 2; z++)
              for (const v of cells.get([c[0]! + x, c[1]! + y, c[2]! + z].join()) ?? [])
                near.push([v, Math.hypot(...place(standard.pos, v).map((q, k) => q - p.getComponent(k)))])
        near.sort((a, b) => a[1] - b[1])
        // The chest of the woman was smoothed under her top, so a skin point may have moved a little.
        refs = name === 'skin' && near[0]![1] < 0.001 ? [near[0]!] : near.slice(0, 4)
      } else {
        const a = clothes[name]!
        let best = [0, Infinity] as [number, number]
        for (let v = 0; v < a.length / 3; v++) {
          const q = place(a, v)
          const d = Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z)
          if (d < best[1]) best = [v, d]
        }
        worst = Math.max(worst, best[1])
        refs = [best]
      }
      const share = refs.map(([v, d]) => [v, 1 / (d + 0.002)] as const)
      const total = share.reduce((s, x) => s + x[1], 0)
      moves.push(
        grid.flatMap((_, g) => {
          const d = [0, 0, 0]
          for (const [v, s] of share) move(bodyPart ? null : name, v, g).forEach((x, k) => (d[k]! += (x * s) / total))
          return d
        }),
      )
    }
    for (let g = 0; g < grid.length; g++) for (let k = 0; k < 3; k++) for (const m of moves) numbers.push(Math.round(m[3 * g + k]! / STEP))
  }
  // Joints move with the body, so that the limbs still bend where they should.
  const bones = joints.map((j) => j.getName())
  const headOf = new Map((standard.base.meta.bones as { name: string; head: string }[]).map((b) => [b.name, b.head]))
  const shift = bones.map((b) => {
    const list = standard.base.meta.joints[headOf.get(b)!] as number[]
    return grid.map((_, g) => {
      const d = [0, 0, 0]
      for (const v of list) move(null, v, g).forEach((x, k) => (d[k]! += x / list.length))
      return d.map((x) => Number(x.toFixed(5)))
    })
  })
  /* What a mix of the shapes weighs and measures. The mix is made the same way in src/coach/shape.ts. */
  const table = MUSCLE.map((m) =>
    FAT.map((w) => {
      const pos = new Float32Array(standard.pos.length)
      const [wi, wt] = [Math.min(1, Math.floor(w * 2)), w * 2 - Math.min(1, Math.floor(w * 2))]
      for (const [a, x] of [
        [0, 1 - m],
        [1, m],
      ] as const)
        for (const [b, y] of [
          [wi, 1 - wt],
          [wi + 1, wt],
        ] as const)
          if (x * y) for (let i = 0; i < pos.length; i++) pos[i]! += x * y * bodies[3 * a + b]!.body[i]!
      const g = measure(pos, standard.base)
      return [g.volume, g.waist[who === 'man' ? 0 : 1]!, g.hips].map((x) => Number(x.toFixed(6)))
    }),
  )
  const data = new Int16Array(numbers)
  if (numbers.some((n) => Math.abs(n) > 32767)) throw new Error('A shape moves too far for its number format.')
  const bytes = Buffer.from(data.buffer)
  const dir = join(root, 'public/coach')
  const old = new RegExp(`^shapes-${who}\\.`)
  for (const f of readdirSync(dir)) if (old.test(f)) rmSync(join(dir, f))
  const file = `shapes-${who}.${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}.bin`
  writeFileSync(join(dir, file), bytes)
  writeFileSync(
    join(root, `src/coach/shapes-${who}.json`),
    `${JSON.stringify({ file: `/coach/${file}`, step: STEP, counts, bones: Object.fromEntries(bones.map((b, i) => [b.replace('.', ''), shift[i]])), table })}\n`,
  )
  console.log(who, (bytes.length / 1e6).toFixed(2), 'MB, worst match', worst.toFixed(4), 'm')
  for (const [i, m] of MUSCLE.entries())
    console.log(
      m,
      table[i]!.map(
        ([v, w, h]) =>
          `${(v! * (who === 'man' ? 1.78 : 1.65) ** 3 * 1010).toFixed(0)}kg/${(w! * (who === 'man' ? 178 : 165)).toFixed(0)}/${(h! * (who === 'man' ? 178 : 165)).toFixed(0)}`,
      ).join('  '),
    )
}
