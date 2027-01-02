import { useEffect, useRef, useState } from 'react'
import { headOf, makeFace, type Face, type Head, type Photo } from '../coach/face.ts'
import type { Who } from '../coach/figure.ts'
import type { Finder } from '../coach/finder.ts'
import { judge, moved, type Want } from '../coach/scan.ts'
import { buzz } from '../shell/haptics.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Icon } from '../ui/Icon.tsx'

const STEPS: Want[] = ['front', 'side', 'other']
const ASK: Record<Want, string> = {
  front: 'Look straight ahead',
  side: 'Slowly turn your head to one side',
  other: 'Now slowly turn to the other side',
}
type Page = 'start' | 'camera' | 'work'
const NO_TOOLS = 'The scanner could not be loaded. Check your connection and try again.'

/** Draws part of a picture onto a canvas and reads it back. */
function grab(
  canvas: HTMLCanvasElement,
  from: CanvasImageSource,
  crop: [number, number, number, number],
  width: number,
): Omit<Photo, 'marks'> {
  const height = Math.round((width * crop[3]) / crop[2])
  canvas.width = width
  canvas.height = height
  const x = canvas.getContext('2d', { willReadFrequently: true })!
  x.drawImage(from, ...crop, 0, 0, width, height)
  return { width, height, pixels: x.getImageData(0, 0, width, height).data }
}

