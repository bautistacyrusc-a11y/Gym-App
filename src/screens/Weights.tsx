import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useApp } from '../app-context.tsx'
import { setPlanWeights } from '../data/actions.ts'
import { bestLifts, latestBodyWeight } from '../data/queries.ts'
import type { Profile } from '../data/types.ts'
import { formatNumber, fromKg, round, toKg } from '../lib/units.ts'
import { guessFives, liftFor, LIFTS, maxOf, type Lift, type Maxes } from '../lib/weights.ts'
import { useUnits } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Field, NumberInput } from '../ui/Fields.tsx'

export type Answers = Record<Lift, { weight: number | null; reps: number | null }>
const KEYS = Object.keys(LIFTS) as Lift[]

/** Which of the three lifts the exercises of a plan depend on. */
export const liftsOf = (names: string[]) => KEYS.filter((k) => names.some((n) => liftFor(n) === k))

export function maxesOf(a: Answers, unit: 'kg' | 'lb'): Maxes {
  const out: Maxes = {}
  for (const k of KEYS) if (a[k].weight && a[k].reps) out[k] = maxOf(toKg(a[k].weight, unit), a[k].reps)
  return out
}
export const problemOf = (a: Answers): string =>
  KEYS.some((k) => a[k].weight && a[k].reps && a[k].reps > 10)
    ? 'Use a set of 10 reps or fewer. Longer sets say little about strength.'
    : ''

export const enteredMaxes = (p: Pick<Profile, 'max_squat_kg' | 'max_bench_kg' | 'max_deadlift_kg'>): Maxes => ({
  ...(p.max_squat_kg && { squat: p.max_squat_kg }),
  ...(p.max_bench_kg && { bench: p.max_bench_kg }),
  ...(p.max_deadlift_kg && { deadlift: p.max_deadlift_kg }),
})
/** Keeps what was entered, so the app knows the limits before anything is logged. */
export const maxFields = (m: Maxes) =>
  Object.fromEntries(KEYS.flatMap((k) => (m[k] ? [[`max_${k}_kg`, Math.min(1000, round(m[k], 2))]] : []))) as Partial<
    Pick<Profile, 'max_squat_kg' | 'max_bench_kg' | 'max_deadlift_kg'>
  >

/** The lifts someone has logged or entered, or empty rows. Null while loading. */
export function useAnswers(): [Answers | null, (a: Answers) => void] {
  const { db, profile } = useApp()
  const { load: unit } = useUnits()
  const [typed, setTyped] = useState<Answers | null>(null)
  const logged = useLiveQuery(() => bestLifts(db), [db])
  if (typed) return [typed, setTyped]
  if (!logged) return [null, setTyped]
  const entered = enteredMaxes(profile)
  const of = (k: Lift) =>
    logged[k] && maxOf(logged[k].kg, logged[k].reps) >= (entered[k] ?? 0)
      ? { weight: round(fromKg(logged[k].kg, unit), 1), reps: logged[k].reps }
      : entered[k]
        ? { weight: round(fromKg(entered[k], unit), 1), reps: 1 }
        : { weight: null, reps: 5 }
  return [{ squat: of('squat'), bench: of('bench'), deadlift: of('deadlift') }, setTyped]
}

/** Asks for one good set of each main lift. */
export function LiftFields({
  lifts,
  value,
  onChange,
  plain,
}: {
  lifts: Lift[]
  value: Answers
  onChange: (a: Answers) => void
  /** Without the part about a plan. */
  plain?: boolean
}) {
  const { db, profile, settings } = useApp()
  const { load: unit } = useUnits()
  const [guess, setGuess] = useState(false)
  const [sex, setSex] = useState<'male' | 'female'>(settings.coach === 'woman' ? 'female' : 'male')
  const [body, setBody] = useState<number | null | undefined>(undefined)
  const known = useLiveQuery(() => latestBodyWeight(db), [db])
  const weight = body === undefined ? (known ? round(fromKg(known, unit), 1) : null) : body
  const fill = () => {
    if (!weight) return
    const g = guessFives(toKg(weight, unit), profile.experience, sex, unit)
    const next = { ...value }
    for (const k of KEYS) next[k] = { weight: round(fromKg(g[k], unit), 1), reps: 5 }
    onChange(next)
    setGuess(false)
  }
  return (
    <fieldset className="form lifts">
      <legend>What can you lift now?</legend>
      <p className="muted small">
        Enter a good set you did lately.{plain ? '' : ' You then get the weight for every exercise in the plan.'}
      </p>
      {lifts.map((k) => (
        <div className="lift" key={k}>
          <strong>{LIFTS[k]}</strong>
          <Field label={unit}>
            <NumberInput
              max={1500}
              value={value[k].weight}
              label={`${LIFTS[k]}, ${unit}`}
              onChange={(weight) => onChange({ ...value, [k]: { ...value[k], weight } })}
            />
          </Field>
          <Field label="Reps">
            <NumberInput
              mode="integer"
              max={30}
              value={value[k].reps}
              label={`${LIFTS[k]}, reps`}
              onChange={(reps) => onChange({ ...value, [k]: { ...value[k], reps } })}
            />
          </Field>
        </div>
      ))}
      {guess ? (
        <div className="note form">
          <div className="faces two" role="group" aria-label="Sex">
            {(['male', 'female'] as const).map((s) => (
              <button type="button" key={s} aria-pressed={sex === s} onClick={() => setSex(s)}>
                {s === 'male' ? 'Male' : 'Female'}
              </button>
            ))}
          </div>
          <Field label={`Your body weight, ${unit}`}>
            <NumberInput max={1000} value={weight} onChange={setBody} />
          </Field>
          <button type="button" className="btn" disabled={!weight} onClick={fill}>
            Fill in light starting weights
          </button>
          <p className="muted small">A careful guess from your body weight and experience, not a test.</p>
        </div>
      ) : (
        <button type="button" className="btn" onClick={() => setGuess(true)}>
          I do not know
        </button>
      )}
      <details>
        <summary>How the weights are worked out</summary>
        <p className="small">
          Your set gives an estimated best single: weight × (1 + reps ÷ 30). Each exercise starts from a rough share of that, lowered for
          its reps and rounded down to what you can load. People and machines differ, so change any weight that feels wrong. An estimate is
          not a lift you have done.
        </p>
      </details>
    </fieldset>
  )
}

/** Works the weights of a plan out again, for example after getting stronger. */
export function WeightsDialog({ programId, names, onClose }: { programId: string; names: string[]; onClose: () => void }) {
  const { db, notify, updateProfile } = useApp()
  const { load: unit } = useUnits()
  const [answers, setAnswers] = useAnswers()
  const [problem, setProblem] = useState('')
  if (!answers) return null
  const maxes = maxesOf(answers, unit)
  return (
    <Dialog title="My weights" onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          const wrong = problemOf(answers)
          setProblem(wrong)
          if (wrong) return
          void updateProfile(maxFields(maxes))
            .then(() => setPlanWeights(db, programId, maxes, unit))
            .then((n) => {
              notify(`${formatNumber(n)} exercises now have a weight.`)
              onClose()
            })
            .catch((x: Error) => setProblem(x.message))
        }}
      >
        <LiftFields lifts={liftsOf(names)} value={answers} onChange={setAnswers} />
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        <button className="btn primary" disabled={!Object.keys(maxes).length}>
          Work out my weights
        </button>
      </form>
    </Dialog>
  )
}
