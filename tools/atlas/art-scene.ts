/** Runs in the browser that tools/atlas/art.ts opens. Draws the shipped model with studio lighting. */
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

export interface Shot {
  width: number
  height: number
  /** Degrees around the body. 0 looks at the front, 180 at the back. */
  angle: number
  /** What the camera looks at, in metres. */
  target: [number, number, number]
  distance: number
  /** Moves the figure sideways in the picture, as a part of its width. */
  shift?: number
  lit?: string[]
  hide?: string[]
  /** Horizontal ghosts behind the figure, as in a long exposure. */
  trail?: number
}

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
const scene = new THREE.Scene()
const mat = (color: string, roughness: number) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.1, vertexColors: true, side: THREE.DoubleSide })
const base = mat('#a9b4b6', 0.55)
const lit = new THREE.MeshStandardMaterial({
  color: '#4fd3e4',
  emissive: '#1a8ea0',
  emissiveIntensity: 0.55,
  roughness: 0.5,
  side: THREE.DoubleSide,
})
const bone = new THREE.MeshStandardMaterial({ color: '#7f8a8c', roughness: 0.7, side: THREE.DoubleSide })
const lights = new THREE.Group()
const light = (color: string, power: number, x: number, y: number, z: number) => {
  const l = new THREE.DirectionalLight(color, power)
  l.position.set(x, y, z)
  l.target.position.set(0, 0, 0)
  lights.add(l, l.target)
}
light('#e9fbff', 2.1, 1.2, 1.6, 1.6)
light('#27c4dc', 5, -2.4, 0.6, -0.9)
light('#0f7f93', 3, 2.4, -0.2, -1.4)
scene.add(lights, new THREE.AmbientLight('#1b3a42', 1.6))

const muscles: { mesh: THREE.Mesh; id: string }[] = []
const files = (await (await fetch('/atlas/manifest.json')).json()) as { levels: { full: { file: string } } }
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`/atlas/${files.levels.full.file}`)
gltf.scene.traverse((node) => {
  const mesh = node as THREE.Mesh
  if (!mesh.isMesh) return
  const data = { ...mesh.parent?.userData, ...mesh.userData } as { muscle?: string }
  mesh.material = data.muscle ? base : bone
  if (data.muscle) muscles.push({ mesh, id: data.muscle })
})
scene.add(gltf.scene)

function shoot(s: Shot): string {
  renderer.setSize(s.width, s.height, false)
  const on = new Set(s.lit)
  const off = new Set(s.hide)
  for (const m of muscles) {
    m.mesh.material = on.has(m.id) ? lit : base
    m.mesh.visible = !off.has(m.id)
  }
  const camera = new THREE.PerspectiveCamera(24, s.width / s.height, 0.05, 20)
  const a = THREE.MathUtils.degToRad(s.angle)
  const target = new THREE.Vector3(...s.target)
  camera.position.set(Math.sin(a) * s.distance, 0.08, Math.cos(a) * s.distance).add(target)
  camera.lookAt(target)
  if (s.shift) camera.setViewOffset(s.width, s.height, -s.shift * s.width, 0, s.width, s.height)
  // The lights belong to the camera, so every angle is lit the same way.
  lights.rotation.y = a
  renderer.render(scene, camera)
  const out = document.createElement('canvas')
  out.width = s.width
  out.height = s.height
  const c = out.getContext('2d')!
  if (s.trail) {
    const n = 46
    c.filter = `blur(${s.width / 130}px) saturate(1.5)`
    c.globalCompositeOperation = 'lighter'
    for (let i = n; i > 0; i--) {
      c.globalAlpha = 0.045 * (1 - i / (n + 4))
      c.drawImage(renderer.domElement, -(i / n) * s.trail * s.width, 0)
      c.drawImage(renderer.domElement, (i / n) * s.trail * 0.45 * s.width, 0)
    }
    c.filter = 'none'
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }
  c.drawImage(renderer.domElement, 0, 0)
  return out.toDataURL('image/png')
}

/** Where a set of muscles sits, to aim the camera at it. */
function find(ids: string[]) {
  const box = new THREE.Box3()
  for (const m of muscles) if (ids.includes(m.id)) box.expandByObject(m.mesh)
  return { center: box.getCenter(new THREE.Vector3()).toArray(), size: box.getSize(new THREE.Vector3()).toArray() }
}
Object.assign(window, { art: { shoot, find } })
export type Art = { shoot: typeof shoot; find: typeof find }
