import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useApp } from '../app-context.tsx'
import type { Style } from '../coach/figure.ts'
import type { Player } from '../coach/player.ts'
import type { Posture } from '../coach/postures.ts'
import { dropFace, keepFace } from '../data/mine.ts'
import { formatNumber, round } from '../lib/units.ts'
import { Page } from '../shell/Page.tsx'
import { useUnits } from '../shell/hooks.ts'
import { Catch } from '../ui/Catch.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { Check } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'
import { BodyFields, bodyProblem, bodyProfile, knownBody, saveBody } from './BodyCheck.tsx'
import { FaceScan } from './FaceScan.tsx'
import { useBody } from './useMe.ts'

const load = () => import('../coach/Stage.tsx')
const LB = 0.45359237
const POSES: [Posture, string][] = [
  ['stand', 'Stand'],
  ['flex', 'Flex'],
  ['run', 'Run'],
]
const VIEWS: [string, number, boolean][] = [
  ['Front', 0, false],
  ['Side', 90, false],
  ['Back', 180, false],
  ['Face', 12, true],
]
const TYPES: [string, number | null][] = [
  ['Auto', null],
  ['Soft', 0.05],
  ['Usual', 0.35],
  ['Fit', 0.65],
  ['Muscular', 0.95],
]
const HAIR: [Style | 'none', string][] = [
  ['short', 'Short'],
  ['neat', 'Neat'],
  ['full', 'Full'],
  ['curly', 'Curly'],
  ['bob', 'Bob'],
  ['tied', 'Tied back'],
  ['none', 'Shaved'],
]
const DYES: [string | null, string, string][] = [
  [null, 'Brown', '#4a3020'],
  ['#14110f', 'Black', '#14110f'],
  ['#8a6238', 'Light brown', '#8a6238'],
  ['#c9a468', 'Blond', '#c9a468'],
  ['#8c3a1c', 'Red', '#8c3a1c'],
  ['#8f8f8f', 'Grey', '#8f8f8f'],
]

