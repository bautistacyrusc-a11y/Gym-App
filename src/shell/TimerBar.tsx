import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useApp } from '../app-context.tsx'
import type { RestTimer } from '../data/db.ts'
import { formatTimer } from '../lib/units.ts'
import { Icon } from '../ui/Icon.tsx'
import { timerAlert } from './alerts.ts'

/** Splits a repeating clock into its current interval. */
export function readTimer(t: RestTimer, now: number) {
  const left = t.endsAt - now
  if (!t.intervalMs || left <= 0) return { left, total: t.totalMs, round: 0, rounds: 0 }
  const elapsed = Math.max(0, t.totalMs - left)
  const round = Math.floor(elapsed / t.intervalMs)
  return { left: (round + 1) * t.intervalMs - elapsed, total: t.intervalMs, round: round + 1, rounds: Math.round(t.totalMs / t.intervalMs) }
}

export function TimerBar() {
  const { timer, setTimer, settings } = useApp()
  const [now, setNow] = useState(() => Date.now())
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // Which end or interval has already been announced.
  const told = useRef('')

  useEffect(() => {
    if (!timer) return
    const tick = () => {
      const t = Date.now()
      setNow(t)
      const r = readTimer(timer, t)
      const over = r.left <= 0
      const mark = `${timer.endsAt}:${over ? 'end' : r.round}`
      if (mark === told.current) return
      const first = told.current === '' || !told.current.startsWith(`${timer.endsAt}:`)
      told.current = mark
      // Stay quiet for a timer that ran out long ago, for example before a reload.
      const late = over && t - timer.endsAt > 10_000
      if (timer.muted || late || (first && !over)) return
      timerAlert(settings, over ? (timer.kind === 'rest' ? 'Rest is over' : 'Time is up') : `Interval ${r.round}`)
    }
    const first = setTimeout(tick, 0)
    const id = setInterval(tick, 250)
    return () => {
      clearTimeout(first)
      clearInterval(id)
    }
  }, [timer, settings])

  if (!timer) return null
  const r = readTimer(timer, now)
  const over = r.left <= 0
  const title = timer.kind === 'rest' ? 'Rest' : 'Clock'
  const next = () => {
    void setTimer(null)
    const go = () => document.querySelector<HTMLElement>('[data-next-set]')?.focus()
    if (pathname === `/workout/${timer.workoutId}`) go()
    else void Promise.resolve(navigate(`/workout/${timer.workoutId}`)).then(() => setTimeout(go, 400))
  }
  return (
    <section className="timer" aria-label={timer.kind === 'rest' ? 'Rest timer' : 'Set clock'}>
      {!over && <div className="bar" style={{ transform: `scaleX(${Math.min(1, r.left / r.total)})` }} />}
      <div className="left">
        <output aria-live="off">{formatTimer(r.left)}</output>
        <span className="small">{over ? `${title} over` : r.rounds ? `Interval ${r.round} of ${r.rounds}` : title}</span>
      </div>
      <span className="sr-only" role="status">
        {over ? `${title} is over` : ''}
      </span>
      {!over &&
        !r.rounds &&
        ([-15, 15] as const).map((s) => (
          <button
            key={s}
            type="button"
            className="btn"
            onClick={() => {
              const endsAt = Math.max(Date.now(), timer.endsAt + s * 1000)
              void setTimer({ ...timer, endsAt, totalMs: Math.max(timer.totalMs, endsAt - Date.now()) })
            }}
            aria-label={s > 0 ? 'Add 15 seconds' : 'Take off 15 seconds'}
          >
            {s > 0 ? '+15' : '−15'}
          </button>
        ))}
      <button type="button" className="btn" onClick={next}>
        {over ? 'Next set' : 'Skip'}
      </button>
      {!over && (
        <>
          <button
            type="button"
            className="btn icon"
            aria-pressed={timer.muted}
            aria-label="Mute this timer"
            onClick={() => void setTimer({ ...timer, muted: !timer.muted })}
          >
            <Icon name={timer.muted ? 'muted' : 'bell'} />
          </button>
          <button type="button" className="btn" onClick={() => void setTimer(null)}>
            Stop
          </button>
        </>
      )}
      {over && (
        <button type="button" className="btn icon" aria-label="Close timer" onClick={() => void setTimer(null)}>
          <Icon name="cross" />
        </button>
      )}
    </section>
  )
}
