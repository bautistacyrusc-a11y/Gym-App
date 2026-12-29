import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { Lit } from './lit.ts'
import person from './person.json'
import { Rig } from './rig.ts'

type Regions = Record<'skin' | 'shorts', Record<string, string>>
export type Cover = 'skin' | 'fat'
export type Who = keyof typeof person

const cache = new Map<string, Promise<unknown>>()
const get = async (url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`The figure could not be downloaded (${r.status}).`)
  return r
}
function once<T>(url: string, read: (r: Response) => Promise<T>) {
  let p = cache.get(url) as Promise<T> | undefined
  if (!p) {
    p = get(url).then(read)
    cache.set(url, p)
    // A failed download is tried again the next time.
    p.catch(() => cache.delete(url))
  }
  return p
}

/** The person, with muscle areas that can light up on the skin and an optional fat layer. */
export class Figure {
  readonly rig: Rig
  private regions: Regions
  private uniforms = {
    lit: { value: new THREE.Color('#25e6cd') },
    also: { value: new THREE.Color('#a884f2') },
    fat: { value: 0 },
  }
  private glow = new Map<string, THREE.BufferAttribute>()
  private shoes: THREE.MeshStandardMaterial | null = null

  static async load(who: Who = 'man') {
    const [bytes, regions] = await Promise.all([
      once(person[who].file, (r) => r.arrayBuffer()),
      once(person[who].regions, (r) => r.json() as Promise<Regions>),
    ])
    return new Figure(await Rig.load(bytes), regions)
  }
  private constructor(rig: Rig, regions: Regions) {
    this.rig = rig
    this.regions = regions
    for (const name of ['skin', 'shorts'] as const) {
      const mesh = rig.meshes.get(name)!
      const glow = new THREE.BufferAttribute(new Uint8Array(mesh.geometry.getAttribute('position').count * 2), 2, true)
      mesh.geometry.setAttribute('glow', glow)
      this.glow.set(name, glow)
      this.patch(mesh.material as THREE.MeshStandardMaterial, name)
    }
    // The cloth wins where it touches the skin in a deep bend.
    Object.assign(rig.meshes.get('shorts')!.material, { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -40 })
    for (const mesh of rig.meshes.values()) {
      const small = ['eyes', 'brows', 'lashes'].includes(mesh.name)
      mesh.castShadow = !small
      mesh.receiveShadow = !small
    }
    // Strands end softly instead of in steps.
    Object.assign(rig.meshes.get('hair')!.material, { transparent: true, alphaTest: 0.2, depthWrite: true, side: THREE.DoubleSide })
    this.shoes = rig.meshes.get('shoes')!.material as THREE.MeshStandardMaterial
  }

