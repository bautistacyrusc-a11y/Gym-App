/** Used while making movements: draws stops of the named exercises next to each other and lists what cannot be reached. */
import * as THREE from 'three'
import { Figure, studio, type Who } from '../../src/coach/figure.ts'
import { motionFor } from '../../src/coach/moves.ts'
import { Kit } from '../../src/coach/props.ts'
import { frameOf } from '../../src/coach/player.ts'

export async function sheet(
  canvas: HTMLCanvasElement,
  names: string[],
  cols: number,
  w: number,
  h: number,
  shots: number,
  who: Who = 'man',
) {
  const f = await Figure.load(who)
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  r.setSize(cols * w, Math.ceil((names.length * shots) / cols) * h)
  r.autoClear = false
  r.setScissorTest(true)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#10181a')
  studio(scene, r)
  scene.add(f.rig.root)
  const camera = new THREE.PerspectiveCamera(26, w / h, 0.05, 30)
  const bad: string[] = []
  names.forEach((name, n) => {
    const m = motionFor(name)!
    const kit = new Kit(m.props)
    scene.add(kit.root)
    const worst: Record<string, number> = {}
    let stop = 0
    for (const t of m.stops) {
      f.rig.pose(m.pose(t))
      stop++
      for (const [k, v] of Object.entries(f.rig.misses)) if (v > 0.03) worst[`${stop}${k}`] = v
    }
    const off = Object.entries(worst).filter((x) => !x[0].endsWith('handR') || !(x[0].replace('handR', 'handL') in worst))
    if (off.length) bad.push(`${name}: ${off.map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' ')}`)
    const view = frameOf(f.rig, kit, m, w / h)
    for (let i = 0; i < shots; i++) {
      f.rig.pose(m.pose((m.still + (i * m.seconds) / shots) % m.seconds))
      kit.update(f.rig)
      camera.position.copy(view.position)
      camera.lookAt(view.target)
      const k = n * shots + i
      const [x, y] = [(k % cols) * w, r.domElement.height - (Math.floor(k / cols) + 1) * h]
      r.setViewport(x, y, w, h)
      r.setScissor(x, y, w, h)
      r.clear()
      r.render(scene, camera)
    }
    scene.remove(kit.root)
    kit.dispose()
  })
  return bad
}
