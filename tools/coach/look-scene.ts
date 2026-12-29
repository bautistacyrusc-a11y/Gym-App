import * as THREE from 'three'
import { Figure, studio, type Who } from '../../src/coach/figure.ts'
import { litOf } from '../../src/coach/lit.ts'
import { motionFor } from '../../src/coach/moves.ts'
import { Kit } from '../../src/coach/props.ts'
import { frameOf } from '../../src/coach/player.ts'
/** shots: [name, time 0..1 or -1 for still, view angle, focus '' | 'L' | 'R', tilt] */
async function look(
  who: Who,
  shots: [string, number, number, string, number][],
  cols: number,
  w: number,
  h: number,
  lit?: { roles: Record<string, [string, 'primary' | 'assisting'][]>; muscles: { id: string; region: string }[] },
) {
  const f = await Figure.load(who)
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  r.setSize(cols * w, Math.ceil(shots.length / cols) * h)
  r.setScissorTest(true)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#26363a')
  studio(scene, r)
  scene.add(f.rig.root)
  const cam = new THREE.PerspectiveCamera(26, w / h, 0.05, 30)
  shots.forEach(([name, p, view, focus, tilt], k) => {
    const m = motionFor(name)!
    if (lit?.roles[name]) {
      const l = litOf(new Map(lit.roles[name]), lit.muscles)
      f.light(l.lit, l.foot)
    }
    const kit = new Kit(m.props)
    scene.add(kit.root)
    const v = frameOf(f.rig, kit, m, w / h, view === -999 ? undefined : view)
    const loops = m.cues.length
    f.rig.pose(
      m.pose(p < 0 ? m.still : p > 1 ? p - 1 : (p * m.seconds) / (name.startsWith('Run') ? loops * 2 : name === 'Walk' ? loops : 1)),
    )
    kit.update(f.rig)
    if (focus) {
      const t = f.rig.holds[focus as 'L' | 'R'].at
      const [a, b] = [(view * Math.PI) / 180, (tilt * Math.PI) / 180]
      cam.position
        .set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b))
        .multiplyScalar(0.85)
        .add(t)
      cam.lookAt(t)
    } else {
      cam.position.copy(v.position)
      cam.lookAt(v.target)
    }
    const [x, y] = [(k % cols) * w, r.domElement.height - (Math.floor(k / cols) + 1) * h]
    r.setViewport(x, y, w, h)
    r.setScissor(x, y, w, h)
    r.render(scene, cam)
    scene.remove(kit.root)
    kit.dispose()
  })
  return r.domElement.toDataURL('image/png')
}
;(window as unknown as { look: typeof look }).look = look
