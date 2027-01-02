import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../app-context.tsx'
import { litOf } from '../coach/lit.ts'
import type { Player } from '../coach/player.ts'
import type { MuscleRole, Role } from '../data/types.ts'
import { expandRoles } from '../lib/muscles.ts'
import { Catch } from '../ui/Catch.tsx'
import { Icon } from '../ui/Icon.tsx'
import { stillOf, useWho, WhoSwitch } from './Pictures.tsx'
import { useShownMe } from './useMe.ts'

const load = () => import('../coach/Stage.tsx')
interface Guide {
  steps: string[]
  avoid: string[]
}
const VIEWS: [string, number][] = [
  ['Front', 0],
  ['Side', 90],
  ['Back', 180],
]
const saver = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true

/** Shows how a catalog exercise is done: the moving person, the steps and the usual mistakes. */
export function Demo({ name, roles }: { name: string; roles: MuscleRole[] }) {
  const { muscles, muscleMap, groups, settings } = useApp()
  const calm = settings.reduce_motion || matchMedia('(prefers-reduced-motion: reduce)').matches
  const [wait, setWait] = useState(saver)
  const [ready, setReady] = useState(false)
  const [playing, setPlaying] = useState(!calm)
  const [slow, setSlow] = useState(false)
  const [view, setView] = useState<number | null>(null)
  const [cue, setCue] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  const [Stage, setStage] = useState(() => lazy(load))
  const [guide, setGuide] = useState<Guide | null | undefined>(undefined)
  const player = useRef<Player | null>(null)
  const who = useWho()
  const me = useShownMe()
  // The still shows the model, so it would jump to another person.
  const still = me === null ? stillOf({ name }, who) : null

  useEffect(() => {
    import('../coach/how-to.json').then((m) => setGuide((m.default as Record<string, Guide>)[name] ?? null)).catch(() => setGuide(null))
  }, [name])
  const key = JSON.stringify(roles)
  const { lit, foot } = useMemo(() => litOf(expandRoles(JSON.parse(key) as MuscleRole[], muscles), muscles), [key, muscles])
  const fail = useCallback((message: string) => {
    setReady(false)
    setFailure(message)
  }, [])
  const names = (role: Role) =>
    roles
      .filter((r) => r.role === role)
      .flatMap((r) => (r.group_id ? groups.find((g) => g.id === r.group_id) : muscleMap.get(r.muscle_id ?? ''))?.common_name ?? [])
      .join(', ')
  return (
    <div className="demo">
      <div className="demo-stage">
        {still && !ready && <img src={still} alt={`${name}, still picture`} width="320" height="320" />}
        {!wait && !failure && me !== undefined && (
          <Catch onError={() => fail('The demonstration could not be downloaded.')}>
            <Suspense fallback={null}>
              <Stage
                name={name}
                who={who}
                me={me}
                lit={lit}
                foot={foot}
                playing={playing}
                speed={slow ? 0.5 : 1}
                playerRef={player}
                onReady={() => setReady(true)}
                onCue={setCue}
                onTurn={() => setView(null)}
                onFail={fail}
              />
            </Suspense>
          </Catch>
        )}
        {!ready && !failure && !wait && (
          <p className="demo-wait small" role="status">
            Loading the demonstration
          </p>
        )}
      </div>
      {ready && <p className="cue">{cue}</p>}
      {wait && (
        <button type="button" className="btn" onClick={() => setWait(false)}>
          Load the demonstration, under 1 MB
        </button>
      )}
      {failure && (
        <div className="note alert">
          <p role="alert">{failure} The steps below still apply.</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setFailure(null)
              setStage(() => lazy(load))
            }}
          >
            Try the demonstration again
          </button>
        </div>
      )}
      {ready && (
        <div className="demo-tools">
          <button type="button" className="btn primary" onClick={() => setPlaying(!playing)}>
            <Icon name={playing ? 'pause' : 'play'} size={18} /> {playing ? 'Pause' : 'Play'}
          </button>
          <button type="button" className="btn" aria-pressed={slow} onClick={() => setSlow(!slow)}>
            Slow
          </button>
          <div className="faces" role="group" aria-label="Look from">
            {VIEWS.map(([label, angle]) => (
              <button
                type="button"
                key={label}
                aria-pressed={view === angle}
                onClick={() => {
                  setView(angle)
                  player.current?.look(angle)
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      <WhoSwitch />
      <ul className="works">
        {names('primary') && (
          <li>
            <i className="k-primary" />
            <span>
              <b>Works most</b> {names('primary')}
            </span>
          </li>
        )}
        {names('assisting') && (
          <li>
            <i className="k-assisting" />
            <span>
              <b>Also helps</b> {names('assisting')}
            </span>
          </li>
        )}
      </ul>
      {guide && (
        <>
          <h3>Step by step</h3>
          <ol className="steps">
            {guide.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
          <h3>Common mistakes</h3>
          <ul className="avoid">
            {guide.avoid.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <p className="muted small">Start light and stop if something hurts. This is general guidance, not medical advice.</p>
        </>
      )}
      {guide === null && <p className="muted">The steps could not be loaded. Try again when you are online.</p>}
    </div>
  )
}
