import * as THREE from 'three'

/** Points of a mesh that are stored several times along a seam, taken as one, with their neighbours. */
export function weld(g: THREE.BufferGeometry) {
  const at = g.getAttribute('position')
  const seen = new Map<string, number>()
  const spot = new Int32Array(at.count)
  for (let i = 0; i < at.count; i++) {
    const key = [at.getX(i), at.getY(i), at.getZ(i)].map((v) => v.toFixed(3)).join()
    if (!seen.has(key)) seen.set(key, seen.size)
    spot[i] = seen.get(key)!
  }
  const sets = Array.from({ length: seen.size }, () => new Set<number>())
  const index = g.index!
  for (let i = 0; i < index.count; i += 3) {
    const t = [0, 1, 2].map((k) => spot[index.getX(i + k)]!)
    for (const x of t) for (const y of t) if (x !== y) sets[x]!.add(y)
  }
  return { spot, edges: sets.map((s) => [...s]) }
}

/** A joint that folds deeply: the bones on both sides with their share of the turn, and the side that stays full. */
interface Fold {
  joint: string
  bones: Record<string, number>
  /** The side of the joint that faces outward when it folds: 1 is the front, -1 the back. */
  out: 1 | -1
}
const FOLDS: Fold[] = (['L', 'R'] as const).flatMap((s) => [
  { joint: `upperleg02${s}`, bones: { root: 0, [`upperleg01${s}`]: 0.35, [`upperleg02${s}`]: 1 }, out: -1 },
  { joint: `lowerleg01${s}`, bones: { [`upperleg02${s}`]: 0, [`lowerleg01${s}`]: 1 }, out: 1 },
])
/** How one point takes part in a fold: how far it turns, how much of it belongs to the fold, and how full it stays. */
interface Part {
  fold: number
  turn: number
  share: number
  full: number
}
const step = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b)

/**
 * Where the points of a mesh stand with the bones as they are now. A point between two bones normally gets the average of
 * both places, which flattens the buttocks and the knee in a squat. `round` turns it around the joint instead, so it keeps
 * its distance from it.
 */
