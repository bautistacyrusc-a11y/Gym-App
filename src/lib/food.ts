import data from './foods.json' with { type: 'json' }
import { addDays, daysBetween } from './dates.ts'
import type { Sex } from './body.ts'
import { round } from './units.ts'

export interface Values {
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
}
export interface Portion {
  label: string
  /** Unknown for foods people add from a package. */
  grams: number | null
  values: Values
}
export interface Food {
  key: string
  name: string
  picture: string
  group: string
  words: string
  /** The usual one first. */
  portions: Portion[]
}
/** One food in a meal, as it is stored. */
export interface Eaten extends Values {
  food_key: string
  name: string
  picture: string
  amount: number
  portion: string
  grams: number | null
}

export const MEALS = [
  ['breakfast', 'Breakfast', '1f373'],
  ['lunch', 'Lunch', '1f35b'],
  ['dinner', 'Dinner', '1f372'],
  ['snack', 'Snacks', '1f34e'],
] as const
export type Meal = (typeof MEALS)[number][0]
export const mealName = (m: Meal) => MEALS.find(([k]) => k === m)![1]
/** The meal that is likely at this hour. */
export const mealAt = (hour: number): Meal =>
  hour >= 4 && hour < 11 ? 'breakfast' : hour >= 11 && hour < 15 ? 'lunch' : hour >= 17 && hour < 22 ? 'dinner' : 'snack'

export const PLATE = '1f37d'
export const OWN = 'own'
export const OTHERS = 'others'
export const GROUPS: [id: string, name: string, picture: string][] = [
  ['filipino', 'Filipino food', '1f958'],
  ['fit', 'Gym meals', '1f371'],
  ['budget', 'Cheap meals', '1f35c'],
  ['grains', 'Rice and bread', '1f35a'],
  ['protein', 'Meat and fish', '1f357'],
  ['dairy', 'Eggs and dairy', '1f95a'],
  ['veg', 'Vegetables', '1f966'],
  ['fruit', 'Fruit', '1f34c'],
  ['meals', 'Meals', '1f35b'],
  ['fast', 'Fast food', '1f354'],
  ['world', 'World dishes', '1f32e'],
  ['brands', 'Packaged brands', '1f96b'],
  ['snacks', 'Chips and snacks', '1f37f'],
  ['sweets', 'Sweets and cakes', '1f369'],
  ['drinks', 'Drinks', '1f964'],
  ['fats', 'Sauces and fats', '1f9c8'],
]

const NONE: Values = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
const KEYS = ['kcal', 'protein_g', 'carbs_g', 'fat_g'] as const
const each = (f: (k: (typeof KEYS)[number]) => number) => Object.fromEntries(KEYS.map((k) => [k, f(k)])) as unknown as Values
export const times = (v: Values, n: number) => each((k) => round(v[k] * n, 1))
export const sum = (list: Values[]) => list.reduce((a, b) => each((k) => a[k] + b[k]), NONE)

/** Values are kept for 100 g by the USDA. Weighing in grams is always the last choice. */
export const FOODS: Food[] = data.map((f) => {
  const [kcal, protein_g, carbs_g, fat_g] = f.per100 as [number, number, number, number]
  const per = (g: number) => each((k) => ({ kcal, protein_g, carbs_g, fat_g })[k] * (g / 100))
  return {
    key: f.id,
    name: f.name,
    picture: f.picture,
    group: f.group,
    words: f.words,
    portions: [...(f.portions as [string, number][]), ['g', 1] as [string, number]].map(([label, grams]) => ({
      label,
      grams,
      values: per(grams),
    })),
  }
})
const BY_KEY = new Map(FOODS.map((f) => [f.key, f]))

type Row = [string, string, string, string, [number, number, number, number], [string, number][], string]
let more: Promise<Food[]> | null = null
/** The long list: dishes, packaged brands and everything else. It is only fetched when someone adds food. */
export function moreFoods(): Promise<Food[]> {
  more ??= fetch('/food/more.json')
    .then((r) => (r.ok ? (r.json() as Promise<Row[]>) : Promise.reject(new Error('no list'))))
    .then((rows) => {
      const foods = readRows(rows)
      for (const f of foods) BY_KEY.set(f.key, f)
      return foods
    })
    .catch((e: Error) => {
      more = null
      throw e
    })
  return more
}
export const readRows = (rows: Row[]): Food[] =>
  rows.map(([key, name, picture, group, [kcal, protein_g, carbs_g, fat_g], portions, words]) => ({
    key,
    name,
    picture,
    group,
    words,
    portions: [...portions, ['g', 1] as [string, number]].map(([label, grams]) => ({
      label,
      grams,
      values: each((k) => ({ kcal, protein_g, carbs_g, fat_g })[k] * (grams / 100)),
    })),
  }))

