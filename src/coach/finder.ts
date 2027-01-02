import { FaceLandmarker } from '@mediapipe/tasks-vision'
import loader from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js?url'
import binary from '../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm?url'
import type { Photo } from './face.ts'

export interface Finder {
  /** The points of every face in a picture. At most two are looked for, to notice a second person. */
  find: (canvas: HTMLCanvasElement) => Photo['marks'][]
  close: () => void
}
/** Finds faces on this device. The program and its model come from this site, and nothing is sent. */
export async function openFinder(): Promise<Finder> {
  const f = await FaceLandmarker.createFromOptions(
    { wasmLoaderPath: loader, wasmBinaryPath: binary },
    { baseOptions: { modelAssetPath: '/face/face_landmarker.task', delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 2 },
  )
  return { find: (canvas) => f.detect(canvas).faceLandmarks, close: () => f.close() }
}
