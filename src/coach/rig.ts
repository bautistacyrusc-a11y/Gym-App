import { Soles, surface } from './contact.ts'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { mixHold, type Hold, type Pose, type V3 } from './pose.ts'

const V = (a: V3 | THREE.Vector3) => (a instanceof THREE.Vector3 ? a.clone() : new THREE.Vector3(...a))
const X = new THREE.Vector3(1, 0, 0)
const Y = new THREE.Vector3(0, 1, 0)
const Z = new THREE.Vector3(0, 0, 1)
const RAD = Math.PI / 180

/** Rotation that carries one pair of directions onto another. The first direction is matched exactly. */
function turnTo(a1: THREE.Vector3, b1: THREE.Vector3, a2: THREE.Vector3, b2: THREE.Vector3) {
  const basis = (a: THREE.Vector3, b: THREE.Vector3) => {
    const x = a.clone().normalize()
    const z = new THREE.Vector3().crossVectors(x, b).normalize()
    return new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z)
  }
  return new THREE.Quaternion().setFromRotationMatrix(basis(a2, b2).multiply(basis(a1, b1).transpose()))
}
const axis = (a: THREE.Vector3, deg: number) => new THREE.Quaternion().setFromAxisAngle(a, deg * RAD)

/** Radius of a usual bar, and where its middle lies in the hand: along the fingers and out of the palm, for a hand of length 1. */
const BAR = 0.014
const GRIP = [0.79, 0.2] as const
/** Share of its full length that a straight arm has. The rest keeps the elbow from looking locked. */
const STRAIGHT = 0.991
/** How far to go along a direction until the hand is that far from the shoulder. */
function further(from: THREE.Vector3, hand: THREE.Vector3, way: THREE.Vector3, length: number) {
  const d = hand.clone().sub(from)
  const along = d.dot(way)
  const root = along * along - d.lengthSq() + length * length
  return THREE.MathUtils.clamp(root > 0 ? Math.sqrt(root) - along : 0, -0.06, 0.5)
}

export type Side = 'L' | 'R'
const SIDES: Side[] = ['L', 'R']
const sign = (s: Side) => (s === 'L' ? 1 : -1)

/** The posable person. Bones have no rotation at rest, so world rotations can be worked out directly. */
export class Rig {
  readonly root = new THREE.Group()
  readonly meshes = new Map<string, THREE.SkinnedMesh>()
  /** Runs after each pose, when the bones stand in their new place. */
  after?: () => void
  private bones = new Map<string, THREE.Bone>()
  /** Rest position of every joint. */
  readonly rest = new Map<string, THREE.Vector3>()
  private world = new Map<string, THREE.Quaternion>()
  private spots = new Map<string, THREE.Vector3>()
  /** How far each hand and foot fell short of its point, in metres. */
  readonly misses: Record<string, number> = {}
  /** Where the fists or palms ended up. */
  readonly holds = {
    L: { at: new THREE.Vector3(), turn: new THREE.Quaternion() },
    R: { at: new THREE.Vector3(), turn: new THREE.Quaternion() },
  }

