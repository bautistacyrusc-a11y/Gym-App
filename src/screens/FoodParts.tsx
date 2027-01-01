import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { useApp } from '../app-context.tsx'
import { alive } from '../data/repo.ts'
import { startOfWeek } from '../lib/dates.ts'
import { calories, guide, lowest, mealAt, PLATE, sum, weekOf, type Values } from '../lib/food.ts'
import { weeksText } from '../lib/outlook.ts'
import { formatNumber, fromKg } from '../lib/units.ts'
import { useUnits } from '../shell/hooks.ts'
import { Icon } from '../ui/Icon.tsx'
import { useOutlook } from './FoodGoal.tsx'
import { balanceText } from './FoodWeek.tsx'

export const FoodPicture = ({ of, size = 56 }: { of: string; size?: number }) => (
  <img className="dish" src={`/art/food/${of || PLATE}.webp`} alt="" width={size} height={size} loading="lazy" />
)

const AROUND = 2 * Math.PI * 42
/** Carbs, fat and protein fill up to their number. What goes past it has its own colour and the mark moves back. */
function Nutrient({ name, now, goal, good }: { name: string; now: number; goal: number; good?: boolean }) {
  const over = now - goal
  // Past the goal the whole bar stands for what was eaten.
  const all = Math.max(now, goal, 1)
  return (
    <div className="nutrient">
      <p>
        {name} <b>{calories(now)} g</b> of {calories(goal)} g
        {over >= 1 && <span className={good ? 'muted' : 'past'}> {good ? 'reached' : `+${calories(over)} g`}</span>}
      </p>
      <span className="meter" aria-hidden="true">
        <i style={{ width: `${(Math.min(now, goal) / all) * 100}%` }} />
        {over >= 1 && <i className={good ? 'extra' : 'past'} style={{ width: `${(over / all) * 100}%` }} />}
      </span>
    </div>
  )
}
/**
 * Calories as a ring. Once the target is passed the ring is full, and everything above it runs as a second lap
 * in another colour. Without a target it only shows what was eaten.
 */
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
  const over = left < 0
  const part = (now: number, goal: number) => Math.min(1, now / goal)
  // A few calories too many would be invisible, so the second lap starts at a size that can be seen.
  const lap = over && kcal ? Math.max(0.05, part(-left, kcal)) : 0
  const aim = kcal && protein ? guide(kcal, protein) : null
  return (
    <div className={more ? 'totals more' : 'totals'}>
      <div className={over ? 'ring full' : 'ring'}>
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="42" />
          {kcal && total.kcal > 0 ? (
            <circle className="on" cx="50" cy="50" r="42" strokeDasharray={`${part(total.kcal, kcal) * AROUND} ${AROUND}`} />
          ) : null}
          {lap > 0 && (
            <>
              <circle className="edge" cx="50" cy="50" r="42" strokeDasharray={`${Math.min(1, lap + 0.015) * AROUND} ${AROUND}`} />
              <circle className="lap" cx="50" cy="50" r="42" strokeDasharray={`${lap * AROUND} ${AROUND}`} />
            </>
          )}
        </svg>
        <p>
          <b>
            {over && '+'}
            {calories(kcal ? Math.abs(left) : total.kcal)}
          </b>
          <span>{kcal ? (left >= 0 ? 'calories left' : 'calories over') : 'calories eaten'}</span>
        </p>
      </div>
      <div className="grow">
        {kcal ? (
          <p>
            Eaten <b>{calories(total.kcal)}</b> of {calories(kcal)}
          </p>
        ) : null}
        {protein ? (
          <Nutrient name="Protein" now={total.protein_g} goal={protein} good />
        ) : (
          <p>
            Protein <b>{calories(total.protein_g)} g</b>
          </p>
        )}
        {more &&
          (aim ? (
            <>
              <Nutrient name="Carbs" now={total.carbs_g} goal={aim.carbs} />
              <Nutrient name="Fat" now={total.fat_g} goal={aim.fat} />
            </>
          ) : (
            <p className="muted small">
              Carbs {calories(total.carbs_g)} g, fat {calories(total.fat_g)} g
            </p>
          ))}
      </div>
    </div>
  )
}

/** Food on the Today screen. */
export function FoodToday() {
  const { db, profile, settings, today } = useApp()
  const unit = useUnits().load
  const first = startOfWeek(today, settings.week_start)
  const week = useLiveQuery(
    async () => alive(await db.food_entries.where('local_date').between(first, today, true, true).toArray()),
    [db, first, today],
  )
  const look = useOutlook()
  if (!week) return null
  const entries = week.filter((e) => e.local_date === today)
  const target = profile.kcal_target
  const sums = weekOf(week, { first, today, target, floor: lowest('female') })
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
      {target ? (
        <ul className="rows compact">
          {sums.counted > 0 && (
            <li>
              <Link className="row" to="/food/week">
                <span className="grow">This week</span>
                <b className={sums.balance > 0 && balanceText(sums, target) !== 'on target' ? 'past' : ''}>{balanceText(sums, target)}</b>
                <Icon name="next" size={18} />
              </Link>
            </li>
          )}
          {look && (
            <li>
              <Link className="row" to="/food/goal">
                <span className="grow">
                  {formatNumber(fromKg(look.now, unit), 1)} to {formatNumber(fromKg(look.goal, unit), 1)} {unit}
                </span>
                <b>{look.reached ? 'reached' : look.weeks === null ? 'check your goal' : `about ${weeksText(look.weeks)}`}</b>
                <Icon name="next" size={18} />
              </Link>
            </li>
          )}
          {look === null && profile.food_goal !== 'keep' && (
            <li>
              <Link className="row" to="/food/goal">
                <span className="grow">How many weeks to my goal?</span>
                <Icon name="next" size={18} />
              </Link>
            </li>
          )}
        </ul>
      ) : null}
      <div className="btns">
        <Link className="btn" to={`/food?add=${mealAt(hour)}`}>
          <Icon name="plus" size={18} /> Add food
        </Link>
      </div>
    </section>
  )
}
