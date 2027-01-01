import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { addDays } from '../../src/lib/dates.ts'
import {
  advise,
  amountText,
  eat,
  findFoods,
  foodOf,
  FOODS,
  GROUPS,
  ideas,
  mealAt,
  MEALS,
  often,
  ownFood,
  PLATE,
  readRows,
  sum,
  targetFor,
} from '../../src/lib/food.ts'

const food = (name: string) => FOODS.find((f) => f.name === name)!

describe('the food list', () => {
  it('has unique ids, a picture for each food, and believable values', () => {
    expect(new Set(FOODS.map((f) => f.key)).size).toBe(FOODS.length)
    expect(FOODS.length).toBeGreaterThan(200)
    for (const p of [PLATE, '2b50', ...MEALS.map((m) => m[2]), ...GROUPS.map((g) => g[2]), ...FOODS.map((f) => f.picture)])
      expect(existsSync(`public/art/food/${p}.webp`), p).toBe(true)
    const groups = new Set(GROUPS.map(([id]) => id))
    for (const f of FOODS) {
      expect(groups.has(f.group), f.name).toBe(true)
      const per100 = f.portions.at(-1)!
      const v = eat(f, per100, 100)
      expect(v.kcal, f.name).toBeLessThanOrEqual(902)
      expect(v.protein_g + v.carbs_g + v.fat_g, f.name).toBeLessThanOrEqual(101)
      // Alcohol has energy that is not in the three nutrients. Fibre has less than other carbohydrates.
      if (!/wine|beer|spirits/i.test(f.name))
        expect(Math.abs(v.protein_g * 4 + v.carbs_g * 4 + v.fat_g * 9 - v.kcal), f.name).toBeLessThan(Math.max(15, v.kcal * 0.25))
      expect(new Set(f.portions.map((p) => p.label)).size, f.name).toBe(f.portions.length)
    }
  })
  it('counts portions and grams', () => {
    const rice = food('White rice, cooked')
    expect(eat(rice, rice.portions[0]!, 1)).toMatchObject({ kcal: 205.4, protein_g: 4.3, grams: 158, portion: 'cup' })
    expect(eat(rice, rice.portions.at(-1)!, 200)).toMatchObject({ kcal: 260, grams: 200 })
    expect(amountText(eat(rice, rice.portions[0]!, 1.5))).toBe('1.5 × cup, 237 g')
    expect(amountText(eat(rice, rice.portions.at(-1)!, 200))).toBe('200 g')
    expect(sum([eat(rice, rice.portions[0]!, 1), eat(food('Egg, boiled'), food('Egg, boiled').portions[0]!, 2)]).kcal).toBeCloseTo(360.4)
  })
  it('finds foods by name, other words and the start of a word', () => {
    expect(findFoods('rice', FOODS)[0]!.name).toMatch(/rice/i)
    expect(findFoods('itlog', FOODS).map((f) => f.name)).toContain('Egg, boiled')
    expect(findFoods('chick bre', FOODS)[0]!.name).toBe('Chicken breast, cooked')
    expect(findFoods('zzz', FOODS)).toEqual([])
  })
  it('keeps the values of an entry when its own food was changed or deleted', () => {
    const shake = ownFood({ id: 'x', name: 'Shake', portion: 'glass', kcal: 300, protein_g: 30, carbs_g: 0, fat_g: 0 })
    const entry = eat(shake, shake.portions[0]!, 2)
    expect(entry).toMatchObject({ kcal: 600, grams: null })
    const changed = {
      ...shake,
      name: 'New',
      portions: [{ ...shake.portions[0]!, values: { kcal: 1, protein_g: 1, carbs_g: 1, fat_g: 1 } }],
    }
    for (const own of [[], [changed]]) expect(eat(foodOf(entry, own), foodOf(entry, own).portions[0]!, 1).kcal).toBe(300)
  })
  it('puts the most frequent food first, with the amount used last', () => {
    const e = (food_key: string, amount: number, created_at: string) => ({
      ...eat(food('Banana'), food('Banana').portions[0]!, amount),
      food_key,
      created_at,
    })
    expect(often([e('a', 1, '1'), e('b', 1, '2'), e('b', 3, '4'), e('b', 2, '3')]).map((x) => [x.food_key, x.amount])).toEqual([
      ['b', 3],
      ['a', 1],
    ])
  })
  it('knows the likely meal', () => {
    expect([7, 12, 16, 19, 23].map(mealAt)).toEqual(['breakfast', 'lunch', 'snack', 'dinner', 'snack'])
  })
})

describe('the target', () => {
  const man = { sex: 'male', age: 30, height: 180, weight: 80, activity: 'medium', goal: 'keep' } as const
  it('follows the formula', () => {
    // 800 + 1125 - 150 + 5 = 1780 at rest, times 1.55.
    expect(targetFor(man)).toEqual({ kcal: 2750, protein: 130, keep: 2750, goal: 'keep' })
    expect(targetFor({ ...man, goal: 'gain' })).toMatchObject({ kcal: 3050, protein: 145 })
    expect(targetFor({ ...man, goal: 'lose' })).toMatchObject({ kcal: 2300, protein: 160 })
    expect(targetFor({ ...man, sex: 'female' })!.keep).toBe(2500)
  })
  it('has a floor, none for minors, and never lets a light person lose weight', () => {
    expect(targetFor({ sex: 'female', age: 70, height: 150, weight: 45, activity: 'low', goal: 'lose' })!.kcal).toBe(1200)
    expect(targetFor({ ...man, age: 17 })).toBeNull()
    expect(targetFor({ ...man, weight: 58, goal: 'lose' })!.goal).toBe('keep')
    expect(targetFor({ ...man, weight: 200 })!.protein).toBe(targetFor({ ...man, weight: 150 })!.protein)
  })
})

