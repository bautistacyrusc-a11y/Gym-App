import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Figure, studio } from './figure.ts'
import type { Lit } from './lit.ts'
import type { Motion } from './motion.ts'
import { Kit } from './props.ts'

const FOV = 26
const around = (view: number, tilt: number) => {
  const [a, b] = [(view * Math.PI) / 180, (tilt * Math.PI) / 180]
  return new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b))
}
/**
 * A camera position from which the whole movement fits the picture. A smaller person looks smaller, because the camera
 * stays as far away as it would be for the taller one.
 */
export function frameOf({ rig, size, top }: Figure, kit: Kit, m: Motion, aspect: number, view = m.view) {
  const points: THREE.Vector3[] = []
  const ends: THREE.Vector3[] = []
  const bars = kit.pieces().filter(({ prop }) => prop.kind === 'barbell')
  for (let i = 0; i < 14; i++) {
    rig.pose(m.pose((i / 14) * m.seconds))
    if (bars.length) {
      kit.update(rig)
      for (const { object, prop } of bars) {
        if (prop.kind !== 'barbell') continue
        for (const k of [-1, 1]) ends.push(new THREE.Vector3((k * (prop.length ?? 2.1)) / 2, 0, 0).applyMatrix4(object.matrixWorld))
      }
    }
    points.push(...rig.joints().map((p) => p.clone()))
    // The top of the head and the soles lie beyond the last joints.
    points.push(rig.carry('head', [0, top, 0.03]))
    for (const h of [rig.holds.L.at, rig.holds.R.at]) points.push(h.clone())
  }
  kit.update(rig)
  const box = new THREE.Box3().setFromPoints(points).expandByScalar(0.07)
  const target = box.getCenter(new THREE.Vector3())
  const dir = around(view, m.tilt)
  const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize()
  const up = new THREE.Vector3().crossVectors(dir, right)
  const t = Math.tan((FOV / 2) * (Math.PI / 180))
  let far = 1.6
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        const p = new THREE.Vector3(x, y, z).sub(target)
        far = Math.max(far, p.dot(dir) + Math.abs(p.dot(up)) / t, p.dot(dir) + Math.abs(p.dot(right)) / (t * aspect))
      }
  // Frame the shaft at the chosen angle without enlarging the side view to a full bar width.
  for (const end of ends) {
    const p = end.sub(target)
    far = Math.max(far, p.dot(dir) + (Math.abs(p.dot(right)) + 0.05) / (t * aspect))
  }
  // Moving the camera out from the floor's centre draws the same picture as shrinking everything toward it.
  const position = target.clone().addScaledVector(dir, far).divideScalar(size)
  return { target: target.divideScalar(size), position }
}

/** The head, large in the picture. */
function closeUp({ rig }: Figure, m: Motion, time: number, view: number) {
  rig.pose(m.pose(time))
  const target = rig.carry('head', [0, 1.63, 0.02]).clone()
  return { target, position: target.clone().addScaledVector(around(view, 2), 1.25) }
}

