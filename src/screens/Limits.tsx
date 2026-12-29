import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router'
import { useApp } from '../app-context.tsx'
import { startMaxTest } from '../data/actions.ts'
import { limits, programRoutines, routineLines, type Limit } from '../data/queries.ts'
import { alive, create, save } from '../data/repo.ts'
import type { Goal } from '../data/types.ts'
import { cardio } from '../lib/cardio.ts'
import { formatDate } from '../lib/dates.ts'
import { formatDuration, formatNumber, formatPace, fromKg, fromMetres, round, toKg } from '../lib/units.ts'
import { attempts, LIFTS, MAIN, nextGoal, type Lift } from '../lib/weights.ts'
import { Page } from '../shell/Page.tsx'
import { useLog, useStart, useUnits } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Field, NumberInput } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'
import { Shot, stillOf, useWho } from './Pictures.tsx'
import { LiftFields, liftsOf, maxesOf, maxFields, problemOf, useAnswers, WeightsDialog } from './Weights.tsx'

const KEYS = Object.keys(LIFTS) as Lift[]
type Goals = Partial<Record<Lift, Goal>>

/** The limits of a person and the goal for each lift. Undefined while loading. */
function useLimits() {
  const { db, today } = useApp()
  return useLiveQuery(async () => {
    const lifts = new Map((await db.exercises.toArray()).map((e) => [e.id, e.competition_lift]))
    const goals: Goals = {}
    for (const g of alive(await db.goals.toArray()).sort((a, b) => a.created_at.localeCompare(b.created_at))) {
      const lift = lifts.get(g.exercise_id ?? '') as Lift | undefined
      if (lift && lift in LIFTS && g.metric === 'lift_load' && !g.archived && (g.min_reps ?? 1) === 1) goals[lift] = g
    }
    return { now: await limits(db, today), goals }
  }, [db, today])
}
const total = (of: (k: Lift) => number | undefined) => {
  const all = KEYS.map(of)
  return all.every((x) => x) ? all.reduce<number>((a, x) => a + x!, 0) : null
}

/** The strength total on Today and under Progress. */
export function LimitsToday() {
  const { load: unit } = useUnits()
  const data = useLimits()
  const who = useWho()
  if (!data) return null
  const now = total((k) => data.now[k]?.kg)
  const known = KEYS.filter((k) => data.now[k])
  return (
    <section className="section">
      <Link className="row" to="/limits">
        <img className="lift-art" src={stillOf({ name: MAIN.deadlift }, who)!} alt="" width="48" height="48" />
        <span className="grow">
          <strong>{known.length ? 'My limits' : 'How strong are you?'}</strong>
          <span className="muted small block">
            {now
              ? `Squat, bench and deadlift: about ${formatNumber(fromKg(now, unit), 0)} ${unit}`
              : known.length
                ? known.map((k) => `${LIFTS[k]} ${formatNumber(fromKg(data.now[k]!.kg, unit), 0)} ${unit}`).join(', ')
                : 'Set a goal for your squat, bench and deadlift.'}
          </span>
        </span>
        <Icon name="next" size={18} />
      </Link>
    </section>
  )
}