/** Makes a 3D face with the camera or from a picture. All of it happens on this device. */
export function FaceScan({ who, onDone, onClose }: { who: Who; onDone: (face: Face) => Promise<void>; onClose: () => void }) {
  const [page, setPage] = useState<Page>('start')
  const [problem, setProblem] = useState('')
  const [step, setStep] = useState(0)
  const [hint, setHint] = useState('Starting the camera')
  const [good, setGood] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const photos = useRef<Photo[]>([])
  const finder = useRef<Promise<[Finder, Head]> | null>(null)
  const gone = useRef(false)

  const tools = () => {
    finder.current ??= Promise.all([import('../coach/finder.ts').then((m) => m.openFinder()), headOf(who)])
    // A failed download is tried again the next time.
    finder.current.catch(() => (finder.current = null))
    return finder.current
  }
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      void finder.current?.then(([f]) => f.close()).catch(() => {})
      finder.current = null
    }
  }, [])

  const back = (text: string) => {
    if (gone.current) return
    photos.current = []
    setProblem(text)
    setStep(0)
    setPage('start')
  }
  const finish = async (list: Photo[]) => {
    setPage('work')
    // Lets the page show that it is working first.
    await new Promise((r) => setTimeout(r, 60))
    try {
      const face = makeFace(who, await headOf(who), list)
      if (!gone.current) await onDone(face)
    } catch {
      back('The face could not be made. Try again in even light.')
    }
  }
  // The camera loop outlives a render, so it always calls the newest version.
  const calls = useRef({ back, finish, tools })
  useEffect(() => {
    calls.current = { back, finish, tools }
  })

  useEffect(() => {
    if (page !== 'camera') return
    let stream: MediaStream | null = null
    let timer: ReturnType<typeof setTimeout> | undefined
    let stopped = false
    const canvas = document.createElement('canvas')
    void (async () => {
      const ready = calls.current.tools()
      ready.catch(() => {})
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
        })
      } catch (e) {
        const name = (e as DOMException).name
        return calls.current.back(
          name === 'NotAllowedError'
            ? 'The camera is not allowed for Vigro. Allow it in the settings of your browser or phone, or choose a photo.'
            : 'No camera could be started. Choose a photo instead.',
        )
      }
      const v = video.current
      if (stopped || !v) return stream.getTracks().forEach((t) => t.stop())
      v.srcObject = stream
      await v.play().catch(() => {})
      let find: Finder
      let head: Head
      try {
        setHint('Loading the scanner')
        ;[find, head] = await ready
      } catch {
        return calls.current.back(NO_TOOLS)
      }
      let now = 0
      let steady = 0
      let side = 0
      let last: Photo['marks'] | null = null
      const look = () => {
        if (stopped) return
        timer = setTimeout(look, 90)
        if (v.readyState < 2 || !v.videoWidth) return
        // Only what the oval shows is used: an upright picture from the middle.
        const [w, h] = [Math.min(v.videoWidth, v.videoHeight * 0.75), Math.min(v.videoHeight, v.videoWidth / 0.75)]
        const shot = grab(canvas, v, [(v.videoWidth - w) / 2, (v.videoHeight - h) / 2, w, h], Math.round(Math.min(720, w)))
        const faces = find.find(canvas)
        const seen = judge(head, faces, shot, STEPS[now]!, side)
        const still = Boolean(last && faces[0] && moved(last, faces[0]) < 0.02)
        last = faces[0] ?? null
        setGood(!seen.hint)
        setHint(seen.hint ?? 'Hold still')
        steady = !seen.hint && still ? steady + 1 : 0
        if (steady < 3) return
        steady = 0
        photos.current.push({ ...shot, marks: faces[0]! })
        buzz('done')
        if (now === 1) side = seen.side
        if (now === 0) side = 0
        now++
        setStep(now)
        setGood(false)
        if (now === STEPS.length) {
          stopped = true
          clearTimeout(timer)
          void calls.current.finish(photos.current)
        } else setHint(ASK[STEPS[now]!])
      }
      look()
    })()
    return () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [page])

  const pick = async (file: File | undefined) => {
    if (!file) return
    setProblem('')
    setPage('work')
    let picture: ImageBitmap
    try {
      picture = await createImageBitmap(file)
    } catch {
      return back('This picture could not be opened. Try another one.')
    }
    let ready: [Finder, Head]
    try {
      ready = await tools()
    } catch {
      return back(NO_TOOLS)
    }
    if (gone.current) return
    const canvas = document.createElement('canvas')
    const size = Math.min(1, 1400 / Math.max(picture.width, picture.height))
    const shot = grab(canvas, picture, [0, 0, picture.width, picture.height], Math.round(picture.width * size))
    picture.close()
    const faces = ready[0].find(canvas)
    const { hint } = judge(ready[1], faces, shot, 'front', 0, false)
    if (hint) return back(hint)
    await finish([{ ...shot, marks: faces[0]! }])
  }

  return (
    <Dialog title="Scan my face" onClose={onClose} tall>
      {page === 'start' && (
        <div className="scan-start">
          {problem && (
            <p className="note alert" role="alert">
              {problem}
            </p>
          )}
          <p>
            <b>Your face stays on this device.</b> It is never sent to Vigro or anyone else, and you can delete it at any time.
          </p>
          <ul className="bullets">
            <li>Scan only your own face.</li>
            <li>Take off glasses and a cap, and keep hair out of your face.</li>
            <li>Face a window or a lamp. Close your mouth.</li>
          </ul>
          <button
            type="button"
            className="btn primary"
            onClick={() => {
              setProblem('')
              photos.current = []
              setPage('camera')
            }}
          >
            <Icon name="camera" /> Use the camera
          </button>
          <label className="btn filepick">
            Choose a photo
            <input
              type="file"
              accept="image/*"
              onChange={(e) => {
                void pick(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          <p className="muted small">
            The camera looks from three sides, so it gives a better face than one photo. The scanner is a 7 MB download the first time.
          </p>
        </div>
      )}
      {page === 'camera' && (
        <div className="scan">
          <div className="scan-view" data-good={good || undefined}>
            <video ref={video} muted playsInline aria-label="Your camera" />
            <i aria-hidden="true" />
          </div>
          <p className="scan-hint" role="status">
            {hint}
          </p>
          <ol className="scan-steps" aria-label={`${step} of 3 done`}>
            {['Front', 'One side', 'Other side'].map((name, i) => (
              <li key={name} data-done={i < step || undefined} aria-current={i === step ? 'step' : undefined}>
                {i < step && <Icon name="check" size={16} />} {name}
              </li>
            ))}
          </ol>
          <div className="btns">
            {step > 0 && (
              <button type="button" className="btn primary" onClick={() => void finish(photos.current)}>
                That is enough
              </button>
            )}
            <button type="button" className="btn" onClick={() => back('')}>
              Stop
            </button>
          </div>
        </div>
      )}
      {page === 'work' && (
        <p role="status" className="scan-hint">
          Making your 3D face
        </p>
      )}
    </Dialog>
  )
}
