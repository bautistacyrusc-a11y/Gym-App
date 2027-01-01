import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import { latestBodyWeight, limits } from '../data/queries.ts'
import { estimateBody, type Sex } from '../lib/body.ts'
import { ACTIVITY, ADULT, calories, keepAt, type ActivityLevel } from '../lib/food.ts'
import { dots, ffmi, phaseAt, totalOf, wilks, type Rounds } from '../lib/tools.ts'
import { formatClock, formatNumber, formatPace, fromKg, fromMetres, round, toKg, toMetres, type LoadUnit } from '../lib/units.ts'
import { attempts, maxOf, warmups } from '../lib/weights.ts'
import { primeSound, timerAlert } from '../shell/alerts.ts'
import { Page } from '../shell/Page.tsx'
import { useUnits } from '../shell/hooks.ts'
import { Field, NumberInput, Select } from '../ui/Fields.tsx'
import { Icon, type IconName } from '../ui/Icon.tsx'
import { Plates, platesText } from '../ui/Plates.tsx'
import { HeightField, knownBody, SexField, toInput } from './BodyCheck.tsx'

const TOOLS: { id: string; name: string; text: string; icon: IconName; of: () => ReactNode }[] = [
  { id: 'plates', name: 'Plates', text: 'What to put on the bar', icon: 'plate', of: () => <PlatesTool /> },
  { id: 'max', name: 'One-rep max', text: 'How much you could lift once', icon: 'train', of: () => <MaxTool /> },
  { id: 'warm-up', name: 'Warm-up', text: 'Sets before the heavy ones', icon: 'chart', of: () => <WarmupTool /> },
  { id: 'intervals', name: 'Interval timer', text: 'Work, rest, repeat', icon: 'clock', of: () => <IntervalTool /> },
  { id: 'stopwatch', name: 'Stopwatch', text: 'Counts up', icon: 'play', of: () => <WatchTool /> },
  { id: 'calories', name: 'Calories a day', text: 'What your body uses', icon: 'plate', of: () => <CaloriesTool /> },
  { id: 'body', name: 'BMI and lean mass', text: 'Your size for your height', icon: 'body', of: () => <BodyTool /> },
  { id: 'pace', name: 'Running pace', text: 'Time for each kilometre', icon: 'next', of: () => <PaceTool /> },
  { id: 'meet', name: 'Competition attempts', text: 'Three tries for one lift', icon: 'layers', of: () => <MeetTool /> },
  { id: 'points', name: 'DOTS and Wilks', text: 'Compare lifters of any size', icon: 'people', of: () => <PointsTool /> },
  { id: 'volume', name: 'Total weight moved', text: 'Sets × reps × weight', icon: 'layers', of: () => <VolumeTool /> },
  { id: 'units', name: 'Change units', text: 'kg to lb, km to miles', icon: 'turn', of: () => <UnitsTool /> },
]