export const ownFood = (f: { id: string; name: string; portion: string } & Values): Food => ({
  key: f.id,
  name: f.name,
  picture: PLATE,
  group: OWN,
  words: '',
  portions: [{ label: f.portion, grams: null, values: each((k) => f[k]) }],
})
/** A food that another person added and shared. */
export interface SharedFood extends Values {
  id: string
  name: string
  portion: string
  /** How many people have eaten it. */
  people: number
}
export const sharedFood = (f: SharedFood): Food => ({ ...ownFood(f), group: OTHERS })
/** 4, 4 and 9 calories a gram. More than the calories allow means a typing mistake. The server checks the same. */
export const addsUp = (v: Values) => v.protein_g * 4 + v.carbs_g * 4 + v.fat_g * 9 <= v.kcal * 1.3 + 25
/** Links and addresses do not belong in the name of a food. */
export const cleanName = (s: string) => !/https?|www\.|@/i.test(s)

/** What an entry was made from. A food that has been deleted is rebuilt from the entry itself. */
export function foodOf(e: Eaten, own: Food[]): Food {
  const known = BY_KEY.get(e.food_key)
  if (known?.portions.some((p) => p.label === e.portion)) return known
  const values = each((k) => e[k] / e.amount)
  const mine = own.find((f) => f.key === e.food_key)
  const portion = { label: e.portion, grams: e.grams === null ? null : e.grams / e.amount, values }
  return mine
    ? { ...mine, portions: [portion] }
    : { key: e.food_key, name: e.name, picture: e.picture, group: '', words: '', portions: [portion] }
}
export const eat = (food: Food, portion: Portion, amount: number): Eaten => ({
  food_key: food.key,
  name: food.name,
  picture: food.picture,
  amount,
  portion: portion.label,
  grams: portion.grams === null ? null : round(portion.grams * amount, 1),
  ...times(portion.values, amount),
})
export const amountText = (e: { amount: number; portion: string; grams: number | null }) =>
  e.portion === 'g'
    ? `${round(e.amount, 1)} g`
    : `${round(e.amount, 2)} × ${e.portion}${e.grams === null ? '' : `, ${Math.round(e.grams)} g`}`

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9 ]/g, '')
const texts = new WeakMap<Food, { name: string; all: string }>()
/** With thousands of foods the plain text is made once. */
function textOf(f: Food) {
  let t = texts.get(f)
  if (!t) texts.set(f, (t = { name: ` ${plain(f.name)}`, all: ` ${plain(`${f.name} ${f.words}`)}` }))
  return t
}
/** Every typed word has to start a word of the food. Matches in the name come first. */
export function findFoods(q: string, foods: Food[]): Food[] {
  const words = plain(q).split(' ').filter(Boolean)
  if (!words.length) return foods
  const has = (text: string) => words.every((w) => text.includes(` ${w}`))
  const whole = ` ${words.join(' ')}`
  const first = (f: Food) => {
    const { name } = textOf(f)
    return name === whole ? 0 : name.startsWith(` ${words[0]!}`) && has(name) ? 1 : has(name) ? 2 : 3
  }
  return foods
    .filter((f) => has(textOf(f).all))
    .map((f) => [first(f), f] as const)
    .sort((a, b) => a[0] - b[0])
    .map(([, f]) => f)
}

/** The foods of the last weeks, the most frequent first, each with the amount used last. */
export function often<E extends Eaten & { created_at: string }>(entries: E[], limit = 8): E[] {
  const seen = new Map<string, { n: number; last: E }>()
  for (const e of entries) {
    const s = seen.get(e.food_key)
    seen.set(e.food_key, { n: (s?.n ?? 0) + 1, last: !s || e.created_at > s.last.created_at ? e : s.last })
  }
  return [...seen.values()]
    .sort((a, b) => b.n - a.n || b.last.created_at.localeCompare(a.last.created_at))
    .slice(0, limit)
    .map((s) => s.last)
}

const SHARE: Record<Meal, number> = { breakfast: 0.25, lunch: 0.35, dinner: 0.35, snack: 0.12 }
const MORNING = /silog\b|\b(breakfast|oats?|oatmeal|pancakes?|toast|omelette|champorado|pandesal|yogurt|lugaw|arroz caldo)\b/i
const BITE = /\b(snack|merienda|street food|smoothie|shake|yogurt|dessert)\b/i
/**
 * Dishes for this meal that fit in what is left of the day, gym meals and others in turn.
 * The same round gives the same dishes, so the list stays still while it is being read.
 */
