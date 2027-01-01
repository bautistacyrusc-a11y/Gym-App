import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../app-context.tsx'
import { alive, create, createMany, draft, remove, save } from '../data/repo.ts'
import type { FoodEntry, OwnFood as OwnRow } from '../data/types.ts'
import { call } from '../lib/api.ts'
import {
  calories,
  addsUp,
  cleanName,
  eat,
  findFoods,
  foodOf,
  FOODS,
  GROUPS,
  ideas,
  mealName,
  moreFoods,
  often,
  OTHERS,
  OWN,
  ownFood,
  PLATE,
  sharedFood,
  sum,
  type Eaten,
  type Food,
  type Meal,
  type SharedFood,
} from '../lib/food.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Check, Field, NumberInput } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'
import { FoodPicture } from './FoodParts.tsx'

/** Portion first, then how many. The result is shown while it changes. */
export function Amount({
  food,
  start,
  action,
  onDone,
}: {
  food: Food
  start?: { portion: string; amount: number }
  action: string
  onDone: (e: Eaten) => void
}) {
  const found = Math.max(0, start ? food.portions.findIndex((p) => p.label === start.portion) : 0)
  const [at, setAt] = useState(found)
  const [amount, setAmount] = useState<number | null>(start?.amount ?? 1)
  const portion = food.portions[at]!
  const step = portion.label === 'g' ? 10 : 0.5
  const result = amount && amount > 0 ? eat(food, portion, amount) : null
  const fine = result !== null && amount! <= 10_000 && result.kcal <= 20_000
  const choose = (i: number) => {
    const next = food.portions[i]!
    // Changing to grams keeps the amount of food. Changing to a portion starts with one.
    setAmount(next.label === 'g' ? Math.round(result?.grams ?? 100) : portion.label === 'g' ? 1 : amount)
    setAt(i)
  }
  return (
    <form
      className="form amount"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (fine) onDone(result)
      }}
    >
      <FoodPicture of={food.picture} size={96} />
      {food.portions.length > 1 && (
        <div className="faces" role="group" aria-label="Portion">
          {food.portions.map((p, i) => (
            <button type="button" key={p.label} aria-pressed={i === at} onClick={() => choose(i)}>
              {p.label === 'g' ? 'Grams' : p.label[0]!.toUpperCase() + p.label.slice(1)}
              {p.label !== 'g' && p.grams !== null && <span className="muted small block">{p.grams} g</span>}
            </button>
          ))}
        </div>
      )}
      <div className="stepper">
        <button
          type="button"
          className="btn icon"
          aria-label="Less"
          disabled={!amount || amount <= step}
          onClick={() => setAmount(Math.max(step, (amount ?? 0) - step))}
        >
          <Icon name="minus" />
        </button>
        <NumberInput
          label={portion.label === 'g' ? 'Grams' : `How many, ${portion.label}`}
          value={amount}
          max={10_000}
          onChange={setAmount}
        />
        <button type="button" className="btn icon" aria-label="More" onClick={() => setAmount(Math.min(10_000, (amount ?? 0) + step))}>
          <Icon name="plus" />
        </button>
      </div>
      <p className="unit muted">{portion.label === 'g' ? 'grams' : `× ${portion.label}`}</p>
      <p className="sumup" aria-live="polite">
        {result && fine ? (
          <>
            <b>{calories(result.kcal)}</b> calories, <b>{calories(result.protein_g)} g</b> protein
          </>
        ) : (
          'Check the amount.'
        )}
      </p>
      <button className="btn primary big" disabled={!fine}>
        {action}
      </button>
    </form>
  )
}

/** Asks the server for foods that other people shared. Null while waiting and undefined without an answer. */
function useShared(q: string | null) {
  const { account } = useApp()
  const [result, setResult] = useState<{ q: string; foods?: (Food & { people: number })[] } | null>(null)
  useEffect(() => {
    if (q === null) return
    let on = true
    const wait = setTimeout(
      () =>
        void call<{ foods: SharedFood[] }>('POST', '/foods/search', { account: account.id, body: { q: q.slice(0, 80) } }).then((r) => {
          if (on) setResult({ q, foods: r.ok ? r.data.foods.map((f) => ({ ...sharedFood(f), people: f.people })) : undefined })
        }),
      q ? 350 : 0,
    )
    return () => {
      on = false
      clearTimeout(wait)
    }
  }, [q, account.id])
  if (q === null) return { foods: [], waiting: false, failed: false, forget: () => {} }
  const here = result?.q === q ? result : null
  return {
    foods: here?.foods ?? [],
    waiting: !here,
    failed: Boolean(here && !here.foods),
    forget: (key: string) => setResult((r) => r && { ...r, foods: r.foods?.filter((f) => f.key !== key) }),
  }
}

