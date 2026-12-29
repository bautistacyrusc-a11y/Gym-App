import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { useApp } from '../app-context.tsx'
import { alive } from '../data/repo.ts'
import { mealAt, PLATE, sum, type Values } from '../lib/food.ts'
import { Icon } from '../ui/Icon.tsx'

const whole = new Intl.NumberFormat('en', { maximumFractionDigits: 0 })
export const calories = (n: number) => whole.format(n)

export const FoodPicture = ({ of, size = 56 }: { of: string; size?: number }) => (
  <img className="dish" src={`/art/food/${of || PLATE}.webp`} alt="" width={size} height={size} loading="lazy" />
)

const AROUND = 2 * Math.PI * 42
/** Calories as a ring, protein as a bar. Without a target it only shows what was eaten. */
export function DayTotals({
  total,
  kcal,
  protein,
  more,
}: {
  total: Values
  kcal?: number | null
  protein?: number | null
  more?: boolean
}) {
  const left = kcal ? Math.round(kcal) - Math.round(total.kcal) : 0
  const part = (now: number, goal: number) => Math.min(1, now / goal)
  return (
    <div className="totals">
      <div className="ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="42" />
          {kcal && total.kcal > 0 ? (
            <circle className="on" cx="50" cy="50" r="42" strokeDasharray={`${part(total.kcal, kcal) * AROUND} ${AROUND}`} />
          ) : null}
        </svg>
        <p>
          <b>{calories(kcal ? Math.abs(left) : total.kcal)}</b>
          <span>{kcal ? (left >= 0 ? 'calories left' : 'calories over') : 'calories eaten'}</span>
        </p>
      </div>
      <div className="grow">
        {kcal ? (
          <p>
            Eaten <b>{calories(total.kcal)}</b> of {calories(kcal)}
          </p>
        ) : null}
        <p>
          Protein <b>{calories(total.protein_g)} g</b>
          {protein ? ` of ${protein} g` : ''}
        </p>
        {protein ? (
          <span className="meter" aria-hidden="true">
            <i style={{ width: `${part(total.protein_g, protein) * 100}%` }} />
          </span>
        ) : null}
        {more && (
          <p className="muted small">
            Carbs {calories(total.carbs_g)} g, fat {calories(total.fat_g)} g
          </p>
        )}
      </div>
    </div>
  )
}

/** Food on the Today screen. */
export function FoodToday() {
  const { db, profile, settings, today } = useApp()
  const entries = useLiveQuery(async () => alive(await db.food_entries.where('local_date').equals(today).toArray()), [db, today])
  if (!entries) return null
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', { timeZone: settings.timezone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()),
  )
  if (!profile.kcal_target && !entries.length)
    return (
      <section className="section">
        <Link className="row" to="/food">
          <FoodPicture of="1f35b" size={48} />
          <span className="grow">
            <strong>Track your food</strong>
            <span className="muted small block">See how much to eat for your goal.</span>
          </span>
          <Icon name="next" size={18} />
        </Link>
      </section>
    )
  return (
    <section className="section" aria-labelledby="food">
      <h2 id="food">Food today</h2>
      <Link className="plainlink" to="/food" aria-label="Open food">
        <DayTotals total={sum(entries)} kcal={profile.kcal_target} protein={profile.protein_target} />
      </Link>
      <div className="btns">
        <Link className="btn" to={`/food?add=${mealAt(hour)}`}>
          <Icon name="plus" size={18} /> Add food
        </Link>
      </div>
    </section>
  )
}
