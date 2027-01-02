/** Runs in the browser for check.ts. Poses a body through a movement and looks for things that pass through it or hang in the air. */
import * as THREE from 'three'
import { Figure, type Who } from '../../src/coach/figure.ts'
import { motionFor } from '../../src/coach/moves.ts'
import type { Prop } from '../../src/coach/motion.ts'
import { Kit } from '../../src/coach/props.ts'

type Group = 'trunk' | 'armL' | 'armR' | 'handL' | 'handR' | 'legL' | 'legR' | 'footL' | 'footR' | 'upper'
const CELL = 0.03
const groupOf = (bone: string): Group => {
  const s = bone.at(-1) as 'L' | 'R'
  if (/^(wrist|finger)/.test(bone)) return `hand${s}`
  if (/^lowerarm/.test(bone)) return `arm${s}`
  if (/^upperarm/.test(bone)) return 'upper'
  if (/^(foot|toe)/.test(bone)) return `foot${s}`
  if (/^(upperleg02|lowerleg)/.test(bone)) return `leg${s}`
  return 'trunk'
}

/** The skin as points with directions, moved by the bones on the processor. */
class Cloud {
  readonly at: Float32Array
  readonly out: Float32Array
  readonly group: Group[] = []
  readonly bone: string[] = []
  private rest: THREE.Vector3[] = []
  private normal: THREE.Vector3[] = []
  private joints: [number, number][][] = []
  /** Every part has its own resting bones, because packing scales each one differently. */
  private from: THREE.Skeleton[] = []
  private figure: Figure
  constructor(figure: Figure) {
    this.figure = figure
    const seen = new Set<string>()
    figure.rig.root.updateMatrixWorld(true)
    for (const name of ['skin', 'shorts', 'shoes']) {
      const m = figure.rig.meshes.get(name)!
      const g = m.geometry
      const [p, n, j, w] = ['position', 'normal', 'skinIndex', 'skinWeight'].map((a) => g.getAttribute(a)) as [
        THREE.BufferAttribute,
        THREE.BufferAttribute,
        THREE.BufferAttribute,
        THREE.BufferAttribute,
      ]
      const turn = new THREE.Matrix3().getNormalMatrix(m.bindMatrix)
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.bindMatrix)
        const spot = m.applyBoneTransform(i, new THREE.Vector3().fromBufferAttribute(p, i)).applyMatrix4(m.matrixWorld)
        const key = spot
          .toArray()
          .map((x) => x.toFixed(4))
          .join()
        if (seen.has(key)) continue
        seen.add(key)
        const list = [0, 1, 2, 3].map((k) => [j.getComponent(i, k), w.getComponent(i, k)] as [number, number]).filter((x) => x[1] > 0.01)
        const main = list.reduce((a, b) => (b[1] > a[1] ? b : a))
        const bone = m.skeleton.bones[main[0]]!.name
        // The inside of the mouth and the eye sockets are no outer skin.
        if (bone === 'head' && spot.z > 0.02 && spot.z < 0.09 && Math.abs(spot.x) < 0.045 && spot.y > 1.5) continue
        this.rest.push(v)
        this.normal.push(new THREE.Vector3().fromBufferAttribute(n, i).applyMatrix3(turn).normalize())
        this.joints.push(list)
        this.from.push(m.skeleton)
        this.bone.push(bone)
        this.group.push(groupOf(bone))
      }
    }
    this.at = new Float32Array(this.rest.length * 3)
    this.out = new Float32Array(this.rest.length * 3)
  }
  get size() {
    return this.rest.length
  }
  update() {
    const all = new Map(
      [...new Set(this.from)].map((sk) => [
        sk,
        sk.bones.map((b, i) => new THREE.Matrix4().multiplyMatrices(b.matrixWorld, sk.boneInverses[i]!).elements),
      ]),
    )
    for (let i = 0; i < this.size; i++) {
      const [v, n] = [this.rest[i]!, this.normal[i]!]
      const mats = all.get(this.from[i]!)!
      let [x, y, z, a, b, c] = [0, 0, 0, 0, 0, 0]
      for (const [k, w] of this.joints[i]!) {
        const e = mats[k]!
        x += w * (e[0]! * v.x + e[4]! * v.y + e[8]! * v.z + e[12]!)
        y += w * (e[1]! * v.x + e[5]! * v.y + e[9]! * v.z + e[13]!)
        z += w * (e[2]! * v.x + e[6]! * v.y + e[10]! * v.z + e[14]!)
        a += w * (e[0]! * n.x + e[4]! * n.y + e[8]! * n.z)
        b += w * (e[1]! * n.x + e[5]! * n.y + e[9]! * n.z)
        c += w * (e[2]! * n.x + e[6]! * n.y + e[10]! * n.z)
      }
      const l = Math.hypot(a, b, c) || 1
      this.at.set([x, y, z], 3 * i)
      this.out.set([a / l, b / l, c / l], 3 * i)
    }
  }
}

