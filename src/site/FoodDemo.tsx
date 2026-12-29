import { useMemo, useState } from 'react'
import { findFoods, FOODS, moreFoods, type Food } from '../lib/food.ts'
import { Icon } from '../ui/Icon.tsx'

const TRY = ['adobo', 'pancit canton', 'sinangag', 'Piattos', 'burger']
const foodArt = (code: string) => `/art/food/${code}.webp`
const whole = (n: number) => Math.round(n).toLocaleString('en')

/** The food search of the app with the full list, which is fetched on the first use. */
export function FoodDemo() {
  const [q, setQ] = useState('adobo')
  const [more, setMore] = useState<Food[] | null | 'loading' | 'failed'>(null)
  const [plate, setPlate] = useState<{ id: number; food: Food }[]>([])
  const load = () => {
    if (more !== null && more !== 'failed') return
    setMore('loading')
    moreFoods().then(setMore, () => setMore('failed'))
  }
  const list = useMemo(() => (q.trim() ? findFoods(q, [...FOODS, ...(Array.isArray(more) ? more : [])]).slice(0, 6) : []), [q, more])
  const search = (text: string) => {
    load()
    setQ(text)
  }
  const sum = (k: 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g') => whole(plate.reduce((n, p) => n + p.food.portions[0]!.values[k], 0))
  return (
    <div className="site-kitchen">
      <div>
        <label className="site-search">
          <span>Search foods</span>
          <input type="search" value={q} onFocus={load} onChange={(e) => search(e.target.value)} autoComplete="off" maxLength={60} />
        </label>
        <ul className="site-try" aria-label="Try one of these">
          {TRY.map((t) => (
            <li key={t}>
              <button type="button" onClick={() => search(t)}>
                {t}
              </button>
            </li>
          ))}
        </ul>
        <ul className="site-found" aria-label="Foods found">
          {list.map((f) => {
            const p = f.portions[0]!
            return (
              <li key={f.key}>
                <button type="button" onClick={() => setPlate([...plate, { id: Date.now() + plate.length, food: f }])}>
                  <img src={foodArt(f.picture)} alt="" width="40" height="40" />
                  <span>
                    <strong>{f.name}</strong>
                    <span>
                      {whole(p.values.kcal)} calories, {p.label}
                    </span>
                  </span>
                  <Icon name="plus" />
                </button>
              </li>
            )
          })}
        </ul>
        <p role="status" className="site-note">
          {more === 'loading' && q.trim()
            ? 'Loading the full list.'
            : more === 'failed'
              ? 'The full list could not be loaded. Check your connection and search again.'
              : q.trim() && !list.length
                ? 'Not in the list. In the app you can add it yourself.'
                : ''}
        </p>
      </div>
      <div className="site-panel" role="group" aria-label="Your plate">
        <h3>Your plate</h3>
        <dl className="site-sums">
          <div>
            <dt>Calories</dt>
            <dd>{sum('kcal')}</dd>
          </div>
          <div>
            <dt>Protein</dt>
            <dd>{sum('protein_g')} g</dd>
          </div>
          <div>
            <dt>Carbs</dt>
            <dd>{sum('carbs_g')} g</dd>
          </div>
          <div>
            <dt>Fat</dt>
            <dd>{sum('fat_g')} g</dd>
          </div>
        </dl>
        {plate.length ? (
          <ul className="site-plate">
            {plate.map(({ id, food }) => (
              <li key={id}>
                <img src={foodArt(food.picture)} alt="" width="32" height="32" />
                <span>{food.name}</span>
                <button
                  type="button"
                  className="btn icon"
                  aria-label={`Take off ${food.name}`}
                  onClick={() => setPlate(plate.filter((p) => p.id !== id))}
                >
                  <Icon name="cross" />
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>Search for something you ate today and tap it.</p>
        )}
        <p className="site-note">Averages. Your own portion can differ.</p>
      </div>
    </div>
  )
}