/** The own body in 3D, made from height, weight and waist, with the own face on it. */
export function MyBodyPage() {
  const { db, profile, settings, today, mine, updateMine, updateProfile, notify } = useApp()
  const unit = useUnits().load
  const calm = settings.reduce_motion || matchMedia('(prefers-reduced-motion: reduce)').matches
  const { body, numbers, face, failed } = useBody()
  const [weight, setWeight] = useState<number | null>(null)
  const [posture, setPosture] = useState<Posture>('stand')
  const [view, setView] = useState<string | null>('Front')
  const [scan, setScan] = useState(false)
  const [drop, setDrop] = useState(false)
  const [ready, setReady] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [Stage, setStage] = useState(() => lazy(load))
  const player = useRef<Player | null>(null)

  const known = Boolean(numbers?.height && numbers.kg)
  const { made } = mine
  const who = made ? mine.who : profile.sex === 'female' || (!profile.sex && settings.coach === 'woman') ? 'woman' : 'man'
  useEffect(() => {
    if (known && !made) void updateMine({ made: true, on: true, who })
    // Runs once, as soon as there is something to show.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [known, made])

  const shown = useDeferredValue(weight)
  const me = useMemo(() => (body ? (shown === null ? body.now : body.at(shown)) : null), [body, shown])
  const mass = (kg: number) => `${formatNumber(round(unit === 'lb' ? kg / LB : kg, 1))} ${unit}`
  const look = (name: string) => {
    const [, angle, near] = VIEWS.find((v) => v[0] === name)!
    setView(name)
    player.current?.look(angle, near)
  }
  const title = 'My 3D body'
  if (numbers && !known)
    return (
      <Page title={title} back="/anatomy">
        <Numbers
          onSave={async (a, kg) => {
            await updateProfile(bodyProfile(a, unit))
            await saveBody(db, a, kg, unit, today)
          }}
        />
      </Page>
    )
  const at = weight ?? body?.kg ?? 0
  const misfit = face && face.who !== who
  return (
    <Page title={title} back="/anatomy" desk="split">
      <div className="mybody">
        <div className="demo-stage tall">
          {me && !failure && (
            <Catch onError={() => setFailure('Your body could not be downloaded.')}>
              <Suspense fallback={null}>
                <Stage
                  name={title}
                  label={`Your body in 3D at ${mass(at)}. Drag sideways to turn it.`}
                  posture={posture}
                  who={who}
                  me={me}
                  playing={!calm}
                  playerRef={player}
                  onReady={() => {
                    setReady(true)
                    // Another body starts from the side that was chosen.
                    if (view && view !== 'Front') look(view)
                  }}
                  onTurn={() => setView(null)}
                  onFail={(m) => {
                    setReady(false)
                    setFailure(m)
                  }}
                />
              </Suspense>
            </Catch>
          )}
          {!ready && !failure && !failed && (
            <p className="demo-wait small" role="status">
              Making your body
            </p>
          )}
        </div>
        {(failure || failed) && (
          <div className="note alert">
            <p role="alert">{failure ?? 'Your body could not be downloaded.'}</p>
            <button
              type="button"
              className="btn"
              onClick={() => {
                if (failed) return location.reload()
                setFailure(null)
                setStage(() => lazy(load))
              }}
            >
              Try again
            </button>
          </div>
        )}
        <div className="faces" role="group" aria-label="Look from">
          {VIEWS.map(([name]) => (
            <button type="button" key={name} aria-pressed={view === name} onClick={() => look(name)}>
              {name}
            </button>
          ))}
        </div>
        <div className="faces three" role="group" aria-label="Pose">
          {POSES.map(([id, name]) => (
            <button
              type="button"
              key={id}
              aria-pressed={posture === id}
              onClick={() => {
                setPosture(id)
                setView(null)
              }}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      <div>
        {body && (
          <section className="section">
            <h2>Your weight</h2>
            <p className="bodykg num" aria-live="polite">
              {mass(at)}
            </p>
            <div className={`faces ${body.goal ? 'two' : 'one'}`} role="group" aria-label="Weight shown">
              <button type="button" aria-pressed={weight === null} onClick={() => setWeight(null)}>
                Now
              </button>
              {body.goal && (
                <button type="button" aria-pressed={weight === body.goal} onClick={() => setWeight(body.goal)}>
                  My goal
                </button>
              )}
            </div>
            <label className="field">
              <span>Try another weight</span>
              <input
                type="range"
                min={Math.ceil(body.range[0])}
                max={Math.floor(body.range[1])}
                step={1}
                value={Math.round(at)}
                aria-valuetext={mass(at)}
                onChange={(e) => setWeight(Number(e.target.value))}
              />
            </label>
            <p className="muted small">
              This is a drawing from your numbers, not a promise. Your muscle stays the same in it, because nobody can know how yours will
              change.
            </p>
          </section>
        )}
        <section className="section">
          <h2>Your face</h2>
          {misfit && <p className="note">Your face was scanned for the other body. Scan it again to see it here.</p>}
          <div className="btns">
            <button type="button" className={`btn ${face ? '' : 'primary'}`} onClick={() => setScan(true)}>
              <Icon name="camera" /> {face ? 'Scan again' : 'Scan my face'}
            </button>
            {face && (
              <button type="button" className="btn danger" onClick={() => setDrop(true)}>
                Delete my face
              </button>
            )}
          </div>
          <p className="muted small">Your face stays on this device and is never sent. It is deleted when you sign out.</p>
        </section>
        <section className="section">
          <h2>Which looks like you?</h2>
          <div className="faces types" role="group" aria-label="Body type">
            {TYPES.map(([name, muscle]) => (
              <button type="button" key={name} aria-pressed={mine.muscle === muscle} onClick={() => void updateMine({ muscle })}>
                {name}
              </button>
            ))}
          </div>
          <p className="muted small">
            {mine.muscle !== null
              ? 'Your height and weight stay the same. Only the share of muscle changes.'
              : numbers?.waist || numbers?.fat
                ? 'Auto works it out from your height, weight and waist.'
                : 'Auto takes a usual body. Add your waist for a closer one.'}{' '}
            <Link to="/progress/measurements">Change my measurements</Link>
          </p>
          <div className="faces two" role="group" aria-label="Body">
            {(['man', 'woman'] as const).map((w) => (
              <button type="button" key={w} aria-pressed={who === w} onClick={() => void updateMine({ who: w })}>
                {w === 'man' ? 'Man' : 'Woman'}
              </button>
            ))}
          </div>
        </section>
        <section className="section">
          <h2>Your hair</h2>
          <div className="faces hairs" role="group" aria-label="Hairstyle">
            {HAIR.map(([hair, name]) => (
              <button type="button" key={hair} aria-pressed={mine.hair === hair} onClick={() => void updateMine({ hair })}>
                {name}
              </button>
            ))}
          </div>
          <div className="dyes" role="group" aria-label="Hair colour">
            {DYES.map(([dye, name, color]) => (
              <button
                type="button"
                key={name}
                aria-pressed={mine.dye === dye}
                aria-label={name}
                title={name}
                onClick={() => void updateMine({ dye })}
              >
                <i style={{ background: color }} />
              </button>
            ))}
          </div>
        </section>
        <section className="section">
          <Check
            label="Show me in the app"
            hint="On the Muscles tab and in every exercise demonstration."
            checked={mine.on}
            onChange={(on) => void updateMine({ on })}
          />
        </section>
      </div>
      {scan && (
        <FaceScan
          who={who}
          onClose={() => setScan(false)}
          onDone={async (f) => {
            await keepFace(db, f)
            setScan(false)
            look('Face')
            notify('Your face is on your 3D body')
          }}
        />
      )}
      {drop && (
        <Dialog title="Delete my face?" onClose={() => setDrop(false)}>
          <p>Your 3D face is removed from this device. Your body stays.</p>
          <div className="btns">
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                setDrop(false)
                void dropFace(db).then(() => notify('Your face was deleted'))
              }}
            >
              Delete
            </button>
            <button type="button" className="btn" onClick={() => setDrop(false)}>
              Keep it
            </button>
          </div>
        </Dialog>
      )}
    </Page>
  )
}

/** Height and weight are all that is needed. The rest makes the body closer. */
function Numbers({ onSave }: { onSave: (a: ReturnType<typeof knownBody>, kg: number | null) => Promise<void> }) {
  const { profile } = useApp()
  const unit = useUnits().load
  const [answers, setAnswers] = useState(() => knownBody(profile, unit))
  const [weight, setWeight] = useState<number | null>(null)
  const [problem, setProblem] = useState('')
  return (
    <form
      className="section stack"
      onSubmit={(e) => {
        e.preventDefault()
        const wrong = !answers.height || !weight ? 'Fill in your height and weight.' : bodyProblem(answers, weight, unit)
        setProblem(wrong)
        if (!wrong) void onSave(answers, weight)
      }}
    >
      <p>Your numbers make the body. Height and weight are enough, and your waist makes it closer.</p>
      <BodyFields value={answers} weight={weight} unit={unit} onChange={setAnswers} onWeight={setWeight} />
      {problem && (
        <p className="note alert" role="alert">
          {problem}
        </p>
      )}
      <button className="btn primary">Make my body</button>
    </form>
  )
}