const PAGE = 60
type View = { at: 'list' } | { at: 'amount'; food: Food; start?: Eaten } | { at: 'own'; food?: Food }

export function AddFood({
  meal,
  date,
  entries,
  own,
  onClose,
}: {
  meal: Meal
  date: string
  entries: FoodEntry[]
  own: Food[]
  onClose: () => void
}) {
  const { db, account, profile, notify } = useApp()
  const [view, setView] = useState<View>({ at: 'list' })
  const [q, setQ] = useState('')
  const [group, setGroup] = useState('')
  const [added, setAdded] = useState<{ text: string; undo: () => Promise<void> } | null>(null)
  const status = useRef<HTMLParagraphElement>(null)
  const meals = useLiveQuery(async () => alive(await db.saved_meals.toArray()).sort((a, b) => a.name.localeCompare(b.name)), [db])
  const rows = useLiveQuery(() => db.foods.toArray(), [db])
  const usual = useMemo(() => often(entries), [entries])
  const [long, setLong] = useState<Food[] | null | 'failed'>(null)
  const [pages, setPages] = useState({ of: '', n: 1 })
  useEffect(() => {
    let live = true
    moreFoods().then(
      (l) => live && setLong(l),
      () => live && setLong('failed'),
    )
    return () => void (live = false)
  }, [])
  const list = useMemo(() => {
    const all = [...own, ...FOODS, ...(Array.isArray(long) ? long : [])]
    return q.trim() ? findFoods(q, all) : group ? all.filter((f) => f.group === group) : []
  }, [own, long, q, group])
  const target = profile.kcal_target
  const left = target ? target - sum(entries.filter((e) => e.local_date === date)).kcal : 0
  const [round, setRound] = useState(0)
  const fitting = useMemo(
    () => (target && Array.isArray(long) ? ideas(long, meal, { target, left }, `${date} ${round}`) : []),
    [target, left, long, meal, date, round],
  )
  // A new search starts at its best results again.
  const asked = `${group} ${q}`
  const page = pages.of === asked ? pages.n : 1
  const shown = page * PAGE
  const words = q.trim()
  const shared = useShared(view.at !== 'list' ? null : words.length > 1 ? words : !words && group === OTHERS ? '' : null)
  const report = async (food: Food) => {
    const r = await call('POST', '/foods/report', { account: account.id, body: { id: food.key } })
    if (!r.ok) return notify(r.status ? 'That did not work. Try again.' : 'Connect to the internet to report a food.')
    shared.forget(food.key)
    notify('Thank you. You will not see that food again.')
    back()
  }
  const open = (v: View) => {
    setAdded(null)
    setView(v)
  }
  const back = () => setView({ at: 'list' })
  const add = async (items: Eaten[], text: string) => {
    const rows = items.map((e) => draft(db, 'food_entries', { ...e, local_date: date, meal }))
    await createMany(db, 'food_entries', rows)
    const undo = async () => {
      await remove(
        db,
        rows.map((r) => ({ table: 'food_entries' as const, id: r.id })),
      )
    }
    setAdded({ text, undo })
    setQ('')
    setGroup('')
    back()
    // The button that was tapped is gone, so the reader continues at the result.
    requestAnimationFrame(() => status.current?.focus())
  }
  const tile = (key: string, picture: string, name: string, note: string, onClick: () => void) => (
    <li key={key}>
      <button type="button" className="tile" onClick={onClick}>
        <FoodPicture of={picture} />
        <span>{name}</span>
        {note && <span className="muted small">{note}</span>}
      </button>
    </li>
  )
  const foodTile = (f: Food) =>
    tile(f.key, f.picture, f.name, `${calories(f.portions[0]!.values.kcal)} per ${f.portions[0]!.label}`, () =>
      open({ at: 'amount', food: f }),
    )
  const title = view.at === 'amount' ? view.food.name : view.at === 'own' ? 'My own food' : `Add to ${mealName(meal).toLowerCase()}`
  return (
    <Dialog title={title} onClose={onClose} tall>
      {view.at !== 'list' && (
        <button type="button" className="btn quiet" onClick={back}>
          <Icon name="back" size={18} /> All foods
        </button>
      )}
      {view.at === 'amount' && (
        <>
          <Amount
            food={view.food}
            start={view.start}
            action={`Add to ${mealName(meal).toLowerCase()}`}
            onDone={(e) => void add([e], `${e.name} added, ${calories(e.kcal)} calories.`)}
          />
          {view.food.group === OTHERS && (
            <>
              <p className="muted small">Another person added this food. Check the numbers with the package.</p>
              <button type="button" className="btn quiet" onClick={() => void report(view.food)}>
                These numbers are wrong
              </button>
            </>
          )}
          {own.some((f) => f.key === view.food.key) && (
            <button type="button" className="btn quiet" onClick={() => open({ at: 'own', food: own.find((f) => f.key === view.food.key) })}>
              Change this food
            </button>
          )}
        </>
      )}
      {view.at === 'own' && (view.food === undefined || rows) && (
        <OwnFood
          food={view.food}
          own={rows?.find((r) => r.id === view.food?.key)}
          name={q}
          onSaved={(food) => open({ at: 'amount', food })}
          onRemoved={back}
        />
      )}
      {view.at === 'list' && (
        <>
          {added && (
            <div className="note added">
              <p ref={status} tabIndex={-1} role="status">
                {added.text}
              </p>
              <button type="button" className="btn" onClick={() => void added.undo().then(() => setAdded(null))}>
                Undo
              </button>
              <button type="button" className="btn primary" onClick={onClose}>
                Done
              </button>
            </div>
          )}
          <Field label="Search foods">
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" enterKeyHint="search" />
          </Field>
          {!q.trim() && !group && (
            <>
              {usual.length > 0 && (
                <>
                  <h3>You eat often</h3>
                  <ul className="tiles foods">
                    {usual.map((e) =>
                      tile(e.food_key, e.picture, e.name, `${calories(e.kcal)} calories`, () =>
                        open({ at: 'amount', food: foodOf(e, own), start: e }),
                      ),
                    )}
                  </ul>
                </>
              )}
              {fitting.length > 0 && (
                <>
                  <h3>Ideas for {mealName(meal).toLowerCase()}</h3>
                  <p className="muted">You have {calories(left)} calories left. These fit.</p>
                  <ul className="tiles foods">{fitting.map(foodTile)}</ul>
                  <button type="button" className="btn" onClick={() => setRound(round + 1)}>
                    Show other ideas
                  </button>
                </>
              )}
              <h3>All foods</h3>
              <ul className="tiles foods">
                {tile(OWN, '2b50', 'My foods', '', () => setGroup(OWN))}
                {tile(OTHERS, '1f465', 'From other people', '', () => setGroup(OTHERS))}
                {GROUPS.map(([id, name, picture]) => tile(id, picture, name, '', () => setGroup(id)))}
              </ul>
            </>
          )}
          {!q.trim() && group && (
            <button type="button" className="btn quiet" onClick={() => setGroup('')}>
              <Icon name="back" size={18} /> All foods
            </button>
          )}
          {!q.trim() && group === OWN && meals && meals.length > 0 && (
            <>
              <h3>Saved meals</h3>
              <ul className="rows">
                {meals.map((m) => {
                  const items = m.items as unknown as Eaten[]
                  return (
                    <li key={m.id} className="saved">
                      <button
                        type="button"
                        className="row"
                        onClick={() => void add(items, `${m.name} added, ${calories(sum(items).kcal)} calories.`)}
                      >
                        <FoodPicture of={items[0]?.picture || PLATE} size={40} />
                        <span className="grow">
                          <strong>{m.name}</strong>
                          <span className="muted small block">
                            {calories(sum(items).kcal)} calories, {items.length} {items.length === 1 ? 'food' : 'foods'}
                          </span>
                        </span>
                        <Icon name="plus" size={18} />
                      </button>
                      <button
                        type="button"
                        className="btn icon"
                        aria-label={`Delete ${m.name}`}
                        onClick={() =>
                          void remove(db, [{ table: 'saved_meals', id: m.id }]).then((undo) =>
                            setAdded({ text: `${m.name} deleted.`, undo }),
                          )
                        }
                      >
                        <Icon name="bin" size={18} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
          {long === 'failed' && (words || group) && <p className="muted">Connect to the internet once to get the full food list.</p>}
          {list.length > 0 && (
            <>
              <h3>{group && !q.trim() ? (GROUPS.find(([id]) => id === group)?.[1] ?? 'My foods') : 'Foods'}</h3>
              <ul className="tiles foods">{list.slice(0, shown).map(foodTile)}</ul>
              {list.length > shown && (
                <button type="button" className="btn" onClick={() => setPages({ of: asked, n: page + 1 })}>
                  Show more foods
                </button>
              )}
            </>
          )}
          {(words.length > 1 || (!words && group === OTHERS)) && (
            <>
              <h3>Added by other people</h3>
              {shared.foods.length > 0 ? (
                <ul className="tiles foods">
                  {shared.foods.map((f) =>
                    tile(
                      f.key,
                      f.picture,
                      f.name,
                      `${calories(f.portions[0]!.values.kcal)} per ${f.portions[0]!.label}${f.people > 1 ? `, ${f.people} people` : ''}`,
                      () => open({ at: 'amount', food: f }),
                    ),
                  )}
                </ul>
              ) : (
                <p className="muted" role="status">
                  {shared.waiting
                    ? 'Looking for more foods.'
                    : shared.failed
                      ? 'Connect to the internet to see foods from other people.'
                      : words
                        ? 'Nobody has added this yet.'
                        : 'Nobody has shared a food yet. Be the first.'}
                </p>
              )}
            </>
          )}
          {!list.length && long === null && (q.trim() || group) && <p role="status">Loading foods.</p>}
          {!list.length && long !== null && (q.trim() || group === OWN) && (
            <p>{q.trim() ? `${q.trim()} is not in our list. Add it once and use it again.` : 'Foods you add yourself are kept here.'}</p>
          )}
          <button type="button" className="btn" onClick={() => open({ at: 'own' })}>
            <Icon name="plus" size={18} /> Add my own food
          </button>
        </>
      )}
    </Dialog>
  )
}

function OwnFood({
  food,
  own,
  name: typed,
  onSaved,
  onRemoved,
}: {
  food?: Food
  own?: OwnRow
  name: string
  onSaved: (f: Food) => void
  onRemoved: () => void
}) {
  const { db } = useApp()
  const was = food?.portions[0]
  const [name, setName] = useState(food?.name ?? typed.trim())
  const [portion, setPortion] = useState(was?.label ?? 'portion')
  const [v, setV] = useState<Record<'kcal' | 'protein_g' | 'carbs_g' | 'fat_g', number | null>>(
    was ? { ...was.values } : { kcal: null, protein_g: null, carbs_g: null, fat_g: null },
  )
  const [shared, setShared] = useState(own?.shared ?? true)
  const [problem, setProblem] = useState('')
  const number = (k: keyof typeof v, label: string, max: number) => (
    <Field label={label}>
      <NumberInput value={v[k]} max={max} onChange={(n) => setV((old) => ({ ...old, [k]: n }))} />
    </Field>
  )
  const store = async () => {
    if (!name.trim()) return setProblem('Give the food a name first.')
    if (v.kcal === null) return setProblem('Type the calories first. They are on the package.')
    const fields = {
      name: name.trim(),
      portion: portion.trim() || 'portion',
      kcal: v.kcal,
      protein_g: v.protein_g ?? 0,
      carbs_g: v.carbs_g ?? 0,
      fat_g: v.fat_g ?? 0,
      shared,
    }
    if (shared && !cleanName(`${fields.name} ${fields.portion}`)) return setProblem('Leave links and addresses out of the name.')
    if (shared && !addsUp(fields))
      return setProblem('These numbers do not add up: the calories are too low for them. Check the package, or do not share this food.')
    if (food) {
      await save(db, 'foods', food.key, fields)
      return onSaved(ownFood({ id: food.key, ...fields }))
    }
    onSaved(ownFood(await create(db, 'foods', fields)))
  }
  return (
    <form
      className="form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        void store()
      }}
    >
      <Field label="Name">
        <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="One portion is" hint="For example bowl, piece or 100 g. The numbers below are for this portion.">
        <input value={portion} maxLength={40} onChange={(e) => setPortion(e.target.value)} />
      </Field>
      <div className="pair">
        {number('kcal', 'Calories', 20_000)}
        {number('protein_g', 'Protein, g', 5000)}
        {number('carbs_g', 'Carbs, g', 5000)}
        {number('fat_g', 'Fat, g', 5000)}
      </div>
      <p className="muted small">
        Copy the numbers from the package. Calories are often written as kcal. You can leave carbs and fat empty.
      </p>
      <Check
        label="Let other people use this food"
        hint="They see the name and the numbers, never who added it."
        checked={shared}
        onChange={setShared}
      />
      {problem && (
        <p className="note alert" role="alert">
          {problem}
        </p>
      )}
      <button className="btn primary">Save food</button>
      {food && (
        <button type="button" className="btn danger" onClick={() => void remove(db, [{ table: 'foods', id: food.key }]).then(onRemoved)}>
          <Icon name="bin" size={18} /> Delete this food
        </button>
      )}
    </form>
  )
}
