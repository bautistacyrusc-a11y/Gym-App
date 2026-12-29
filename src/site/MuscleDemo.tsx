import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Lit } from '../coach/lit.ts'
import type { Player } from '../coach/player.ts'
import { PARTS } from '../lib/parts.ts'
import { Catch } from '../ui/Catch.tsx'
import { Icon } from '../ui/Icon.tsx'
import site from './site.json'

const Stage = lazy(() => import('../coach/Stage.tsx'))
interface Move {
  name: string
  file: string
  steps: string[]
  primary: string[]
  assisting: string[]
  lit: { primary: string[]; assisting: string[] }
  foot?: 'primary' | 'assisting'
}
const MOVES = site.moves as unknown as Record<string, Move[]>
const saver = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData === true
const and = (names: string[]) => names.join(', ')

/** The demonstrations of the app, for the twelve parts of the body. */
export function MuscleDemo() {
  const [part, setPart] = useState('front-thighs')
  const [at, setAt] = useState(0)
  const [who, setWho] = useState<'man' | 'woman'>('man')
  const [wait, setWait] = useState(saver)
  const [shown, setShown] = useState('')
  const [failure, setFailure] = useState('')
  const [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [visible, setVisible] = useState(true)
  const [cue, setCue] = useState('')
  const player = useRef<Player | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const move = MOVES[part]![at]!
  const key = `${move.name} ${who}`
  const ready = shown === key
  const lit = useMemo(
    (): Lit => new Map((['assisting', 'primary'] as const).flatMap((role) => move.lit[role].map((id) => [id, role] as const))),
    [move],
  )
  // Nobody sees it further down the page, so it does not cost battery there.
  useEffect(() => {
    const see = new IntersectionObserver(([e]) => setVisible(e!.isIntersecting))
    see.observe(box.current!)
    return () => see.disconnect()
  }, [])
  const fail = useCallback((message: string) => setFailure(message), [])
  return (
    <div className="site-coach">
      <div className="site-stage" ref={box}>
        {!ready && <img src={`/art/moves/${who}/${move.file}.webp`} alt={`${move.name}, still picture`} width="320" height="320" />}
        {!wait && !failure && (
          <Catch onError={() => fail('The moving picture could not be downloaded.')}>
            <Suspense fallback={null}>
              <Stage
                name={move.name}
                who={who}
                lit={lit}
                foot={move.foot}
                playing={playing && visible}
                speed={1}
                playerRef={player}
                onReady={() => setShown(key)}
                onCue={setCue}
                onTurn={() => {}}
                onFail={fail}
              />
            </Suspense>
          </Catch>
        )}
        <p className="site-cue" aria-hidden="true">
          {ready && playing ? cue : ''}
        </p>
        <div className="site-tools">
          {ready && (
            <button type="button" className="btn icon" aria-label={playing ? 'Pause' : 'Play'} onClick={() => setPlaying(!playing)}>
              <Icon name={playing ? 'pause' : 'play'} />
            </button>
          )}
          {wait && (
            <button type="button" className="btn" onClick={() => setWait(false)}>
              Show it moving, under 1 MB
            </button>
          )}
          <button type="button" className="btn" onClick={() => setWho(who === 'man' ? 'woman' : 'man')}>
            {who === 'man' ? 'Show a woman' : 'Show a man'}
          </button>
        </div>
      </div>
      <ul className="site-muscles" aria-label="Muscles">
        {PARTS.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              aria-pressed={part === p.id}
              onClick={() => {
                setPart(p.id)
                setAt(0)
              }}
            >
              {p.name}
            </button>
          </li>
        ))}
      </ul>
      <div className="site-move">
        <h2 aria-live="polite">{move.name}</h2>
        <p>
          <i className="k-primary" /> Works {and(move.primary).toLowerCase()}
          {move.assisting.length > 0 && (
            <>
              <br />
              <i className="k-assisting" /> Helped by {and(move.assisting).toLowerCase()}
            </>
          )}
        </p>
        {failure && <p role="status">{failure} The steps still apply.</p>}
        <details>
          <summary>How to do it</summary>
          <ol className="steps">
            {move.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </details>
        <ul className="site-others" aria-label="Exercises for this muscle">
          {MOVES[part]!.map((m, i) => (
            <li key={m.name}>
              <button type="button" aria-pressed={i === at} onClick={() => setAt(i)}>
                <img src={`/art/moves/${who}/${m.file}.webp`} alt="" width="64" height="64" />
                <span>{m.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