  private patch(mat: THREE.MeshStandardMaterial, name: string) {
    const skin = name === 'skin'
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { glowLit: this.uniforms.lit, glowAlso: this.uniforms.also, fat: this.uniforms.fat })
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 glow; varying vec2 vGlow; varying vec3 vRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow; vRest = position;')
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 glowLit; uniform vec3 glowAlso; uniform float fat; varying vec2 vGlow; varying vec3 vRest;
          vec3 hash3(vec3 p) { p = vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6))); return fract(sin(p) * 43758.5453); }
          // Rounded lobules, the way fat tissue is packed.
          vec2 lobules(vec3 p) {
            vec3 i = floor(p), f = fract(p); float a = 8.0, b = 8.0;
            for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
              vec3 g = vec3(x, y, z); vec3 r = g + hash3(i + g) - f; float d = dot(r, r);
              if (d < a) { b = a; a = d; } else if (d < b) b = d;
            }
            return sqrt(vec2(a, b));
          }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          ${
            skin
              ? `if (fat > 0.0) {
            // The face stays skin. Everything below the jaw shows the layer beneath.
            float below = fat * (1.0 - smoothstep(0.655, 0.675, vRest.y));
            vec2 c = lobules(vRest * 95.0); float edge = smoothstep(0.02, 0.32, c.y - c.x);
            vec3 tissue = mix(vec3(0.72, 0.36, 0.13), vec3(0.98, 0.72, 0.27), edge) * (0.86 + 0.24 * (1.0 - c.x));
            diffuseColor.rgb = mix(diffuseColor.rgb, tissue, below);
          }`
              : ''
          }
          float g1 = smoothstep(0.12, 0.72, vGlow.x), g2 = smoothstep(0.12, 0.72, vGlow.y) * (1.0 - g1);
          float tone = clamp(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * ${skin ? '1.5 + 0.35' : '0.0 + 0.62'}, 0.0, 1.1);
          diffuseColor.rgb = mix(diffuseColor.rgb, glowLit * tone, g1 * 0.86);
          diffuseColor.rgb = mix(diffuseColor.rgb, glowAlso * tone, g2 * 0.8);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glowLit * g1 * 0.16 + glowAlso * g2 * 0.12;',
        )
    }
    mat.customProgramCacheKey = () => `coach-${name}`
  }

  cover(c: Cover) {
    this.uniforms.fat.value = c === 'fat' ? 1 : 0
    // Fat rounds off the lines between the muscles.
    ;(this.rig.meshes.get('skin')!.material as THREE.MeshStandardMaterial).normalScale.set(1, -1).multiplyScalar(c === 'fat' ? 0.35 : 1)
  }

  /** Lights muscles on the skin. Keys are muscle ids with a side, such as "soleus|left". */
  light(lit: Lit, foot?: 'primary' | 'assisting') {
    for (const [name, glow] of this.glow) {
      const a = glow.array as Uint8Array
      a.fill(0)
      const areas = this.regions[name as 'skin' | 'shorts']
      for (const [key, role] of lit) {
        const area = areas[key]
        if (!area) continue
        this.each(area, (v, w) => {
          const i = 2 * v + (role === 'primary' ? 0 : 1)
          a[i] = Math.max(a[i]!, w)
        })
      }
      if (name === 'shorts') this.soften(a)
      glow.needsUpdate = true
    }
    // Muscles of the foot are inside the shoes, so the shoes light up for them.
    this.shoes!.emissive.copy(foot === 'primary' ? this.uniforms.lit.value : foot ? this.uniforms.also.value : new THREE.Color(0))
    this.shoes!.emissiveIntensity = 0.55
  }
  /** Vertices of the shorts that touch each other. Points at a seam are stored twice and count as one. */
  private touching: { spot: Int32Array; edges: number[][] } | null = null
  /** The cloth has few points, so the edges of an area are spread out over it instead of ending in spikes. */
  private soften(a: Uint8Array) {
    const g = this.rig.meshes.get('shorts')!.geometry
    if (!this.touching) {
      const at = g.getAttribute('position')
      const seen = new Map<string, number>()
      const spot = new Int32Array(at.count)
      for (let i = 0; i < at.count; i++) {
        const key = [at.getX(i), at.getY(i), at.getZ(i)].map((v) => v.toFixed(3)).join()
        if (!seen.has(key)) seen.set(key, seen.size)
        spot[i] = seen.get(key)!
      }
      const sets = Array.from({ length: seen.size }, () => new Set<number>())
      const index = g.index!
      for (let i = 0; i < index.count; i += 3) {
        const t = [0, 1, 2].map((k) => spot[index.getX(i + k)]!)
        for (const x of t) for (const y of t) if (x !== y) sets[x]!.add(y)
      }
      this.touching = { spot, edges: sets.map((s) => [...s]) }
    }
    const { spot, edges } = this.touching
    for (const c of [0, 1]) {
      let now = new Float32Array(edges.length)
      for (let i = 0; i < spot.length; i++) now[spot[i]!] = Math.max(now[spot[i]!]!, a[2 * i + c]!)
      for (let round = 0; round < 6; round++) {
        const next = new Float32Array(now.length)
        edges.forEach((list, i) => {
          let sum = 0
          for (const n of list) sum += now[n]!
          next[i] = list.length ? 0.45 * now[i]! + (0.55 * sum) / list.length : now[i]!
        })
        now = next
      }
      for (let i = 0; i < spot.length; i++) a[2 * i + c] = now[spot[i]!]!
    }
  }
  private each(area: string, visit: (vertex: number, weight: number) => void) {
    const raw = Uint8Array.from(atob(area), (c) => c.charCodeAt(0))
    const n = raw.length / 3
    for (let i = 0; i < n; i++) visit(raw[2 * i]! | (raw[2 * i + 1]! << 8), raw[2 * n + i]!)
  }
  has(key: string) {
    return key in this.regions.skin || key in this.regions.shorts
  }

  /** The muscle under a point of the skin, out of the ones that may be chosen. */
  under(hit: THREE.Intersection, allowed: (key: string) => boolean): string | null {
    const name = (['skin', 'shorts'] as const).find((n) => this.rig.meshes.get(n) === hit.object)
    if (!name || !hit.face) return null
    const corner = new Set([hit.face.a, hit.face.b, hit.face.c])
    let best: string | null = null
    let top = 40
    for (const [key, area] of Object.entries(this.regions[name])) {
      if (!allowed(key)) continue
      let sum = 0
      this.each(area, (v, w) => {
        if (corner.has(v)) sum += w
      })
      if (sum > top) [best, top] = [key, sum]
    }
    return best
  }
  get surfaces() {
    return ['skin', 'shorts', 'shoes'].map((n) => this.rig.meshes.get(n)!)
  }
  dispose() {
    this.rig.dispose()
  }
}

/** Studio light with soft shadows. Call before the first picture is drawn. */
export function studio(scene: THREE.Scene, renderer?: THREE.WebGLRenderer) {
  const add = (color: number, power: number, at: [number, number, number]) => {
    const l = new THREE.DirectionalLight(color, power)
    l.position.set(...at)
    scene.add(l)
    return l
  }
  const key = add(0xfff1e2, 2.5, [2.3, 3.3, 1.7])
  add(0xdfeeff, 0.35, [-2.4, 1, 2.6])
  add(0xe2f6f4, 1.5, [-2, 2.2, -3])
  scene.add(new THREE.HemisphereLight(0xffffff, 0x4a4340, renderer ? 0.35 : 1.25))
  if (!renderer) return
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.02
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  key.castShadow = true
  key.shadow.mapSize.set(1536, 1536)
  key.shadow.radius = 5
  key.shadow.bias = -0.0004
  key.shadow.normalBias = 0.012
  Object.assign(key.shadow.camera, { left: -1.7, right: 1.7, top: 2.2, bottom: -1.7, near: 0.5, far: 8 })
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  scene.environment = pmrem.fromScene(room, 0.04).texture
  scene.environmentIntensity = 0.34
  room.dispose()
  pmrem.dispose()
  const floor = new THREE.Mesh(new THREE.CircleGeometry(2.6, 48), new THREE.ShadowMaterial({ opacity: 0.42 }))
  floor.rotation.x = -Math.PI / 2
  floor.position.y = -0.024
  floor.receiveShadow = true
  scene.add(floor)
}
