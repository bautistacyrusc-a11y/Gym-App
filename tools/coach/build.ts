/**
 * Builds the posable person that demonstrates exercises.
 * The body comes from MakeHuman data under CC0, the muscle relief from Z-Anatomy under CC BY-SA. See the README for how to get the two sources.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Document, NodeIO, type Material, type Node } from '@gltf-transform/core'
import { EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions'
import { meshopt } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import sharp, { type Sharp } from 'sharp'
import { root } from '../seed/tsv.ts'
import { muscles, paint } from './regions.ts'
import { relief } from './relief.ts'
import { fit, shape } from './source.ts'

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  if (i < 0) throw new Error(`missing --${name}`)
  return process.argv[i + 1]!
}
const assets = arg('assets')
const { base, pos } = shape(assets, {
  'macrodetails/caucasian-male-young': 0.6,
  'macrodetails/asian-male-young': 0.4,
  'macrodetails/universal-male-young-maxmuscle-averageweight': 0.72,
  'macrodetails/universal-male-young-maxmuscle-minweight': 0.28,
  'stomach/stomach-tone-incr': 0.9,
  'torso/torso-vshape-incr': 0.45,
  'torso/torso-muscle-dorsi-incr': 0.5,
  'torso/torso-muscle-pectoral-incr': 0.45,
  ...Object.fromEntries(
    ['l', 'r'].flatMap((s) => [
      [`armslegs/${s}-upperarm-muscle-incr`, 0.55],
      [`armslegs/${s}-upperarm-shoulder-muscle-incr`, 0.5],
      [`armslegs/${s}-lowerarm-muscle-incr`, 0.4],
      [`armslegs/${s}-upperleg-muscle-incr`, 0.35],
      [`armslegs/${s}-lowerleg-muscle-incr`, 0.4],
    ]),
  ),
  'macrodetails/height/male-young-averagemuscle-averageweight-maxheight': 0.15,
  'macrodetails/proportions/male-young-maxmuscle-averageweight-idealproportions': 0.6,
})
const shoes = fit(join(assets, 'proxies/shoes_shoes05.pack'), pos)
let ground = Infinity
for (let i = 1; i < shoes.pos.length; i += 3) ground = Math.min(ground, shoes.pos[i]!)
const metres = (p: Float32Array) => p.map((v, i) => (i % 3 === 1 ? v - ground : v) / 10)

/* The 163 bones become the ones that exercises need. Everything else follows its nearest kept parent. */
interface Bone {
  name: string
  parent: string | null
  head: string
}
const bones = base.meta.bones as Bone[]
const byName = new Map(bones.map((b) => [b.name, b]))
const KEEP =
  /^(root|spine0[1-5]|neck0[1-3]|head|(clavicle|shoulder01|upperarm0[12]|lowerarm0[12]|wrist|finger\d-\d|upperleg0[12]|lowerleg01|foot|toe1-1)\.[LR])$/
const keptOf = (name: string): string => {
  const b = byName.get(name)!
  if (/^toe/.test(name)) return `toe1-1.${name.at(-1)}`
  return KEEP.test(name) ? name : keptOf(b.parent!)
}
const kept: Bone[] = []
const add = (b: Bone) => {
  if (kept.includes(b)) return
  const parent = b.parent && keptOf(b.parent)
  if (parent) add(byName.get(parent)!)
  kept.push(b)
}
for (const b of bones) if (KEEP.test(b.name)) add(b)
const slot = new Map(kept.map((b, i) => [b.name, i]))
const at = (joint: string) => {
  const v = base.meta.joints[joint] as number[]
  return [0, 1, 2].map((k) => (v.reduce((s, i) => s + pos[3 * i + k]!, 0) / v.length - (k === 1 ? ground : 0)) / 10) as [
    number,
    number,
    number,
  ]
}

