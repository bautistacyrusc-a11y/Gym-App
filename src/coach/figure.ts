import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { muscleVolume } from './volume.ts'
import { Cloth, weld } from './cloth.ts'
import { blendFace, headOf, mould, SIDE, unroll, type Face } from './face.ts'
import type { Lit } from './lit.ts'
import person from './person.json'
import styles from './hair.json'
import { reshape, restyle, type Hair } from './reshape.ts'
import { Rig } from './rig.ts'
import { shapesOf, type Build } from './shape.ts'

type Regions = Record<'skin' | 'shorts', Record<string, string>>
export type Cover = 'skin' | 'fat'
export type Who = keyof typeof person
/**
 * Movements are written for one body and both people are posed at that size, which keeps every hand on its bar. The woman
 * is then shown smaller, together with what she holds: about 1.69 m next to the man's 1.82 m.
 */
export const SIZE: Record<Who, number> = { man: 1, woman: 0.91 }

/** The usual colour of the skin in the pictures of the two people, as parts of full light. */
const FLESH: Record<Who, [number, number, number]> = { man: [0.63, 0.365, 0.239], woman: [0.63, 0.365, 0.239] }

export type Style = keyof typeof styles
/** The body of one person, in place of the trained one. */
export interface Me {
  build: Build
  /** How clearly the muscles show, from 0 to 1. */
  relief: number
  /** Size of the head next to that of the drawn person. */
  head?: number
  face?: Face | null
  /** A hairstyle, or 'none' for the shaved head. */
  hair?: Style | 'none' | null
  /** Another colour for the hair. */
  dye?: string | null
}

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
  readonly size: number
  private regions: Regions
  private relief: number
  private mine: boolean
  /** Height of the head that a picture has to hold. The two people were framed by it, an own body is by its hair. */
  readonly top: number
  private uniforms = {
    lit: { value: new THREE.Color('#25e6cd') },
    also: { value: new THREE.Color('#a884f2') },
    fat: { value: 0 },
    face: { value: null as THREE.Texture | null },
    tone: { value: new THREE.Color(1, 1, 1) },
    flesh: { value: new THREE.Color(1, 1, 1) },
    /** How far the skin around a place may be from the usual colour. Her top is in the same picture and is no skin. */
    span: { value: new THREE.Vector2(0.75, 1.3) },
    soft: { value: 0 },
    jaw: { value: new THREE.Vector2(0.655, 0.675) },
  }
  private glow = new Map<string, THREE.BufferAttribute>()
  private shoes: THREE.MeshStandardMaterial | null = null

  static async load(who: Who = 'man', me?: Me | null) {
    const shapes = me ? await shapesOf(who) : null
    const [bytes, regions, moves] = await Promise.all([
      once(person[who].file, (r) => r.arrayBuffer()),
      once(person[who].regions, (r) => r.json() as Promise<Regions>),
      shapes ? once(shapes.file, async (r) => new Int16Array(await r.arrayBuffer())) : null,
    ])
    if (!me) return new Figure(await Rig.load(bytes), regions, SIZE[who], null)
    // A face was laid on one head and does not fit the other one.
    const face = me.face?.who === who ? me.face : null
    const head = face && (await headOf(who))
    const flat = head && unroll(head)
    const style = me.hair && me.hair !== 'none' ? styles[me.hair] : null
    const [hair, strands] = style
      ? await Promise.all([
          once(style[who], (r) => r.json() as Promise<Hair>),
          once(style.picture, async (r) => createImageBitmap(await r.blob())),
        ])
      : []
    const onPart = (name: string, home: Float32Array, points: Float32Array, mesh: THREE.SkinnedMesh) => {
      if (face) onFace(name, home, points, mesh)
      if (name === 'skin' && hair) skin = [home, points]
    }
    let skin: [Float32Array, Float32Array] | null = null
    const onFace = (name: string, home: Float32Array, points: Float32Array, mesh: THREE.SkinnedMesh) => {
      mould(head!, face!.moves, name, home, points)
      const at = new Float32Array(home.length)
      for (let i = 0; i < at.length; i += 3) {
        const [x, y] = flat!(home[i]!, home[i + 1]!, home[i + 2]!)
        at.set([x / SIDE, y / SIDE, home[i + 2]! > 0 ? 1 : 0], i)
      }
      mesh.geometry.setAttribute('onFace', new THREE.BufferAttribute(at, 3))
    }
    const rig = await Rig.load(bytes, (scene) => {
      reshape(scene, shapes!, moves!, me.build, Boolean(face), me.head ?? 1, onPart)
      if (!hair || !skin) return
      const map = new THREE.Texture(strands)
      Object.assign(map, { flipY: false, colorSpace: THREE.SRGBColorSpace, needsUpdate: true })
      scene.traverse((o) => {
        const mesh = o as THREE.SkinnedMesh
        if (mesh.isSkinnedMesh && (mesh.name || mesh.parent!.name) === 'hair') restyle(mesh, hair, map, ...skin!)
      })
    })
    const figure = new Figure(rig, regions, SIZE[who], me)
    figure.uniforms.flesh.value.setRGB(...FLESH[who])
    if (who === 'woman') figure.uniforms.span.value.set(0.92, 1.1)
    if (face) figure.wear(blendFace(head!, face))
    return figure
  }
  private constructor(rig: Rig, regions: Regions, size: number, me: Me | null) {
    this.size = size
    this.relief = me?.relief ?? 1
    this.mine = Boolean(me)
    this.uniforms.soft.value = 1 - this.relief
    // The points of an own body are in metres, those of the two people are not.
    if (me) this.uniforms.jaw.value.set(1.5, 1.53)
    this.rig = rig
    this.top = 1.74
    if (me)
      for (const name of ['skin', 'hair']) {
        const g = rig.meshes.get(name)!.geometry
        g.computeBoundingBox()
        this.top = Math.max(this.top, g.boundingBox!.max.y)
      }
    this.regions = regions
    for (const name of ['skin', 'shorts'] as const) {
      const mesh = rig.meshes.get(name)!
      const glow = new THREE.BufferAttribute(new Uint8Array(mesh.geometry.getAttribute('position').count * 2), 2, true)
      mesh.geometry.setAttribute('glow', glow)
      this.glow.set(name, glow)
      this.patch(mesh.material as THREE.MeshStandardMaterial, name)
    }
    this.touching = weld(rig.meshes.get('shorts')!.geometry)
    const cloth = new Cloth(rig.meshes.get('shorts')!, rig.meshes.get('skin')!)
    const flex = muscleVolume(rig, regions.skin, (area, visit) => this.each(area, visit), 0.3 + 0.7 * this.relief)
    rig.after = () => {
      flex()
      cloth.settle()
    }
    // The cloth wins where it touches the skin in a deep bend.
    Object.assign(rig.meshes.get('shorts')!.material, { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -300 })
    for (const mesh of rig.meshes.values()) {
      const small = ['eyes', 'brows', 'lashes'].includes(mesh.name)
      mesh.castShadow = !small
      mesh.receiveShadow = !small
    }
    // Strands end softly instead of in steps.
    Object.assign(rig.meshes.get('hair')!.material, { transparent: true, alphaTest: 0.2, depthWrite: true, side: THREE.DoubleSide })
    if (me) this.style(me)
    this.shoes = rig.meshes.get('shoes')!.material as THREE.MeshStandardMaterial
    this.cover('skin')
  }

  private style(me: Me) {
    const hair = this.rig.meshes.get('hair')!
    hair.visible = me.hair !== 'none'
    if (!me.dye) return
    const mat = hair.material as THREE.MeshStandardMaterial
    const dye = { value: new THREE.Color(me.dye) }
    mat.onBeforeCompile = (s) => {
      s.uniforms.dye = dye
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 dye;')
        .replace(
          '#include <map_fragment>',
          '#include <map_fragment>\ndiffuseColor.rgb = dye * (0.35 + 9.0 * dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)));',
        )
    }
    mat.customProgramCacheKey = () => 'coach-hair-dye'
  }
  /** Shows a scanned face on the head, and gives the rest of the skin its colour. */
  private wear(face: Pick<Face, 'pixels' | 'tone'>) {
    const map = new THREE.DataTexture(new Uint8Array(face.pixels), SIDE, SIDE)
    map.colorSpace = THREE.SRGBColorSpace
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.magFilter = THREE.LinearFilter
    map.generateMipmaps = true
    map.anisotropy = 4
    map.needsUpdate = true
    this.uniforms.face.value = map
    this.uniforms.tone.value.setRGB(...face.tone)
    // Brows and lashes are in the picture of the face.
    for (const name of ['brows', 'lashes']) this.rig.meshes.get(name)!.visible = false
    const eyes = this.rig.meshes.get('eyes')!.material as THREE.MeshStandardMaterial
    for (const [mat, name] of [
      [this.rig.meshes.get('skin')!.material as THREE.MeshStandardMaterial, 'skin'],
      [eyes, 'eyes'],
    ] as const) {
      const before = mat.onBeforeCompile.bind(mat)
      mat.onBeforeCompile = (s, r) => {
        before(s, r)
        Object.assign(s.uniforms, { faceMap: this.uniforms.face, tone: this.uniforms.tone })
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec3 onFace; varying vec3 vFace;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = onFace;')
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D faceMap; uniform vec3 tone; varying vec3 vFace;')
          .replace(
            name === 'skin' ? '// own face' : '#include <map_fragment>',
            `${name === 'skin' ? '' : '#include <map_fragment>'}
            vec4 own = texture2D(faceMap, vFace.xy);
            own.a *= step(0.98, vFace.z) * step(0.0, vFace.y) * step(vFace.y, 1.0);
            ${name === 'skin' ? 'diffuseColor.rgb *= tone / around;' : ''}
            diffuseColor.rgb = mix(diffuseColor.rgb, own.rgb, own.a);`,
          )
      }
      mat.customProgramCacheKey = () => `coach-${name}-own`
      mat.needsUpdate = true
    }
  }

  private patch(mat: THREE.MeshStandardMaterial, name: string) {
    const skin = name === 'skin'
    const own = skin && this.mine
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { glowLit: this.uniforms.lit, glowAlso: this.uniforms.also, fat: this.uniforms.fat })
      if (own) Object.assign(s.uniforms, { flesh: this.uniforms.flesh, span: this.uniforms.span, soft: this.uniforms.soft })
      if (skin) Object.assign(s.uniforms, { jaw: this.uniforms.jaw })
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 glow; varying vec2 vGlow; varying vec3 vRest;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow; vRest = position;')
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          ${own ? 'uniform vec3 flesh; uniform vec2 span; uniform float soft;' : ''} ${skin ? 'uniform vec2 jaw;' : ''}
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
          '#include <map_fragment>',
          own
            ? `#include <map_fragment>
          // The colour around this place. The lines of the muscles are drawn in the picture of the skin, so they fade into it
          // on a softer body. What is redder than its surroundings or very dark belongs to the skin and stays.
          vec3 around = clamp(textureLod(map, vMapUv, 5.5).rgb, flesh * span.x, flesh * span.y);
          float red = diffuseColor.r / max(0.01, diffuseColor.g) - around.r / around.g;
          float mark = max(smoothstep(0.12, 0.4, red), 1.0 - smoothstep(0.3, 0.5, diffuseColor.g / around.g));
          diffuseColor.rgb = mix(diffuseColor.rgb, around, soft * (1.0 - mark) * (1.0 - smoothstep(jaw.x - 0.08, jaw.x, vRest.y)));
          // own face`
            : '#include <map_fragment>',
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          ${
            skin
              ? `if (fat > 0.0) {
            // The face stays skin. Everything below the jaw shows the layer beneath.
            float below = fat * (1.0 - smoothstep(jaw.x, jaw.y, vRest.y));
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
    mat.customProgramCacheKey = () => `coach-${name}${own ? '-me' : ''}`
  }

  cover(c: Cover) {
    this.uniforms.fat.value = c === 'fat' ? 1 : 0
    // Fat rounds off the lines between the muscles.
    ;(this.rig.meshes.get('skin')!.material as THREE.MeshStandardMaterial).normalScale
      .set(1, -1)
      .multiplyScalar((c === 'fat' ? 0.35 : 1) * this.relief)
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
  private touching: ReturnType<typeof weld>
  /** The cloth has few points, so the edges of an area are spread out over it instead of ending in spikes. */
  private soften(a: Uint8Array) {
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
    this.uniforms.face.value?.dispose()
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
  add(0xcfe6ff, 2.4, [-2, 2.2, -3])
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
  floor.position.y = -0.003
  floor.receiveShadow = true
  scene.add(floor)
}
