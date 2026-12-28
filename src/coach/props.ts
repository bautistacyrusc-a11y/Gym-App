import * as THREE from 'three'
import type { Finish, Prop } from './motion.ts'
import type { V3 } from './pose.ts'
import type { Rig } from './rig.ts'

const RAD = Math.PI / 180
const COLORS: Record<Finish, [string, number, number]> = {
  metal: ['#8d989a', 0.75, 0.38],
  rubber: ['#1d2325', 0, 0.75],
  pad: ['#2b3638', 0, 0.85],
  accent: ['#4ef1dc', 0, 0.5],
  stone: ['#8b8a84', 0, 0.95],
  cloth: ['#6f6a5c', 0, 1],
  wood: ['#5f4a38', 0, 0.85],
  water: ['#2f8fa8', 0, 0.2],
}

export interface Item {
  object: THREE.Object3D
  prop: Prop
}
const along = (dir: THREE.Vector3, up: THREE.Vector3) => {
  const x = dir.clone().normalize()
  const z = new THREE.Vector3().crossVectors(x, up)
  if (z.lengthSq() < 1e-6) z.crossVectors(x, new THREE.Vector3(0, 0, 1))
  z.normalize()
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z))
}
const UP = new THREE.Vector3(0, 1, 0)

/** The equipment of one exercise. Keeps every piece in the hands or in its place. */
export class Kit {
  readonly root = new THREE.Group()
  private items: Item[] = []
  private mats = new Map<Finish, THREE.MeshStandardMaterial>()

  constructor(props: Prop[]) {
    for (const prop of props) {
      const object = this.make(prop)
      this.items.push({ object, prop })
      this.root.add(object)
    }
  }

  /** Every piece with its place in the room. */
  pieces(): readonly Item[] {
    return this.items
  }

