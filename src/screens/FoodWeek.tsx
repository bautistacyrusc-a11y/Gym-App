import { Link } from 'react-router'
import { useApp } from '../app-context.tsx'
import type { Sex } from '../lib/body.ts'
import { addDays, dayMonth, dayName, daysBetween, startOfWeek } from '../lib/dates.ts'
import { calories, lowest, weekOf, type Values, type WeekSum } from '../lib/food.ts'
import { formatNumber, fromKg } from '../lib/units.ts'
import { useUnits } from '../shell/hooks.ts'
import { Icon } from '../ui/Icon.tsx'

type Entry = Values & { local_date: string }

const short = (date: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'short' }).format(new Date(`${date}T00:00:00Z`))

/** A difference this small is not worth a word. */
const even = (w: WeekSum, target: number) => Math.abs(w.balance) < target * 0.03 * Math.max(1, w.counted)
export const balanceText = (w: WeekSum, target: number) =>
  !w.counted ? 'just started' : even(w, target) ? 'on target' : `${calories(Math.abs(w.balance))} ${w.balance > 0 ? 'over' : 'under'}`

/** One week of eating: each day next to the target, and what the days add up to. */
export function FoodWeek({
  date,
  entries,
  onWeek,
  onTarget,
}: {
  date: string
  entries: Entry[]
  onWeek: (date: string) => void
  onTarget: () => void
}) {
  const { profile, settings, today } = useApp()
  const target = profile.kcal_target
  const first = startOfWeek(date, settings.week_start)
  const last = addDays(first, 6)
  const now = today <= last
  const w = weekOf(entries, { first, today, target, floor: lowest((profile.sex as Sex | null) ?? 'female') })
  const ago = daysBetween(first, startOfWeek(today, settings.week_start)) / 7
  return (
    <>
      <div className="days">
        <button type="button" className="btn icon" aria-label="Week before" onClick={() => onWeek(addDays(first, -1))}>
          <Icon name="back" />
        </button>
        <h2>{ago === 0 ? 'This week' : ago === 1 ? 'Last week' : `${dayMonth(first)} to ${dayMonth(last)}`}</h2>
        <button
          type="button"
          className="btn icon turned"
          aria-label="Week after"
          disabled={now}
          onClick={() => onWeek(addDays(last, 7) > today ? today : addDays(last, 7))}
        >
          <Icon name="back" />
        </button>
      </div>
      <section className="section" aria-label="Calories each day">
        {target && w.counted > 0 ? (
          <p className="verdict">
            <b className={w.balance > 0 && !even(w, target) ? 'past' : ''}>
              {even(w, target) ? 'On target' : `${calories(Math.abs(w.balance))} calories ${w.balance > 0 ? 'over' : 'under'}`}
            </b>
            <span className="muted">{now ? 'this week so far' : 'for the whole week'}</span>
          </p>
        ) : (
          <p>{w.logged ? '' : now ? 'Add food and this week fills up here.' : 'No food was logged this week.'}</p>
        )}
        <WeekBars week={w} target={target} />
        {target && w.over > 0 && w.under > 0 ? (
          <div className="sums" role="group" aria-label="How the days add up">
            <p>
              <span>Too much</span>
              <b className="past">+{calories(w.over)}</b>
            </p>
            <p>
              <span>Too little</span>
              <b>−{calories(w.under)}</b>
            </p>
            <p>
              <span>Together</span>
              <b className={w.balance > 0 ? 'past' : ''}>
                {w.balance > 0 ? '+' : w.balance < 0 ? '−' : ''}
                {calories(Math.abs(w.balance))}
              </b>
            </p>
          </div>
        ) : null}
        {target && now && w.rest && w.counted > 0 ? (
          <p>
            {even(w, target) ? (
              <>
                Keep going with <b>{calories(target)}</b> a day.
              </>
            ) : (
              <>
                Eat about <b>{calories(w.rest.kcal)}</b> {w.rest.days === 1 ? 'on the day' : `a day for the ${w.rest.days} days`} that{' '}
                {w.rest.days === 1 ? 'is' : 'are'} left
                {w.rest.gentle ? '. That is enough. You do not have to make up for everything.' : ' and the week is back on target.'}
              </>
            )}
          </p>
        ) : null}
        {!target && (
          <button type="button" className="btn primary big" onClick={onTarget}>
            How much should I eat?
          </button>
        )}
      </section>
      {w.logged > 0 && (
        <section className="section" aria-label="This week in numbers">
          <dl className="facts">
            <div>
              <dt>Average a day</dt>
              <dd>{calories(w.average)}</dd>
            </div>
            {target && (
              <div>
                <dt>Target a day</dt>
                <dd>{calories(target)}</dd>
              </div>
            )}
            <div>
              <dt>Eaten this week</dt>
              <dd>{calories(w.kcal)}</dd>
            </div>
            {target && (
              <div>
                <dt>Target a week</dt>
                <dd>{calories(target * 7)}</dd>
              </div>
            )}
            <div>
              <dt>Protein a day</dt>
              <dd>{calories(w.protein)} g</dd>
            </div>
            <div>
              <dt>Days logged</dt>
              <dd>{w.logged} of 7</dd>
            </div>
          </dl>
          <p className="muted small">
            {target && 'One day over is fine, because the days of a week even out. '}
            Days without food in the log do not count{now && target ? ', and today only counts once it is over your target' : ''}.
          </p>
        </section>
      )}
    </>
  )
}

