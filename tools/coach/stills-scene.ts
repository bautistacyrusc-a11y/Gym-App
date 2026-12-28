/** Runs in the browser for stills.ts and draws one exercise at its most telling moment. */
import * as THREE from 'three'
import { Figure, studio } from '../../src/coach/figure.ts'
import { litOf } from '../../src/coach/lit.ts'
import { motionFor } from '../../src/coach/moves.ts'
import { frameOf } from '../../src/coach/player.ts'
import { Kit } from '../../src/coach/props.ts'
import type { Role } from '../../src/data/types.ts'

export interface Stills {
  stills: { shoot(name: string, roles: [string, Role][], muscles: { id: string; region: string }[]): string }
}
const SIZE = 640
const figure = await Figure.load()
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
renderer.setSize(SIZE, SIZE)
const scene = new THREE.Scene()
studio(scene)
scene.add(figure.rig.root)
const camera = new THREE.PerspectiveCamera(26, 1, 0.05, 30)
;(window as unknown as Stills).stills = {
  shoot(name, roles, muscles) {
    const motion = motionFor(name)
    if (!motion) throw new Error(`${name} has no movement.`)
    const kit = new Kit(motion.props)
    scene.add(kit.root)
    const view = frameOf(figure.rig, kit, motion, 1)
    const { lit, foot } = litOf(new Map(roles), muscles)
    figure.light(lit, foot)
    figure.rig.pose(motion.pose(motion.still))
    kit.update(figure.rig)
    camera.position.copy(view.position)
    camera.lookAt(view.target)
    renderer.render(scene, camera)
    scene.remove(kit.root)
    kit.dispose()
    return renderer.domElement.toDataURL('image/png')
  },
}