/** Plays one movement in a canvas. Draws only while it plays or is turned. */
export class Player {
  private canvas: HTMLCanvasElement
  private figure: Figure
  private motion: Motion
  private o: { onCue: (text: string) => void; onLost: () => void; onTurn: () => void }
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.05, 30)
  private controls: OrbitControls
  private kit: Kit
  private observer: ResizeObserver
  private seen: IntersectionObserver
  private visible = true
  private queued = 0
  private last = 0
  private gone = false
  private turned = false
  private angle: number
  private near = false
  time: number
  playing = false
  private speed = 1

  constructor(
    canvas: HTMLCanvasElement,
    figure: Figure,
    motion: Motion,
    o: { onCue: (text: string) => void; onLost: () => void; onTurn: () => void },
  ) {
    this.canvas = canvas
    this.figure = figure
    this.motion = motion
    this.o = o
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    studio(this.scene, this.renderer)
    this.kit = new Kit(motion.props)
    this.scene.add(figure.rig.root, this.kit.root)
    this.time = motion.still
    this.angle = motion.view
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.enablePan = false
    this.controls.enableZoom = false
    this.controls.enableDamping = false
    this.controls.minPolarAngle = 0.5
    this.controls.maxPolarAngle = 1.62
    this.controls.addEventListener('change', this.request)
    this.controls.addEventListener('start', () => {
      this.turned = true
      this.o.onTurn()
    })
    // One finger still scrolls the page up and down. Sideways turns the figure.
    canvas.style.touchAction = 'pan-y'
    canvas.addEventListener('webglcontextlost', this.lost)
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(canvas.parentElement!)
    this.seen = new IntersectionObserver(([e]) => {
      this.visible = Boolean(e?.isIntersecting)
      if (this.visible) this.request()
    })
    this.seen.observe(canvas)
    this.resize()
  }
  light(lit: Lit, foot?: 'primary' | 'assisting') {
    this.figure.light(lit, foot)
    this.request()
  }
  /** 1 is the normal speed. */
  pace(speed: number) {
    this.speed = speed
  }
  /** Shows another body or movement in the same view, without a new download of everything. */
  change(motion: Motion, figure?: Figure) {
    if (figure) {
      this.scene.remove(this.figure.rig.root)
      this.figure.dispose()
      this.figure = figure
      this.scene.add(figure.rig.root)
    }
    if (motion !== this.motion) {
      if (motion.view !== this.motion.view) this.turned = false
      this.scene.remove(this.kit.root)
      this.kit.dispose()
      this.kit = new Kit(motion.props)
      this.scene.add(this.kit.root)
      this.motion = motion
      this.time = motion.still
      this.angle = motion.view
    }
    if (!this.turned) this.place()
    this.request()
  }
  play(on: boolean) {
    this.playing = on
    this.last = 0
    this.request()
  }
  /** Moves the camera to an angle around the body. */
  look(view: number, near = false) {
    this.angle = view
    this.near = near
    this.turned = false
    this.place()
  }
  private place() {
    const f = this.near
      ? closeUp(this.figure, this.motion, this.time, this.angle)
      : frameOf(this.figure, this.kit, this.motion, this.camera.aspect, this.angle)
    this.controls.target.copy(f.target)
    this.camera.position.copy(f.position)
    this.controls.update()
    this.request()
  }
  private resize() {
    const box = this.canvas.parentElement!
    const [w, h] = [box.clientWidth, box.clientHeight]
    if (!w || !h || this.gone) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    if (!this.turned) this.place()
    this.request()
  }
  private request = () => {
    if (!this.queued && !this.gone) this.queued = requestAnimationFrame(this.frame)
  }
  private frame = (now: number) => {
    this.queued = 0
    if (this.gone || !this.visible) return
    if (this.playing) {
      // Thirty pictures a second are smooth enough and leave the phone time for everything else.
      if (this.last && now - this.last < 30) return this.request()
      if (this.last) this.time = (this.time + (Math.min(150, now - this.last) / 1000) * this.speed) % this.motion.seconds
      this.last = now
    }
    this.draw()
    if (this.playing) this.request()
  }
  draw() {
    this.figure.rig.pose(this.motion.pose(this.time))
    this.kit.update(this.figure.rig)
    this.renderer.render(this.scene, this.camera)
    this.o.onCue([...this.motion.cues].reverse().find((c) => c.at <= this.time)?.text ?? this.motion.cues.at(-1)?.text ?? '')
  }
  private lost = (e: Event) => {
    e.preventDefault()
    this.o.onLost()
  }
  dispose() {
    this.gone = true
    cancelAnimationFrame(this.queued)
    this.observer.disconnect()
    this.seen.disconnect()
    this.controls.dispose()
    this.canvas.removeEventListener('webglcontextlost', this.lost)
    this.kit.dispose()
    this.figure.dispose()
    this.renderer.dispose()
    // Phones allow only a few graphics views at a time, so this one is given back at once.
    this.renderer.forceContextLoss()
  }
}