export function ideas(foods: Food[], meal: Meal, day: { target: number; left: number }, round: string, n = 6): Food[] {
  const most = Math.min(day.left, day.target * SHARE[meal] * 1.25)
  const least = meal === 'snack' ? 40 : most * 0.55
  if (most < 80) return []
  const fits = foods.filter((f) => {
    const { label, values } = f.portions[0]!
    if (!['filipino', 'budget', 'fit', 'meals', 'world'].includes(f.group) || /^(u|b)-/.test(f.key)) return false
    if (values.kcal > most || values.kcal < least) return false
    const text = `${f.name} ${f.words}`
    if (meal === 'snack') return BITE.test(text)
    if (meal === 'breakfast') return MORNING.test(text) && f.group !== 'world'
    return /plate|bowl|wrap|sandwich|burger|serving/.test(label) && !MORNING.test(text) && !BITE.test(text)
  })
  const order = (f: Food) => [...`${round} ${f.key}`].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261)
  const mixed = fits.map((f) => [order(f), f] as const).sort((a, b) => a[0] - b[0])
  const gym = mixed.filter(([, f]) => f.group === 'fit')
  const rest = mixed.filter(([, f]) => f.group !== 'fit')
  return [...gym.map((x, i) => [i * 2, x[1]] as const), ...rest.map((x, i) => [i * 2 + 1, x[1]] as const)]
    .sort((a, b) => a[0] - b[0])
    .slice(0, n)
    .map(([, f]) => f)
}

export type FoodGoal = 'gain' | 'lose' | 'keep'
export const FOOD_GOALS: [FoodGoal, string][] = [
  ['gain', 'Gain muscle'],
  ['lose', 'Lose fat'],
  ['keep', 'Stay the same'],
]
export type ActivityLevel = 'low' | 'light' | 'medium' | 'high'
/** The usual activity factors. The second number multiplies what the body uses at rest. */
export const ACTIVITY: [ActivityLevel, number, string, string][] = [
  ['low', 1.2, 'Hardly active', 'Mostly sitting, little or no training.'],
  ['light', 1.375, 'A bit active', 'Mostly sitting, training 1 to 3 days a week.'],
  ['medium', 1.55, 'Active', 'Training 4 or 5 days a week, or often on your feet.'],
  ['high', 1.725, 'Very active', 'Hard training 6 days a week or more, or heavy work.'],
]
export const ADULT = 18
/** The app never plans less than this, and never lets a target go below it. */
export const lowest = (sex: Sex) => (sex === 'male' ? 1500 : 1200)
const bmi = (kg: number, cm: number) => kg / (cm / 100) ** 2
export const TOO_LIGHT = 18.5
const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })
export const calories = (n: number) => whole.format(n)
const to = (n: number, step: number) => Math.round(n / step) * step

export interface Person {
  sex: Sex
  age: number
  height: number
  weight: number
  activity: ActivityLevel
  goal: FoodGoal
}
export interface Target {
  kcal: number
  protein: number
  /** What the weight should hold at. */
  keep: number
  /** Differs from what was asked for when losing weight would not be sensible. */
  goal: FoodGoal
}
type Body = Omit<Person, 'goal'>
/** What the weight would hold at. */
export const keepAt = (p: Body) =>
  (10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'male' ? 5 : -161)) * ACTIVITY.find(([k]) => k === p.activity)![1]

export type Speed = 'easy' | 'steady' | 'fast'
/** The share of what the body uses that is eaten. */
const SPEEDS: Record<Exclude<FoodGoal, 'keep'>, Record<Speed, number>> = {
  gain: { easy: 1.05, steady: 1.1, fast: 1.15 },
  lose: { easy: 0.9, steady: 5 / 6, fast: 0.75 },
}
export const SPEED_NAMES: [Speed, string][] = [
  ['easy', 'Easy'],
  ['steady', 'Steady'],
  ['fast', 'Fast'],
]
/** About the energy in one kilogram of body weight. */
export const KCAL_PER_KG = 7700

/**
 * Mifflin and St Jeor 1990 for the energy used at rest, times an activity factor. At the steady speed gaining
 * adds a tenth and losing takes a sixth away. Losing never goes faster than 1% of the body weight a week. Protein is 1.6 to 2 g for each kg of body weight, the range usually advised with
 * strength training. For high weights it counts the weight at BMI 30, so it does not grow with body fat.
 */
