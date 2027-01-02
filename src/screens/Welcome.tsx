import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import { alive, create } from '../data/repo.ts'
import { AIMS, NO_EQUIPMENT, SPORTS } from '../lib/aims.ts'
import { toCanonical } from '../lib/measure.ts'
import { DISCIPLINES } from '../lib/training.ts'
import { formatNumber } from '../lib/units.ts'
import { useExercises } from '../shell/hooks.ts'
import { CheckGroup, Field, NumberInput, Select } from '../ui/Fields.tsx'
import { BodyFields, bodyProblem, bodyProfile, NO_BODY, saveBody, type Load } from './BodyCheck.tsx'
import { capital } from './ExerciseList.tsx'

const GYM = [
  'back-extension bench',
  'bands',
  'barbell',
  'bench',
  'bike',
  'box',
  'cable machine',
  'dip bars',
  'dumbbells',
  'kettlebell',
  'machines',
  'pull-up bar',
  'rack',
  'rower',
]
const TITLES = ['About you', 'Your body', 'Your goal', 'Your training', 'Your equipment']
const LEVELS: [string, string, string][] = [
  ['beginner', 'Beginner', 'New to this, or back after a long break.'],
  ['intermediate', 'Intermediate', 'Training regularly for about six months or more.'],
  ['advanced', 'Advanced', 'Several years of steady, planned training.'],
]
const PLACES: [string, string][] = [
  ['gym', 'A full gym'],
  ['home', 'At home or somewhere smaller'],
  ['none', 'No equipment'],
]

function Choices({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string
  value: string
  options: [value: string, label: string, note?: string][]
  onChange: (v: string) => void
}) {
  return (
    <fieldset>
      <legend>{legend}</legend>
      {options.map(([k, label, note]) => (
        <label className="check choice" key={k}>
          <input type="radio" name={legend} checked={value === k} onChange={() => onChange(k)} />
          <span>
            {label}
            {note && <span className="muted small block">{note}</span>}
          </span>
        </label>
      ))}
    </fieldset>
  )
}