export function LimitsPage() {
  const { db, notify, updateProfile, plus } = useApp()
  const { load: unit } = useUnits()
  const data = useLimits()
  const [dialog, setDialog] = useState<Lift | 'numbers' | 'test' | 'plan' | null>(null)
  const plan = useLiveQuery(async () => {
    const p = alive(await db.programs.toArray()).find((x) => x.user_id && x.active)
    if (!p) return null
    const lines = await Promise.all((await programRoutines(db, p.id)).map((r) => routineLines(db, r.id)))
    return { id: p.id, names: lines.flat().map((l) => l.exercise.name) }
  }, [db])
  const [answers, setAnswers] = useAnswers()
  const [problem, setProblem] = useState('')
  if (!data || !answers) return null
  const some = KEYS.some((k) => data.now[k])
  const sum = total((k) => data.now[k]?.kg)
  const aim = total((k) => data.goals[k]?.target ?? data.now[k]?.kg)
  const show = (kg: number) => `${formatNumber(fromKg(kg, unit), 1)} ${unit}`
  const form = (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        const wrong = problemOf(answers)
        setProblem(wrong)
        if (wrong) return
        void updateProfile(maxFields(maxesOf(answers, unit))).then(() => {
          notify('Your numbers are saved.')
          setDialog(null)
        })
      }}
    >
      <LiftFields lifts={KEYS} value={answers} onChange={setAnswers} plain />
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <button className="btn primary" disabled={!Object.keys(maxesOf(answers, unit)).length}>
        Save my numbers
      </button>
    </form>
  )
  return (
    <Page title="My limits" back="/">
      {!some ? (
        <section className="section">
          <p>Tell us what you can lift. You then get a goal for each lift and see how close you are.</p>
          {form}
        </section>
      ) : (
        <>
          {sum && (
            <section className="section total" aria-labelledby="total">
              <h2 id="total">All three together</h2>
              <p className="big num">
                {formatNumber(fromKg(sum, unit), 0)} <small>{unit}</small>
              </p>
              {aim! > sum && <p className="muted">Your goals add up to {show(aim!)}.</p>}
            </section>
          )}
          <section className="section">
            <h2 className="sr-only">Lifts</h2>
            <ul className="limits">
              {KEYS.map((k) => (
                <LiftLimit key={k} lift={k} now={data.now[k]} goal={data.goals[k]} show={show} onGoal={() => setDialog(k)} />
              ))}
            </ul>
            <div className="btns">
              <button type="button" className="btn" onClick={() => setDialog('test')}>
                Test my max
              </button>
              <button type="button" className="btn" onClick={() => setDialog('numbers')}>
                Change my numbers
              </button>
              {plan && liftsOf(plan.names).length > 0 && (
                <button type="button" className="btn" onClick={() => setDialog('plan')}>
                  Update the weights in my plan
                </button>
              )}
            </div>
            <details>
              <summary>How this works</summary>
              <p className="small">
                Your limit is the most you could lift once. It comes from your best set of 10 reps or fewer in the last 90 days: weight × (1
                + reps ÷ 30). That is an estimate. The heaviest weight you have really lifted is shown next to it, and only that reaches a
                goal. A number you typed in stays until you log something better.
              </p>
            </details>
          </section>
        </>
      )}
      <Endurance />
      {dialog === 'numbers' && (
        <Dialog title="My numbers" onClose={() => setDialog(null)}>
          {form}
        </Dialog>
      )}
      {dialog === 'plan' &&
        plan &&
        (plus.has ? (
          <WeightsDialog programId={plan.id} names={plan.names} onClose={() => setDialog(null)} />
        ) : (
          <Navigate to="/plus/plans" />
        ))}
      {dialog === 'test' && <TestDialog now={data.now} show={show} onClose={() => setDialog(null)} />}
      {(dialog === 'squat' || dialog === 'bench' || dialog === 'deadlift') && (
        <GoalDialog lift={dialog} now={data.now[dialog]!} goal={data.goals[dialog]} onClose={() => setDialog(null)} />
      )}
    </Page>
  )
}

function LiftLimit({
  lift,
  now,
  goal,
  show,
  onGoal,
}: {
  lift: Lift
  now?: Limit
  goal?: Goal
  show: (kg: number) => string
  onGoal: () => void
}) {
  const who = useWho()
  const done = Boolean(goal && now?.lifted && now.lifted >= goal.target - 0.01)
  const share = goal && now ? Math.min(100, Math.round((now.kg / goal.target) * 100)) : 0
  return (
    <li>
      <Shot of={stillOf({ name: MAIN[lift] }, who)} />
      <div className="grow">
        <h3>{LIFTS[lift]}</h3>
        {now ? (
          <>
            <p className="kg num">
              {now.from?.reps === 1 || !now.from ? '' : 'About '}
              {show(now.kg)}
            </p>
            <p className="muted small">
              {now.from ? (
                <Link to={`/workout/${now.from.workoutId}`}>
                  {now.from.reps === 1 ? 'Lifted once' : `From ${show(now.from.kg)} × ${now.from.reps}`}, {formatDate(now.from.date)}
                </Link>
              ) : (
                'From the number you entered.'
              )}
              {now.lifted && now.from?.reps !== 1 ? ` Heaviest lifted: ${show(now.lifted)}.` : ''}
            </p>
            {goal && (
              <>
                <span className="meter" aria-hidden="true">
                  <i style={{ width: `${done ? 100 : share}%` }} />
                </span>
                <p className="small">
                  {done
                    ? `You lifted your goal of ${show(goal.target)}. Set the next one.`
                    : share >= 100
                      ? `Your sets say you can lift ${show(goal.target)}. Test it.`
                      : `Goal ${show(goal.target)}. You are at ${share}%.`}
                </p>
              </>
            )}
            <button type="button" className={goal && !done ? 'btn quiet' : 'btn'} onClick={onGoal} aria-label={`Goal for ${LIFTS[lift]}`}>
              {done ? 'Set the next goal' : goal ? 'Change goal' : 'Set a goal'}
            </button>
          </>
        ) : (
          <p className="muted small">Log this lift, or enter a number.</p>
        )}
      </div>
    </li>
  )
}