describe('advice from the real change in weight', () => {
  const today = '2026-06-30'
  const ask = (
    goal: 'gain' | 'lose' | 'keep',
    perWeek: number,
    eaten: number,
    o: { target?: number; kg?: number; n?: number; food?: number } = {},
  ) =>
    advise({
      goal,
      target: o.target ?? 2500,
      setOn: '2026-06-01',
      today,
      sex: 'male',
      height: 180,
      weights: Array.from({ length: o.n ?? 7 }, (_, i) => ({
        date: addDays('2026-06-05', i * 4),
        kg: (o.kg ?? 80) + (perWeek * i * 4) / 7,
      })),
      days: Array.from({ length: o.food ?? 14 }, (_, i) => ({ date: addDays(today, -1 - i), kcal: eaten })),
    })
  it('waits for enough weigh-ins and food', () => {
    expect(ask('gain', 0, 2500, { n: 3 })).toBeNull()
    expect(ask('gain', 0, 2500, { food: 5 })).toBeNull()
  })
  it('suggests a small step only when the plan was followed', () => {
    expect(ask('gain', 0, 2500)).toMatchObject({ kcal: 2650 })
    expect(ask('gain', 1, 2500)).toMatchObject({ kcal: 2350 })
    expect(ask('lose', 0, 2500)).toMatchObject({ kcal: 2350 })
    expect(ask('lose', -1.5, 2500)).toMatchObject({ kcal: 2650 })
    expect(ask('gain', 0.25, 2500)!.kcal).toBeUndefined()
    expect(ask('keep', 0, 2500)!.text).toMatch(/as planned/)
    const less = ask('gain', 0, 2000)!
    expect(less.kcal).toBeUndefined()
    expect(less.text).toMatch(/less than your target/)
  })
  it('never goes below the floor and warns a light person', () => {
    expect(ask('lose', 0, 1500, { target: 1500 })).toBeNull()
    expect(ask('lose', -0.5, 2500, { kg: 60 })!.text).toMatch(/low for your height/)
  })
})

describe('the long list', () => {
  const rows = JSON.parse(readFileSync('public/food/more.json', 'utf8')) as Parameters<typeof readRows>[0]
  const all = [...FOODS, ...readRows(rows)]
  it('is thirty times as long as the first list, with values that can be right', () => {
    expect(all.length).toBeGreaterThanOrEqual(396 * 30)
    expect(new Set(all.map((f) => f.key)).size).toBe(all.length)
    const groups = new Set(GROUPS.map(([id]) => id))
    const wrong = all.filter((f) => {
      const g = f.portions.at(-1)!.values
      return (
        !groups.has(f.group) ||
        f.key.length > 80 ||
        f.name.length > 80 ||
        !existsSync(`public/art/food/${f.picture}.webp`) ||
        !f.portions.every((p) => p.grams! > 0 && p.label.length <= 40) ||
        Object.values(g).some((v) => !(v >= 0)) ||
        g.kcal > 9.03 ||
        g.protein_g + g.carbs_g + g.fat_g > 1.03
      )
    })
    expect(wrong.map((f) => f.name)).toEqual([])
  })
  it('suggests dishes that fit the meal and what is left of the day', () => {
    for (const [meal] of MEALS)
      for (const left of [2300, 500, 100]) {
        const some = ideas(all, meal, { target: 2300, left }, '2027-03-13 0')
        expect(some.length, `${meal} ${left}`).toBeGreaterThan(0)
        for (const f of some) expect(f.portions[0]!.values.kcal, f.name).toBeLessThanOrEqual(left)
        expect(ideas(all, meal, { target: 2300, left }, '2027-03-13 0')).toEqual(some)
      }
    const day = { target: 2300, left: 2300 }
    expect(ideas(all, 'lunch', day, '1')).not.toEqual(ideas(all, 'lunch', day, '2'))
    expect(ideas(all, 'lunch', day, '1').filter((f) => f.group === 'fit')).toHaveLength(3)
    expect(ideas(all, 'breakfast', day, '1', 999).map((f) => f.name)).not.toContain('Goat caldereta')
    expect(ideas(all, 'dinner', { target: 2300, left: -50 }, '1')).toEqual([])
  })
  it('finds Filipino food by either name, fast enough to type', () => {
    findFoods('warm up', all)
    const start = performance.now()
    const [first, second] = findFoods('sinigang', all)
    expect([first!.name, second!.name]).toEqual(['Sinigang with rice', 'Pork sinigang'])
    expect(performance.now() - start).toBeLessThan(100)
    expect(findFoods('kanin toyo', all).map((f) => f.name)).toContain('Rice with soy sauce and oil')
    expect(findFoods('piattos', all).length).toBeGreaterThan(1)
    expect(findFoods('chick bre', all)[0]!.name).toBe('Chicken breast, cooked')
  })
})
