import { useEffect, useRef, useState, type RefObject } from 'react'
import type { Muscle } from '../data/types.ts'
import { AtlasScene, type AtlasView, type Side, type Snap } from './scene.ts'

export interface AtlasManifest {
  title: string
  license: { name: string; url: string }
  redistribution: string
  sources: { name: string; author: string; url?: string; version?: string; license: string; note?: string }[]
  modifications: string[]
  counts: { muscle_ids: number; selectable_meshes: number; bones: number }
  levels: Record<'lite' | 'full', { file: string; bytes: number; muscle_triangles: number }>
}

declare global {
  interface Window {
    /** Read by the browser tests. Holds no personal data. */
    __atlas?: { scene: AtlasScene; loadMs: number; detail: string; bytes: number }
  }
}

export default function Viewer({
  view,
  detail,
  muscles,
  calm,
  sceneRef,
  onPick,
  onFail,
  onTurn,
  onFace,
}: {
  view: AtlasView
  detail: 'lite' | 'full'
  muscles: Muscle[]
  calm: boolean
  sceneRef: RefObject<AtlasScene | null>
  onPick: (muscle: string | null, side: Side | null) => void
  onFail: (message: string) => void
  onTurn: () => void
  onFace: (side: Snap) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const left = useRef<HTMLSpanElement>(null)
  const right = useRef<HTMLSpanElement>(null)
  const [progress, setProgress] = useState<number | null>(0)
  const latest = useRef({ view, onPick, onFail, onTurn, onFace })
  useEffect(() => {
    latest.current = { view, onPick, onFail, onTurn, onFace }
  })

  // An exercise opens on the side its main muscles are on. Its muscles can become known before or after the model.
  const loaded = useRef(false)
  const faced = useRef(false)
  const turnToWork = useRef(() => {})
  useEffect(() => {
    turnToWork.current = () => {
      const scene = sceneRef.current
      if (!scene || !loaded.current || faced.current || view.selected.size || !view.roles.size) return
      faced.current = true
      const side = scene.face()
      scene.home(side, false)
      onFace(side)
    }
  })

  useEffect(() => {
    let scene: AtlasScene
    let stopped = false
    try {
      scene = new AtlasScene({
        canvas: canvas.current!,
        labels: { left: left.current!, right: right.current! },
        muscles,
        calm,
        onPick: (m, s) => latest.current.onPick(m, s),
        onTurn: () => {
          faced.current = true
          latest.current.onTurn()
        },
        onMissing: () => latest.current.onFail('The model could not be downloaded.'),
        onLost: () => latest.current.onFail('The graphics view stopped. This can happen when the device is low on memory.'),
      })
    } catch {
      latest.current.onFail('This browser cannot show 3D graphics.')
      return
    }
    sceneRef.current = scene
    const t0 = performance.now()
    void (async () => {
      try {
        const res = await fetch('/atlas/manifest.json')
        if (!res.ok) throw new Error(`The model list could not be downloaded (${res.status}).`)
        const manifest = (await res.json()) as AtlasManifest
        const level = manifest.levels[detail]
        await scene.load(`/atlas/${level.file}`, level.bytes, (f) => !stopped && setProgress(f))
        if (!stopped && latest.current.view.show !== 'muscles' && latest.current.view.me !== undefined) await scene.bring()
        if (stopped) return
        scene.apply(latest.current.view)
        if (latest.current.view.selected.size) scene.focus()
        loaded.current = true
        turnToWork.current()
        window.__atlas = { scene, loadMs: performance.now() - t0, detail, bytes: level.bytes }
        setProgress(null)
      } catch (e) {
        if (!stopped)
          latest.current.onFail(e instanceof Error && e.message.startsWith('The model') ? e.message : 'The model could not be downloaded.')
      }
    })()
    return () => {
      stopped = true
      loaded.current = faced.current = false
      sceneRef.current = null
      delete window.__atlas
      scene.dispose()
    }
  }, [detail, muscles, calm, sceneRef])

  useEffect(() => {
    sceneRef.current?.apply(view)
    turnToWork.current()
  }, [view, sceneRef])

  return (
    <>
      <canvas
        ref={canvas}
        role="img"
        aria-label="Interactive model of the body and its muscles. Use the muscle index and the view buttons for keyboard access."
      />
      <span ref={left} className="side" aria-hidden="true">
        Left
      </span>
      <span ref={right} className="side" aria-hidden="true">
        Right
      </span>
      {progress !== null && (
        <div className="load" role="status">
          <p>Loading the model</p>
          <p className="num">{Math.round(progress * 100)}%</p>
        </div>
      )}
    </>
  )
}