/** Asked once, before any program is suggested. Every answer can be changed later. */
export function Welcome() {
  const { db, profile, settings, today, updateProfile, updateSettings } = useApp()
  const exercises = useExercises()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  // The step is in the address, so the phone's back button works. A reload starts over with the answers.
  const [reached, setReached] = useState(0)
  const step = Math.max(0, Math.min(Number(params.get('step')) || 0, reached))
  const [name, setName] = useState(profile.display_name)
  const [unit, setUnit] = useState(settings.load_unit as Load)
  const [weight, setWeight] = useState<number | null>(null)
  const [body, setBody] = useState(NO_BODY)
  const [goal, setGoal] = useState(profile.main_goal ?? '')
  const [target, setTarget] = useState<number | null>(null)
  const [sport, setSport] = useState<string>(SPORTS[0]!)
  const [experience, setExperience] = useState(profile.experience)
  const [days, setDays] = useState(String(profile.days_per_week))
  const [minutes, setMinutes] = useState(String(profile.session_minutes))
  const [place, setPlace] = useState('')
  const [gym, setGym] = useState(GYM)
  const [home, setHome] = useState<string[]>([])
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const equipment = useMemo(
    () =>
      [...new Set((exercises ?? []).filter((e) => !e.user_id).flatMap((e) => e.equipment))]
        .sort()
        .map((e): [string, string] => [e, capital(e)]),
    [exercises],
  )

  const heading = useRef<HTMLHeadingElement>(null)
  const shown = useRef(step)
  useEffect(() => {
    document.title = `${TITLES[step]} · Vigro`
    if (shown.current === step) return
    shown.current = step
    setProblem('')
    scrollTo(0, 0)
    heading.current?.focus()
  }, [step])

  const byWeight = goal === 'lose' || goal === 'gain'
  const check = (): string => {
    const possible = (v: number) => toCanonical(v, unit) >= 20 && toCanonical(v, unit) <= 500
    if (step === 0 && weight !== null && !possible(weight)) return `Check your weight. Is it in ${unit}?`
    if (step === 1) return bodyProblem(body, weight, unit)
    if (step === 2 && !goal) return 'Choose a goal first.'
    if (step === 2 && byWeight && target !== null) {
      if (!possible(target)) return `Check your target weight. Is it in ${unit}?`
      if (weight !== null && (goal === 'lose' ? target >= weight : target <= weight))
        return `To ${AIMS[goal]!.verb}, the target has to be ${goal === 'lose' ? 'below' : 'above'} ${formatNumber(weight)} ${unit}.`
    }
    if (step === 4 && !place) return 'Choose where you train first.'
    return ''
  }

  const finish = async () => {
    const chosen = place === 'gym' ? gym : place === 'home' ? home : []
    // All answers are stored together, so trying again after a problem never stores one twice.
    await db.transaction('rw', db.profiles, db.user_settings, db.measurements, db.goals, async () => {
      await saveBody(db, body, weight, unit, today)
      if (byWeight && target !== null)
        await create(db, 'goals', {
          kind: 'weight',
          metric: 'measurement',
          title: `Body weight ${formatNumber(target)} ${unit}`,
          measurement_kind: 'body_weight',
          baseline: weight === null ? null : toCanonical(weight, unit),
          target: toCanonical(target, unit),
          unit: 'kg',
          direction: goal === 'lose' ? 'decrease' : 'increase',
          source: 'measurement',
          starts_on: today,
        })
      if (unit !== settings.load_unit) await updateSettings({ load_unit: unit })
      if (body.sex && !settings.coach) await updateSettings({ coach: body.sex === 'female' ? 'woman' : 'man' })
      await updateProfile({
        display_name: name.trim(),
        main_goal: goal,
        ...bodyProfile(body, unit),
        ...(goal === 'sport' && { disciplines: [sport] }),
        experience,
        days_per_week: Number(days),
        session_minutes: Number(minutes),
        equipment: chosen.length ? chosen : [NO_EQUIPMENT],
        onboarded_at: new Date().toISOString(),
      })
    })
    // Someone who already follows a program sees the new order of programs instead of an unchanged Today.
    const following = alive(await db.programs.toArray()).some((p) => p.user_id)
    void navigate(following ? '/train/programs' : '/', { replace: true })
  }
  const next = async () => {
    const wrong = check()
    setProblem(wrong)
    if (wrong) return
    if (step < TITLES.length - 1) {
      setReached(Math.max(reached, step + 1))
      return setParams({ step: String(step + 1) })
    }
    setBusy(true)
    await finish().catch((e: Error) => {
      setProblem(e.message)
      setBusy(false)
    })
  }
  const numbers = (list: number[]) => list.map((n): [string, string] => [String(n), String(n)])

  return (
    <main className="welcome">
      <div className="lockup" />
      <p className="muted">
        Step {step + 1} of {TITLES.length}
      </p>
      <h1 ref={heading} tabIndex={-1}>
        {TITLES[step]}
      </h1>
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void next()
        }}
      >
        {step === 0 && (
          <>
            <p>A few questions, so the plans you see fit you. Other people who use the app cannot see your answers.</p>
            <p className="small">
              <Link to="/privacy">How Vigro handles your data</Link>
            </p>
            <Field label="Your name">
              <input value={name} maxLength={80} autoComplete="given-name" onChange={(e) => setName(e.target.value)} />
            </Field>
            <div className="pair">
              <Field label={`Your weight, ${unit}`}>
                <NumberInput value={weight} max={2000} onChange={setWeight} />
              </Field>
              <Field label="Unit">
                <Select
                  value={unit}
                  onChange={(u) => {
                    setUnit(u)
                    setBody({ ...NO_BODY, sex: body.sex })
                  }}
                  options={{ kg: 'Kilograms and centimetres', lb: 'Pounds and inches' }}
                />
              </Field>
            </div>
            <p className="muted small">Your weight becomes the first entry under Progress. Leave it empty if you would rather not say.</p>
          </>
        )}
        {step === 1 && (
          <>
            <p>Optional. With a tape measure you get your BMI and an estimate of your body fat.</p>
            <BodyFields value={body} weight={weight} unit={unit} onChange={setBody} onWeight={setWeight} />
            <p className="muted small">
              Your measurements and the estimate are saved under Progress. Height and sex are kept to work out how much to eat, if you want
              that later. Your answer also chooses whether a man or a woman shows the exercises, which you can change in Settings.
            </p>
          </>
        )}
        {step === 2 && (
          <>
            <Choices
              legend="What do you want most?"
              value={goal}
              onChange={setGoal}
              options={Object.entries(AIMS).map(([k, a]) => [k, a.label])}
            />
            {AIMS[goal]?.note && <p className="muted small">{AIMS[goal]!.note}</p>}
            {byWeight && (
              <Field label={`Target weight, ${unit}`} hint="Optional. With a target, your progress is shown under Goals.">
                <NumberInput value={target} max={2000} onChange={setTarget} />
              </Field>
            )}
            {goal === 'sport' && (
              <Field label="Which sport?">
                <Select value={sport} onChange={setSport} options={SPORTS.map((s): [string, string] => [s, DISCIPLINES[s]])} />
              </Field>
            )}
          </>
        )}
        {step === 3 && (
          <>
            <Choices legend="How experienced are you?" value={experience} onChange={setExperience} options={LEVELS} />
            <div className="pair">
              <Field label="Days a week">
                <Select value={days} onChange={setDays} options={numbers([1, 2, 3, 4, 5, 6, 7])} />
              </Field>
              <Field label="Minutes a session">
                <Select
                  value={minutes}
                  onChange={setMinutes}
                  options={numbers([...new Set([20, 30, 45, 60, 75, 90, 120, profile.session_minutes])].sort((a, b) => a - b))}
                />
              </Field>
            </div>
          </>
        )}
        {step === 4 && (
          <>
            <Choices legend="Where do you train?" value={place} onChange={setPlace} options={PLACES} />
            {place === 'gym' && (
              <details>
                <summary>Check what your gym has</summary>
                <CheckGroup legend="Equipment" options={equipment} value={gym} onChange={setGym} />
              </details>
            )}
            {place === 'home' && <CheckGroup legend="What do you have?" options={equipment} value={home} onChange={setHome} />}
          </>
        )}
        {problem && (
          <p className="note alert" role="alert">
            {problem}
          </p>
        )}
        <button className="btn primary big" disabled={busy}>
          {step === TITLES.length - 1 ? 'Show my plans' : 'Next'}
        </button>
        {step > 0 ? (
          <button type="button" className="btn" onClick={() => setParams({ step: String(step - 1) })}>
            Previous question
          </button>
        ) : (
          <button
            type="button"
            className="btn"
            onClick={() => void updateProfile({ onboarded_at: new Date().toISOString() }).catch((e: Error) => setProblem(e.message))}
          >
            Skip the questions
          </button>
        )}
      </form>
    </main>
  )
}
