/** Runs in the browser for stills.ts and draws one exercise at its most telling moment. */
import * as THREE from 'three'
import { Figure, studio } from '../../src/coach/figure.ts'
import { litOf } from '../../src/coach/lit.ts'
import { STANDING } from '../../src/coach/motion.ts'
import { motionFor } from '../../src/coach/moves.ts'
import { frameOf } from '../../src/coach/player.ts'
import { Kit } from '../../src/coach/props.ts'
import type { Role } from '../../src/data/types.ts'

type Sided = { id: string; region: string }
/** Where to look for a part of the body: height, width of the picture in metres and the angle around it. */
export type Look = [height: number, width: number, angle: number]
export interface Stills {
  stills: {
    shoot(name: string, roles: [string, Role][], muscles: Sided[]): string
    part(ids: string[], muscles: Sided[], look: Look): string
  }
}
const SIZE = 640
const who = new URLSearchParams(location.search).get('who') === 'woman' ? 'woman' : 'man'
const figure = await Figure.load(who)
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
renderer.setSize(SIZE, SIZE)
const scene = new THREE.Scene()
studio(scene, renderer)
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
  part(ids, muscles, [height, width, angle]) {
    const { lit, foot } = litOf(new Map(ids.map((id) => [id, 'primary'])), muscles)
    figure.light(lit, foot)
    figure.rig.pose(STANDING)
    const a = (angle * Math.PI) / 180
    const away = width / 2 / Math.tan((camera.fov * Math.PI) / 360)
    camera.position.set(Math.sin(a) * away, height, Math.cos(a) * away)
    camera.lookAt(0, height, 0)
    renderer.render(scene, camera)
    return renderer.domElement.toDataURL('image/png')
  },
}
