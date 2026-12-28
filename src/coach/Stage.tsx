import { useEffect, useRef, type RefObject } from 'react'
import { Figure, type Who } from './figure.ts'
import type { Lit } from './lit.ts'
import { motionFor } from './moves.ts'
import { Player } from './player.ts'

declare global {
  interface Window {
    /** Read by the browser tests. Holds no personal data. */
    __coach?: Player
  }
}

/** The moving person. Loaded only when a demonstration is opened. */
export default function Stage({
  name,
  who,
  lit,
  foot,
  playing,
  speed,
  playerRef,
  onReady,
  onCue,
  onTurn,
  onFail,
}: {
  name: string
  who: Who
  lit: Lit
  foot?: 'primary' | 'assisting'
  playing: boolean
  speed: number
  playerRef: RefObject<Player | null>
  onReady: () => void
  onCue: (text: string) => void
  onTurn: () => void
  onFail: (message: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const latest = useRef({ lit, foot, playing, speed, onReady, onCue, onTurn, onFail })
  useEffect(() => {
    latest.current = { lit, foot, playing, speed, onReady, onCue, onTurn, onFail }
  })
  useEffect(() => {
    let stopped = false
    let player: Player | null = null
    let figure: Figure | null = null
    const canvas = document.createElement('canvas')
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', `Moving demonstration of ${name}. The steps are written below.`)
    void (async () => {
      const motion = motionFor(name)
      if (!motion) return latest.current.onFail('This exercise has no demonstration.')
      try {
        figure = await Figure.load(who)
      } catch {
        if (!stopped) latest.current.onFail('The demonstration could not be downloaded.')
        return
      }
      // The page may have been left while the download was running.
      if (stopped || !box.current) return figure.dispose()
      box.current.append(canvas)
      try {
        const p = new Player(canvas, figure, motion, {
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
        latest.current.onFail('This browser cannot show 3D graphics.')
      }
    })()
    return () => {
      stopped = true
      player?.dispose()
      if (playerRef.current === player) playerRef.current = null
      if (window.__coach === player) delete window.__coach
      canvas.remove()
    }
  }, [name, who, playerRef])
  useEffect(() => playerRef.current?.play(playing), [playing, playerRef])
  useEffect(() => {
    playerRef.current?.pace(speed)
  }, [speed, playerRef])
  useEffect(() => playerRef.current?.light(lit, foot), [lit, foot, playerRef])
  return <div ref={box} className="canvas" />
}
