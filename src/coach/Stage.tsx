import { useEffect, useRef, type RefObject } from 'react'
import { Figure, type Me, type Who } from './figure.ts'
import type { Lit } from './lit.ts'
import { motionFor } from './moves.ts'
import { Player } from './player.ts'
import { postureOf, type Posture } from './postures.ts'

declare global {
  interface Window {
    /** Read by the browser tests. Holds no personal data. */
    __coach?: Player
  }
}
const NOTHING: Lit = new Map()
/** An exercise, or how the person stands when no exercise is shown. Arms hang wider beside broader hips. */
const moving = (name: string, posture?: Posture, me?: Me | null) =>
  posture ? postureOf(posture, Math.max(0, (me?.build.weight ?? 0.5) - 0.5) * 0.1) : motionFor(name)

/** The moving person. Loaded only when a demonstration is opened. */
export default function Stage({
  name,
  label = `Moving demonstration of ${name}. The steps are written below.`,
  posture,
  who,
  me = null,
  lit = NOTHING,
  foot,
  playing,
  speed = 1,
  playerRef,
  onReady,
  onCue = () => {},
  onTurn,
  onFail,
}: {
  name: string
  label?: string
  posture?: Posture
  who: Who
  me?: Me | null
  lit?: Lit
  foot?: 'primary' | 'assisting'
  playing: boolean
  speed?: number
  playerRef: RefObject<Player | null>
  onReady: () => void
  onCue?: (text: string) => void
  onTurn: () => void
  onFail: (message: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const latest = useRef({ me, posture, label, lit, foot, playing, speed, onReady, onCue, onTurn, onFail })
  useEffect(() => {
    latest.current = { me, posture, label, lit, foot, playing, speed, onReady, onCue, onTurn, onFail }
  })
  const update = useRef<(() => Promise<void>) | null>(null)
  useEffect(() => {
    let stopped = false
    let player: Player | null = null
    const canvas = document.createElement('canvas')
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', latest.current.label)
    void (async () => {
      let { me: worn, posture: held } = latest.current
      const motion = moving(name, held, worn)
      if (!motion) return latest.current.onFail('This exercise has no demonstration.')
      let figure: Figure
      try {
        figure = await Figure.load(who, worn)
      } catch {
        if (!stopped) latest.current.onFail('The demonstration could not be downloaded.')
        return
      }
      // The page may have been left while the download was running.
      if (stopped || !box.current) return figure.dispose()
      box.current.append(canvas)
      let p: Player
      try {
        p = new Player(canvas, figure, motion, {
          onCue: (t) => latest.current.onCue(t),
          onTurn: () => latest.current.onTurn(),
          onLost: () => latest.current.onFail('The demonstration stopped. This can happen when the device is low on memory.'),
        })
        player = playerRef.current = window.__coach = p
        p.light(latest.current.lit, latest.current.foot)
        p.pace(latest.current.speed)
        p.draw()
        p.play(latest.current.playing)
        latest.current.onReady()
      } catch {
        return latest.current.onFail('This browser cannot show 3D graphics.')
      }
      // Changes while one body is made are taken together, and the newest wins.
      let busy = false
      const change = async () => {
        if (busy) return
        busy = true
        try {
          while (!stopped && (latest.current.me !== worn || latest.current.posture !== held)) {
            const { me: next, posture: to } = latest.current
            const body = next === worn ? undefined : await Figure.load(who, next)
            if (stopped) return body?.dispose()
            ;[worn, held] = [next, to]
            p.change(moving(name, to, next)!, body)
            p.light(latest.current.lit, latest.current.foot)
          }
        } catch {
          if (!stopped) latest.current.onFail('Your body could not be downloaded.')
        } finally {
          busy = false
        }
      }
      update.current = change
      void change()
    })()
    return () => {
      stopped = true
      update.current = null
      player?.dispose()
      if (playerRef.current === player) playerRef.current = null
      if (window.__coach === player) delete window.__coach
      canvas.remove()
    }
  }, [name, who, playerRef])
  useEffect(() => void update.current?.(), [me, posture])
  useEffect(() => playerRef.current?.play(playing), [playing, playerRef])
  useEffect(() => {
    playerRef.current?.pace(speed)
  }, [speed, playerRef])
  useEffect(() => playerRef.current?.light(lit, foot), [lit, foot, playerRef])
  return <div ref={box} className="canvas" />
}
