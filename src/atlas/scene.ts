import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { Role } from '../data/types.ts'

export type Side = 'left' | 'right' | 'midline'
export interface AtlasView {
  /** Muscle ids currently selected, limited to one side when side is set. */
  selected: Set<string>
  side: Side | null
  roles: Map<string, Role>
  /** 1 shows everything, 2 hides superficial muscles, 3 shows only deep ones. */
  depth: number
  hidden: Set<string>
  isolate: boolean
  dark: boolean
}
export type Snap = 'front' | 'back' | 'left' | 'right'
interface Options {
  canvas: HTMLCanvasElement
  labels: { left: HTMLElement; right: HTMLElement }
  layers: Map<string, number>
  calm: boolean
  onPick: (muscle: string | null, side: Side | null) => void
  onLost: () => void
  /** The body was turned by hand, so it no longer faces a fixed side. */
  onTurn: () => void
}

const CENTER = new THREE.Vector3(0, 0.86, 0)
const HOME = 4.1

/** Camera, picking and highlighting. Draws a frame only when something changed. */
export class AtlasScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(26, 1, 0.05, 20)
  private controls: OrbitControls
  private meshes: { mesh: THREE.Mesh; muscle: string; side: Side; outline: THREE.Mesh | null }[] = []
  private skeleton: THREE.Mesh | null = null
  private queued = 0
  private disposed = false
  private view: AtlasView | null = null
  private flight: { from: THREE.Vector3; to: THREE.Vector3; target0: THREE.Vector3; target1: THREE.Vector3; t0: number } | null = null
  private observer: ResizeObserver
  private o: Options
  private mats = {
    base: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    primary: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    assisting: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    bone: new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }),
    outline: new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: { color: { value: new THREE.Color() }, size: { value: new THREE.Vector2(1, 1) }, width: { value: 2.5 } },
      vertexShader: `uniform vec2 size; uniform float width;
        void main() {
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          vec2 n = normalize((projectionMatrix * vec4(normalize(normalMatrix * normal), 0.0)).xy + 1e-6);
          p.xy += n * width * 2.0 / size * p.w;
          gl_Position = p;
        }`,
      fragmentShader: 'uniform vec3 color; void main() { gl_FragColor = vec4(color, 1.0); }',
    }),
  }

  constructor(o: Options) {
    this.o = o
    this.renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x9a9a94, 2.3))
    const key = new THREE.DirectionalLight(0xffffff, 2.3)
    key.position.set(-1.2, 1.6, 2.2)
    this.camera.add(key)
    this.scene.add(this.camera)
    this.controls = new OrbitControls(this.camera, o.canvas)
    this.controls.enableDamping = !o.calm
    this.controls.dampingFactor = 0.12
    this.controls.minDistance = 0.35
    this.controls.maxDistance = 6
    this.controls.zoomSpeed = 0.9
    this.controls.addEventListener('change', this.request)
    this.controls.addEventListener('start', () => {
      this.flight = null
      this.o.onTurn()
    })
    this.home('front', false)
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(o.canvas.parentElement!)
    o.canvas.addEventListener('pointerdown', this.down)
    o.canvas.addEventListener('pointerup', this.up)
    o.canvas.addEventListener('pointercancel', this.cancel)
    o.canvas.addEventListener('webglcontextlost', this.lost)
    this.resize()
  }

  async load(url: string, bytes: number, onProgress: (fraction: number) => void) {
    const res = await fetch(url)
    if (!res.ok || !res.body) throw new Error(`The model could not be downloaded (${res.status}).`)
    const chunks: Uint8Array<ArrayBuffer>[] = []
    let got = 0
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      got += value.length
      onProgress(Math.min(1, got / bytes))
    }
    if (this.disposed) return
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    const gltf = await loader.parseAsync(await new Blob(chunks).arrayBuffer(), '')
    if (this.disposed) return
    gltf.scene.updateMatrixWorld(true)
    gltf.scene.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      // Extras may sit on the mesh or on the parent node, depending on quantization.
      const data = { ...mesh.parent?.userData, ...mesh.userData } as { muscle?: string; side?: Side; kind?: string }
      if (data.kind === 'skeleton') {
        mesh.material = this.mats.bone
        this.skeleton = mesh
      } else if (data.muscle && data.side) {
        mesh.material = this.mats.base
        this.meshes.push({ mesh, muscle: data.muscle, side: data.side, outline: null })
      }
    })
    if (!this.meshes.length) throw new Error('The model file has no muscles in it.')
    this.scene.add(gltf.scene)
    if (this.view) this.apply(this.view)
    this.request()
  }

  get stats() {
    return { meshes: this.meshes.length, triangles: this.renderer.info.render.triangles, calls: this.renderer.info.render.calls }
  }

  apply(view: AtlasView) {
    this.view = view
    this.mats.base.color.set(view.dark ? '#8b9596' : '#cfd6d6')
    this.mats.bone.color.set(view.dark ? '#5e6869' : '#eef1f0')
    this.mats.primary.color.set(view.dark ? '#4ef1dc' : '#00a392')
    this.mats.assisting.color.set(view.dark ? '#b79af0' : '#8259cf')
    this.mats.outline.uniforms.color!.value.set(view.dark ? '#ffffff' : '#0d1416')
    const focus = view.selected.size > 0 || view.roles.size > 0
    for (const m of this.meshes) {
      const selected = view.selected.has(m.muscle) && (!view.side || m.side === view.side || m.side === 'midline')
      const role = view.roles.get(m.muscle)
      const lit = selected || role !== undefined
      m.mesh.material = selected || role === 'primary' ? this.mats.primary : role === 'assisting' ? this.mats.assisting : this.mats.base
      const layer = this.o.layers.get(m.muscle) ?? 1
      m.mesh.visible = lit || (!view.hidden.has(m.muscle) && layer >= view.depth && !(view.isolate && focus))
      if (selected && !m.outline) {
        m.outline = new THREE.Mesh(m.mesh.geometry, this.mats.outline)
        m.mesh.add(m.outline)
      } else if (!selected && m.outline) {
        m.mesh.remove(m.outline)
        m.outline = null
      }
    }
    this.request()
  }

  /** Turns the camera to the side of the body where the selection sits. */
  focus() {
    const v = this.view
    if (!v?.selected.size) return
    const box = new THREE.Box3()
    for (const m of this.meshes)
      if (v.selected.has(m.muscle) && (!v.side || m.side === v.side || m.side === 'midline')) box.expandByObject(m.mesh)
    if (box.isEmpty()) return
    const c = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3()).length()
    const dir = new THREE.Vector3(c.x * 1.6, 0, c.z >= -0.005 ? 0.25 : -0.25).normalize()
    dir.y = 0.08
    this.fly(c, c.clone().addScaledVector(dir.normalize(), THREE.MathUtils.clamp(size * 3.4, 0.7, HOME)))
  }

  home(view: Snap, animate = true) {
    const dir = { front: [0, 0, 1], back: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0] }[view] as [number, number, number]
    this.fly(CENTER, CENTER.clone().addScaledVector(new THREE.Vector3(...dir), HOME), animate)
  }

  zoom(factor: number) {
    const offset = this.camera.position.clone().sub(this.controls.target)
    offset.setLength(THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance))
    this.fly(this.controls.target.clone(), this.controls.target.clone().add(offset))
  }
  orbit(degrees: number) {
    const offset = this.camera.position.clone().sub(this.controls.target)
    offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(degrees))
    this.fly(this.controls.target.clone(), this.controls.target.clone().add(offset))
  }

  private fly(target: THREE.Vector3, position: THREE.Vector3, animate = true) {
    if (!animate || this.o.calm) {
      this.flight = null
      this.controls.target.copy(target)
      this.camera.position.copy(position)
      this.controls.update()
    } else
      this.flight = {
        from: this.camera.position.clone(),
        to: position,
        target0: this.controls.target.clone(),
        target1: target.clone(),
        t0: performance.now(),
      }
    this.request()
  }

  private request = () => {
    if (!this.queued && !this.disposed) this.queued = requestAnimationFrame(this.frame)
  }
  private frame = (now: number) => {
    this.queued = 0
    if (this.disposed) return
    const f = this.flight
    if (f) {
      const t = Math.min(1, (now - f.t0) / 420)
      const e = 1 - (1 - t) ** 3
      const target = f.target0.clone().lerp(f.target1, e)
      const a = new THREE.Spherical().setFromVector3(f.from.clone().sub(f.target0))
      const b = new THREE.Spherical().setFromVector3(f.to.clone().sub(f.target1))
      // Orbit around the body instead of cutting through it, along the shorter way.
      const turn = THREE.MathUtils.euclideanModulo(b.theta - a.theta + Math.PI, Math.PI * 2) - Math.PI
      const at = new THREE.Spherical(THREE.MathUtils.lerp(a.radius, b.radius, e), THREE.MathUtils.lerp(a.phi, b.phi, e), a.theta + turn * e)
      this.controls.target.copy(target)
      this.camera.position.setFromSpherical(at).add(target)
      if (t < 1) this.request()
      else this.flight = null
    }
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
    this.placeLabel(this.o.labels.left, 0.44)
    this.placeLabel(this.o.labels.right, -0.44)
  }

  /** The labels are tied to the body, so "Left" stays on the anatomical left from every angle. */
  private placeLabel(el: HTMLElement, x: number) {
    const p = new THREE.Vector3(x, 1.12, 0).project(this.camera)
    const w = this.o.canvas.clientWidth
    const h = this.o.canvas.clientHeight
    const px = THREE.MathUtils.clamp(((p.x + 1) / 2) * w, 26, w - 26)
    const py = THREE.MathUtils.clamp(((1 - p.y) / 2) * h, 14, h - 14)
    el.style.left = `${px}px`
    el.style.top = `${py}px`
  }

  private resize() {
    const box = this.o.canvas.parentElement!
    const w = box.clientWidth
    const h = box.clientHeight
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.mats.outline.uniforms.size!.value.set(w, h)
    this.camera.aspect = w / h
    // Keep the whole figure in view on narrow screens.
    this.camera.fov = w / h < 0.5 ? 34 : 26
    this.camera.updateProjectionMatrix()
    this.request()
  }

  private start: { x: number; y: number; t: number; id: number } | null = null
  private down = (e: PointerEvent) => {
    this.start = this.start ? null : { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }
  }
  private up = (e: PointerEvent) => {
    const s = this.start
    this.start = null
    if (!s || s.id !== e.pointerId || Math.hypot(e.clientX - s.x, e.clientY - s.y) > 7 || performance.now() - s.t > 600) return
    const r = this.o.canvas.getBoundingClientRect()
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera)
    // The raycaster ignores visibility, so only pass what is on screen.
    const shown = this.meshes.filter((m) => m.mesh.visible)
    const hit = ray.intersectObjects([...shown.map((m) => m.mesh), ...(this.skeleton ? [this.skeleton] : [])], false)[0]
    const found = hit && shown.find((m) => m.mesh === hit.object)
    this.o.onPick(found?.muscle ?? null, found?.side ?? null)
  }
  private cancel = () => {
    this.start = null
  }
  private lost = (e: Event) => {
    e.preventDefault()
    this.o.onLost()
  }

  /** Screen position of a structure's visible surface, for automated checks. */
  locate(muscle: string, side: Side): { x: number; y: number } | null {
    const m = this.meshes.find((k) => k.muscle === muscle && k.side === side)
    if (!m) return null
    this.camera.updateMatrixWorld()
    const shown = this.meshes.filter((k) => k.mesh.visible).map((k) => k.mesh)
    const pos = m.mesh.geometry.getAttribute('position')
    const r = this.o.canvas.getBoundingClientRect()
    for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 60))) {
      const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.mesh.matrixWorld).project(this.camera)
      if (Math.abs(p.x) > 0.95 || Math.abs(p.y) > 0.95) continue
      // The spot and its surroundings must belong to the structure, so rounding to a pixel cannot miss.
      const near = [0, 0, 4, 0, -4, 0, 0, 4, 0, -4]
      const inside = [0, 1, 2, 3, 4].every((k) => {
        const ray = new THREE.Raycaster()
        ray.setFromCamera(new THREE.Vector2(p.x + (near[2 * k]! * 2) / r.width, p.y + (near[2 * k + 1]! * 2) / r.height), this.camera)
        return ray.intersectObjects(shown, false)[0]?.object === m.mesh
      })
      if (inside) return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height }
    }
    return null
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.queued)
    this.observer.disconnect()
    this.controls.dispose()
    this.o.canvas.removeEventListener('pointerdown', this.down)
    this.o.canvas.removeEventListener('pointerup', this.up)
    this.o.canvas.removeEventListener('pointercancel', this.cancel)
    this.o.canvas.removeEventListener('webglcontextlost', this.lost)
    for (const m of this.meshes) m.mesh.geometry.dispose()
    this.skeleton?.geometry.dispose()
    for (const m of Object.values(this.mats)) m.dispose()
    this.renderer.dispose()
  }
}