export function ToolsPage() {
  const { id } = useParams()
  const tool = TOOLS.find((t) => t.id === id)
  if (id && !tool) return <Navigate to="/tools" replace />
  if (tool)
    return (
      <Page title={tool.name} back="/tools">
        <section className="section tool">{tool.of()}</section>
      </Page>
    )
  return (
    <Page title="Tools" back="/">
      <ul className="tooltiles">
        {TOOLS.map((t) => (
          <li key={t.id}>
            <Link to={`/tools/${t.id}`}>
              <Icon name={t.icon} size={26} />
              <strong>{t.name}</strong>
              <span className="muted small">{t.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Page>
  )
}

/** The way in, from Today and from Progress. */
export const ToolsLink = () => (
  <section className="section">
    <Link className="row" to="/tools">
      <span className="toolmark">
        <Icon name="tools" size={26} />
      </span>
      <span className="grow">
        <strong>Tools</strong>
        <span className="muted small block">Plates, one-rep max, timers and more</span>
      </span>
      <Icon name="next" size={18} />
    </Link>
  </section>
)

const Answer = ({ big, unit, children }: { big: string; unit?: string; children?: ReactNode }) => (
  <div className="toolanswer" role="status">
    <p className="big num">
      {big} {unit && <small>{unit}</small>}
    </p>
    {children}
  </div>
)
const Facts = ({ rows, head }: { rows: [string, string][]; head: [string, string] }) => (
  <table className="facts2">
    <thead>
      <tr>
        {head.map((h) => (
          <th scope="col" key={h}>
            {h}
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {rows.map(([a, b]) => (
        <tr key={a}>
          <th scope="row">{a}</th>
          <td className="num">{b}</td>
        </tr>
      ))}
    </tbody>
  </table>
)
const show = (kg: number, unit: LoadUnit, places = 1) => `${formatNumber(fromKg(kg, unit), places)} ${unit}`

function PlatesTool() {
  const { load: unit } = useUnits()
  const [v, setV] = useState<number | null>(unit === 'kg' ? 60 : 135)
  return (
    <>
      <Field label={`Weight on the bar, ${unit}`}>
        <NumberInput value={v} max={1000} onChange={setV} />
      </Field>
      <Plates kg={v ? toKg(v, unit) : null} unit={unit} />
    </>
  )
}

function MaxTool() {
  const { load: unit } = useUnits()
  const [v, setV] = useState<number | null>(null)
  const [reps, setReps] = useState<number | null>(5)
  const max = v && reps && reps <= 12 ? maxOf(v, reps) : null
  return (
    <>
      <div className="pair">
        <Field label={`Weight, ${unit}`}>
          <NumberInput value={v} max={2000} onChange={setV} />
        </Field>
        <Field label="Reps">
          <NumberInput mode="integer" value={reps} max={100} onChange={setReps} />
        </Field>
      </div>
      {reps && reps > 12 ? <p>Use a set of 12 reps or fewer. With more, the estimate is too rough.</p> : null}
      {max && (
        <>
          <Answer big={`About ${formatNumber(max, 1)}`} unit={unit}>
            <p className="muted small">
              {reps === 1
                ? 'You lifted this once, so this is no estimate.'
                : 'An estimate: weight × (1 + reps ÷ 30). People differ, so come close to it step by step.'}
            </p>
          </Answer>
          <Facts
            head={['For this many reps', 'About this weight']}
            rows={[2, 3, 5, 8, 10, 12].map((r) => [`${r} reps`, `${formatNumber(max / (1 + r / 30), 1)} ${unit}`])}
          />
        </>
      )}
    </>
  )
}

function WarmupTool() {
  const { load: unit } = useUnits()
  const [v, setV] = useState<number | null>(unit === 'kg' ? 80 : 175)
  const kg = v ? toKg(v, unit) : null
  return (
    <>
      <Field label={`First heavy set, ${unit}`}>
        <NumberInput value={v} max={1000} onChange={setV} />
      </Field>
      {kg && (
        <ol className="rows">
          {warmups(kg, 3, 'barbell', unit).map((w, i) => (
            <li className="row" key={i}>
              <span className="grow">
                <strong className="num">
                  {show(w.kg, unit)} × {w.reps}
                </strong>
                <span className="muted small block">{platesText(w.kg, unit)}</span>
              </span>
            </li>
          ))}
          <li className="row">
            <span className="grow">
              <strong className="num">{show(kg, unit)}</strong>
              <span className="muted small block">{platesText(kg, unit) || 'No plates fit'}. Your first heavy set.</span>
            </span>
          </li>
        </ol>
      )}
    </>
  )
}

function MeetTool() {
  const { load: unit } = useUnits()
  const [v, setV] = useState<number | null>(null)
  const kg = v ? toKg(v, unit) : null
  return (
    <>
      <Field label={`The most you can lift once, ${unit}`}>
        <NumberInput value={v} max={1000} onChange={setV} />
      </Field>
      {kg && (
        <>
          <Facts
            head={['Attempt', 'Weight']}
            rows={attempts(kg, unit).map((a, i) => [
              ['First, one you always make', 'Second, just under your best', 'Third, a new best'][i]!,
              show(a, unit),
            ])}
          />
          <p className="muted small">
            A missed attempt does not count, so start with one you could lift on a bad day. Repeat a weight when you missed it, because you
            cannot go down.
          </p>
        </>
      )}
    </>
  )
}

/** The sex and the weight the app already knows. They can be changed here without changing the account. */
function useKnown() {
  const { db, profile, today } = useApp()
  const { load: unit } = useUnits()
  return useLiveQuery(async () => {
    const kg = await latestBodyWeight(db)
    const now = await limits(db, today)
    const lifted = [now.squat?.lifted, now.bench?.lifted, now.deadlift?.lifted]
    return {
      sex: (profile.sex ?? '') as Sex | '',
      weight: kg ? round(fromKg(kg, unit), 1) : null,
      total: lifted.every(Boolean)
        ? round(
            fromKg(
              lifted.reduce<number>((a, x) => a + x!, 0),
              unit,
            ),
            1,
          )
        : null,
    }
  }, [db, profile.sex, today, unit])
}

function PointsTool() {
  const { load: unit } = useUnits()
  const known = useKnown()
  const [typed, setTyped] = useState<{ sex?: Sex; weight?: number | null; total?: number | null }>({})
  if (!known) return null
  const { sex, weight, total } = { ...known, ...typed }
  const ready = sex && weight && total ? { sex, body: toKg(weight, unit), total: toKg(total, unit) } : null
  const fits = ready && ready.body >= 40 && ready.body <= 300
  return (
    <>
      <SexField value={sex} onChange={(s) => setTyped({ ...typed, sex: s })} />
      <div className="pair">
        <Field label={`Body weight, ${unit}`}>
          <NumberInput value={weight} max={700} onChange={(w) => setTyped({ ...typed, weight: w })} />
        </Field>
        <Field label={`Squat + bench + deadlift, ${unit}`}>
          <NumberInput value={total} max={3000} onChange={(t) => setTyped({ ...typed, total: t })} />
        </Field>
      </div>
      {ready && !fits && <p>The formulas work from a body weight of 40 kg.</p>}
      {fits && (
        <Facts
          head={['Score', 'Points']}
          rows={[
            ['DOTS', formatNumber(dots(ready.sex, ready.body, ready.total), 1)],
            ['Wilks, first version', formatNumber(wilks(ready.sex, ready.body, ready.total), 1)],
          ]}
        />
      )}
      <p className="muted small">
        They compare totals of lifters with different body weights. Only lifts from one competition make an official total.
      </p>
    </>
  )
}

function CaloriesTool() {
  const { profile, today } = useApp()
  const { load: unit } = useUnits()
  const known = useKnown()
  const year = Number(today.slice(0, 4))
  const [body, setBody] = useState(() => knownBody(profile, unit))
  const [age, setAge] = useState<number | null>(profile.birth_year ? year - profile.birth_year : null)
  const [activity, setActivity] = useState((profile.activity ?? 'light') as ActivityLevel)
  const [typed, setTyped] = useState<number | null>()
  if (!known) return null
  const weight = typed === undefined ? known.weight : typed
  const input = toInput(body, weight, unit)
  const ok = input.sex && input.height && input.height >= 120 && input.weight && input.weight >= 30 && age && age >= ADULT && age <= 110
  const kcal = ok ? keepAt({ sex: input.sex as Sex, age, height: input.height!, weight: input.weight!, activity }) : null
  return (
    <>
      <SexField value={body.sex} onChange={(sex) => setBody({ ...body, sex })} />
      <div className="pair">
        <HeightField value={body} unit={unit} onChange={(p) => setBody({ ...body, ...p })} />
        <Field label={`Weight, ${unit}`}>
          <NumberInput value={weight} max={1000} onChange={setTyped} />
        </Field>
        <Field label="Age">
          <NumberInput mode="integer" value={age} max={120} onChange={setAge} />
        </Field>
      </div>
      <Field label="How active are you?" hint={ACTIVITY.find(([k]) => k === activity)![3]}>
        <Select
          value={activity}
          onChange={setActivity}
          options={ACTIVITY.map(([k, , name]): [string, string] => [k, name]) as [ActivityLevel, string][]}
        />
      </Field>
      {age !== null && age < ADULT && <p>This formula is for adults. Ask a doctor or a parent about eating for your age.</p>}
      {kcal && (
        <Answer big={`About ${calories(round(kcal / 50, 0) * 50)}`} unit="kcal a day">
          <p>Eat about this much to keep your weight.</p>
          <p className="muted small">
            Mifflin and St Jeor formula times your activity. Real bodies differ by 10% or more. Your weight over some weeks shows the truth.
          </p>
        </Answer>
      )}
      <Link className="btn" to="/food">
        Open my food page
      </Link>
    </>
  )
}

function BodyTool() {
  const { profile } = useApp()
  const { load: unit } = useUnits()
  const known = useKnown()
  const [body, setBody] = useState(() => knownBody(profile, unit))
  const [typed, setTyped] = useState<number | null>()
  const [fat, setFat] = useState<number | null>(null)
  if (!known) return null
  const weight = typed === undefined ? known.weight : typed
  const input = toInput(body, weight, unit)
  const result = estimateBody({ ...input, waist: null, neck: null, hips: null })
  const lean = result && fat && fat >= 2 && fat <= 65 ? ffmi(input.weight!, input.height!, fat) : null
  return (
    <>
      <div className="pair">
        <HeightField value={body} unit={unit} onChange={(p) => setBody({ ...body, ...p })} />
        <Field label={`Weight, ${unit}`}>
          <NumberInput value={weight} max={1000} onChange={setTyped} />
        </Field>
        <Field label="Body fat, %" hint="Leave it empty if you do not know.">
          <NumberInput value={fat} max={70} onChange={setFat} />
        </Field>
      </div>
      {result && (
        <Facts
          head={['Measure', 'Yours']}
          rows={[
            ['BMI', `${formatNumber(result.bmi, 1)}, ${result.bmiLabel.toLowerCase()}`],
            ...(lean
              ? ([
                  ['Lean weight', show(lean.lean, unit)],
                  ['FFMI', formatNumber(lean.value, 1)],
                  ['FFMI at 1.80 m', formatNumber(lean.adjusted, 1)],
                ] as [string, string][])
              : []),
          ]}
        />
      )}
      <p className="muted small">
        BMI is weight for height and cannot tell muscle from fat. FFMI does the same with your lean weight, so it is only as good as the
        body fat you enter.
      </p>
    </>
  )
}

function PaceTool() {
  const { distance: unit } = useUnits()
  const [far, setFar] = useState<number | null>(5)
  const [time, setTime] = useState<number | null>(null)
  const metres = far ? toMetres(far, unit) : null
  const races: [string, number][] = [
    ['5 km', 5000],
    ['10 km', 10000],
    ['Half marathon', 21097.5],
    ['Marathon', 42195],
  ]
  return (
    <>
      <div className="pair">
        <Field label={`Distance, ${unit}`}>
          <NumberInput value={far} max={1000} onChange={setFar} />
        </Field>
        <Field label="Time" hint="Like 27:30">
          <NumberInput mode="time" value={time} onChange={setTime} />
        </Field>
      </div>
      {metres && time ? (
        <>
          <Answer big={formatPace(time, metres, unit)}>
            <p className="muted small">
              {formatNumber(fromMetres(metres, unit) / (time / 3_600_000), 1)} {unit} an hour
            </p>
          </Answer>
          <Facts
            head={['At this pace', 'Time']}
            rows={races.map(([name, m]) => [name, formatClock(Math.round((time * m) / metres / 1000) * 1000)])}
          />
        </>
      ) : null}
    </>
  )
}

function VolumeTool() {
  const { load: unit } = useUnits()
  const [v, setV] = useState<{ sets: number | null; reps: number | null; load: number | null }>({ sets: 3, reps: 10, load: null })
  const total = v.sets && v.reps && v.load ? v.sets * v.reps * v.load : null
  return (
    <>
      <div className="pair">
        <Field label="Sets">
          <NumberInput mode="integer" value={v.sets} max={100} onChange={(sets) => setV({ ...v, sets })} />
        </Field>
        <Field label="Reps">
          <NumberInput mode="integer" value={v.reps} max={1000} onChange={(reps) => setV({ ...v, reps })} />
        </Field>
        <Field label={`Weight, ${unit}`}>
          <NumberInput value={v.load} max={2000} onChange={(load) => setV({ ...v, load })} />
        </Field>
      </div>
      {total && <Answer big={new Intl.NumberFormat('en').format(round(total, 1))} unit={unit} />}
      <p className="muted small">Compare it only for the same exercise. More weight moved does not prove more growth.</p>
    </>
  )
}

function UnitsTool() {
  const [kg, setKg] = useState<number | null>(60)
  const [km, setKm] = useState<number | null>(5)
  const [cm, setCm] = useState<number | null>(170)
  const both = (a: string, b: string, value: number | null, set: (v: number | null) => void, per: number) => (
    <div className="pair">
      <Field label={a}>
        <NumberInput value={value === null ? null : round(value, 2)} max={100000} onChange={set} />
      </Field>
      <Field label={b}>
        <NumberInput
          value={value === null ? null : round(value / per, 2)}
          max={100000}
          onChange={(v) => set(v === null ? null : v * per)}
        />
      </Field>
    </div>
  )
  return (
    <>
      {both('Kilograms', 'Pounds', kg, setKg, 0.45359237)}
      {both('Kilometres', 'Miles', km, setKm, 1.609344)}
      {both('Centimetres', 'Inches', cm, setCm, 2.54)}
    </>
  )
}

/** Kept on the device as a start time, so a locked phone or a reload loses nothing. */
interface Running {
  start: number
  held: number | null
}
function useRunning(key: string) {
  const { db } = useApp()
  const run = useLiveQuery(async () => ((await db.meta.get(key))?.value as Running | undefined) ?? null, [db, key])
  const [now, setNow] = useState(() => Date.now())
  const going = Boolean(run && run.held === null)
  useEffect(() => {
    if (!going) return
    const id = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(id)
  }, [going])
  const put = (value: Running | null) => {
    setNow(Date.now())
    void (value ? db.meta.put({ key, value }) : db.meta.delete(key))
  }
  return {
    going,
    started: Boolean(run),
    ms: run ? Math.max(0, (run.held ?? now) - run.start) : 0,
    play: () => put({ start: Date.now() - (run?.held ? run.held - run.start : 0), held: null }),
    hold: () => run && put({ ...run, held: Date.now() }),
    reset: () => put(null),
  }
}

function WatchTool() {
  const run = useRunning('stopwatch')
  const tenth = Math.floor(run.ms / 100) % 10
  return (
    <>
      <p className="watch num" role="timer" aria-label="Stopwatch">
        {clock(Math.floor(run.ms / 1000))}
        <small>.{tenth}</small>
      </p>
      <div className="picks two">
        <button type="button" className="btn primary big" onClick={run.going ? run.hold : run.play}>
          {run.going ? 'Stop' : run.started ? 'Go on' : 'Start'}
        </button>
        <button type="button" className="btn big" disabled={!run.started} onClick={run.reset}>
          Reset
        </button>
      </div>
    </>
  )
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

const PRESETS: [string, Rounds][] = [
  ['Tabata', { work: 20, rest: 10, rounds: 8 }],
  ['30 on, 30 off', { work: 30, rest: 30, rounds: 10 }],
  ['Boxing rounds', { work: 180, rest: 60, rounds: 6 }],
]
function IntervalTool() {
  const { db, settings } = useApp()
  const run = useRunning('intervals')
  const kept = useLiveQuery(async () => ((await db.meta.get('rounds'))?.value as Rounds | undefined) ?? PRESETS[0]![1], [db])
  const seconds = run.ms / 1000
  const at = kept ? phaseAt(kept, seconds) : null
  const mark = at ? `${at.phase}:${at.round}` : ''
  const told = useRef('')
  useEffect(() => {
    if (!run.going || !at || mark === told.current) return
    // Opening a clock that is already running is no news.
    const news = told.current !== '' || seconds < 1
    told.current = mark
    if (news && at.phase !== 'ready') timerAlert(settings, { work: 'Work', rest: 'Rest', over: 'Done' }[at.phase])
  }, [mark, run.going, settings, at, seconds])
  if (!kept || !at) return null
  const set = (p: Partial<Rounds>) => void db.meta.put({ key: 'rounds', value: { ...kept, ...p } })
  const same = (r: Rounds) => r.work === kept.work && r.rest === kept.rest && r.rounds === kept.rounds
  if (run.started)
    return (
      <>
        <div className={`interval ${at.phase}`}>
          <p className="phase" role="status">
            {{ ready: 'Get ready', work: 'Work', rest: 'Rest', over: 'Done' }[at.phase]}
          </p>
          <p className="watch num" role="timer" aria-label="Time left">
            {clock(Math.ceil(at.left))}
          </p>
          <p>
            Round {at.round} of {kept.rounds}
          </p>
          <span className="meter" aria-hidden="true">
            <i style={{ width: `${at.phase === 'over' ? 100 : 100 - (at.left / at.length) * 100}%` }} />
          </span>
        </div>
        <div className="picks two">
          {at.phase !== 'over' && (
            <button
              type="button"
              className="btn primary big"
              onClick={() => {
                primeSound()
                if (run.going) void run.hold()
                else run.play()
              }}
            >
              {run.going ? 'Pause' : 'Go on'}
            </button>
          )}
          <button
            type="button"
            className="btn big"
            onClick={() => {
              told.current = ''
              run.reset()
            }}
          >
            {at.phase === 'over' ? 'Back to the start' : 'Stop'}
          </button>
        </div>
      </>
    )
  return (
    <>
      <div className="picks">
        {PRESETS.map(([name, r]) => (
          <button type="button" key={name} className="btn" aria-pressed={same(r)} onClick={() => set(r)}>
            {name}
          </button>
        ))}
      </div>
      <div className="pair tight">
        <Field label="Work, seconds">
          <NumberInput mode="integer" value={kept.work} max={3600} onChange={(work) => work && set({ work })} />
        </Field>
        <Field label="Rest, seconds">
          <NumberInput mode="integer" value={kept.rest} max={3600} onChange={(rest) => rest !== null && set({ rest })} />
        </Field>
        <Field label="Rounds">
          <NumberInput mode="integer" value={kept.rounds} max={99} onChange={(rounds) => rounds && set({ rounds })} />
        </Field>
      </div>
      <p className="muted">{clock(totalOf(kept))} in all, after 10 seconds to get ready.</p>
      <button
        type="button"
        className="btn primary big"
        onClick={() => {
          primeSound()
          told.current = ''
          run.play()
        }}
      >
        Start
      </button>
      <p className="muted small">Sound and vibration follow your timer settings. Keep this page open while it runs.</p>
    </>
  )
}
