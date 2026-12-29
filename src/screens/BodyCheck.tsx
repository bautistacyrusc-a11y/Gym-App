import { useState } from 'react'
import { useApp } from '../app-context.tsx'
import type { LocalDb } from '../data/db.ts'
import { create } from '../data/repo.ts'
import type { Profile } from '../data/types.ts'
import { BMI_CLASSES, estimateBody, type BodyInput, type BodyResult, type Sex } from '../lib/body.ts'
import { canonicalUnit, toCanonical } from '../lib/measure.ts'
import { formatNumber, round } from '../lib/units.ts'
import { useUnits } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Field, NumberInput } from '../ui/Fields.tsx'

export type Load = 'kg' | 'lb'
/** As typed, in the units the person uses. */
export interface BodyAnswers {
  sex: Sex | ''
  height: number | null
  inches: number | null
  waist: number | null
  neck: number | null
  hips: number | null
}
export const NO_BODY: BodyAnswers = { sex: '', height: null, inches: null, waist: null, neck: null, hips: null }
const lengthUnit = (unit: Load) => (unit === 'lb' ? 'in' : 'cm')

export function toInput(a: BodyAnswers, weight: number | null, unit: Load): BodyInput {
  const cm = (v: number | null) => (v === null ? null : toCanonical(v, lengthUnit(unit)))
  return {
    sex: a.sex,
    height: unit === 'kg' ? a.height : a.height === null ? null : cm(a.height * 12 + (a.inches ?? 0)),
    weight: weight === null ? null : toCanonical(weight, unit),
    waist: cm(a.waist),
    neck: cm(a.neck),
    hips: a.sex === 'female' ? cm(a.hips) : null,
  }
}
export function bodyProblem(a: BodyAnswers, weight: number | null, unit: Load): string {
  const i = toInput(a, weight, unit)
  const off = (v: number | null, low: number, high: number) => v !== null && (v < low || v > high)
  if (off(i.weight, 20, 500)) return `Check your weight. Is it in ${unit}?`
  if (off(i.height, 100, 250)) return `Check your height. Is it in ${unit === 'lb' ? 'feet and inches' : 'centimetres'}?`
  for (const [name, v, low, high] of [
    ['waist', i.waist, 40, 250],
    ['neck', i.neck, 20, 80],
    ['hips', i.hips, 50, 250],
  ] as const)
    if (off(v, low, high)) return `Check your ${name}. Is it in ${unit === 'lb' ? 'inches' : 'centimetres'}?`
  return ''
}

/** Height and sex from an earlier answer, in the units the person uses. */
export function knownBody(p: Profile, unit: Load): BodyAnswers {
  const known = { ...NO_BODY, sex: (p.sex ?? '') as Sex | '' }
  if (!p.height_cm) return known
  if (unit === 'kg') return { ...known, height: round(p.height_cm, 1) }
  const inches = Math.round(p.height_cm / 2.54)
  return { ...known, height: Math.floor(inches / 12), inches: inches % 12 }
}
/** What the profile keeps, so nobody has to answer twice. */
export const bodyProfile = (a: BodyAnswers, unit: Load) => {
  const { sex, height } = toInput(a, null, unit)
  return { ...(sex && { sex }), ...(height && { height_cm: round(height, 1) }) }
}

/** Stores the tape measurements and the estimate. */
export async function saveBody(db: LocalDb, a: BodyAnswers, weight: number | null, unit: Load, today: string) {
  const at = { measured_at: new Date().toISOString(), local_date: today }
  const add = (kind: string, value: number | null, input_unit: string, note = '') =>
    value === null
      ? null
      : create(db, 'measurements', {
          kind,
          value: toCanonical(value, input_unit),
          canonical_unit: canonicalUnit(kind),
          input_value: value,
          input_unit,
          note,
          ...at,
        })
  await add('body_weight', weight, unit)
  await add('waist', a.waist, lengthUnit(unit))
  await add('neck', a.neck, lengthUnit(unit))
  if (a.sex === 'female') await add('hips', a.hips, lengthUnit(unit))
  await add('body_fat', estimateBody(toInput(a, weight, unit))?.fat ?? null, '%', 'Estimated from your tape measurements')
}