/** Finds the skin nearest to a point and tells how deep the point lies below it. */
function finder(c: Cloud, use: (i: number) => boolean) {
  const cells = new Map<number, number[]>()
  const id = (x: number, y: number, z: number) => (x + 200) * 160000 + (y + 200) * 400 + z + 200
  const q = (v: number) => Math.floor(v / CELL)
  for (let i = 0; i < c.size; i++) {
    if (!use(i)) continue
    const k = id(q(c.at[3 * i]!), q(c.at[3 * i + 1]!), q(c.at[3 * i + 2]!))
    const l = cells.get(k)
    if (l) l.push(i)
    else cells.set(k, [i])
  }
  return (x: number, y: number, z: number) => {
    let [best, d] = [-1, (2 * CELL) ** 2]
    const [a, b, e] = [q(x), q(y), q(z)]
    for (let i = a - 1; i <= a + 1; i++)
      for (let j = b - 1; j <= b + 1; j++)
        for (let k = e - 1; k <= e + 1; k++)
          for (const n of cells.get(id(i, j, k)) ?? []) {
            const s = (c.at[3 * n]! - x) ** 2 + (c.at[3 * n + 1]! - y) ** 2 + (c.at[3 * n + 2]! - z) ** 2
            if (s < d) [best, d] = [n, s]
          }
    if (best < 0) return null
    const deep = -(
      (x - c.at[3 * best]!) * c.out[3 * best]! +
      (y - c.at[3 * best + 1]!) * c.out[3 * best + 1]! +
      (z - c.at[3 * best + 2]!) * c.out[3 * best + 2]!
    )
    // Beside an edge the nearest skin says little, so the point must lie mostly behind it.
    return { i: best, deep: deep > 0.6 * Math.sqrt(d) ? deep : 0 }
  }
}

interface Solid {
  label: string
  prop: Prop
  object: THREE.Object3D
  /** Radius of thin round pieces, whose middle line must stay outside the body. */
  thin?: { from: THREE.Vector3; to: THREE.Vector3; radius: number }
  /** How deep a point given in the piece's own frame lies inside it. */
  deep: (p: THREE.Vector3) => number
}
function solids(kit: Kit): Solid[] {
  const out: Solid[] = []
  const tube = (prop: Prop, o: THREE.Object3D, label: string, radius: number, length: number, x = 0) =>
    out.push({
      label,
      prop,
      object: o,
      ...(radius <= 0.05 && {
        thin: { from: new THREE.Vector3(x - length / 2, 0, 0), to: new THREE.Vector3(x + length / 2, 0, 0), radius },
      }),
      deep: (p) => Math.min(radius - Math.hypot(p.y, p.z), length / 2 - Math.abs(p.x - x)),
    })
  for (const { object, prop } of kit.pieces()) {
    if (prop.kind === 'box') {
      const [a, b, c] = prop.size
      if (prop.finish === 'water') continue
      out.push({
        label: 'box',
        prop,
        object: object.children[0]!,
        deep: (p) => Math.min(a / 2 - Math.abs(p.x), b / 2 - Math.abs(p.y), c / 2 - Math.abs(p.z)),
      })
    } else if (prop.kind === 'ball') out.push({ label: 'ball', prop, object, deep: (p) => prop.radius - p.length() })
    else if (prop.kind === 'line')
      out.push({
        label: 'line',
        prop,
        object,
        thin: { from: new THREE.Vector3(0, 0, 0), to: new THREE.Vector3(1, 0, 0), radius: prop.thick ?? 0.005 },
        deep: () => -1,
      })
    else if (prop.kind === 'barbell') {
      const long = prop.length ?? 2.1
      tube(prop, object, 'bar', prop.bar ?? 0.014, long)
      for (const s of [1, -1]) tube(prop, object, 'plate', prop.plate ?? 0.225, 0.12, s * (long / 2 - 0.29))
    } else if (prop.kind === 'dumbbell') for (const s of [1, -1]) tube(prop, object, 'dumbbell', 0.058, 0.075, s * 0.105)
    else if (prop.kind === 'kettlebell')
      out.push({ label: 'kettlebell', prop, object, deep: (p) => 0.093 - Math.hypot(p.x, p.y + 0.165, p.z) })
    else if (prop.kind === 'tube') {
      // The turn of a plain tube sits on its mesh, whose length runs along y.
      const [r, l] = [prop.radius, prop.length]
      out.push({
        label: 'tube',
        prop,
        object: object.children[0]!,
        ...(r <= 0.05 && { thin: { from: new THREE.Vector3(0, -l / 2, 0), to: new THREE.Vector3(0, l / 2, 0), radius: r } }),
        deep: (p) => Math.min(r - Math.hypot(p.x, p.z), l / 2 - Math.abs(p.y)),
      })
    }
  }
  return out
}