/* Skin weights for any mix of base vertices, reduced to four bones. */
const target = bones.map((b) => slot.get(keptOf(b.name))!)
function weigh(refs: [number, number][]): { j: number[]; w: number[] } {
  const sum = new Map<number, number>()
  for (const [v, share] of refs)
    for (let i = base.a.wOff![v]!; i < base.a.wOff![v + 1]!; i++) {
      const b = target[base.a.wBone![i]!]!
      sum.set(b, (sum.get(b) ?? 0) + base.a.wVal![i]! * share)
    }
  const top = [...sum]
    .filter((x) => x[1] > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
  const total = top.reduce((s, x) => s + x[1], 0) || 1
  while (top.length < 4) top.push([0, 0])
  return { j: top.map((x) => x[0]), w: top.map((x) => x[1] / total) }
}

export interface Part {
  name: string
  pos: number[]
  uv: number[]
  joints: number[]
  weights: number[]
  index: number[]
  /** Base vertex of each vertex, for smooth normals across texture seams. */
  key: number[]
}
const part = (name: string): Part => ({ name, pos: [], uv: [], joints: [], weights: [], index: [], key: [] })
function build(
  name: string,
  p: Float32Array,
  faces: Iterable<{ v: number[]; t: number[] | null }>,
  uvs: ArrayLike<number> | null,
  refs: (v: number) => [number, number][],
) {
  const out = part(name)
  const seen = new Map<string, number>()
  for (const f of faces) {
    const ids = f.v.map((v, i) => {
      const t = f.t?.[i] ?? -1
      const id = `${v}/${t}`
      let n = seen.get(id)
      if (n === undefined) {
        n = out.key.length
        seen.set(id, n)
        out.key.push(v)
        out.pos.push(p[3 * v]!, p[3 * v + 1]!, p[3 * v + 2]!)
        out.uv.push(t >= 0 && uvs ? uvs[2 * t]! : 0, t >= 0 && uvs ? 1 - uvs[2 * t + 1]! : 0)
        const s = weigh(refs(v))
        out.joints.push(...s.j)
        out.weights.push(...s.w)
      }
      return n
    })
    for (let i = 2; i < ids.length; i++) if (ids[0] !== ids[i] && ids[i - 1] !== ids[i]) out.index.push(ids[0]!, ids[i - 1]!, ids[i]!)
  }
  return out
}
function normals(p: Part) {
  const n = new Map<number, [number, number, number]>()
  for (let i = 0; i < p.index.length; i += 3) {
    const [a, b, c] = [p.index[i]!, p.index[i + 1]!, p.index[i + 2]!]
    const e = (x: number, y: number) => [0, 1, 2].map((k) => p.pos[3 * y + k]! - p.pos[3 * x + k]!) as [number, number, number]
    const [u, v] = [e(a, b), e(a, c)]
    const c0 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    for (const x of [a, b, c]) {
      const s = n.get(p.key[x]!) ?? [0, 0, 0]
      for (let k = 0; k < 3; k++) s[k]! += c0[k]!
      n.set(p.key[x]!, s)
    }
  }
  return p.key.flatMap((k) => {
    const s = n.get(k) ?? [0, 1, 0]
    const l = Math.hypot(...s) || 1
    return s.map((x) => x / l)
  })
}
function* quads(v: ArrayLike<number>, t: ArrayLike<number>, sizes?: ArrayLike<number>) {
  for (let i = 0, f = 0; i < v.length; f++) {
    const n = sizes ? sizes[f]! : 4
    yield { v: Array.from({ length: n }, (_, k) => v[i + k]!), t: Array.from({ length: n }, (_, k) => t[i + k]!) }
    i += n
  }
}

const body = metres(pos)
/* Shorts follow the body's own surface, a little outside it, so no pose can push the skin through. */
const hip = at('upperleg01.L____head')
const knee = at('lowerleg01.L____head')
const waist = hip[1] + 0.045
const hem = knee[1] + (hip[1] - knee[1]) * 0.5
const faces = [...quads(base.a.faceVerts!, base.a.faceUVs!)]
const legs = (v: number) => Math.abs(body[3 * v]!) < 0.3 && base.a.regions![v] !== 255
const shell = faces.map((f) => f.v).filter((f) => f.every(legs) && f.some((v) => body[3 * v + 1]! < waist && body[3 * v + 1]! > hem))
const cloth = Float32Array.from(body)
{
  const raw = build(
    'tmp',
    body,
    shell.map((v) => ({ v, t: null })),
    null,
    (v) => [[v, 1]],
  )
  const n = new Map<number, number[]>()
  const flat = normals(raw)
  raw.key.forEach((v, i) => n.set(v, flat.slice(3 * i, 3 * i + 3)))
  const next = new Map<number, Set<number>>()
  for (const f of shell)
    f.forEach((v, i) => {
      if (!next.has(v)) next.set(v, new Set())
      next
        .get(v)!
        .add(f[(i + 1) % f.length]!)
        .add(f[(i + f.length - 1) % f.length]!)
    })
  const loose = (v: number) => 0.006 + 0.014 * Math.min(1, Math.max(0, (hip[1] + 0.02 - body[3 * v + 1]!) / (hip[1] - hem)))
  for (const [v, d] of n) for (let k = 0; k < 3; k++) cloth[3 * v + k] = body[3 * v + k]! + d[k]! * loose(v)
  // Cloth bridges small hollows, but never sinks into the body.
  for (let round = 0; round < 14; round++) {
    const was = Float32Array.from(cloth)
    for (const [v, d] of n) {
      const near = [...next.get(v)!]
      const p = [0, 1, 2].map((k) => 0.4 * was[3 * v + k]! + (0.6 * near.reduce((s, w) => s + was[3 * w + k]!, 0)) / near.length)
      const out = p.reduce((s, x, k) => s + (x - body[3 * v + k]!) * d[k]!, 0)
      const push = Math.max(0, loose(v) - out)
      for (let k = 0; k < 3; k++) cloth[3 * v + k] = p[k]! + d[k]! * push
    }
  }
  for (const v of n.keys()) cloth[3 * v + 1] = Math.min(waist, Math.max(hem, cloth[3 * v + 1]!))
}
const shorts = build(
  'shorts',
  cloth,
  shell.map((v) => ({ v, t: null })),
  null,
  (v) => [[v, 1]],
)

const under = (v: number) => {
  const y = body[3 * v + 1]!
  return y < waist - 0.028 && y > hem + 0.04 && legs(v)
}
const inShoe = new Set(shoes.a.deleteVerts as Uint32Array)
const skin = build(
  'skin',
  body,
  faces.filter((f) => !f.v.every((v) => under(v) || inShoe.has(v))),
  base.a.uvs!,
  (v) => [[v, 1]],
)
const worn = (name: string, file: string) => {
  const g = file === 'shoes_shoes05' ? shoes : fit(join(assets, `proxies/${file}.pack`), pos)
  const p = metres(g.pos)
  return {
    meta: g.meta,
    part: build(name, p, quads(g.a.faceVerts!, g.a.faceUVs!, g.a.faceSizes!), g.a.uvs!, (v) =>
      [0, 1, 2].map((k) => [g.a.refs![3 * v + k]!, Math.max(0, g.a.weights![3 * v + k]!)]),
    ),
  }
}

const doc = new Document()
doc.createExtension(EXTTextureWebP).setRequired(true)
const buffer = doc.createBuffer()
const scene = doc.createScene('person')
const nodes = new Map<string, Node>()
for (const b of kept) {
  const h = at(b.head)
  const parent = b.parent && keptOf(b.parent)
  const o = parent ? at(byName.get(parent)!.head) : [0, 0, 0]
  const node = doc.createNode(b.name).setTranslation([h[0] - o[0]!, h[1] - o[1]!, h[2] - o[2]!])
  nodes.set(b.name, node)
  if (parent) nodes.get(parent)!.addChild(node)
  else scene.addChild(node)
}
const inverse = kept.flatMap((b) => {
  const h = at(b.head)
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -h[0], -h[1], -h[2], 1]
})
const rig = doc
  .createSkin('rig')
  .setSkeleton(nodes.get('root')!)
  .setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(new Float32Array(inverse)).setBuffer(buffer))