export function targetFor(p: Person, speed: Speed = 'steady'): Target | null {
  if (p.age < ADULT || p.age > 110) return null
  const goal = p.goal === 'lose' && bmi(p.weight, p.height) < TOO_LIGHT ? 'keep' : p.goal
  const keep = keepAt(p)
  const wanted = keep * (goal === 'keep' ? 1 : SPEEDS[goal][speed])
  const kcal = goal === 'lose' ? Math.max(wanted, keep - (p.weight * 0.01 * KCAL_PER_KG) / 7) : wanted
  const weight = Math.min(p.weight, 30 * (p.height / 100) ** 2)
  return {
    kcal: Math.max(lowest(p.sex), to(kcal, 50)),
    protein: to(weight * { gain: 1.8, keep: 1.6, lose: 2 }[goal], 5),
    keep: to(keep, 50),
    goal,
  }
}

/** The lightest weight that is still healthy for a height. */
export const lightest = (cm: number) => Math.ceil(TOO_LIGHT * (cm / 100) ** 2 * 10) / 10

export interface Journey {
  /** Null when this many calories never lead to the goal. */
  weeks: number | null
  /** Kilograms a week at the start. Negative when losing. */
  perWeek: number
  /** Calories between what is eaten and what the body uses now. Negative when eating less. */
  perDay: number
  /** One point a week, from now to the goal. */
  points: { week: number; kg: number }[]
}
const LONGEST = 156
/**
 * Where eating the same every day leads. A lighter body uses less, so each day is worked out from the weight
 * of that day, and the last kilograms take longer than the first.
 */
export function journey(p: Body, kcal: number, goalKg: number): Journey {
  const perDay = kcal - keepAt(p)
  const side = Math.sign(goalKg - p.weight)
  const points = [{ week: 0, kg: p.weight }]
  let weight = p.weight
  let weeks: number | null = null
  for (let day = 1; day <= LONGEST * 7 && weeks === null; day++) {
    weight += (kcal - keepAt({ ...p, weight })) / KCAL_PER_KG
    if (side * (goalKg - weight) <= 0) {
      weeks = Math.max(1, Math.round(day / 7))
      points.push({ week: day / 7, kg: goalKg })
    } else if (day % 7 === 0) points.push({ week: day / 7, kg: weight })
  }
  return { weeks: side === 0 ? 0 : weeks, perWeek: (perDay * 7) / KCAL_PER_KG, perDay, points }
}

/** Carbs and fat have no target of their own. Fat gets 30% of the calories, carbs what protein leaves. */
export function guide(kcal: number, protein: number) {
  const fat = (kcal * 0.3) / 9
  return { fat: to(fat, 5), carbs: Math.max(0, to((kcal - fat * 9 - protein * 4) / 4, 5)) }
}

export interface WeekDay {
  date: string
  /** Null when nothing was logged. */
  kcal: number | null
  protein: number
  state: 'past' | 'today' | 'future'
}
export interface WeekSum {
  days: WeekDay[]
  /** Days with food in the log. */
  logged: number
  kcal: number
  average: number
  protein: number
  /** Calories above the target on the days that went over, and below it on the others. */
  over: number
  under: number
  /** Over minus under. */
  balance: number
  /** Days that count in the balance. */
  counted: number
  /** What to eat on each day that is left, so the week ends on target. Null when no day is left. */
  rest: { days: number; kcal: number; gentle: boolean } | null
}
/**
 * One week against a daily target. A day without food in the log is unknown, so it counts neither way. Today
 * only counts once it is over, because the rest of it is still to come.
 */
export function weekOf(
  entries: { local_date: string; kcal: number; protein_g: number }[],
  o: { first: string; today: string; target: number | null; floor: number },
): WeekSum {
  const days = Array.from({ length: 7 }, (_, i): WeekDay => {
    const date = addDays(o.first, i)
    const mine = entries.filter((e) => e.local_date === date)
    return {
      date,
      kcal: mine.length ? mine.reduce((n, e) => n + e.kcal, 0) : null,
      protein: mine.reduce((n, e) => n + e.protein_g, 0),
      state: date < o.today ? 'past' : date === o.today ? 'today' : 'future',
    }
  })
  const eaten = days.filter((d) => d.kcal !== null)
  const kcal = eaten.reduce((n, d) => n + d.kcal!, 0)
  const full = eaten.filter((d) => d.state === 'past')
  // An unfinished day would pull the average down.
  const even = full.length ? full : eaten
  const mean = (f: (d: WeekDay) => number) => (even.length ? even.reduce((n, d) => n + f(d), 0) / even.length : 0)
  const week = {
    days,
    logged: eaten.length,
    kcal,
    average: mean((d) => d.kcal!),
    protein: mean((d) => d.protein),
  }
  if (o.target === null) return { ...week, over: 0, under: 0, balance: 0, counted: 0, rest: null }
  const target = o.target
  const counts = eaten.filter((d) => d.state === 'past' || d.kcal! > target)
  const over = counts.reduce((n, d) => n + Math.max(0, d.kcal! - target), 0)
  const under = counts.reduce((n, d) => n + Math.max(0, target - d.kcal!), 0)
  const left = days.filter((d) => d.state !== 'past' && !counts.includes(d)).length
  // Nobody should starve or stuff themselves to fix a week, so a day never moves by more than a tenth.
  const exact = left ? target - (over - under) / left : target
  const kind = Math.max(o.floor, target * 0.9, Math.min(target * 1.1, exact))
  return {
    ...week,
    over,
    under,
    balance: over - under,
    counted: counts.length,
    rest: left ? { days: left, kcal: to(kind, 10), gentle: Math.abs(kind - exact) > 5 } : null,
  }
}

