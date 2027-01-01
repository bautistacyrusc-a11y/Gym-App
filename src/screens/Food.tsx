import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import { create, alive, remove, save } from '../data/repo.ts'
import type { FoodEntry, Goal, Profile } from '../data/types.ts'
import type { Sex } from '../lib/body.ts'
import { addDays, goalDate, relativeDate } from '../lib/dates.ts'
import {
  ACTIVITY,
  ADULT,
  advise,
  amountText,
  calories,
  FOOD_GOALS,
  foodOf,
  journey,
  lightest,
  lowest,
  mealName,
  MEALS,
  ownFood,
  SPEED_NAMES,
  sum,
  targetFor,
  type ActivityLevel,
  type Eaten,
  type FoodGoal,
  type Meal,
  type Speed,
} from '../lib/food.ts'
import { toCanonical } from '../lib/measure.ts'
import { weeksText, weighIns } from '../lib/outlook.ts'
import { formatNumber, fromKg } from '../lib/units.ts'
import { Page, Tabs } from '../shell/Page.tsx'
import { useUnits, useWide } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Field, NumberInput } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'
import { bodyProblem, bodyProfile, HeightField, knownBody, NO_BODY, saveBody, SexField, toInput } from './BodyCheck.tsx'
import { AddFood, Amount } from './FoodPicker.tsx'
import { FoodGoalPage, weightGoal } from './FoodGoal.tsx'
import { DayTotals, FoodPicture } from './FoodParts.tsx'
import { FoodWeek, FoodWeeks } from './FoodWeek.tsx'

type Open = { kind: 'add'; meal: Meal } | { kind: 'edit'; entry: FoodEntry } | { kind: 'save'; meal: Meal } | { kind: 'target' | 'weight' }

const TABS = [
  ['day', 'Day'],
  ['week', 'Week'],
  ['goal', 'My goal'],
] as const