for (const b of kept) rig.addJoint(nodes.get(b.name)!)

async function image(file: string, size: number, tone?: (s: Sharp) => Sharp) {
  let s = sharp(join(assets, 'textures', file)).resize(size, size)
  if (tone) s = tone(s)
  return doc
    .createTexture(file.replace(/\..*/, ''))
    .setMimeType('image/webp')
    .setImage(new Uint8Array(await s.webp({ quality: 82, alphaQuality: 85 }).toBuffer()))
}
function put(p: Part, material: Material) {
  const acc = (
    type: 'VEC3' | 'VEC2' | 'VEC4' | 'SCALAR',
    a: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | Uint8Array<ArrayBuffer>,
  ) => doc.createAccessor().setType(type).setArray(a).setBuffer(buffer)
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', acc('VEC3', new Float32Array(p.pos)))
    .setAttribute('NORMAL', acc('VEC3', new Float32Array(normals(p))))
    .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(p.uv)))
    .setAttribute('JOINTS_0', acc('VEC4', new Uint8Array(p.joints)))
    .setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(p.weights)))
    .setIndices(acc('SCALAR', new Uint16Array(p.index)))
    .setMaterial(material)
  scene.addChild(doc.createNode(p.name).setMesh(doc.createMesh(p.name).addPrimitive(prim)).setSkin(rig))
  console.log(p.name, p.key.length, 'vertices', p.index.length / 3, 'triangles')
}
const mat = (name: string, rough: number) => doc.createMaterial(name).setRoughnessFactor(rough).setMetallicFactor(0)