class Skinned {
  private mesh: THREE.SkinnedMesh
  private bones: THREE.Matrix4[] = []
  /** From the numbers in the file to metres at rest. */
  private unpack: THREE.Matrix4
  private folds: { at: THREE.Vector3; from: number; to: number; names: Map<number, number>; out: number }[] = []
  private now: { a: THREE.Quaternion; b: THREE.Quaternion; at: THREE.Vector3 }[] = []
  readonly parts: (Part | null)[] = []
  /** The bones must stand at rest. */
  constructor(mesh: THREE.SkinnedMesh) {
    this.mesh = mesh
    this.update()
    this.unpack = this.bones[0]!.clone()
    const all = mesh.skeleton.bones
    const find = (name: string) => all.findIndex((b) => b.name === name)
    for (const f of FOLDS) {
      const names = Object.entries(f.bones).map(([n, v]) => [find(n), v] as const)
      if (names.some(([i]) => i < 0)) continue
      this.folds.push({
        at: all[find(f.joint)]!.getWorldPosition(new THREE.Vector3()),
        from: names.find(([, v]) => v === 0)![0],
        to: names.find(([, v]) => v === 1)![0],
        names: new Map(names),
        out: f.out,
      })
    }
    const g = mesh.geometry
    const [at, joint, weight] = [g.getAttribute('position'), g.getAttribute('skinIndex'), g.getAttribute('skinWeight')]
    const v = new THREE.Vector3()
    for (let i = 0; i < at.count; i++) {
      let best: Part | null = null
      v.fromBufferAttribute(at, i).applyMatrix4(this.unpack)
      for (const [fold, f] of this.folds.entries()) {
        let [share, turn] = [0, 0]
        for (let k = 0; k < 4; k++) {
          const [w, x] = [weight.getComponent(i, k), f.names.get(joint.getComponent(i, k))]
          if (!w || x === undefined) continue
          share += w
          turn += w * x
        }
        if (!share) continue
        turn /= share
        const full = step(-0.03, 0.03, (v.z - f.at.z) * f.out)
        if (turn < 0.005 || turn > 0.995 || !full) continue
        if (!best || share * Math.min(turn, 1 - turn) > best.share * Math.min(best.turn, 1 - best.turn)) best = { fold, turn, share, full }
      }
      this.parts.push(best)
    }
    this.update()
  }
  update() {
    const { skeleton, bindMatrix } = this.mesh
    this.bones = skeleton.bones.map((b, i) =>
      new THREE.Matrix4().multiplyMatrices(b.matrixWorld, skeleton.boneInverses[i]!).multiply(bindMatrix),
    )
    if (!this.folds?.length) return
    const back = this.unpack.clone().invert()
    const [m, p, s] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3()]
    const turn = (i: number) => {
      const q = new THREE.Quaternion()
      m.multiplyMatrices(this.bones[i]!, back).decompose(p, q, s)
      return q
    }
    this.now = this.folds.map((f) => {
      const a = turn(f.from)
      const b = turn(f.to)
      return { a, b, at: f.at.clone().applyMatrix4(m) }
    })
  }
  private sum = new THREE.Matrix4()
  private ball = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private v = new THREE.Vector3()
  /** Like matrix, but full where a joint folds. */
  round(i: number, to: THREE.Matrix4) {
    this.matrix(i, to)
    const part = this.parts[i]
    if (!part) return to
    const f = this.folds[part.fold]!
    const { a, b, at } = this.now[part.fold]!
    const [joint, weight] = [this.mesh.geometry.getAttribute('skinIndex'), this.mesh.geometry.getAttribute('skinWeight')]
    const e = this.sum.elements.fill(0)
    for (let k = 0; k < 4; k++) {
      const [j, w] = [joint.getComponent(i, k), weight.getComponent(i, k)]
      if (!w || !f.names.has(j)) continue
      const bone = this.bones[j]!.elements
      for (let n = 0; n < 16; n++) e[n]! += w * bone[n]!
    }
    this.q.copy(a).slerp(b, part.turn)
    this.v.copy(f.at).negate().applyQuaternion(this.q).add(at)
    const ball = this.ball.makeRotationFromQuaternion(this.q).setPosition(this.v).multiply(this.unpack).elements
    for (let n = 0; n < 16; n++) to.elements[n]! += part.full * (part.share * ball[n]! - e[n]!)
    return to
  }
  /** The matrix that takes one point from the file to its place. */
  matrix(i: number, to: THREE.Matrix4) {
    const [joint, weight] = [this.mesh.geometry.getAttribute('skinIndex'), this.mesh.geometry.getAttribute('skinWeight')]
    const e = to.elements.fill(0)
    for (let k = 0; k < 4; k++) {
      const w = weight.getComponent(i, k)
      if (!w) continue
      const b = this.bones[joint.getComponent(i, k)]!.elements
      for (let j = 0; j < 16; j++) e[j]! += w * b[j]!
    }
    return to
  }
}

/** Cloth this close to the skin at rest is an edge that lies on it. Further in there is no skin under the cloth. */
const TOUCH = 0.016
/** The outermost points always lie on it, also over the hollow of the lower back. */
const EDGE = { deep: 0.03, touch: 0.06, lift: 0.009 }
const LIFT = 0.006
const ROUNDS = 14

/** A cloth point that rides on a triangle of the skin. */
interface Pin {
  point: number
  corners: [number, number, number]
  share: THREE.Vector3
  lift: number
}

/**
 * Cloth that only follows the bones folds into ridges at the hip, and its edges sink into the skin. So after each pose the
 * waistband and the leg openings are laid on the skin, and the cloth between them is smoothed over its own surface and gets
 * its shape at rest back on top. It stays the same while standing and stays round in a deep squat.
 */
export class Cloth {
  private mesh: THREE.SkinnedMesh
  private body: THREE.SkinnedMesh
  /** Skin points near the knees, with their place in the file. */
  private full: { points: number[]; home: THREE.BufferAttribute; to: THREE.BufferAttribute }
  private skinned: Skinned
  private bodySkinned: Skinned
  private spot: Int32Array
  private start: Int32Array
  private next: Int32Array
  private first: Int32Array
  private rest: Float32Array
  private detail: Float32Array
  private now: Float32Array
  private then: Float32Array
  private normal: Float32Array
  private turns: Float32Array
  private pins: Pin[] = []
  private held: Uint8Array
  private position: THREE.BufferAttribute
  private normals: THREE.BufferAttribute

