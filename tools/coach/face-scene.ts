import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import * as THREE from 'three'
import { Figure, studio, type Who } from '../../src/coach/figure.ts'

/** Takes a picture of the head, lets the face finder look at it, and finds the same points on the surface of the head. */
async function marks(who: Who) {
  const figure = await Figure.load(who)
  const rig = figure.rig
  rig.meshes.get('hair')!.visible = false
  const size = 1024
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  r.setSize(size, size)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#8fa0a4')
  studio(scene, r)
  scene.add(rig.root)
  rig.root.updateMatrixWorld(true)
  const eyes = new THREE.Box3().setFromObject(rig.meshes.get('eyes')!).getCenter(new THREE.Vector3())
  const cam = new THREE.PerspectiveCamera(11, 1, 0.05, 30)
  cam.position.set(0, eyes.y - 0.03, 2)
  cam.lookAt(0, eyes.y - 0.03, 0)
  cam.updateMatrixWorld()
  r.render(scene, cam)
  const files = await FilesetResolver.forVisionTasks('/node_modules/@mediapipe/tasks-vision/wasm')
  const finder = await FaceLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: '/public/face/face_landmarker.task', delegate: 'CPU' },
    numFaces: 1,
  })
  const found = finder.detect(r.domElement).faceLandmarks[0]
  if (!found) throw new Error('No face was found on the model.')
  const ray = new THREE.Raycaster()
  const skin = rig.meshes.get('skin')!
  const solid = [skin, rig.meshes.get('eyes')!]
  const points = found.map((p) => {
    // Points at the very edge can miss the head by a hair, so they move inward until they meet it.
    for (let t = 0; t < 0.2; t += 0.01) {
      const [x, y] = [p.x + (0.5 - p.x) * t, p.y + (0.5 - p.y) * t * 0.3]
      ray.setFromCamera(new THREE.Vector2(x * 2 - 1, 1 - y * 2), cam)
      const hit = ray.intersectObjects(solid, false)[0]
      if (hit) return hit.point.toArray().map((v) => Number(v.toFixed(5)))
    }
    throw new Error('A point of the face lies beside the head.')
  })
  // The colour of the cheeks, straight from the skin picture.
  const map = (skin.material as THREE.MeshStandardMaterial).map!
  const c = document.createElement('canvas')
  const image = map.image as ImageBitmap
  ;[c.width, c.height] = [image.width, image.height]
  const ink = c.getContext('2d')!
  ink.drawImage(image, 0, 0)
  const tone = [0, 0, 0]
  for (const m of [50, 280, 205, 425, 101, 330, 118, 347]) {
    ray.setFromCamera(new THREE.Vector2(found[m]!.x * 2 - 1, 1 - found[m]!.y * 2), cam)
    const uv = ray.intersectObject(skin, false)[0]!.uv!
    map.transformUv(uv)
    const px = ink.getImageData(Math.round(uv.x * c.width), Math.round(uv.y * c.height), 1, 1).data
    for (let k = 0; k < 3; k++) tone[k]! += new THREE.Color().setRGB(px[0]! / 255, px[1]! / 255, px[2]! / 255, 'srgb').toArray()[k]! / 8
  }
  return {
    skin: tone.map((v) => Number(v.toFixed(4))),
    points,
    flat: found.map((p) => [p.x, p.y]),
    picture: r.domElement.toDataURL('image/png'),
  }
}
;(window as unknown as { marks: typeof marks }).marks = marks