  static async load(bytes: ArrayBuffer) {
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, '')
    return new Rig(gltf.scene)
  }
  private soles: Soles
  private back: number[] = []
  private constructor(scene: THREE.Group) {
    this.root.add(scene)
    scene.updateMatrixWorld(true)
    scene.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh
      if (mesh.isSkinnedMesh) {
        mesh.frustumCulled = false
        this.meshes.set(mesh.name || mesh.parent!.name, mesh)
      } else if ((o as THREE.Bone).isBone) {
        // The loader drops the dots from bone names.
        this.bones.set(o.name, o as THREE.Bone)
        this.rest.set(o.name, o.getWorldPosition(new THREE.Vector3()))
      }
    })
    this.soles = new Soles(this.meshes.get('shoes')!)
    this.measure()
  }

  /** How far the skin stands out in front of the bones, along the trunk and the legs. */
  private front: { from: string; to: string; out: number[] }[] = []
  private measure() {
    const p = new THREE.Vector3()
    const skin: number[] = []
    for (const name of ['skin', 'shorts']) {
      const m = this.meshes.get(name)
      if (!m) continue
      const at = m.geometry.getAttribute('position')
      for (let i = 0; i < at.count; i++) {
        m.applyBoneTransform(i, p.fromBufferAttribute(at, i)).applyMatrix4(m.matrixWorld)
        if (name === 'skin' && Math.abs(p.x) < 0.255 && p.y > 1.375 && p.y < 1.6 && p.z < 0.04) this.back.push(i)
        if (p.z > 0) skin.push(p.x, p.y, p.z)
      }
    }
    for (const [from, to] of [
      ['spine01', 'spine03'],
      ['spine03', 'spine05'],
      ['spine05', 'upperleg02L'],
      ['upperleg02L', 'lowerleg01L'],
      ['lowerleg01L', 'footL'],
    ] as const) {
      const [a, b] = [this.rest.get(from)!, this.rest.get(to)!]
      const out = [0, 0.25, 0.5, 0.75, 1].map((t) => {
        const c = a.clone().lerp(b, t)
        let z = c.z
        for (let i = 0; i < skin.length; i += 3)
          if (Math.abs(skin[i + 1]! - c.y) < 0.025 && Math.abs(skin[i]! - c.x) < 0.09) z = Math.max(z, skin[i + 2]!)
        return z - c.z
      })
      this.front.push({ from, to, out })
    }
  }
  /** Moves a bar forward until it no longer cuts into the trunk or the legs. */
  private clear(y: number, z: number, radius: number): [number, number] {
    for (let round = 0; round < 3; round++)
      for (const { from, to, out } of this.front) {
        const [a, b] = [this.at(from), this.at(to)]
        const [dy, dz] = [b.y - a.y, b.z - a.z]
        const l = Math.hypot(dy, dz)
        if (l < 0.05) continue
        const t = ((y - a.y) * dy + (z - a.z) * dz) / (l * l)
        if (t < 0 || t > 1) continue
        // Downward along the body, its front lies to this side.
        const [ny, nz] = [dz / l, -dy / l]
        const k = Math.min(3, Math.floor(t * 4))
        const need = THREE.MathUtils.lerp(out[k]!, out[k + 1]!, t * 4 - k) + radius + 0.014
        const now = (y - a.y) * ny + (z - a.z) * nz
        if (now > -0.03 && now < need) [y, z] = [y + ny * (need - now), z + nz * (need - now)]
      }
    // A bar that goes overhead passes in front of the face.
    const [a, b] = [this.at('neck02'), this.at('head')]
    const [dy, dz] = [b.y - a.y, b.z - a.z]
    const l = Math.hypot(dy, dz) || 1
    const t = THREE.MathUtils.clamp(((y - a.y) * dy + (z - a.z) * dz) / l, 0, l + 0.09)
    const [cy, cz] = [a.y + (dy / l) * t, a.z + (dz / l) * t]
    const need = 0.125 + radius
    const far = Math.hypot(y - cy, z - cz)
    if (far < need && z > cz - 0.02) {
      const [ny, nz] = far > 1e-4 ? [(y - cy) / far, Math.max(0.3, (z - cz) / far)] : [0, 1]
      const n = Math.hypot(ny, nz)
      ;[y, z] = [cy + (ny / n) * need, cz + (nz / n) * need]
    }
    return [y, z]
  }

  at(bone: string) {
    return this.spots.get(bone) ?? this.rest.get(bone)!
  }
  turn(bone: string) {
    return this.world.get(bone) ?? new THREE.Quaternion()
  }
  private span(a: string, b: string) {
    return this.rest.get(b)!.clone().sub(this.rest.get(a)!)
  }
  /** Sets the world rotation of a bone and works out where the joint ends up. */
  private set(name: string, q: THREE.Quaternion) {
    const bone = this.bones.get(name)!
    const parent = bone.parent as THREE.Bone
    this.world.set(name, q)
    if (parent?.isBone) {
      const pq = this.turn(parent.name)
      bone.quaternion.copy(pq).invert().multiply(q)
      this.spots.set(name, this.span(parent.name, name).applyQuaternion(pq).add(this.at(parent.name)))
    } else bone.quaternion.copy(q)
  }

  /** Midpoint between the hip joints at rest, which poses use as the position of the hips. */
  get hipRest() {
    return this.rest.get('upperleg02L')!.clone().add(this.rest.get('upperleg02R')!).multiplyScalar(0.5)
  }

  pose(p: Pose) {
    this.stand(p)
    this.root.updateMatrixWorld(true)
    this.after?.()
  }
  private stand(p: Pose) {
    if (!p.settle || !p.settle.some(Boolean)) return this.place(p)
    // The arms show how far the body still has to go. Feet that are off the ground go with it.
    const way = V(p.settle)
    const part = Math.min(1, way.length()) ** 2
    way.normalize()
    const move = (far: number) => {
      const moved = (at: V3) => V(at).addScaledVector(way, far).toArray() as V3
      const foot = (f: Pose['footL']) => (f.pivot === 'air' || f.at[1] > 0.25 ? { ...f, at: moved(f.at) } : f)
      this.place({ ...p, hip: moved(p.hip), footL: foot(p.footL), footR: foot(p.footR) })
    }
    let gone = 0
    for (let i = 0; i < 4; i++) {
      move(gone)
      const ends = SIDES.map((s) => {
        const [from, wrist] = [this.at(`upperarm01${s}`), this.at(`wrist${s}`)]
        // Seen from the hand, the shoulder moves.
        return further(wrist, from, way, this.armLength(s) * STRAIGHT)
      })
      gone += Math.min(...ends)
    }
    move(gone * part)
  }
  private armLength(s: Side) {
    return this.span(`upperarm01${s}`, `lowerarm01${s}`).length() + this.span(`lowerarm01${s}`, `wrist${s}`).length()
  }
  private place(p: Pose) {
    this.spots.clear()
    this.world.clear()
    // Trunk. The pelvis is placed by the hip joints, then the bend is shared along the spine.
    const pelvis = axis(Y, p.turn).multiply(axis(Z, p.roll)).multiply(axis(X, p.lean))
    const root = this.bones.get('root')!
    const hip = V(p.hip)
    this.spots.set('root', hip.clone().add(this.rest.get('root')!.clone().sub(this.hipRest).applyQuaternion(pelvis)))
    root.position.copy(this.at('root'))
    this.set('root', pelvis)
    const share: [string, number][] = [
      ['spine05', 0.24],
      ['spine04', 0.24],
      ['spine03', 0.22],
      ['spine02', 0.18],
      ['spine01', 0.12],
    ]
    let q = pelvis
    for (const [name, s] of share) {
      q = q
        .clone()
        .multiply(axis(Y, p.twist * s))
        .multiply(axis(Z, p.side * s))
        .multiply(axis(X, p.bend * s))
      this.set(name, q)
    }
    for (const n of ['neck01', 'neck02', 'neck03', 'head']) {
      q = q
        .clone()
        .multiply(axis(Y, p.gaze / 4))
        .multiply(axis(X, p.look / 4))
      this.set(n, q)
    }
    for (const s of SIDES) this.leg(s, s === 'L' ? p.footL : p.footR, s === 'L' ? p.kneeL : p.kneeR)
    let [handL, handR] = [p.handL, p.handR]
    if (handL.backRack && handR.backRack) {
      this.rack(p)
      return
    }
    if (p.bar !== undefined) {
      ;[handL, handR] = [this.carried(handL), this.carried(handR)]
      const [y, z] = [(handL.at[1] + handR.at[1]) / 2, (handL.at[2] + handR.at[2]) / 2]
      const [ny, nz] = this.clear(y, z, p.bar)
      const shift = (h: Hold): Hold => ({ ...h, at: [h.at[0], h.at[1] + ny - y, h.at[2] + nz - z] })
      if (ny !== y || nz !== z) [handL, handR] = [shift(handL), shift(handR)]
    }
    for (const s of SIDES) {
      this.arm(s, s === 'L' ? handL : handR, s === 'L' ? p.elbowL : p.elbowR, p.shrug, p.reach)
    }
    this.root.updateMatrixWorld(true)
  }

  /** Fit the rear rack in the moving chest frame. First pose the shoulders, then
   * find the tangent of a cylindrical shaft against the actual upper back. */
  private rack(p: Pose) {
    const chest = this.turn('spine01')
    const inverse = chest.clone().invert()
    const joint = this.rest.get('upperarm01L')!
    const height = joint.y + 0.033
    const width = joint.x + 0.135
    const radius = (p.bar ?? BAR) + 0.003
    const center = this.carry('spine01', [0, height, 0])
    const placeArms = (z: number) => {
      for (const side of SIDES) {
        const h = side === 'L' ? p.handL : p.handR
        const elbow = V(side === 'L' ? p.elbowL : p.elbowR)
          .applyQuaternion(chest)
          .toArray() as V3
        this.arm(side, { ...h, fingers: [0, 1, 0.18], firm: 1, curl: 74, at: [sign(side) * width, height, z] }, elbow, p.shrug, p.reach)
      }
      this.root.updateMatrixWorld(true)
    }
    placeArms(-0.105)
    const skin = this.meshes.get('skin')!
    const point = new THREE.Vector3()
    let depth = 0
    for (const i of this.back) {
      surface(skin, i, point).sub(center).applyQuaternion(inverse)
      // Expand the section to cover gaps between adjacent rows of vertices.
      const dy = Math.max(0, Math.abs(point.y) - 0.012)
      if (dy < radius) depth = Math.min(depth, point.z - Math.sqrt(radius * radius - dy * dy))
    }
    placeArms(depth || -0.105)
    if (p.balanceBar) {
      // Keep the shaft over the foot, solving the knee hinges again from the shifted hips.
      const dz = (p.footL.at[2] + p.footR.at[2]) / 2 + 0.047 - (this.holds.L.at.z + this.holds.R.at.z) / 2
      this.bones.get('root')!.position.z += dz
      for (const spot of this.spots.values()) spot.z += dz
      for (const s of SIDES) {
        this.holds[s].at.z += dz
        this.leg(s, s === 'L' ? p.footL : p.footR, s === 'L' ? p.kneeL : p.kneeR)
      }
      this.root.updateMatrixWorld(true)
    }
  }

  /** Two bones reaching for a point, with the middle joint pointing toward the hint. */
  private reach(from: THREE.Vector3, to: THREE.Vector3, hint: THREE.Vector3, l1: number, l2: number) {
    const d = to.clone().sub(from)
    const len = THREE.MathUtils.clamp(d.length(), Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.9985)
    d.normalize()
    const pole = hint.clone().addScaledVector(d, -hint.dot(d))
    if (pole.lengthSq() < 1e-8) pole.set(0, 0, 1).addScaledVector(d, -d.z)
    pole.normalize()
    const a = (l1 * l1 + len * len - l2 * l2) / (2 * len)
    const mid = from
      .clone()
      .addScaledVector(d, a)
      .addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - a * a)))
    return { mid, end: from.clone().addScaledVector(d, len) }
  }

  private leg(s: Side, foot: Pose['footL'], hint: V3, correction?: number) {
    const [hipB, thigh, shin, ankle, toe] = ['upperleg01', 'upperleg02', 'lowerleg01', 'foot', 'toe1-1'].map((n) => n + s) as [
      string,
      string,
      string,
      string,
      string,
    ]
    const pelvis = this.turn('root')
    this.set(hipB, pelvis.clone())
    this.set(thigh, pelvis.clone())
    const from = this.at(thigh)
    const upper = this.span(thigh, shin)
    const lower = this.span(shin, ankle)
    const fq = axis(Y, foot.yaw).multiply(axis(Z, foot.roll)).multiply(axis(X, foot.pitch))
    // The given point is the ground under the ankle, so the ankle sits above it by its rest height.
    const lift = new THREE.Vector3(0, this.rest.get(ankle)!.y, 0)
    const ball = new THREE.Vector3(0, this.rest.get(toe)!.y, this.span(ankle, toe).z)
    const heel = new THREE.Vector3(0, 0, -0.05)
    const place = (pivot: Pose['footL']['pivot']) => {
      if (pivot === 'air') return V(foot.at)
      const p = pivot === 'toe' ? ball : pivot === 'heel' ? heel : new THREE.Vector3()
      return V(foot.at)
        .add(p.clone().applyQuaternion(axis(Y, foot.yaw)))
        .add(lift.clone().sub(p).applyQuaternion(fq))
    }
    const [one, two, part] = foot.between ?? [foot.pivot, foot.pivot, 0]
    const target = place(one).lerp(place(two), part)
    const toes = Math.min(foot.toes, foot.pivot === 'toe' && foot.at[1] < 0.05 ? -foot.pitch : 90)
    const tq0 = fq.clone().multiply(axis(X, toes))
    if (foot.pivot !== 'air') {
      // No part of a standing foot sinks into the floor.
      const ankleUp = (p: THREE.Vector3) => target.y + p.clone().sub(lift).applyQuaternion(fq).y
      const tip = target.y + ball.clone().sub(lift).applyQuaternion(fq).y + new THREE.Vector3(0, -ball.y, 0.07).applyQuaternion(tq0).y
      const low = Math.min(ankleUp(heel), ankleUp(new THREE.Vector3(0, 0, ball.z)), tip)
      if (low < 0) target.y -= low * (one === 'air' ? part : two === 'air' ? 1 - part : 1)
    }
    target.y += correction ?? 0
    const { mid, end } = this.reach(from, target, V(hint), upper.length(), lower.length())
    this.misses[`foot${s}`] = end.distanceTo(target)
    // The knee is a hinge and only bends backward, so the bend itself says which way the front of the leg points.
    const [u, l] = [mid.clone().sub(from), end.clone().sub(mid)]
    const hinge = new THREE.Vector3().crossVectors(u, l)
    if (hinge.lengthSq() < 1e-8) hinge.crossVectors(V(hint), u)
    const tq = turnTo(upper, Z, u, new THREE.Vector3().crossVectors(u, hinge))
    this.set(hipB, pelvis.clone().slerp(tq, 0.35))
    this.spots.set(thigh, from)
    this.setAt(thigh, tq, from)
    this.set(shin, turnTo(lower, Z, l, new THREE.Vector3().crossVectors(l, hinge)))
    this.set(ankle, fq)
    this.set(toe, tq0)
    if (foot.contact !== undefined && correction === undefined) {
      this.bones.get(toe)!.updateWorldMatrix(true, false)
      const floor = this.soles.lowest(s)
      if (floor < 0 || foot.contact > 0) this.leg(s, foot, hint, -floor * (floor < 0 ? 1 : foot.contact))
    }
  }
  /** Direction the shin faces once the knee is bent. */
  /** Like set, but keeps the joint where it is although its parent has turned. */
  private setAt(name: string, q: THREE.Quaternion, spot: THREE.Vector3) {
    this.set(name, q)
    const bone = this.bones.get(name)!
    const parent = bone.parent!.name
    bone.position.copy(spot.clone().sub(this.at(parent)).applyQuaternion(this.turn(parent).clone().invert()))
    this.spots.set(name, spot.clone())
  }

  /** Moves a hold that rides on a bone to where that bone is now. */
  private carried(hold: Hold): Hold {
    if (hold.between) {
      const [a, b, t] = hold.between
      return mixHold(this.carried(a), this.carried(b), t)
    }
    if (!hold.on) return hold
    const q = this.turn(hold.on)
    const turned = (v: V3) => V(v).applyQuaternion(q).toArray() as V3
    const at = V(hold.at).sub(this.rest.get(hold.on)!).applyQuaternion(q).add(this.at(hold.on))
    const out: Hold = { ...hold, on: undefined, at: at.toArray() as V3, thumb: turned(hold.thumb) }
    if (hold.fingers) out.fingers = turned(hold.fingers)
    if (hold.spare) out.spare = turned(hold.spare)
    if (hold.long) out.long = turned(hold.long)
    return out
  }

  private arm(s: Side, held: Hold, elbow: V3, shrug: number, reach: number) {
    const k = sign(s)
    const n = (x: string) => x + s
    const chest = this.turn('spine01')
    const up = Y.clone().applyQuaternion(chest)
    const out = X.clone().multiplyScalar(k).applyQuaternion(chest)
    const front = Z.clone().applyQuaternion(chest)
    const upperRest = this.span(n('upperarm01'), n('lowerarm01'))
    const lowerRest = this.span(n('lowerarm01'), n('wrist'))
    const l1 = upperRest.length()
    const l2 = lowerRest.length()
    const hold = this.carried(held)
    const goal = V(hold.at)
    const long = hold.long && hold.long.some(Boolean) ? V(hold.long) : null
    const part = long ? Math.min(1, long.length()) ** 2 : 0
    long?.normalize()
    let far = 0

    // The shoulder girdle follows the arm: it lifts as the arm rises and slides forward as it reaches.
    let lift = shrug
    let glide = reach
    let q = chest
    let mid = new THREE.Vector3()
    let end = new THREE.Vector3()
    let hand = new THREE.Quaternion()
    for (let i = 0; i < (long || hold.backRack ? 12 : 4); i++) {
      q = chest
        .clone()
        .multiply(axis(Y, -k * glide))
        .multiply(axis(Z, k * lift))
      this.set(n('clavicle'), q)
      this.set(n('shoulder01'), q.clone())
      this.set(n('upperarm01'), q.clone())
      const from = this.at(n('upperarm01'))
      const along = i ? end.clone().sub(mid).normalize() : goal.clone().sub(from).normalize()
      const g = this.grip(s, hold, along)
      hand = g.turn
      if (long) {
        // Half of each correction, because the hand turns with the arm.
        far += (part * further(from, V(hold.at).sub(g.palm), long, (l1 + l2) * STRAIGHT) - far) * (i ? 0.5 : 1)
        goal.copy(V(hold.at)).addScaledVector(long, far)
      }
      ;({ mid, end } = this.reach(from, goal.clone().sub(g.palm), V(elbow), l1, l2))
      const dir = mid.clone().sub(from).normalize()
      const raise = Math.max(0, dir.dot(up) + 0.25)
      lift = shrug + raise * 27 + Math.max(0, dir.dot(out)) * 4
      glide = reach + dir.dot(front) * 9
    }
    const grip = this.grip(s, hold, end.clone().sub(mid).normalize())
    this.holds[s] = { at: end.clone().add(grip.palm), turn: hand }
    this.misses[`hand${s}`] = this.holds[s].at.distanceTo(goal)
    const from = this.at(n('upperarm01'))
    const u = mid.clone().sub(from)
    const l = end.clone().sub(mid)
    // The elbow hinge at rest is known because the source arm is slightly bent.
    const hingeRest = new THREE.Vector3().crossVectors(upperRest, lowerRest).normalize()
    let hinge = new THREE.Vector3().crossVectors(u, l)
    if (hinge.length() < 1e-4) hinge = new THREE.Vector3().crossVectors(V(elbow).negate(), u)
    hinge.normalize()
    const uq = turnTo(upperRest, hingeRest, u, hinge)
    // Half of the roll happens above the middle of the arm, which keeps the shoulder skin smooth.
    const swing = new THREE.Quaternion()
      .setFromUnitVectors(upperRest.clone().normalize().applyQuaternion(q), u.clone().normalize())
      .multiply(q)
    this.set(n('upperarm01'), swing.clone().slerp(uq, 0.45))
    this.aim(n('upperarm01'), n('lowerarm01'), u)
    this.set(n('upperarm02'), uq)
    this.setAt(n('lowerarm01'), turnTo(lowerRest, hingeRest, l, hinge), mid)
    const fore = this.turn(n('lowerarm01'))
    // The forearm carries most of the turning of the hand.
    const twist = this.twist(fore, hand, l.clone().normalize())
    this.set(n('lowerarm01'), axis(l.clone().normalize(), twist * 0.25).multiply(fore))
    this.setAt(n('lowerarm01'), this.turn(n('lowerarm01')), mid)
    this.set(n('lowerarm02'), axis(l.clone().normalize(), twist * 0.75).multiply(fore))
    this.setAt(n('wrist'), hand, end)
    this.fingers(s, hold)
  }
  /** Turns a bone a little so that a joint further down lies in the given direction. */
  private aim(bone: string, tip: string, dir: THREE.Vector3) {
    const q = this.turn(bone)
    const now = this.span(bone, tip).applyQuaternion(q).normalize()
    this.set(bone, new THREE.Quaternion().setFromUnitVectors(now, dir.clone().normalize()).multiply(q))
  }
  private twist(from: THREE.Quaternion, to: THREE.Quaternion, about: THREE.Vector3) {
    const d = to.clone().multiply(from.clone().invert())
    let a = 2 * Math.atan2(d.x * about.x + d.y * about.y + d.z * about.z, d.w)
    if (a > Math.PI) a -= 2 * Math.PI
    if (a < -Math.PI) a += 2 * Math.PI
    return a / RAD
  }

  /** Directions of a hand as posed: along the fingers, toward the thumb and out of the palm. */
  handNow(s: Side) {
    const r = this.handRest(s)
    const q = this.holds[s].turn
    return { f: r.f.applyQuaternion(q), thumb: r.thumb.applyQuaternion(q), palm: r.palm.applyQuaternion(q) }
  }
  /** A point given for the upright body, carried by a bone. */
  carry(bone: string, p: V3) {
    return V(p).sub(this.rest.get(bone)!).applyQuaternion(this.turn(bone)).add(this.at(bone))
  }
  joints() {
    return [...this.spots.values()]
  }

  /** Directions of the resting hand: along the fingers, toward the thumb and out of the palm. */
  private handRest(s: Side) {
    const f = this.span(`wrist${s}`, `finger3-1${s}`).normalize()
    const across = this.rest
      .get(`finger2-1${s}`)!
      .clone()
      .sub(this.rest.get(`finger5-1${s}`)!)
    const thumb = across.addScaledVector(f, -across.dot(f)).normalize()
    const palm = new THREE.Vector3().crossVectors(f, thumb).multiplyScalar(sign(s)).normalize()
    return { f, thumb, palm }
  }
  private grip(s: Side, hold: Hold, along: THREE.Vector3) {
    const r = this.handRest(s)
    const firm = hold.fingers ? (hold.firm ?? 1) : 0
    const thumb = V(hold.thumb).normalize()
    // A fist closes around the bar, and the knuckles continue the line of the forearm.
    const f = along.clone().addScaledVector(thumb, -along.dot(thumb))
    if (f.lengthSq() < 0.02) f.copy(V(hold.spare ?? [0, 1, 0]))
    f.addScaledVector(thumb, -f.dot(thumb)).normalize()
    if (hold.fingers) {
      // On its way from a fist the hand turns about the thumb, over the back of the wrist when the two point opposite ways.
      const fingers = V(hold.fingers).normalize()
      const back = new THREE.Vector3().crossVectors(thumb, f).multiplyScalar(sign(s))
      const round = Math.atan2(fingers.dot(back), fingers.dot(f))
      const a = firm * (round < -1.2 ? round + 2 * Math.PI : round)
      f.multiplyScalar(Math.cos(a))
        .addScaledVector(back, Math.sin(a))
        .lerp(fingers, firm ** 4)
        .normalize()
    }
    const turn = turnTo(r.f, r.thumb, f, thumb)
    const palm = r.palm.clone().applyQuaternion(turn)
    const size = this.handSize(s)
    // A closed hand holds the bar at the base of the fingers, an open one touches with the middle of the palm.
    const open = firm * (1 - THREE.MathUtils.clamp(((hold.curl ?? 6) - 6) / 68, 0, 1))
    return {
      turn,
      palm: f
        .clone()
        .multiplyScalar(THREE.MathUtils.lerp(size * GRIP[0], 0.07, open))
        .addScaledVector(palm, THREE.MathUtils.lerp(size * GRIP[1] + BAR, 0.022, open)),
    }
  }
  /** Closes every finger around the bar: each bone lies against it, seen along the bar. The thumb closes over the fingers from the other side. */
  private fingers(s: Side, hold: Hold) {
    const q = this.turn(`wrist${s}`)
    const r = this.handRest(s)
    const wrist = this.rest.get(`wrist${s}`)!
    const curl = hold.curl ?? (hold.fingers ? 6 : 74)
    const fist = THREE.MathUtils.clamp((curl - 6) / 68, 0, 1)
    const size = this.handSize(s)
    const round = hold.round ?? BAR
    const [cf, cp] = [size * GRIP[0], size * GRIP[1] + BAR]
    const dir = (deg: number, side = 0) =>
      r.f
        .clone()
        .multiplyScalar(Math.cos(deg * RAD))
        .addScaledVector(r.palm, Math.sin(deg * RAD))
        .addScaledVector(r.thumb, side)
        .normalize()
    const place = (bone: string, d0: THREE.Vector3, deg: number, open: THREE.Quaternion) => {
      const n0 = r.palm.clone().addScaledVector(d0, -r.palm.dot(d0))
      const closed = q.clone().multiply(turnTo(d0, n0, dir(deg), dir(deg + 90)))
      this.set(bone, open.clone().slerp(closed, fist))
    }
    const bend = r.thumb.clone().multiplyScalar(-sign(s))
    for (const d of [2, 3, 4, 5]) {
      const joint = (j: number) => `finger${d}-${j}${s}`
      const at = this.rest.get(joint(1))!.clone().sub(wrist)
      let [f, p] = [at.dot(r.f), at.dot(r.palm)]
      // From the bone to the skin that touches the bar.
      const away = round + size * (d === 5 ? 0.125 : d === 4 ? 0.145 : 0.16)
      let open = q
      let last = 0
      for (const j of [1, 2, 3]) {
        const bone = j < 3 ? this.span(joint(j), joint(j + 1)) : this.span(joint(2), joint(3))
        const far = Math.hypot(cf - f, cp - p)
        const toward = Math.atan2(cp - p, cf - f) / RAD
        let deg = (toward < 0 ? toward + 360 : toward) - Math.asin(Math.min(1, away / far)) / RAD
        // A knuckle never bends backward or further than a hand allows.
        deg = THREE.MathUtils.clamp(deg, last + (j === 1 ? 38 : 25), last + (j === 1 ? 88 : j === 2 ? 105 : 75))
        const l = bone.length()
        f += l * Math.cos(deg * RAD)
        p += l * Math.sin(deg * RAD)
        last = deg
        open = open.clone().multiply(axis(bend, 6 * (j === 2 ? 1.2 : 0.8)))
        place(joint(j), bone.normalize(), deg, open)
      }
    }
    const ways: V3[] = [
      [0.12, 0.3, 0.95],
      [0.5, -0.08, 0.86],
      [0.72, -0.62, 0.22],
    ]
    for (const j of [1, 2, 3]) {
      const [a, b] = j < 3 ? [j, j + 1] : [2, 3]
      const d0 = this.span(`finger1-${a}${s}`, `finger1-${b}${s}`).normalize()
      const [f, t, p] = ways[j - 1]!
      const d1 = r.f.clone().multiplyScalar(f).addScaledVector(r.thumb, t).addScaledVector(r.palm, p).normalize()
      const closed = q.clone().multiply(new THREE.Quaternion().setFromUnitVectors(d0, d1))
      this.set(`finger1-${j}${s}`, q.clone().slerp(closed, fist))
    }
  }
  /** From the wrist to the knuckles. */
  private handSize(s: Side) {
    return this.span(`wrist${s}`, `finger3-1${s}`).length()
  }
  dispose() {
    for (const m of this.meshes.values()) {
      m.geometry.dispose()
      const mat = m.material as THREE.MeshStandardMaterial
      mat.map?.dispose()
      mat.dispose()
      m.skeleton.dispose()
    }
  }
}