export function SexField({ value, onChange }: { value: Sex | ''; onChange: (v: Sex) => void }) {
  return (
    <fieldset>
      <legend>Sex</legend>
      <div className="pair">
        {(['male', 'female'] as const).map((s) => (
          <label className="check choice" key={s}>
            <input type="radio" name="sex" checked={value === s} onChange={() => onChange(s)} />
            <span>{s === 'male' ? 'Male' : 'Female'}</span>
          </label>
        ))}
      </div>
      <p className="muted small">The formula differs for male and female bodies.</p>
    </fieldset>
  )
}

export function HeightField({ value, unit, onChange }: { value: BodyAnswers; unit: Load; onChange: (v: Partial<BodyAnswers>) => void }) {
  return unit === 'kg' ? (
    <Field label="Height, cm">
      <NumberInput value={value.height} max={1000} onChange={(height) => onChange({ height })} />
    </Field>
  ) : (
    <div className="pair tight">
      <Field label="Height, ft">
        <NumberInput value={value.height} max={1000} onChange={(height) => onChange({ height })} />
      </Field>
      <Field label="Height, in">
        <NumberInput value={value.inches} max={1000} onChange={(inches) => onChange({ inches })} />
      </Field>
    </div>
  )
}

export function BodyFields({
  value,
  weight,
  unit,
  onChange,
  onWeight,
}: {
  value: BodyAnswers
  weight: number | null
  unit: Load
  onChange: (v: BodyAnswers) => void
  onWeight: (v: number | null) => void
}) {
  const length = lengthUnit(unit)
  const set = (p: Partial<BodyAnswers>) => onChange({ ...value, ...p })
  const input = toInput(value, weight, unit)
  const result = bodyProblem(value, weight, unit) ? null : estimateBody(input)
  const measured = Boolean(input.sex && input.waist && input.neck && (input.sex === 'male' || input.hips))
  return (
    <>
      <SexField value={value.sex} onChange={(sex) => set({ sex })} />
      <div className="pair">
        <HeightField value={value} unit={unit} onChange={set} />
        <Field label={`Weight, ${unit}`}>
          <NumberInput value={weight} max={2000} onChange={onWeight} />
        </Field>
      </div>
      <div className="pair">
        <Field label={`Waist, ${length}`} hint={value.sex === 'female' ? 'Around the narrowest part.' : 'Around the navel, relaxed.'}>
          <NumberInput value={value.waist} max={1000} onChange={(waist) => set({ waist })} />
        </Field>
        <Field label={`Neck, ${length}`} hint="Just below the Adam's apple.">
          <NumberInput value={value.neck} max={1000} onChange={(neck) => set({ neck })} />
        </Field>
        {value.sex === 'female' && (
          <Field label={`Hips, ${length}`} hint="Around the widest part.">
            <NumberInput value={value.hips} max={1000} onChange={(hips) => set({ hips })} />
          </Field>
        )}
      </div>
      {result ? (
        <Result result={result} unit={unit} measured={measured} />
      ) : (
        <p className="muted small">Fill in height and weight to see your BMI. Add sex, waist and neck for an estimate of your body fat.</p>
      )}
    </>
  )
}