/** Movements in which the body is meant to be off the ground or just above it. */
const AIR = {
  floats: ['Run', 'Run intervals', 'Burpee', 'Box jump', 'Swim', 'Circuit rounds', 'Back lever', 'Front lever'],
  trunk: [
    'Dip',
    'Pike push-up',
    'Assisted pull-up',
    'L-sit',
    'Muscle-up',
    'Turkish get-up',
    'Swim',
    'Push-up',
    'Burpee',
    'Nordic curl',
    'Back extension',
    'Cat-cow',
    'Atlas stone load',
    'Sandbag load',
  ],
  knee: ['Push-up', 'Plank', 'Side plank', 'Burpee', 'Dead bug', 'Turkish get-up', 'Walking lunge', 'Bulgarian split squat'],
}

export interface Trouble {
  what: string
  depth: number
  at: number
}
const body = (g: Group) => !g.startsWith('arm') && !g.startsWith('hand')
const clouds = new Map<Who, { figure: Figure; cloud: Cloud }>()
async function check(who: Who, name: string, shots: number): Promise<Trouble[]> {
  if (!clouds.has(who)) {
    const figure = await Figure.load(who)
    clouds.set(who, { figure, cloud: new Cloud(figure) })
  }
  const { figure, cloud } = clouds.get(who)!
  const m = motionFor(name)!
  const kit = new Kit(m.props)
  const worst = new Map<string, Trouble>()
  const add = (what: string, depth: number, at: number) => {
    if (depth > (worst.get(what)?.depth ?? 0)) worst.set(what, { what, depth, at })
  }
  const times = [...new Set([...m.stops, ...Array.from({ length: shots }, (_, i) => (i / shots) * m.seconds)])]
  const p = new THREE.Vector3()
  for (const t of times) {
    const now = m.pose(t)
    figure.rig.pose(now)
    kit.update(figure.rig)
    cloud.update()
    if (now.balanceBar) {
      const offset = (now.footL.at[2] + now.footR.at[2]) / 2 + 0.047
      for (const { prop, object } of kit.pieces()) {
        if (prop.kind !== 'barbell') continue
        const drift = Math.abs(object.position.z - offset)
        if (drift > 0.002) add('squat bar off its vertical path', drift, t)
        for (const side of ['L', 'R'] as const) {
          const hand = figure.rig.holds[side].at
          const gap = Math.hypot(hand.y - object.position.y, hand.z - object.position.z)
          if (gap > 0.001) add('hand off squat bar ' + side, gap, t)
        }
      }
    }
    const list = solids(kit)
    for (const [k, miss] of Object.entries(figure.rig.misses))
      if (miss > (m.props.some((x) => x.kind === 'barbell' || (x.kind !== 'line' && 'on' in x && x.on === 'hands')) ? 0.06 : 0.04))
        add(`${k} does not reach`, miss, t)
    const near = finder(cloud, () => true)
    // The shin and the foot belong together: a shin that is turned around looks like a leg put on backwards.
    for (const s of ['L', 'R'] as const) {
      const r = figure.rig
      const shin = r.rest
        .get(`lowerleg01${s}`)!
        .clone()
        .sub(r.rest.get(`foot${s}`)!)
        .normalize()
      const q = r
        .turn(`lowerleg01${s}`)
        .clone()
        .invert()
        .multiply(r.turn(`foot${s}`))
      const about = (2 * Math.atan2(shin.x * q.x + shin.y * q.y + shin.z * q.z, q.w) * 180) / Math.PI
      const twist = Math.abs(((about + 540) % 360) - 180)
      const bend = (2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180) / Math.PI
      if (twist > 35) add(`foot${s} is twisted ${Math.round(twist)} degrees on the leg`, twist / 100, t)
      else if (bend > 82) add(`ankle${s} is bent ${Math.round(bend)} degrees`, bend / 100, t)
    }
    for (const s of ['L', 'R'] as const) {
      const [hold, r] = [s === 'L' ? now.handL : now.handR, figure.rig]
      // A straight arm has to look straight on both bodies.
      if (hold.long && !hold.between && Math.hypot(...hold.long) >= 1) {
        const [a, b, c] = [r.at(`upperarm01${s}`), r.at(`lowerarm01${s}`), r.at(`wrist${s}`)]
        const bent = (b.clone().sub(a).angleTo(c.clone().sub(b)) * 180) / Math.PI
        if (bent > 22) add(`arm${s} is bent ${Math.round(bent)} degrees`, bent / 100, t)
      }
      // A palm that rests on the body has to touch it.
      if (hold.on && !hold.between && hold.on !== 'spine01' && hold.fingers) {
        const h = r.holds[s].at
        let gap = 9
        for (let i = 0; i < cloud.size; i++)
          if (body(cloud.group[i]!))
            gap = Math.min(gap, Math.hypot(cloud.at[3 * i]! - h.x, cloud.at[3 * i + 1]! - h.y, cloud.at[3 * i + 2]! - h.z))
        if (gap > 0.035) add(`hand${s} floats beside the body`, gap, t)
      }
    }
    const held = (s: Solid) => ('on' in s.prop && s.prop.on !== undefined) || s.prop.kind === 'barbell' || s.label === 'line'
    for (const s of list) {
      s.object.updateWorldMatrix(true, false)
      const inv = s.object.matrixWorld.clone().invert()
      const box = held(s)
      const nearHand = (q: THREE.Vector3) => Math.min(q.distanceTo(figure.rig.holds.L.at), q.distanceTo(figure.rig.holds.R.at)) < 0.1
      if (s.thin) {
        const [a, b] = [s.thin.from.clone().applyMatrix4(s.object.matrixWorld), s.thin.to.clone().applyMatrix4(s.object.matrixWorld)]
        const n = Math.ceil(a.distanceTo(b) / 0.015)
        for (let i = 0; i <= n; i++) {
          p.lerpVectors(a, b, i / n)
          const hit = near(p.x, p.y, p.z)
          if (!hit || hit.deep <= 0) continue
          const g = cloud.group[hit.i]!
          if (g.startsWith('hand') || nearHand(p)) continue
          if (hit.deep > 0.012) add(`${s.label} through ${cloud.bone[hit.i]}`, hit.deep, t)
        }
      }
      if (s.label === 'line') continue
      // Pads and the ground give way a little, hard things do not.
      const slack =
        s.prop.kind === 'box' || s.prop.kind === 'ball' || ('finish' in s.prop && (s.prop.finish === 'pad' || s.prop.finish === 'cloth'))
          ? 0.045
          : 0.025
      for (let i = 0; i < cloud.size; i++) {
        const g = cloud.group[i]!
        if (box && g.startsWith('hand')) continue
        p.set(cloud.at[3 * i]!, cloud.at[3 * i + 1]!, cloud.at[3 * i + 2]!)
        if (g.startsWith('hand') && (s.thin || nearHand(p))) continue
        p.applyMatrix4(inv)
        const d = s.deep(p)
        if (d > slack) add(`${s.label} in ${cloud.bone[i]}`, d, t)
      }
    }
    /* Limbs inside other parts. */
    /* Soft parts that touch press a few centimetres into each other in this model, where real skin would flatten. */
    const pairs: [string, (g: Group) => boolean, (g: Group) => boolean, number][] = (['L', 'R'] as const).flatMap((s) => {
      const o = s === 'L' ? 'R' : 'L'
      return [
        [`hand${s} in trunk`, (g) => g === `hand${s}`, (g) => g === 'trunk', 0.035],
        [`arm${s} in trunk`, (g) => g === `arm${s}`, (g) => g === 'trunk', 0.03],
        [`arm${s} in leg`, (g) => g === `arm${s}` || g === `hand${s}`, (g) => g.startsWith('leg'), 0.032],
        [`arm${s} in other arm`, (g) => g === `arm${s}` || g === `hand${s}`, (g) => g === `arm${o}` || g === `hand${o}`, 0.03],
        [`foot${s} in body`, (g) => g === `foot${s}`, (g) => g === 'trunk' || g === `leg${o}` || g === `foot${o}`, 0.03],
      ] as [string, (g: Group) => boolean, (g: Group) => boolean, number][]
    })
    pairs.push(['leg in other leg', (g) => g === 'legL', (g) => g === 'legR', 0.045])
    for (const [what, mine, theirs, slack] of pairs) {
      const look = finder(cloud, (i) => theirs(cloud.group[i]!))
      for (let i = 0; i < cloud.size; i += 2) {
        if (!mine(cloud.group[i]!)) continue
        const hit = look(cloud.at[3 * i]!, cloud.at[3 * i + 1]!, cloud.at[3 * i + 2]!)
        if (hit && hit.deep > slack) add(`${what} (${cloud.bone[hit.i]})`, hit.deep, t)
      }
    }
    /* The ground and everything that stands on it. */
    const stands = list.filter(
      (s) =>
        (s.prop.kind === 'box' || s.prop.kind === 'ball' || s.label === 'tube') && (!held(s) || ('on' in s.prop && s.prop.on === 'root')),
    )
    const inv = stands.map((s) => s.object.matrixWorld.clone().invert())
    const gap = (i: number) => {
      const y = cloud.at[3 * i + 1]!
      let g = y
      stands.forEach((s, k) => {
        p.set(cloud.at[3 * i]!, y, cloud.at[3 * i + 2]!).applyMatrix4(inv[k]!)
        g = Math.min(g, -s.deep(p))
      })
      return g
    }
    const hips = (['L', 'R'] as const).map((x) => figure.rig.at(`upperleg02${x}`))
    const nearHip = (i: number) =>
      hips.some((h) => Math.hypot(cloud.at[3 * i]! - h.x, cloud.at[3 * i + 1]! - h.y, cloud.at[3 * i + 2]! - h.z) < 0.15)
    let [free, trunk] = [9, 9]
    const knee = { L: 9, R: 9 }
    for (let i = 0; i < cloud.size; i++) {
      const g = cloud.group[i]!
      const y = cloud.at[3 * i + 1]!
      if (y < -0.03) add(`${cloud.bone[i]} below the floor`, -y, t)
      const d = gap(i)
      free = Math.min(free, d)
      if (g === 'trunk' || (cloud.bone[i]!.startsWith('upperleg02') && nearHip(i))) trunk = Math.min(trunk, d)
      if (/^lowerleg|^upperleg02/.test(cloud.bone[i]!))
        knee[cloud.bone[i]!.at(-1) as 'L' | 'R'] = Math.min(knee[cloud.bone[i]!.at(-1) as 'L' | 'R'], d)
    }
    if (free > 0.035 && !AIR.floats.includes(name)) add('floats', free, t)
    if (trunk > 0.025 && trunk < 0.09 && !AIR.trunk.includes(name)) add('trunk hovers', trunk, t)
    for (const s of ['L', 'R'] as const)
      if (!AIR.knee.includes(name) && knee[s] > 0.025 && knee[s] < 0.09 && figure.rig.at(`lowerleg01${s}`).y < 0.3)
        add(`knee${s} hovers`, knee[s], t)
  }
  kit.dispose()
  return [...worst.values()].sort((a, b) => b.depth - a.depth)
}
export interface Check {
  check: typeof check
}
;(window as unknown as Check).check = check