export function FoodPage() {
  const wide = useWide()
  const { db, profile, today, notify, updateProfile, plus } = useApp()
  const unit = useUnits().load
  const { tab = 'day' } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const asked = params.get('d')
  const date = asked && /^\d{4}-\d\d-\d\d$/.test(asked) && asked < today ? asked : today
  const go = (d: string) => setParams(d >= today ? {} : { d }, { replace: true })
  const wanted = MEALS.find(([m]) => m === params.get('add'))?.[0]
  const [open, setOpen] = useState<Open | null>(wanted ? { kind: 'add', meal: wanted } : null)
  // The address opens the dialog once. Going back later must not open it again.
  useEffect(() => {
    if (wanted) setParams({}, { replace: true })
  }, [wanted, setParams])

  const entries = useLiveQuery(async () => {
    // Eight full weeks, or as far back as the week that is open.
    const from = [addDays(today, -63), addDays(date, -7)].sort()[0]!
    return alive(await db.food_entries.where('local_date').between(from, today, true, true).toArray())
  }, [db, today, date])
  const old = useLiveQuery(async () => alive(await db.food_entries.where('local_date').equals(date).toArray()), [db, date])
  const own = useLiveQuery(async () => alive(await db.foods.toArray()).map(ownFood), [db])
  const weights = useLiveQuery(async () => weighIns(await db.measurements.toArray()), [db])
  const goal = useLiveQuery(async () => ({ row: await weightGoal(db) }), [db])
  const advice = useMemo(() => {
    const p = profile
    if (!entries || !weights || !p.kcal_target || !p.food_set_on || !p.food_goal || !p.sex || !p.height_cm) return null
    const days = new Map<string, number>()
    for (const e of entries)
      if (e.local_date < today && e.local_date >= addDays(today, -60)) days.set(e.local_date, (days.get(e.local_date) ?? 0) + e.kcal)
    return advise({
      goal: p.food_goal as FoodGoal,
      target: p.kcal_target,
      setOn: p.food_set_on,
      today,
      sex: p.sex as Sex,
      height: p.height_cm,
      weights,
      days: [...days].map(([d, kcal]) => ({ date: d, kcal })),
    })
  }, [entries, weights, profile, today])
  if (!TABS.some(([k]) => k === tab)) return <Navigate to="/food" replace />
  if (!entries || !old || !own || !weights || !goal)
    return (
      <Page title="Food" back="/" home>
        {null}
      </Page>
    )
  const day = old.filter((e) => e.local_date === date).sort((a, b) => a.created_at.localeCompare(b.created_at) || (a.id < b.id ? -1 : 1))
  const last = weights.at(-1)
  const take = async (e: FoodEntry) => {
    const undo = await remove(db, [{ table: 'food_entries', id: e.id }])
    notify(`${e.name} removed.`, undo)
    setOpen(null)
  }
  const top = (
    <>
      <div className="days">
        <button type="button" className="btn icon" aria-label="Day before" onClick={() => go(addDays(date, -1))}>
          <Icon name="back" />
        </button>
        <h2>{relativeDate(date, today)}</h2>
        <button
          type="button"
          className="btn icon turned"
          aria-label="Day after"
          disabled={date === today}
          onClick={() => go(addDays(date, 1))}
        >
          <Icon name="back" />
        </button>
      </div>
      <section className="section" aria-label="Eaten">
        <DayTotals total={sum(day)} kcal={profile.kcal_target} protein={profile.protein_target} more />
        {!profile.kcal_target && (
          <button type="button" className="btn primary big" onClick={() => setOpen({ kind: 'target' })}>
            How much should I eat?
          </button>
        )}
      </section>
      {plus.has && date === today && advice && (
        <section className="section" aria-labelledby="advice">
          <h2 id="advice">How it is going</h2>
          <p>{advice.text}</p>
          {advice.kcal && (
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                const before = { kcal_target: profile.kcal_target, food_set_on: profile.food_set_on }
                void updateProfile({ kcal_target: advice.kcal, food_set_on: today }).then(() =>
                  notify(`Your target is now ${calories(advice.kcal!)} calories.`, () => updateProfile(before)),
                )
              }}
            >
              Use {calories(advice.kcal)} calories
            </button>
          )}
        </section>
      )}
    </>
  )
  const meals = MEALS.map(([meal, name, picture]) => {
    const list = day.filter((e) => e.meal === meal)
    return (
      <section className="section eaten" key={meal} aria-labelledby={meal}>
        <header>
          <FoodPicture of={picture} size={40} />
          <h2 id={meal}>{name}</h2>
          {list.length > 0 && <span className="muted">{calories(sum(list).kcal)} calories</span>}
          <button
            type="button"
            className="btn icon"
            aria-label={`Add to ${name.toLowerCase()}`}
            onClick={() => setOpen({ kind: 'add', meal })}
          >
            <Icon name="plus" />
          </button>
        </header>
        {list.length > 0 && (
          <>
            <ul className="rows">
              {list.map((e) => (
                <li key={e.id}>
                  <button type="button" className="row" onClick={() => setOpen({ kind: 'edit', entry: e })}>
                    <FoodPicture of={e.picture} size={36} />
                    <span className="grow">
                      <strong>{e.name}</strong>
                      <span className="muted small block">{amountText(e)}</span>
                    </span>
                    <span className="num">{calories(e.kcal)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" className="btn quiet" onClick={() => setOpen({ kind: 'save', meal })}>
              Save as a meal to use again
            </button>
          </>
        )}
      </section>
    )
  })
  const weight = (
    <section className="section">
      <div className="btns">
        <button type="button" className="btn" onClick={() => setOpen({ kind: 'weight' })}>
          <Icon name="plus" size={18} /> Log my weight
        </button>
        {profile.kcal_target && (
          <button type="button" className="btn" onClick={() => setOpen({ kind: 'target' })}>
            Change my target
          </button>
        )}
      </div>
      <p className="muted small">
        {last && `${relativeDate(last.date, today)} you weighed ${formatNumber(fromKg(last.kg, unit), 1)} ${unit}. `}
        Weigh yourself about twice a week. After two weeks the app checks if your target works for you.
      </p>
      <p className="muted small">Food values and portions are averages, so your real numbers can differ.</p>
    </section>
  )
  const week = (d: string) => void navigate(d >= today ? '/food/week' : `/food/week?d=${d}`, { replace: true })
  return (
    <Page title="Food" back="/" home desk={tab === 'day' ? 'two flip' : 'two'}>
      <Tabs label="Food sections" root="/food" tabs={TABS} current={tab} />
      {tab === 'week' ? (
        <>
          <div>
            <FoodWeek date={date} entries={entries} onWeek={week} onTarget={() => setOpen({ kind: 'target' })} />
          </div>
          <div>
            <FoodWeeks entries={entries} weights={weights} onWeek={week} />
          </div>
        </>
      ) : tab === 'goal' ? (
        <div>
          <FoodGoalPage
            weights={weights}
            goal={goal.row}
            onTarget={() => setOpen({ kind: 'target' })}
            onWeight={() => setOpen({ kind: 'weight' })}
          />
        </div>
      ) : wide ? (
        <>
          <div>
            {top}
            {weight}
          </div>
          <div>{meals}</div>
        </>
      ) : (
        <>
          {top}
          {meals}
          {weight}
        </>
      )}
      {open?.kind === 'add' && <AddFood meal={open.meal} date={date} entries={entries} own={own} onClose={() => setOpen(null)} />}
      {open?.kind === 'edit' && (
        <Dialog title={open.entry.name} onClose={() => setOpen(null)} tall>
          <Amount
            food={foodOf(open.entry, own)}
            start={open.entry}
            action="Save"
            onDone={(e) => void save(db, 'food_entries', open.entry.id, e).then(() => setOpen(null))}
          />
          <button type="button" className="btn danger" onClick={() => void take(open.entry)}>
            <Icon name="bin" size={18} /> Remove
          </button>
        </Dialog>
      )}
      {open?.kind === 'save' && <SaveMeal meal={open.meal} list={day.filter((e) => e.meal === open.meal)} onClose={() => setOpen(null)} />}
      {open?.kind === 'target' &&
        (plus.has ? (
          <TargetDialog weighed={last ?? null} wish={goal.row} onClose={() => setOpen(null)} />
        ) : (
          <Navigate to="/plus/nutrition" />
        ))}
      {open?.kind === 'weight' && <WeightDialog onClose={() => setOpen(null)} />}
    </Page>
  )
}

function SaveMeal({ meal, list, onClose }: { meal: Meal; list: FoodEntry[]; onClose: () => void }) {
  const { db, notify } = useApp()
  const [name, setName] = useState(`My ${mealName(meal).toLowerCase()}`)
  const [problem, setProblem] = useState('')
  return (
    <Dialog title="Save as a meal" onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return setProblem('Give the meal a name first.')
          if (list.length > 40) return setProblem('A saved meal can hold up to 40 foods.')
          const items = list.map(({ food_key, name, picture, amount, portion, grams, kcal, protein_g, carbs_g, fat_g }): Eaten => ({
            food_key,
            name,
            picture,
            amount,
            portion,
            grams,
            kcal,
            protein_g,
            carbs_g,
            fat_g,
          }))
          void create(db, 'saved_meals', { name: name.trim(), items: items as never }).then(() => {
            notify('Meal saved. Next time you add food, find it under My foods.')
            onClose()
          })
        }}
      >
        <Field label="Name">
          <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </Field>
        <p className="muted small">{list.map((e) => e.name).join(', ')}</p>
        {problem && (
          <p className="note alert" role="alert">
            {problem}
          </p>
        )}
        <button className="btn primary">Save meal</button>
      </form>
    </Dialog>
  )
}

function WeightDialog({ onClose }: { onClose: () => void }) {
  const { db, today, notify } = useApp()
  const unit = useUnits().load
  const [weight, setWeight] = useState<number | null>(null)
  const [problem, setProblem] = useState('')
  return (
    <Dialog title="Log my weight" onClose={onClose}>
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const wrong = weight === null ? 'Type your weight first.' : bodyProblem(NO_BODY, weight, unit)
          setProblem(wrong)
          if (wrong) return
          void saveBody(db, NO_BODY, weight, unit, today).then(() => {
            notify('Weight saved.')
            onClose()
          })
        }}
      >
        <Field label={`Weight today, ${unit}`} hint="Best in the morning, before you eat.">
          <NumberInput value={weight} max={2000} onChange={setWeight} />
        </Field>
        {problem && (
          <p className="note alert" role="alert">
            {problem}
          </p>
        )}
        <button className="btn primary">Save weight</button>
      </form>
    </Dialog>
  )
}

