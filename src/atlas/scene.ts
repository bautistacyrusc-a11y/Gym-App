import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { Figure, studio, type Me, type Who } from '../coach/figure.ts'
import { litOf } from '../coach/lit.ts'
import { NEUTRAL } from '../coach/postures.ts'
import { HEAT_COLORS, type Heat } from '../lib/heat.ts'
import type { Muscle, Role } from '../data/types.ts'

export type Side = 'left' | 'right' | 'midline'
/** The person beside the muscles, or one layer of the body on its own. */
export type Show = 'both' | 'body' | 'fat' | 'muscles'
export interface AtlasView {
  who: Who
  /** The own body in place of the man or woman. Undefined until it is known. */
  me?: Me | null
  show: Show
  /** Muscle ids currently selected, limited to one side when side is set. */
  selected: Set<string>
  side: Side | null
  roles: Map<string, Role>
  /** How much each muscle was trained lately. Takes the place of the plain colour when it is given. */
  heat?: Map<string, Heat>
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
  muscles: Muscle[]
  calm: boolean
  onPick: (muscle: string | null, side: Side | null) => void
  onLost: () => void
  /** The person could not be downloaded. */
  onMissing: () => void
  /** The body was turned by hand, so it no longer faces a fixed side. */
  onTurn: () => void
}

const CENTER = new THREE.Vector3(0, 0.86, 0)
const HOME = 4.1
/** Standing like the muscle model, palms to the front. */
/** Camera, picking and highlighting. Draws a frame only when something changed. */
export class AtlasScene {
  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(26, 1, 0.05, 20)
  private controls: OrbitControls
  private meshes: { mesh: THREE.Mesh; muscle: string; side: Side; outline: THREE.Mesh | null }[] = []
  private skeleton: THREE.Mesh | null = null
  private figure: Figure | null = null
  private bringing: Promise<void> | null = null
  private who: Who | null = null
  private me: Me | null = null
  /** The person has lights of its own. */
  private room = new THREE.Scene()
  private layers: Map<string, number>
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
    heat1: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    heat2: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    heat3: new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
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
    this.layers = new Map(o.muscles.map((m) => [m.id, m.layer]))
    this.renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    studio(this.room, this.renderer)
    // The person stands still here, so one shadow is enough.
    this.renderer.shadowMap.autoUpdate = false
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

  /** Fetches the person the first time it is shown, and again when the other one is chosen. */
  bring(who: Who = this.view?.who ?? 'man') {
    const me = this.view?.me ?? null
    if (this.who !== who || this.me !== me) this.bringing = null
    this.who = who
    this.me = me
    const same = () => this.who === who && this.me === me
    this.bringing ??= Figure.load(who, me).then(
      (figure) => {
        if (this.disposed || !same()) return figure.dispose()
        if (this.figure) {
          this.room.remove(this.figure.rig.root)
          this.figure.dispose()
        }
        this.figure = figure
        figure.rig.pose(NEUTRAL)
        // The anatomy model is a little shorter than the man, who is shown at its height so each area sits beside its muscle.
        figure.rig.root.scale.setScalar(0.93 * figure.size)
        this.room.add(figure.rig.root)
        this.room.updateMatrixWorld(true)
        this.renderer.shadowMap.needsUpdate = true
        if (this.view) this.apply(this.view)
      },
      () => {
        if (same()) this.bringing = null
        if (!this.disposed && same()) this.o.onMissing()
      },
    )
    return this.bringing
  }

  get stats() {
    return { meshes: this.meshes.length, triangles: this.renderer.info.render.triangles, calls: this.renderer.info.render.calls }
  }