const FROM = 15
const TO = 40
function Result({ result: r, unit, measured }: { result: BodyResult; unit: Load; measured: boolean }) {
  const mass = (kg: number) => `${formatNumber(round(unit === 'lb' ? kg / 0.45359237 : kg, 1))} ${unit}`
  const at = Math.min(100, Math.max(0, ((r.bmi - FROM) / (TO - FROM)) * 100))
  const around = 2 * Math.PI * 42
  const fat = r.fat === null ? 0 : (r.fat / 100) * around
  return (
    <section className="body-result" aria-label="Your estimate" aria-live="polite">
      <div>
        <h3>Body mass index</h3>
        <p className="reading">
          <span className="num">{formatNumber(r.bmi)}</span> {r.bmiLabel}
        </p>
        <div className="bmi" aria-hidden="true">
          <div className="bmi-bar">
            {BMI_CLASSES.map(([below, name], i) => {
              const from = i ? BMI_CLASSES[i - 1]![0] : FROM
              return <i key={name} data-on={name === r.bmiLabel || undefined} style={{ flexGrow: Math.min(below, TO) - from }} />
            })}
            <b style={{ left: `${at}%` }} />
          </div>
          <div className="bmi-ticks num">
            {[18.5, 25, 30].map((v) => (
              <span key={v} style={{ left: `${((v - FROM) / (TO - FROM)) * 100}%` }}>
                {v}
              </span>
            ))}
          </div>
        </div>
        <p className="muted small">Under 18.5 underweight, 18.5 to 25 healthy, 25 to 30 overweight, 30 and over obesity.</p>
      </div>
      {r.fat !== null && (
        <div>
          <h3>Body fat</h3>
          <div className="fat">
            <svg viewBox="0 0 100 100" width="112" height="112" aria-hidden="true">
              <circle
                className="lean"
                cx="50"
                cy="50"
                r="42"
                strokeDasharray={`${around - fat - 2} ${fat + 2}`}
                strokeDashoffset={-fat - 1}
              />
              <circle
                className="fatty"
                cx="50"
                cy="50"
                r="42"
                strokeDasharray={`${Math.max(1, fat - 2)} ${around}`}
                strokeDashoffset={-1}
              />
              <text x="50" y="56" textAnchor="middle">
                {formatNumber(r.fat)}%
              </text>
            </svg>
            <dl>
              <div>
                <dt>Estimate</dt>
                <dd>
                  <span className="num">{formatNumber(r.fat)}%</span> {r.fatLabel}
                </dd>
              </div>
              <div>
                <dt>
                  <i className="fatty" /> Fat mass
                </dt>
                <dd className="num">{mass(r.fatKg)}</dd>
              </div>
              <div>
                <dt>
                  <i className="lean" /> Lean mass
                </dt>
                <dd className="num">{mass(r.leanKg)}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}
      {measured && r.fat === null && (
        <p className="note alert">These measurements do not fit together, so there is no body fat estimate. Measure once more.</p>
      )}
      {r.waistToHeight !== null && (
        <p>
          Waist to height <span className="num">{formatNumber(r.waistToHeight, 2)}</span>.{' '}
          <span className="muted small">Under 0.5 is the usual advice for adults.</span>
        </p>
      )}
      <details>
        <summary>How this is worked out</summary>
        <p className="small">
          BMI is weight divided by height squared. It cannot tell muscle from fat, so it often reads high for people who lift. Body fat uses
          the US Navy tape formula, and it can be off by 3 to 4 points or more. Lean mass is everything that is not fat, including bone and
          water. Both are for adults, not for pregnancy, and they are not a diagnosis.
        </p>
      </details>
    </section>
  )
}

/** The same estimator, reached from the measurements. */
export function BodyDialog({ onClose }: { onClose: () => void }) {
  const { db, today, notify, profile, updateProfile } = useApp()
  const unit = useUnits().load
  const [answers, setAnswers] = useState(() => knownBody(profile, unit))
  const [weight, setWeight] = useState<number | null>(null)
  const [problem, setProblem] = useState('')
  return (
    <Dialog title="Body fat and BMI" onClose={onClose} tall>
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const wrong =
            bodyProblem(answers, weight, unit) ||
            (weight === null && answers.waist === null && answers.neck === null ? 'Fill in at least one measurement first.' : '')
          setProblem(wrong)
          if (wrong) return
          void db
            .transaction('rw', db.measurements, db.profiles, async () => {
              await saveBody(db, answers, weight, unit, today)
              const known = bodyProfile(answers, unit)
              if (Object.keys(known).length) await updateProfile(known)
            })
            .then(() => {
              notify('Measurements saved.')
              onClose()
            })
            .catch((x: Error) => setProblem(x.message))
        }}
      >
        <BodyFields value={answers} weight={weight} unit={unit} onChange={setAnswers} onWeight={setWeight} />
        <p className="muted small">Saving keeps your answers and the estimate, so you do not have to fill in height and sex again.</p>
        {problem && (
          <p className="note alert" role="alert">
            {problem}
          </p>
        )}
        <button className="btn primary">Save measurements</button>
      </form>
    </Dialog>
  )
}