function GoalDialog({ lift, now, goal, onClose }: { lift: Lift; now: Limit; goal?: Goal; onClose: () => void }) {
  const { db, today, notify } = useApp()
  const { load: unit } = useUnits()
  const reached = Boolean(goal && now.lifted && now.lifted >= goal.target - 0.01)
  const [target, setTarget] = useState<number | null>(round(fromKg(goal && !reached ? goal.target : nextGoal(now.kg, unit), unit), 1))
  const [problem, setProblem] = useState('')
  return (
    <Dialog title={`Goal for ${LIFTS[lift].toLowerCase()}`} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          const kg = target && toKg(target, unit)
          if (!kg || kg > 1000) return setProblem('Enter a weight.')
          if (now.lifted && kg <= now.lifted) return setProblem('You have lifted that already. Aim higher.')
          setProblem('')
          void (async () => {
            const name = now.from?.exercise === 'Sumo deadlift' ? 'Sumo deadlift' : MAIN[lift]
            const exercise = (await db.exercises.toArray()).find((x) => !x.user_id && x.name === name)
            if (!exercise) throw new Error('This exercise is no longer available.')
            const fields = {
              kind: 'strength',
              metric: 'lift_load',
              title: `${LIFTS[lift]} ${formatNumber(target)} ${unit}`,
              exercise_id: exercise.id,
              min_reps: 1,
              load_basis: 'total',
              unit: 'kg',
              direction: 'increase',
              source: 'logged',
              target: kg,
            }
            if (goal && !reached) await save(db, 'goals', goal.id, fields)
            else {
              // The old goal stays under Goals as something that was reached.
              if (goal) await save(db, 'goals', goal.id, { archived: true })
              await create(db, 'goals', { ...fields, starts_on: today, baseline: now.lifted ?? null })
            }
            notify('Goal saved.')
            onClose()
          })().catch((x: Error) => setProblem(x.message))
        }}
      >
        <p>Now you can lift about {`${formatNumber(fromKg(now.kg, unit), 1)} ${unit}`} once.</p>
        <Field label={`I want to lift, ${unit}`}>
          <NumberInput max={2500} value={target} onChange={setTarget} />
        </Field>
        <p className="muted small">A small step works best. We suggest about 5% more.</p>
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        <button className="btn primary">Save goal</button>
      </form>
    </Dialog>
  )
}

function TestDialog({ now, show, onClose }: { now: Partial<Record<Lift, Limit>>; show: (kg: number) => string; onClose: () => void }) {
  const { db, settings } = useApp()
  const { load: unit } = useUnits()
  const start = useStart()
  const known = KEYS.filter((k) => now[k])
  const [lifts, setLifts] = useState<Lift[]>(known)
  return (
    <Dialog title="Test my max" onClose={onClose}>
      <div className="form">
        <p>Warm up, then lift three heavier singles. Stop as soon as one is slow or looks wrong.</p>
        <ul className="ticks">
          {known.map((k) => (
            <li key={k}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={lifts.includes(k)}
                  onChange={(e) =>
                    setLifts(e.target.checked ? KEYS.filter((x) => x === k || lifts.includes(x)) : lifts.filter((x) => x !== k))
                  }
                />
                <span>
                  <strong>{LIFTS[k]}</strong>
                  <span className="muted small block num">{attempts(now[k]!.kg, unit).map(show).join(', ')}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <p className="note">
          <strong>Stay safe.</strong> Have someone watch you, and set the safety bars just below your lowest point. Skip this when you are
          new to a lift, tired, ill or in pain.
        </p>
        <button
          type="button"
          className="btn primary"
          disabled={!lifts.length}
          onClick={() => start(startMaxTest(db, settings, Object.fromEntries(lifts.map((k) => [k, now[k]!.kg]))))}
        >
          Start the test
        </button>
      </div>
    </Dialog>
  )
}

/** Distance, pace, holds and rounds: what goes up when there is no weight to add. */
function Endurance() {
  const { today, settings } = useApp()
  const units = useUnits()
  const who = useWho()
  const log = useLog()
  const rows = useMemo(() => (log ? cardio(log, today, settings.week_start) : null), [log, today, settings.week_start])
  if (!rows) return null
  const far = (m: number) => `${formatNumber(fromMetres(m, units.distance), 1)} ${units.distance}`
  return (
    <section className="section" aria-labelledby="endurance">
      <h2 id="endurance">Endurance</h2>
      {!rows.length ? (
        <p className="muted">Log a run, a ride, a hold or rounds. Your longest and fastest show up here.</p>
      ) : (
        <ul className="limits">
          {rows.map((r) => (
            <li key={`${r.exerciseId ?? r.name}${r.tracking}`}>
              <Shot of={stillOf({ name: r.name }, who)} />
              <div className="grow">
                <h3>{r.name}</h3>
                <dl className="facts">
                  {(
                    [
                      ['Longest', r.far, r.far && far(r.far.value)],
                      ['Fastest', r.pace, r.pace && formatPace(r.pace.value * 1000, 1000, units.distance)],
                      ['Longest hold', r.hold, r.hold && formatDuration(r.hold.value)],
                      ['Most rounds', r.rounds, r.rounds && formatNumber(r.rounds.value)],
                    ] as const
                  ).map(
                    ([label, best, text]) =>
                      best && (
                        <div key={label}>
                          <dt>{label}</dt>
                          <dd>
                            <Link className="num" to={`/workout/${best.workoutId}`}>
                              {text}
                            </Link>
                          </dd>
                        </div>
                      ),
                  )}
                </dl>
                {(r.week > 0 || r.before > 0) && (
                  <p className="muted small">
                    This week {far(r.week)}, last week {far(r.before)}.
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="btns">
        <Link className="btn" to="/progress/goals">
          Set an endurance goal
        </Link>
      </div>
    </section>
  )
}