const { list: atlas, bones: skeleton } = await muscles()
const who = { bones: kept.map((b) => b.name), at: (name: string) => at(byName.get(name)!.head), skin }
const looks = await relief(atlas, skeleton, who, {
  bones: who.bones,
  skin: join(assets, 'textures/skin_young_caucasian_male2.jpg'),
  bare: join(assets, 'textures/skin_young_caucasian_male2_bare.jpg'),
  size: 2048,
})
const picture = (name: string, bytes: Buffer) => doc.createTexture(name).setMimeType('image/webp').setImage(new Uint8Array(bytes))
put(
  skin,
  mat('skin', 0.52)
    .setBaseColorTexture(picture('skin', await looks.color.webp({ quality: 80 }).toBuffer()))
    .setNormalTexture(picture('relief', await looks.normal.webp({ quality: 88 }).toBuffer())),
)
put(shorts, mat('shorts', 0.9).setBaseColorFactor([0.022, 0.03, 0.033, 1]).setDoubleSided(true))
put(worn('shoes', 'shoes_shoes05').part, mat('shoes', 0.7).setBaseColorTexture(await image('outfit_shoes05.jpg', 512)))
put(
  worn('eyes', 'eyes_high-poly').part,
  mat('eyes', 0.15)
    .setBaseColorTexture(await image('eyes_brown.png', 256))
    .setAlphaMode('MASK')
    .setAlphaCutoff(0.3),
)
const cut = (name: string, t: Awaited<ReturnType<typeof image>>) =>
  mat(name, 0.75).setBaseColorTexture(t).setAlphaMode('BLEND').setDoubleSided(true)
put(worn('brows', 'eyebrows_eyebrow001').part, cut('brows', await image('eyebrows_eyebrow001.png', 256)))
put(worn('lashes', 'eyelashes_eyelashes01').part, cut('lashes', await image('eyelashes_eyelashes01.png', 256)))
doc.getRoot().getAsset().copyright =
  'Body, eyes and shoes: MakeHuman data, CC0 1.0. Muscle relief on the skin: derived from Z-Anatomy, CC BY-SA 4.0. See /coach/manifest.json.'

await MeshoptEncoder.ready
await MeshoptDecoder.ready
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }))
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, EXTTextureWebP])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const bytes = await io.writeBinary(doc)
/* Which part of the skin and shorts lies over each muscle. Packing reorders the vertices, so they are matched by place. */
const packed = await io.readBinary(bytes)
const places = (name: string) => {
  const node = packed
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === name)!
  const a = node.getMesh()!.listPrimitives()[0]!.getAttribute('POSITION')!
  // Skinned positions are packed into a unit box, so both sides are compared after scaling to their own bounds.
  return Array.from({ length: a.getCount() }, (_, i) => a.getElement(i, [0, 0, 0]) as [number, number, number])
}
const regions = await paint(atlas, {
  ...who,
  parts: [skin, shorts].map((p) => ({ part: p, packed: places(p.name) })),
})
const dir = join(root, 'public/coach')
mkdirSync(dir, { recursive: true })
for (const f of readdirSync(dir)) if (/^person\..*glb$/.test(f)) rmSync(join(dir, f))
const file = `person.${createHash('sha256').update(bytes).digest('hex').slice(0, 10)}.glb`
writeFileSync(join(dir, file), bytes)
const map = JSON.stringify(regions)
const mapFile = `regions.${createHash('sha256').update(map).digest('hex').slice(0, 10)}.json`
for (const f of readdirSync(dir)) if (/^regions\./.test(f)) rmSync(join(dir, f))
writeFileSync(join(dir, mapFile), map)
writeFileSync(
  join(root, 'src/coach/person.json'),
  `${JSON.stringify({ file: `/coach/${file}`, bytes: bytes.byteLength, regions: `/coach/${mapFile}` })}\n`,
)
console.log(file, (bytes.byteLength / 1e6).toFixed(2), 'MB', kept.length, 'bones')