  private mat(f: Finish = 'metal') {
    let m = this.mats.get(f)
    if (!m) {
      const [color, metalness, roughness] = COLORS[f]
      m = new THREE.MeshStandardMaterial({ color, metalness, roughness })
      if (f === 'water') Object.assign(m, { transparent: true, opacity: 0.32, depthWrite: false })
      this.mats.set(f, m)
    }
    return m
  }
  /** A tube that runs left to right. */
  private tube(radius: number, length: number, f?: Finish, x = 0) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 28), this.mat(f))
    m.rotation.z = Math.PI / 2
    m.position.x = x
    return m
  }
  private make(p: Prop): THREE.Object3D {
    const g = new THREE.Group()
    if (p.kind === 'box') g.add(new THREE.Mesh(new THREE.BoxGeometry(...p.size), this.mat(p.finish)))
    else if (p.kind === 'tube') g.add(this.tube(p.radius, p.length, p.finish))
    else if (p.kind === 'ball') g.add(new THREE.Mesh(new THREE.SphereGeometry(p.radius, 32, 20), this.mat(p.finish)))
    else if (p.kind === 'ring') g.add(new THREE.Mesh(new THREE.TorusGeometry(p.radius, p.tube, 12, 40), this.mat(p.finish)))
    else if (p.kind === 'line') {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8), this.mat('rubber'))
      m.rotation.z = Math.PI / 2
      m.position.x = 0.5
      g.add(m)
    } else if (p.kind === 'barbell') {
      const long = p.length ?? 2.1
      const plate = p.plate ?? 0.225
      g.add(this.tube(p.bar ?? 0.014, long, 'metal'))
      for (const s of [1, -1]) {
        const x = s * (long / 2 - 0.33)
        g.add(this.tube(0.026, 0.33, 'metal', s * (long / 2 - 0.165)))
        g.add(this.tube(plate, 0.05, 'rubber', x + s * 0.03))
        g.add(this.tube(plate * 0.72, 0.056, 'accent', x + s * 0.03))
        g.add(this.tube(plate * 0.66, 0.06, 'rubber', x + s * 0.03))
        g.add(this.tube(plate * 0.7, 0.03, 'rubber', x + s * 0.075))
      }
    } else if (p.kind === 'dumbbell') {
      g.add(this.tube(0.014, 0.16, 'metal'))
      for (const s of [1, -1]) {
        g.add(this.tube(0.058, 0.075, 'rubber', s * 0.105))
        g.add(this.tube(0.034, 0.08, 'accent', s * 0.105))
        g.add(this.tube(0.028, 0.084, 'rubber', s * 0.105))
      }
    } else {
      // The handle lies on the x axis and the bell hangs below it.
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.093, 28, 18), this.mat('rubber'))
      ball.position.y = -0.165
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.094, 0.006, 8, 36), this.mat('accent'))
      band.position.y = -0.165
      band.rotation.x = Math.PI / 2
      const curve = new THREE.CatmullRomCurve3(
        [
          [-0.055, -0.1, 0],
          [-0.066, -0.045, 0],
          [-0.048, -0.003, 0],
          [0, 0, 0],
          [0.048, -0.003, 0],
          [0.066, -0.045, 0],
          [0.055, -0.1, 0],
        ].map((v) => new THREE.Vector3(...(v as V3))),
      )
      g.add(ball, band, new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.014, 10), this.mat('metal')))
    }
    if ('turn' in p && p.turn)
      for (const c of g.children)
        c.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.turn.map((d) => d * RAD) as V3))))
    return g
  }

  /** Where a carrier is now, and how it is turned. */
  private frame(rig: Rig, on: string): { at: THREE.Vector3; q: THREE.Quaternion } {
    const { L, R } = rig.holds
    if (on === 'L' || on === 'R') {
      const h = rig.handNow(on)
      return { at: rig.holds[on].at.clone(), q: along(on === 'L' ? h.thumb : h.thumb.negate(), UP) }
    }
    const mid = L.at.clone().add(R.at).multiplyScalar(0.5)
    if (on === 'hands') return { at: mid, q: along(L.at.clone().sub(R.at), UP) }
    if (on === 'feet') return { at: rig.at('footL').clone().add(rig.at('footR')).multiplyScalar(0.5), q: rig.turn('footL').clone() }
    if (on === 'tire') {
      // The far edge stays on the ground while the hands lift the near one.
      const a = Math.atan2(Math.max(0, mid.y - 0.14), Math.max(0.05, 1.24 - mid.z))
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a)
      return {
        at: new THREE.Vector3(0, 0.15, -0.52).applyQuaternion(q).add(new THREE.Vector3(0, 0, 1.24)),
        q: q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2)),
      }
    }
    return { at: rig.carry(on, [0, 0, 0]), q: rig.turn(on).clone() }
  }

  update(rig: Rig) {
    for (const { object, prop: p } of this.items) {
      if (p.kind === 'line') {
        const f = this.frame(rig, p.on)
        const end = p.at ? new THREE.Vector3(...p.at).applyQuaternion(f.q).add(f.at) : f.at
        const from = new THREE.Vector3(...p.from)
        const d = end.sub(from)
        object.position.copy(from)
        object.quaternion.copy(along(d, UP))
        object.scale.set(d.length(), p.thick ?? 0.005, p.thick ?? 0.005)
      } else if (p.kind === 'kettlebell') {
        const one = p.on === 'hands' ? 'L' : p.on
        const f = this.frame(rig, p.on)
        const h = rig.handNow(one)
        const down =
          p.hang === 'arm'
            ? h.f
            : p.hang === 'rack'
              ? h.palm
                  .multiplyScalar(-1)
                  .addScaledVector(h.f, -0.25)
                  // Below the shoulder the bell swings out on the end of the arm. Above it, it rests on the forearm.
                  .lerp(rig.handNow(one).f, 1 - THREE.MathUtils.smoothstep(f.at.y - rig.at(`upperarm01${one}`).y, -0.36, -0.14))
              : p.hang === 'up'
                ? new THREE.Vector3(0, -1, 0).applyQuaternion(rig.turn('spine01'))
                : new THREE.Vector3(0, -1, 0)
        object.position.copy(f.at)
        const x = p.on === 'hands' ? rig.holds.L.at.clone().sub(rig.holds.R.at) : h.thumb
        x.addScaledVector(down, -x.dot(down) / down.lengthSq())
        object.quaternion.copy(along(x, down.clone().negate()))
      } else if (p.kind === 'dumbbell' && p.on === 'hands') {
        const f = this.frame(rig, 'hands')
        object.position.copy(f.at)
        object.quaternion.copy(along(rig.handNow('L').thumb.add(rig.handNow('R').thumb), new THREE.Vector3(1, 0, 0)))
      } else {
        const on = p.kind === 'barbell' ? (p.on ?? 'hands') : p.on
        const at = 'at' in p && p.at ? p.at : ([0, 0, 0] as V3)
        if (!on) {
          object.position.set(...at)
          continue
        }
        const f = this.frame(rig, on)
        object.position
          .set(...at)
          .applyQuaternion(f.q)
          .add(f.at)
        object.quaternion.copy(f.q)
      }
    }
    this.root.updateMatrixWorld(true)
  }

  dispose() {
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose())
    for (const m of this.mats.values()) m.dispose()
  }
}