  /** The bones must stand at rest. */
  constructor(mesh: THREE.SkinnedMesh, body: THREE.SkinnedMesh) {
    this.mesh = mesh
    this.body = body
    this.skinned = new Skinned(mesh)
    this.bodySkinned = new Skinned(body)
    const home = body.geometry.getAttribute('position') as THREE.BufferAttribute
    const to = new THREE.BufferAttribute(new Float32Array(home.count * 3), 3)
    for (let i = 0; i < home.count; i++) to.setXYZ(i, home.getX(i), home.getY(i), home.getZ(i))
    body.geometry.setAttribute('position', to)
    this.full = { points: this.bodySkinned.parts.flatMap((p, i) => (p ? [i] : [])), home, to }
    const g = mesh.geometry
    const { spot, edges } = weld(g)
    const n = edges.length
    this.spot = spot
    this.start = new Int32Array(n + 1)
    edges.forEach((e, i) => (this.start[i + 1] = this.start[i]! + e.length))
    this.next = Int32Array.from(edges.flat())
    this.first = new Int32Array(n)
    for (let i = spot.length - 1; i >= 0; i--) this.first[spot[i]!] = i
    // The file stores positions as small whole numbers. These need room to move.
    const own = (name: string) => {
      const from = g.getAttribute(name)
      const to = new THREE.BufferAttribute(new Float32Array(from.count * 3), 3)
      for (let i = 0; i < from.count; i++) to.setXYZ(i, from.getX(i), from.getY(i), from.getZ(i))
      g.setAttribute(name, to)
      return to
    }
    this.position = own('position')
    this.normals = own('normal')
    this.rest = new Float32Array(3 * n)
    for (let p = 0; p < n; p++) for (let k = 0; k < 3; k++) this.rest[3 * p + k] = this.position.array[3 * this.first[p]! + k]!
    this.now = new Float32Array(3 * n)
    this.then = new Float32Array(3 * n)
    this.normal = new Float32Array(3 * n)
    this.turns = new Float32Array(16 * n)
    this.held = new Uint8Array(n)
    this.follow()
    this.pin()
    this.lay()
    const before = Float32Array.from(this.now)
    this.smooth()
    // The shape that smoothing takes away, seen from the bones.
    this.detail = new Float32Array(3 * n)
    const [m, a, b] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3()]
    for (let p = 0; p < n; p++) {
      m.fromArray(this.turns, 16 * p).invert()
      a.fromArray(before, 3 * p).applyMatrix4(m)
      b.fromArray(this.now, 3 * p).applyMatrix4(m)
      a.sub(b).toArray(this.detail, 3 * p)
    }
  }

  /** Moves every point with its bones. */
  private follow() {
    const [m, v] = [new THREE.Matrix4(), new THREE.Vector3()]
    this.skinned.update()
    for (let p = 0; p < this.first.length; p++) {
      this.skinned.round(this.first[p]!, m).toArray(this.turns, 16 * p)
      v.fromArray(this.rest, 3 * p)
        .applyMatrix4(m)
        .toArray(this.now, 3 * p)
    }
  }

  /** Finds the skin under each edge point. */
  private pin() {
    const g = this.body.geometry
    const at = g.getAttribute('position')
    const m = new THREE.Matrix4()
    const box = new THREE.Box3().setFromArray(this.now).expandByScalar(0.05)
    const places = Array.from({ length: at.count }, (_, i) =>
      new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(this.bodySkinned.matrix(i, m)),
    )
    const faces: [number, number, number][] = []
    const index = g.index!
    for (let i = 0; i < index.count; i += 3) {
      const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as [number, number, number]
      if (t.every((x) => box.containsPoint(places[x]!))) faces.push(t)
    }
    const [tri, v, near, out] = [new THREE.Triangle(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    let [low, high] = [Infinity, -Infinity]
    for (let i = 1; i < this.now.length; i += 3) [low, high] = [Math.min(low, this.now[i]!), Math.max(high, this.now[i]!)]
    for (let p = 0; p < this.first.length; p++) {
      v.fromArray(this.now, 3 * p)
      const edge = Math.min(v.y - low, high - v.y) < EDGE.deep
      let best = edge ? EDGE.touch : TOUCH
      let pin: Pin | null = null
      for (const t of faces) {
        if (Math.abs(places[t[0]]!.y - v.y) > 0.05) continue
        tri.set(places[t[0]]!, places[t[1]]!, places[t[2]]!)
        tri.closestPointToPoint(v, near)
        const far = near.distanceTo(v)
        if (far >= best) continue
        best = far
        const lift = Math.min(edge ? EDGE.lift : TOUCH, Math.max(LIFT, v.clone().sub(near).dot(tri.getNormal(out))))
        pin = { point: p, corners: t, share: tri.getBarycoord(near, new THREE.Vector3())!, lift }
      }
      if (!pin) continue
      this.pins.push(pin)
      this.held[p] = 1
    }
  }

  /** Lays the edges on the skin. */
  private lay() {
    const at = this.body.geometry.getAttribute('position')
    const m = new THREE.Matrix4()
    const places = new Map<number, THREE.Vector3>()
    const place = (i: number) => {
      let v = places.get(i)
      if (!v) {
        v = new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(this.bodySkinned.matrix(i, m))
        places.set(i, v)
      }
      return v
    }
    const [tri, out, v] = [new THREE.Triangle(), new THREE.Vector3(), new THREE.Vector3()]
    for (const { point, corners, share, lift } of this.pins) {
      tri.set(place(corners[0]), place(corners[1]), place(corners[2]))
      v.set(0, 0, 0).addScaledVector(tri.a, share.x).addScaledVector(tri.b, share.y).addScaledVector(tri.c, share.z)
      v.addScaledVector(tri.getNormal(out), lift).toArray(this.now, 3 * point)
    }
  }

  private smooth() {
    const { start, next, held } = this
    for (let round = 0; round < ROUNDS; round++) {
      const { now, then } = this
      for (let p = 0; p < start.length - 1; p++) {
        const [a, b] = [start[p]!, start[p + 1]!]
        for (let k = 0; k < 3; k++) {
          let sum = 0
          for (let e = a; e < b; e++) sum += now[3 * next[e]! + k]!
          then[3 * p + k] = b > a && !held[p] ? 0.4 * now[3 * p + k]! + (0.6 * sum) / (b - a) : now[3 * p + k]!
        }
      }
      this.now = then
      this.then = now
    }
  }

  /** Keeps the knees full. The picture is drawn with the average of the bones, so the points are moved to make up for it. */
  private fill() {
    const { points, home, to } = this.full
    const [m, back, v] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Vector3()]
    this.bodySkinned.update()
    for (const i of points) {
      this.bodySkinned.round(i, m)
      v.fromBufferAttribute(home, i).applyMatrix4(m).applyMatrix4(this.bodySkinned.matrix(i, back).invert())
      to.setXYZ(i, v.x, v.y, v.z)
    }
    to.needsUpdate = true
  }

  /** Call when the bones stand in their new place. */
  settle() {
    const { mesh, spot, first, detail, turns, normal } = this
    const n = first.length
    const m = new THREE.Matrix4()
    const v = new THREE.Vector3()
    this.fill()
    this.follow()
    this.lay()
    this.smooth()
    // Back into the space of the bones, because the picture is still drawn as a mesh with bones.
    const back = this.then
    for (let p = 0; p < n; p++) {
      v.fromArray(this.now, 3 * p).applyMatrix4(m.fromArray(turns, 16 * p).invert())
      for (let k = 0; k < 3; k++) back[3 * p + k] = v.getComponent(k) + detail[3 * p + k]!
      v.fromArray(back, 3 * p)
        .applyMatrix4(m.fromArray(turns, 16 * p))
        .toArray(this.now, 3 * p)
      // The picture is drawn with the average of the bones.
      this.skinned.matrix(first[p]!, m).toArray(turns, 16 * p)
      v.fromArray(this.now, 3 * p)
        .applyMatrix4(m.invert())
        .toArray(back, 3 * p)
    }
    const index = mesh.geometry.index!
    const at = this.now
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    normal.fill(0)
    for (let i = 0; i < index.count; i += 3) {
      const t = [spot[index.getX(i)]!, spot[index.getX(i + 1)]!, spot[index.getX(i + 2)]!]
      a.fromArray(at, 3 * t[0]!)
      b.fromArray(at, 3 * t[1]!).sub(a)
      c.fromArray(at, 3 * t[2]!).sub(a)
      b.cross(c)
      for (const p of t) for (let k = 0; k < 3; k++) normal[3 * p + k]! += b.getComponent(k)
    }
    for (let p = 0; p < n; p++) {
      // Normals are turned by the same matrix as directions when the mesh is drawn.
      v.fromArray(normal, 3 * p)
      a.copy(v)
        .applyMatrix4(
          m
            .fromArray(turns, 16 * p)
            .setPosition(0, 0, 0)
            .invert(),
        )
        .normalize()
        .toArray(normal, 3 * p)
    }
    const [to, face] = [this.position.array as Float32Array, this.normals.array as Float32Array]
    for (let i = 0; i < spot.length; i++)
      for (let k = 0; k < 3; k++) {
        to[3 * i + k] = back[3 * spot[i]! + k]!
        face[3 * i + k] = normal[3 * spot[i]! + k]!
      }
    this.position.needsUpdate = this.normals.needsUpdate = true
  }
}
