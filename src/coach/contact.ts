import * as THREE from 'three'
import type { Side } from './rig.ts'

/** Position in the same space as the joints, including the GLB's per-mesh quantisation transform. */
export function surface(m: THREE.SkinnedMesh, i: number, point: THREE.Vector3) {
  return m.applyBoneTransform(i, point.fromBufferAttribute(m.geometry.getAttribute('position'), i)).applyMatrix4(m.matrixWorld)
}

/** The shoe's sole is stiff across the heel and bends at the ball. Shin weights on
 * the outsole otherwise pull the heel through the floor as the knee travels forward. */
export class Soles {
  private bottom: Record<Side, number[]> = { L: [], R: [] }
  private shoe: THREE.SkinnedMesh
  constructor(shoe: THREE.SkinnedMesh) {
    this.shoe = shoe
    const g = shoe.geometry,
      positions = g.getAttribute('position'),
      joints = g.getAttribute('skinIndex'),
      weights = g.getAttribute('skinWeight')
    const point = new THREE.Vector3()
    const feet = Object.fromEntries(shoe.skeleton.bones.map((b, i) => [b.name, i]))
    for (let i = 0; i < positions.count; i++) {
      const { x, y } = surface(shoe, i, point)
      if (y > 0.068) continue
      const side = x > 0 ? 'L' : 'R'
      this.bottom[side].push(i)
      const foot = feet['foot' + side]!
      for (let j = 0; j < 4; j++) {
        if (weights.getComponent(i, j) && shoe.skeleton.bones[joints.getComponent(i, j)]!.name.startsWith('lowerleg')) {
          joints.setComponent(i, j, foot)
        }
      }
    }
  }
  lowest(side: Side) {
    const point = new THREE.Vector3()
    let y = Infinity
    for (const i of this.bottom[side]) y = Math.min(y, surface(this.shoe, i, point).y)
    return y
  }
}
