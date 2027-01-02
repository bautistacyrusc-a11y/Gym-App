import * as THREE from 'three'
import { weld } from './cloth.ts'
import { surface } from './contact.ts'
import type { Rig, Side } from './rig.ts'

type Areas = Record<string, string>
type ReadArea = (area: string, visit: (vertex: number, weight: number) => void) => void
type Kind = 'elbow' | 'shoulder' | 'knee' | 'ankle'
const smooth = THREE.MathUtils.smoothstep

/** Small pose-space corrections for the visible muscle bellies. These are
 * silhouette changes, not estimates of force, activation or mass in kg. `much` is lower when fat covers the muscles. */
export function muscleVolume(rig: Rig, areas: Areas, read: ReadArea, much = 1) {
  const skin = rig.meshes.get('skin')!
  const g = skin.geometry
  const { spot, edges } = weld(g)
  const n = edges.length
  const at = g.getAttribute('position')
  const positions = Array.from({ length: at.count }, (_, i) => surface(skin, i, new THREE.Vector3()))
  const indices = g.index!
  // Average the face normals across UV splits. Keep the artist's normals as
  // the base, and add only the difference caused by the changing contour.
  const normals = (points: THREE.Vector3[]) => {
    const sum = Array.from({ length: n }, () => new THREE.Vector3())
    const a = new THREE.Vector3(),
      b = new THREE.Vector3()
    for (let i = 0; i < indices.count; i += 3) {
      const x = indices.getX(i),
        y = indices.getX(i + 1),
        z = indices.getX(i + 2)
      a.subVectors(points[y]!, points[x]!).cross(b.subVectors(points[z]!, points[x]!))
      sum[spot[x]!]!.add(a)
      sum[spot[y]!]!.add(a)
      sum[spot[z]!]!.add(a)
    }
    return sum.map((v) => v.normalize())
  }
  const base = normals(positions)
  // Meshopt stores coordinates normalized to each mesh. Convert metres back to vertex units.
  const scale = new THREE.Vector3().setFromMatrixScale(skin.skeleton.boneInverses[0]!).x
  const targets: { side: Side; kind: Kind }[] = []
  const shape = (side: Side, kind: Kind, patterns: [RegExp, number][], from: string, to: string, peak: number, radius: number) => {
    const a = rig.rest.get(from + side)!,
      axis = rig.rest
        .get(to + side)!
        .clone()
        .sub(a)
    const len2 = axis.lengthSq()
    let amount = new Float32Array(n)
    const suffix = side === 'L' ? '|left' : '|right'
    for (const [name, area] of Object.entries(areas)) {
      if (!name.endsWith(suffix)) continue
      const gain = patterns.find(([test]) => test.test(name))?.[1]
      if (!gain) continue
      read(area, (i, w) => {
        const t = positions[i]!.clone().sub(a).dot(axis) / len2
        const envelope = 1 - smooth(Math.abs(t - peak), 0, radius)
        const value = (gain * envelope * w) / 255
        const j = spot[i]!
        if (Math.abs(value) > Math.abs(amount[j]!)) amount[j] = value
      })
    }
    // No creases at borders between adjacent territories, or at texture seams.
    for (let pass = 0; pass < 3; pass++) {
      const next = new Float32Array(n)
      for (let i = 0; i < n; i++) {
        const adj = edges[i]!
        let total = 0
        for (const k of adj) total += amount[k]!
        next[i] = 0.45 * amount[i]! + (0.55 * total) / (adj.length || 1)
      }
      amount = next
    }
    const dx = new Float32Array(at.count * 3),
      dn = new Float32Array(at.count * 3)
    const moved = positions.map((point, i) => {
      const j = spot[i]!
      const d = base[j]!.clone().multiplyScalar(amount[j]!)
      d.clone()
        .multiplyScalar(1 / scale)
        .toArray(dx, 3 * i)
      return point.clone().add(d)
    })
    const changed = normals(moved)
    const diff = changed.map((v, i) => v.sub(base[i]!))
    for (let i = 0; i < at.count; i++) diff[spot[i]!]!.toArray(dn, i * 3)
    g.morphAttributes.position!.push(new THREE.BufferAttribute(dx, 3))
    g.morphAttributes.normal!.push(new THREE.BufferAttribute(dn, 3))
    targets.push({ side, kind })
  }
  g.morphTargetsRelative = true
  g.morphAttributes.position = []
  g.morphAttributes.normal = []
  for (const side of ['L', 'R'] as const) {
    shape(
      side,
      'elbow',
      [
        [/^biceps-brachii|^brachialis/, 0.011],
        [/^triceps-brachii/, -0.0035],
      ],
      'upperarm01',
      'lowerarm01',
      0.49,
      0.49,
    )
    shape(side, 'shoulder', [[/^deltoid-/, 0.007]], 'upperarm01', 'lowerarm01', 0.09, 0.43)
    shape(side, 'knee', [[/^vastus-|^rectus-femoris/, 0.005]], 'upperleg02', 'lowerleg01', 0.69, 0.33)
    shape(side, 'ankle', [[/^gastrocnemius|^soleus/, 0.007]], 'lowerleg01', 'foot', 0.33, 0.32)
  }
  skin.updateMorphTargets()
  return () => {
    const v = new THREE.Vector3(),
      u = new THREE.Vector3()
    const angle = (a: string, b: string, c: string) => v.subVectors(rig.at(b), rig.at(a)).angleTo(u.subVectors(rig.at(c), rig.at(b)))
    targets.forEach(({ side: s, kind }, index) => {
      let t: number
      if (kind === 'elbow') t = smooth(angle('upperarm01' + s, 'lowerarm01' + s, 'wrist' + s), 0.15, 2.2)
      else if (kind === 'shoulder') {
        v.subVectors(rig.at('lowerarm01' + s), rig.at('upperarm01' + s))
        u.set(0, -1, 0).applyQuaternion(rig.turn('spine01'))
        t = smooth(v.angleTo(u), 0.1, 1.7)
      } else if (kind === 'knee') t = 1 - smooth(angle('upperleg02' + s, 'lowerleg01' + s, 'foot' + s), 0.2, 1.85)
      else t = 1 - smooth(angle('lowerleg01' + s, 'foot' + s, 'toe1-1' + s), 0.65, 1.62)
      skin.morphTargetInfluences![index] = t * much
    })
  }
}