const ROOM = 112
function WeekBars({ week, target }: { week: WeekSum; target: number | null }) {
  const most = Math.max(target ? target * 1.25 : 1, ...week.days.map((d) => d.kcal ?? 0))
  const tall = (kcal: number) => (kcal / most) * ROOM
  return (
    <div className="weekbars">
      {target && (
        <span className="goalline" style={{ bottom: `calc(${tall(target)}px + var(--foot))` }} aria-hidden="true">
          <span>{calories(target)}</span>
        </span>
      )}
      <ul>
        {week.days.map((d) => {
          const over = target && d.kcal !== null ? Math.max(0, d.kcal - target) : 0
          const text =
            d.kcal === null
              ? 'nothing logged'
              : `${calories(d.kcal)} calories${target ? (over ? `, ${calories(over)} over` : `, ${calories(target - d.kcal)} ${d.state === 'today' ? 'left' : 'under'}`) : ''}`
          const inner = (
            <>
              <span className="col" style={{ height: ROOM + 18 }} aria-hidden="true">
                <span className="num">{d.kcal === null ? '' : calories(d.kcal)}</span>
                {over > 0 && <i className="past" style={{ height: Math.max(4, tall(over)) }} />}
                {d.kcal !== null && <i style={{ height: Math.max(3, tall(d.kcal - over)) }} />}
              </span>
              <span aria-hidden="true">{short(d.date)}</span>
              <span className="sr-only">
                {dayName(d.date)} {dayMonth(d.date)}, {text}
              </span>
            </>
          )
          return (
            <li key={d.date}>
              {d.state === 'future' ? (
                <span className="bar">{inner}</span>
              ) : (
                <Link className="bar" aria-current={d.state === 'today' ? 'date' : undefined} to={`/food?d=${d.date}`}>
                  {inner}
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** The weeks before, so one glance shows if eating and weight go the same way. */
export function FoodWeeks({
  entries,
  weights,
  onWeek,
}: {
  entries: Entry[]
  weights: { date: string; kg: number }[]
  onWeek: (date: string) => void
}) {
  const { profile, settings, today } = useApp()
  const unit = useUnits().load
  const target = profile.kcal_target
  const current = startOfWeek(today, settings.week_start)
  const at = (date: string) => weights.filter((x) => x.date <= date).at(-1)
  const weeks = Array.from({ length: 8 }, (_, i) => addDays(current, -7 * (i + 1))).flatMap((first) => {
    const w = weekOf(entries, { first, today, target, floor: 0 })
    if (!w.logged) return []
    const end = at(addDays(first, 6))
    const start = at(addDays(first, -1))
    // Only a weigh-in inside the week says something about it.
    const moved = end && start && end.date >= first ? fromKg(end.kg - start.kg, unit) : null
    return [{ first, w, moved }]
  })
  if (!weeks.length) return null
  return (
    <section className="section" aria-labelledby="weeks">
      <h2 id="weeks">Weeks before</h2>
      <ul className="rows">
        {weeks.map(({ first, w, moved }) => (
          <li key={first}>
            <button type="button" className="row" onClick={() => onWeek(first)}>
              <span className="grow">
                <strong>
                  {dayMonth(first)} to {dayMonth(addDays(first, 6))}
                </strong>
                <span className="muted small block">
                  {calories(w.average)} a day
                  {moved !== null && `, weight ${moved > 0.05 ? '+' : moved < -0.05 ? '−' : ''}${formatNumber(Math.abs(moved), 1)} ${unit}`}
                </span>
              </span>
              {target && <span className={w.balance > 0 && !even(w, target) ? 'past' : 'muted'}>{balanceText(w, target)}</span>}
              <Icon name="next" size={18} />
            </button>
          </li>
        ))}
      </ul>
      {target && <p className="muted small">Measured against your target of today, {calories(target)} a day.</p>}
    </section>
  )
}
