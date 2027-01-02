import * as THREE from 'three'
import { mixOf, type Build, type Shapes } from './shape.ts'

const ORDER = ['skin', 'shorts', 'shoes', 'eyes', 'brows', 'lashes', 'hair']
const BELOW = new Set(['shorts', 'shoes'])

/** Mesh points as plain numbers in metres, in the space of the standing body. */
export function unpack(mesh: THREE.SkinnedMesh) {
  const g = mesh.geometry
  const at = g.getAttribute('position')
  // Packed points are turned into metres by the matrices of the bones. At rest every bone gives the same answer.
  const rest = new THREE.Matrix4().multiplyMatrices(mesh.skeleton.bones[0]!.matrixWorld, mesh.skeleton.boneInverses[0]!)
  const v = new THREE.Vector3()
  const out = new Float32Array(at.count * 3)
  for (let i = 0; i < at.count; i++)
    v.fromBufferAttribute(at, i)
      .applyMatrix4(rest)
      .toArray(out, 3 * i)
  return { points: out, rest }
}
export function smoothNormals(points: Float32Array, index: THREE.BufferAttribute, same: Int32Array) {
  const sum = new Float32Array(points.length)
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i < index.count; i += 3) {
    const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    a.fromArray(points, 3 * t[0]!)
    b.fromArray(points, 3 * t[1]!).sub(a)
    c.fromArray(points, 3 * t[2]!).sub(a)
    b.cross(c)
    for (const p of t) for (let k = 0; k < 3; k++) sum[3 * same[p]! + k]! += b.getComponent(k)
  }
  const out = new Float32Array(points.length)
  for (let i = 0; i < same.length; i++)
    a.fromArray(sum, 3 * same[i]!)
      .normalize()
      .toArray(out, 3 * i)
  return out
}
/** The first of all points that lie in the same place. */
export function sameSpot(points: Float32Array) {
  const seen = new Map<string, number>()
  const out = new Int32Array(points.length / 3)
  for (let i = 0; i < out.length; i++) {
    const key = [0, 1, 2].map((k) => Math.round(points[3 * i + k]! * 1e4)).join()
    if (!seen.has(key)) seen.set(key, i)
    out[i] = seen.get(key)!
  }
  return out
}

/**
 * Gives the standing person another body before it is posed for the first time. The joints move with it. With `keepHead` the
 * head keeps its shape and only moves along with the neck, because a scanned face is laid on it. `size` then makes the
 * whole head larger or smaller around the joint of the neck.
 */
