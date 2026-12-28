import * as THREE from 'three'
import type { Lit } from './lit.ts'
import person from './person.json'
import { Rig } from './rig.ts'

type Regions = Record<'skin' | 'shorts', Record<string, string>>
export type Cover = 'skin' | 'fat'

const cache: { bytes?: Promise<ArrayBuffer>; regions?: Promise<Regions> } = {}
const get = async (url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`The figure could not be downloaded (${r.status}).`)
  return r
}
function once<K extends keyof typeof cache>(key: K, load: () => NonNullable<(typeof cache)[K]>) {
  const p = (cache[key] ??= load()) as Promise<unknown>
  // A failed download is tried again the next time.
  p.catch(() => delete cache[key])
  return p as NonNullable<(typeof cache)[K]>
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

  static async load() {
    const [bytes, regions] = await Promise.all([
      once('bytes', () => get(person.file).then((r) => r.arrayBuffer())),
      once('regions', () => get(person.regions).then((r) => r.json() as Promise<Regions>)),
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
      glow.needsUpdate = true
    }
    // Muscles of the foot are inside the shoes, so the shoes light up for them.
    this.shoes!.emissive.copy(foot === 'primary' ? this.uniforms.lit.value : foot ? this.uniforms.also.value : new THREE.Color(0))
    this.shoes!.emissiveIntensity = 0.55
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

/** Studio light that shows muscle definition. */
export function studio(scene: THREE.Object3D) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x39474c, 1.25))
  const add = (color: number, power: number, at: [number, number, number]) => {
    const l = new THREE.DirectionalLight(color, power)
    l.position.set(...at)
    scene.add(l)
  }
  add(0xfff4e8, 3.1, [1.6, 3.4, 1.5])
  add(0xdfeeff, 0.7, [-2, 1, 3])
  add(0xe6f4f2, 2, [-2, 2, -3])
}