const goalFrom = (p: Profile): FoodGoal | '' =>
  (p.food_goal as FoodGoal | null) ?? (p.main_goal === 'lose' ? 'lose' : p.main_goal === 'muscle' || p.main_goal === 'gain' ? 'gain' : '')
/** A careful first guess. Someone very active says so. */
const activityFrom = (p: Profile): ActivityLevel => (p.activity as ActivityLevel | null) ?? (p.days_per_week > 3 ? 'medium' : 'light')

function TargetDialog({
  weighed,
  wish,
  onClose,
}: {
  weighed: { date: string; kg: number } | null
  wish: Goal | undefined
  onClose: () => void
}) {
  const known = weighed?.kg ?? null
  const { db, profile, today, notify, updateProfile } = useApp()
  const unit = useUnits().load
  const year = Number(today.slice(0, 4))
  const [goal, setGoal] = useState(() => goalFrom(profile))
  const [body, setBody] = useState(() => knownBody(profile, unit))
  const [age, setAge] = useState<number | null>(profile.birth_year ? year - profile.birth_year : null)
  const before = known === null ? null : Number(formatNumber(fromKg(known, unit), 1))
  const [weight, setWeight] = useState(before)
  const [activity, setActivity] = useState(() => activityFrom(profile))
  const [aim, setAim] = useState<number | null>(wish ? Number(formatNumber(fromKg(wish.target, unit), 1)) : null)
  // The speed that gave the target of now, so opening this again changes nothing.
  const [speed, setSpeed] = useState<Speed>(() => {
    const { sex, height } = toInput(body, null, unit)
    if (!goal || !sex || !height || !age || known === null || !profile.kcal_target) return 'steady'
    const now = { sex, height, age, goal, activity, weight: known }
    return SPEED_NAMES.find(([k]) => targetFor(now, k)?.kcal === profile.kcal_target)?.[0] ?? 'steady'
  })
  const [own, setOwn] = useState<{ kcal?: number | null; protein?: number | null }>({})
  const [problem, setProblem] = useState('')
  const wrong = bodyProblem(body, weight, unit)
  const { sex, height } = toInput(body, null, unit)
  const complete = goal && sex && height && weight && age && !wrong
  const person = complete ? { sex, height, weight: toCanonical(weight, unit), age, activity, goal } : null
  const target = person ? targetFor(person, speed) : null
  const young = age !== null && age < ADULT
  // A new answer gives a new suggestion, so a number typed for the old one is dropped.
  const answer =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      set(v)
      setOwn({})
      setProblem('')
    }
  const kcal = own.kcal === undefined ? (target?.kcal ?? null) : own.kcal
  const protein = own.protein === undefined ? (target?.protein ?? null) : own.protein
  const moves = target?.goal === 'lose' || target?.goal === 'gain'
  const aimKg = moves && aim !== null ? toCanonical(aim, unit) : null
  const light = height ? lightest(height) : 0
  const aimWrong =
    aimKg === null || !person || !target
      ? ''
      : target.goal === 'lose'
        ? aimKg >= person.weight
          ? 'To lose weight, choose a goal below what you weigh now.'
          : aimKg < light
            ? `For your height, ${formatNumber(Math.ceil(fromKg(light, unit)), 0)} ${unit} is the lowest healthy weight.`
            : ''
        : aimKg <= person.weight
          ? 'To gain weight, choose a goal above what you weigh now.'
          : aimKg > 500
            ? `Check your goal. Is it in ${unit}?`
            : ''
  const way = person && kcal && aimKg !== null && !aimWrong ? journey(person, kcal, aimKg) : null
  const submit = async () => {
    if (!target || !sex) return setProblem(wrong || 'Answer the questions above first.')
    if (kcal === null || !Number.isInteger(kcal) || kcal < lowest(sex) || kcal > 8000)
      return setProblem(`Choose between ${calories(lowest(sex))} and 8,000 calories. Eating less than that needs a doctor's help.`)
    if (protein === null || !Number.isInteger(protein) || protein < 20 || protein > 500)
      return setProblem('Choose between 20 and 500 g of protein.')
    if (aimWrong) return setProblem(aimWrong)
    await db.transaction('rw', db.profiles, db.measurements, db.goals, async () => {
      if (weight !== before) await saveBody(db, NO_BODY, weight, unit, today)
      await updateProfile({
        ...bodyProfile(body, unit),
        birth_year: age === (profile.birth_year ? year - profile.birth_year : null) ? profile.birth_year : year - age!,
        activity,
        food_goal: target.goal,
        kcal_target: kcal,
        protein_target: protein,
        food_set_on: today,
      })
      if (aimKg === null) {
        if (wish) await save(db, 'goals', wish.id, { archived: true })
        return
      }
      const direction = target.goal === 'lose' ? 'decrease' : 'increase'
      if (wish?.target === aimKg && wish.direction === direction) return
      const fields = {
        kind: 'weight',
        metric: 'measurement',
        measurement_kind: 'body_weight',
        title: `Weigh ${formatNumber(aim!, 1)} ${unit}`,
        target: aimKg,
        direction,
        tolerance: null,
        unit: 'kg',
        source: 'measurement',
        baseline: toCanonical(weight!, unit),
        // The weigh-in the goal starts from has to count for it.
        starts_on: weight === before && weighed ? weighed.date : today,
      }
      if (wish) await save(db, 'goals', wish.id, fields)
      else await create(db, 'goals', fields)
    })
    notify('Your target is saved.')
    onClose()
  }
  return (
    <Dialog title="How much should I eat?" onClose={onClose} tall>
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void submit().catch((x: Error) => setProblem(x.message))
        }}
      >
        <fieldset>
          <legend>What do you want?</legend>
          <div className="faces">
            {FOOD_GOALS.map(([k, label]) => (
              <button type="button" key={k} aria-pressed={goal === k} onClick={() => answer(setGoal)(k)}>
                {label}
              </button>
            ))}
          </div>
        </fieldset>
        <SexField value={body.sex} onChange={(s) => answer(setBody)({ ...body, sex: s })} />
        <div className="pair">
          <Field label="Age">
            <NumberInput value={age} mode="integer" max={110} onChange={answer(setAge)} />
          </Field>
          <Field label={`Weight, ${unit}`}>
            <NumberInput value={weight} max={2000} onChange={answer(setWeight)} />
          </Field>
        </div>
        <HeightField value={body} unit={unit} onChange={(p) => answer(setBody)({ ...body, ...p })} />
        {(goal === 'lose' || goal === 'gain') && !young && target?.goal !== 'keep' && (
          <Field label={`I want to reach, ${unit}`} hint="Leave it empty if you do not have a number in mind.">
            <NumberInput value={aim} max={2000} onChange={answer(setAim)} />
          </Field>
        )}
        <fieldset>
          <legend>How active are you in a usual week?</legend>
          {ACTIVITY.map(([k, , label, note]) => (
            <label className="check choice" key={k}>
              <input type="radio" name="activity" checked={activity === k} onChange={() => answer(setActivity)(k)} />
              <span>
                {label}
                <span className="muted small block">{note}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {young ? (
          <p className="note">
            This is for adults. You are still growing, so ask a parent or doctor before you change how much you eat. You can still log your
            food here.
          </p>
        ) : target ? (
          <div className="answer" role="group" aria-label="Your target">
            {goal === 'lose' && target.goal === 'keep' && (
              <p className="note">Your weight is already low for your height, so this keeps your weight the same.</p>
            )}
            {moves && (
              <fieldset>
                <legend>How fast?</legend>
                <div className="faces">
                  {SPEED_NAMES.map(([k, label]) => {
                    const rate = person && journey(person, targetFor(person, k)!.kcal, person.weight).perWeek
                    return (
                      <button type="button" key={k} aria-pressed={speed === k} onClick={() => answer(setSpeed)(k)}>
                        {label}
                        <small>
                          {formatNumber(fromKg(Math.abs(rate ?? 0), unit), 1)} {unit} a week
                        </small>
                      </button>
                    )
                  })}
                </div>
              </fieldset>
            )}
            <p>Every day, eat about</p>
            <div className="pair">
              <Field label="Calories">
                <NumberInput value={kcal} mode="integer" max={20000} onChange={(v) => setOwn({ ...own, kcal: v })} />
              </Field>
              <Field label="Protein, g">
                <NumberInput value={protein} mode="integer" max={5000} onChange={(v) => setOwn({ ...own, protein: v })} />
              </Field>
            </div>
            {aimWrong ? (
              <p className="note alert">{aimWrong}</p>
            ) : (
              way &&
              kcal && (
                <p role="status">
                  {way.weeks === null ? (
                    <>
                      With {calories(kcal)} a day you do not reach {formatNumber(aim!, 1)} {unit}. Choose another speed or number.
                    </>
                  ) : (
                    <>
                      That is {calories(kcal * 7)} a week. You reach {formatNumber(aim!, 1)} {unit} in <b>about {weeksText(way.weeks)}</b>,
                      around {goalDate(addDays(today, way.weeks * 7))}.
                    </>
                  )}
                </p>
              )
            )}
            <p className="muted small">This is a good first guess. You can type other numbers.</p>
          </div>
        ) : (
          <p className="muted small" role={wrong ? 'alert' : undefined}>
            {wrong || 'Fill in everything above to see your numbers.'}
          </p>
        )}
        {problem && (
          <p className="note alert" role="alert">
            {problem}
          </p>
        )}
        {!young && <button className="btn primary big">Save my target</button>}
        <details>
          <summary>How this is worked out</summary>
          <p className="small">
            {target && `Your body uses about ${calories(target.keep)} calories a day. `}
            That comes from the Mifflin-St Jeor formula and your activity. At the steady speed, gaining muscle adds about a tenth and losing
            fat takes a sixth away. Protein is 1.6 to 2 g for each kg you weigh. These are estimates and can be off by a few hundred
            calories. They are not medical advice. If you are pregnant, breastfeeding, ill, or have had an eating disorder, ask a doctor or
            dietitian instead.
          </p>
        </details>
      </form>
    </Dialog>
  )
}