  apply(view: AtlasView) {
    if (this.view?.show !== view.show) {
      this.view = view
      this.resize()
    }
    this.view = view
    if (view.show !== 'muscles' && view.me !== undefined && (!this.figure || this.who !== view.who || this.me !== view.me))
      void this.bring()
    if (this.figure) {
      const roles = new Map(view.roles)
      for (const id of view.selected) roles.set(id, 'primary')
      const { lit, foot } = litOf(roles, this.o.muscles, view.selected.size && view.side !== 'midline' ? view.side : null)
      this.figure.light(lit, foot)
      this.figure.cover(view.show === 'fat' ? 'fat' : 'skin')
    }
    this.mats.base.color.set(view.dark ? '#8b9596' : '#cfd6d6')
    this.mats.bone.color.set(view.dark ? '#5e6869' : '#eef1f0')
    this.mats.primary.color.set(view.dark ? '#4ef1dc' : '#00a392')
    this.mats.assisting.color.set(view.dark ? '#b79af0' : '#8259cf')
    for (const n of [1, 2, 3] as const) this.mats[`heat${n}`].color.set(HEAT_COLORS[view.dark ? 'dark' : 'light'][n])
    this.mats.outline.uniforms.color!.value.set(view.dark ? '#ffffff' : '#0d1416')
    const focus = view.selected.size > 0 || view.roles.size > 0
    for (const m of this.meshes) {
      const selected = view.selected.has(m.muscle) && (!view.side || m.side === view.side || m.side === 'midline')
      const role = view.roles.get(m.muscle)
      const lit = selected || role !== undefined
      const heat = view.heat?.get(m.muscle)
      m.mesh.material =
        selected || role === 'primary'
          ? this.mats.primary
          : role === 'assisting'
            ? this.mats.assisting
            : heat
              ? this.mats[`heat${heat}`]
              : this.mats.base
      const layer = this.layers.get(m.muscle) ?? 1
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

  /** The side from which the main muscles of an exercise are seen best. */
  face(): Snap {
    let z = 0
    for (const m of this.meshes)
      if (this.view?.roles.get(m.muscle) === 'primary') {
        const box = new THREE.Box3().setFromObject(m.mesh)
        const size = box.getSize(new THREE.Vector3())
        z += box.getCenter(new THREE.Vector3()).z * size.x * size.y
      }
    return z < 0 ? 'back' : 'front'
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
    this.camera.updateMatrixWorld()
    const height = this.o.canvas.clientHeight
    this.renderer.setScissorTest(true)
    for (const part of this.parts()) {
      this.renderer.setViewport(part.x, 0, part.w, height)
      this.renderer.setScissor(part.x, 0, part.w, height)
      // The muscles keep their plain colours.
      this.renderer.toneMapping = part.of === 'person' ? THREE.NeutralToneMapping : THREE.NoToneMapping
      this.renderer.render(part.of === 'person' ? this.room : this.scene, this.camera)
    }
    this.placeLabel(this.o.labels.left, 0.44)
    this.placeLabel(this.o.labels.right, -0.44)
  }

  /** Where each figure is drawn. Side by side they share one camera, so they always turn together. */
  private parts(): { of: 'person' | 'muscles'; x: number; w: number }[] {
    const w = this.o.canvas.clientWidth
    const show = this.view?.show ?? 'muscles'
    if (show === 'both')
      return [
        { of: 'person', x: 0, w: w / 2 },
        { of: 'muscles', x: w / 2, w: w / 2 },
      ]
    return [{ of: show === 'muscles' ? 'muscles' : 'person', x: 0, w }]
  }

  /** The labels are tied to the body, so "Left" stays on the anatomical left from every angle. */
  private placeLabel(el: HTMLElement, x: number) {
    const p = new THREE.Vector3(x, 1.12, 0).project(this.camera)
    const { x: x0, w } = this.parts().at(-1)!
    const h = this.o.canvas.clientHeight
    const px = x0 + THREE.MathUtils.clamp(((p.x + 1) / 2) * w, 26, w - 26)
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
    const one = this.parts()[0]!.w
    this.mats.outline.uniforms.size!.value.set(one, h)
    this.camera.aspect = one / h
    // Keep the whole figure in view on narrow screens.
    this.camera.fov = THREE.MathUtils.clamp(2 * THREE.MathUtils.radToDeg(Math.atan(0.112 / (one / h))), 26, 44)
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
    const at = e.clientX - r.left
    const part = this.parts().find((p) => at < p.x + p.w) ?? this.parts()[0]!
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2(((at - part.x) / part.w) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera)
    if (part.of === 'person') return this.touch(ray)
    // The raycaster ignores visibility, so only pass what is on screen.
    const shown = this.meshes.filter((m) => m.mesh.visible)
    const hit = ray.intersectObjects([...shown.map((m) => m.mesh), ...(this.skeleton ? [this.skeleton] : [])], false)[0]
    const found = hit && shown.find((m) => m.mesh === hit.object)
    this.o.onPick(found?.muscle ?? null, found?.side ?? null)
  }
  /** A tap on the person chooses the muscle under the skin, the outermost one first. */
  private touch(ray: THREE.Raycaster) {
    const hit = this.figure && ray.intersectObjects(this.figure.surfaces, false)[0]
    let key: string | null = null
    if (hit) for (const depth of [1, 2, 3]) key ??= this.figure!.under(hit, (k) => (this.layers.get(k.split('|')[0]!) ?? 1) <= depth)
    const [muscle, side] = (key ?? '').split('|')
    this.o.onPick(muscle || null, key ? (side as Side) : null)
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
    const box = this.o.canvas.getBoundingClientRect()
    const part = this.parts().find((p) => p.of === 'muscles')
    if (!part) return null
    const r = { left: box.left + part.x, top: box.top, width: part.w, height: box.height }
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
    this.figure?.dispose()
    for (const m of Object.values(this.mats)) m.dispose()
    this.renderer.dispose()
  }
}