export function reshape(
  scene: THREE.Object3D,
  shapes: Shapes,
  data: Int16Array,
  build: Build,
  keepHead: boolean,
  size: number,
  onPart: (name: string, home: Float32Array, points: Float32Array, mesh: THREE.SkinnedMesh) => void,
) {
  scene.updateMatrixWorld(true)
  const meshes = new Map<string, THREE.SkinnedMesh>()
  const bones = new Map<string, THREE.Bone>()
  scene.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh
    if (mesh.isSkinnedMesh) meshes.set(mesh.name || mesh.parent!.name, mesh)
    else if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone)
  })
  const mix = mixOf(build)
  const moved = new Map<string, THREE.Vector3>()
  for (const name of bones.keys()) {
    const d = new THREE.Vector3()
    for (const [s, v] of shapes.bones[name]!.entries()) d.addScaledVector(new THREE.Vector3(...(v as [number, number, number])), mix[s]!)
    moved.set(name, d)
  }
  const neck = bones.get('head')!.getWorldPosition(new THREE.Vector3()).add(moved.get('head')!)
  let from = 0
  for (const name of ORDER) {
    const mesh = meshes.get(name)!
    const n = shapes.counts[name]!
    const g = mesh.geometry
    if (g.getAttribute('position').count !== n) throw new Error('The body shapes belong to another model.')
    const { points, rest } = unpack(mesh)
    const home = points.slice()
    const same = sameSpot(points)
    const [joint, weight] = [g.getAttribute('skinIndex'), g.getAttribute('skinWeight')]
    const top = mesh.skeleton.bones.findIndex((b) => b.name === 'head')
    const lift = moved.get('head')!
    const onHead = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) if (joint.getComponent(i, k) === top) onHead[i]! += weight.getComponent(i, k)
      const h = keepHead ? onHead[i]! : 0
      for (let k = 0; k < 3; k++) {
        let d = 0
        for (let s = 0; s < 6; s++) if (mix[s]) d += mix[s]! * data[from + n * (3 * s + k) + i]!
        points[3 * i + k]! += d * shapes.step * (1 - h) + lift.getComponent(k) * h
      }
    }
    from += 18 * n
    if (!BELOW.has(name)) onPart(name, home, points, mesh)
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) points[3 * i + k]! += onHead[i]! * (size - 1) * (points[3 * i + k]! - neck.getComponent(k))
    g.setAttribute('normal', new THREE.BufferAttribute(smoothNormals(points, g.index!, same), 3))
    g.setAttribute('position', new THREE.BufferAttribute(points, 3))
    g.boundingBox = g.boundingSphere = null
    // The points are in metres now, so the bones no longer have to unpack them.
    const back = rest.clone().invert()
    for (const m of mesh.skeleton.boneInverses) m.multiply(back)
  }
  for (const [name, bone] of bones) bone.position.add(moved.get(name)!).sub(moved.get(bone.parent?.name ?? '') ?? new THREE.Vector3())
  const done = new Set<THREE.Matrix4>()
  for (const mesh of meshes.values())
    mesh.skeleton.bones.forEach((b, i) => {
      const m = mesh.skeleton.boneInverses[i]!
      if (done.has(m)) return
      done.add(m)
      const d = moved.get(b.name)!
      m.premultiply(new THREE.Matrix4().makeTranslation(-d.x, -d.y, -d.z))
    })
  scene.updateMatrixWorld(true)
}

export interface Hair {
  points: number[]
  uv: number[]
  index: number[]
}
/** Puts another hairstyle on the head. Every strand follows the skin next to it. */
export function restyle(mesh: THREE.SkinnedMesh, hair: Hair, map: THREE.Texture, home: Float32Array, points: Float32Array) {
  const low = hair.points.reduce((m, v, i) => (i % 3 === 1 ? Math.min(m, v) : m), Infinity) / 1e4
  const near: number[] = []
  for (let i = 0; i < home.length; i += 3) if (home[i + 1]! > Math.max(low, 1.45) - 0.05) near.push(i)
  const at = new Float32Array(hair.points.length)
  for (let i = 0; i < at.length; i += 3) {
    const p = [0, 1, 2].map((k) => hair.points[i + k]! / 1e4)
    const far = near.map((v) => (home[v]! - p[0]!) ** 2 + (home[v + 1]! - p[1]!) ** 2 + (home[v + 2]! - p[2]!) ** 2)
    const least = Math.min(...far)
    let sum = 0
    const d = [0, 0, 0]
    far.forEach((f, j) => {
      const w = Math.exp(-(f - least) / 0.0003)
      if (w < 1e-3) return
      sum += w
      for (let k = 0; k < 3; k++) d[k]! += w * (points[near[j]! + k]! - home[near[j]! + k]!)
    })
    for (let k = 0; k < 3; k++) at[i + k] = p[k]! + d[k]! / sum
  }
  const g = new THREE.BufferGeometry()
  const index = new THREE.BufferAttribute(new Uint16Array(hair.index), 1)
  const n = at.length / 3
  const bone = mesh.skeleton.bones.findIndex((b) => b.name === 'head')
  g.setIndex(index)
  g.setAttribute('position', new THREE.BufferAttribute(at, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(smoothNormals(at, index, sameSpot(at)), 3))
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(hair.uv.map((v) => v / 1e4)), 2))
  const joint = new Uint16Array(4 * n)
  const weight = new Float32Array(4 * n)
  for (let i = 0; i < n; i++) [joint[4 * i], weight[4 * i]] = [bone, 1]
  g.setAttribute('skinIndex', new THREE.BufferAttribute(joint, 4))
  g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
  mesh.geometry.dispose()
  mesh.geometry = g
  const mat = mesh.material as THREE.MeshStandardMaterial
  mat.map = map
  mat.normalMap = null
}