/** The change in weight a week from a line through the weigh-ins. It needs four of them over two weeks. */
export function speedOf(weights: { date: string; kg: number }[]): { perWeek: number; mean: number } | null {
  if (weights.length < 4 || daysBetween(weights[0]!.date, weights.at(-1)!.date) < 13) return null
  const x = weights.map((w) => daysBetween(weights[0]!.date, w.date))
  const mx = x.reduce((a, b) => a + b, 0) / x.length
  const mean = weights.reduce((a, w) => a + w.kg, 0) / x.length
  const slope = weights.reduce((a, w, i) => a + (x[i]! - mx) * (w.kg - mean), 0) / x.reduce((a, v) => a + (v - mx) ** 2, 0)
  return { perWeek: slope * 7, mean }
}

export interface Advice {
  text: string
  /** The new target, when one is suggested. */
  kcal?: number
}
/** Percent of the body weight a week that suits each goal. */
const PACE: Record<FoodGoal, [slow: number, fast: number]> = { gain: [0.1, 0.5], lose: [-1, -0.25], keep: [-0.25, 0.25] }
const STEP = 150

/**
 * Compares the real change in weight with the goal. It waits for two weeks of weigh-ins and food, because
 * weight moves by a kilogram or two from water alone.
 */
export function advise({
  goal,
  target,
  setOn,
  today,
  sex,
  height,
  weights,
  days,
}: {
  goal: FoodGoal
  target: number
  setOn: string
  today: string
  sex: Sex
  height: number
  /** Oldest first. */
  weights: { date: string; kg: number }[]
  /** Calories of each day with food in the log, without today. */
  days: { date: string; kcal: number }[]
}): Advice | null {
  const now = weights.at(-1)
  if (!now) return null
  const light = bmi(now.kg, height) < TOO_LIGHT
  if (goal === 'lose' && light)
    return {
      text: 'Your weight is now low for your height. Change your goal to stay the same, and talk to a doctor if you keep losing weight.',
    }
  const recent = (d: string) => d >= setOn && daysBetween(d, today) <= 28
  const speed = speedOf(weights.filter((w) => recent(w.date)))
  if (!speed) return null
  const eaten = days.filter((d) => recent(d.date) && daysBetween(d.date, today) <= 14)
  if (eaten.length < 7) return null

  const pace = (speed.perWeek / speed.mean) * 100
  const [slow, fast] = PACE[goal]
  if (pace >= slow && pace <= fast) return { text: 'Your weight is moving as planned. Keep eating like this.' }

  const up = pace < slow
  const average = eaten.reduce((a, d) => a + d.kcal, 0) / eaten.length
  const change = pace > 0.05 ? 'going up' : pace < -0.05 ? 'going down' : 'staying the same'
  // Someone who is not eating the target yet needs to reach it before it can be judged.
  if (up ? average < target * 0.93 : average > target * 1.07)
    return {
      text: `Your weight is ${change}. You ate about ${to(average, 10)} calories a day, ${up ? 'less' : 'more'} than your target. Get closer to it first.`,
    }
  const kcal = Math.max(lowest(sex), target + (up ? STEP : -STEP))
  if (kcal === target || (!up && light)) return null
  const fastOne = goal === 'lose' && up ? ' faster than is good for your muscles' : goal === 'gain' && !up ? ' faster than needed' : ''
  return {
    text: `Your weight is ${change}${fastOne}. Try ${kcal > target ? 'a little more' : 'a little less'}: ${kcal} calories a day.`,
    kcal,
  }
}
