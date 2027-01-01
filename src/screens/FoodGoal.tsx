import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../app-context.tsx'
import type { LocalDb } from '../data/db.ts'
import { alive } from '../data/repo.ts'
import type { Goal } from '../data/types.ts'
import type { Sex } from '../lib/body.ts'
import { addDays, dayMonth, daysBetween, goalDate } from '../lib/dates.ts'
import { calories, keepAt, KCAL_PER_KG, type ActivityLevel } from '../lib/food.ts'
import { outlook, weeksText, weighIns, type Outlook, type WeighIn } from '../lib/outlook.ts'
import { formatNumber, fromKg } from '../lib/units.ts'
import { useUnits } from '../shell/hooks.ts'
import { Icon } from '../ui/Icon.tsx'

/** The body weight someone wants to reach. It is an ordinary goal, so it also shows under Progress. */
export async function weightGoal(db: LocalDb): Promise<Goal | undefined> {
  return alive(await db.goals.toArray())
    .filter((g) => !g.archived && g.metric === 'measurement' && g.measurement_kind === 'body_weight' && g.direction !== 'maintain')
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .at(-1)
}

export function useOutlook(): Outlook | null | undefined {
  const { db, profile, today } = useApp()
  return useLiveQuery(
    async () => outlook(profile, await weightGoal(db), weighIns(await db.measurements.toArray()), today),
    [db, profile, today],
  )
}

export function FoodGoalPage({
  weights,
  goal,
  onTarget,
  onWeight,
}: {
  weights: WeighIn[]
  goal: Goal | undefined
  onTarget: () => void
  onWeight: () => void
}) {
  const { profile: p, today } = useApp()
  const unit = useUnits().load
  const kg = (v: number, digits = 1) => `${formatNumber(fromKg(v, unit), digits)} ${unit}`
  const target = p.kcal_target
  const last = weights.at(-1)
  const look = outlook(p, goal, weights, today)
  const buttons = (
    <div className="btns">
      <button type="button" className="btn primary" onClick={onWeight}>
        <Icon name="plus" size={18} /> Log my weight
      </button>
      <button type="button" className="btn" onClick={onTarget}>
        Change my goal
      </button>
    </div>
  )
  if (!target || !last || (!look && p.food_goal !== 'keep'))
    return (
      <section className="section">
        <h2>{target ? 'What do you want to weigh?' : 'Set your goal'}</h2>
        <p>Say what you want to weigh. You then see how many weeks it takes and how many calories to eat.</p>
        <button type="button" className="btn primary big" onClick={onTarget}>
          Set my goal weight
        </button>
      </section>
    )
  const keep =
    p.sex && p.height_cm && p.birth_year
      ? keepAt({
          sex: p.sex as Sex,
          age: Number(today.slice(0, 4)) - p.birth_year,
          height: p.height_cm,
          weight: last.kg,
          activity: (p.activity as ActivityLevel | null) ?? 'light',
        })
      : null
  if (!look)
    return (
      <section className="section">
        <h2>Staying the same</h2>
        <p>
          You weigh <b>{kg(last.kg)}</b>. Eat about <b>{calories(target)}</b> calories a day, or {calories(target * 7)} a week, to stay
          there.
        </p>
        {buttons}
      </section>
    )
  const lose = look.goal < look.start || goal?.direction === 'decrease'
  const gone = lose ? look.start - look.now : look.now - look.start
  const togo = Math.abs(look.goal - look.now)
  const whole = Math.abs(look.goal - look.start)
  const part = look.reached ? 1 : whole ? Math.min(1, Math.max(0, gone / whole)) : 0
  const day = Math.round(Math.abs(look.plan.perDay) / 10) * 10
  const right = lose ? look.plan.perDay < 0 : look.plan.perDay > 0
  return (
    <>
      <section className="section" aria-labelledby="togoal">
        <h2 id="togoal">
          {lose ? 'Down' : 'Up'} to {kg(look.goal)}
        </h2>
        <p className="verdict">
          {look.reached ? (
            <b>You are there</b>
          ) : look.weeks === null ? (
            <b className="past">Not with this target</b>
          ) : (
            <>
              <b>About {weeksText(look.weeks)}</b>
              <span className="muted">around {goalDate(addDays(today, look.weeks * 7))}</span>
            </>
          )}
        </p>
        <div className="way">
          <span className="meter" aria-hidden="true">
            <i style={{ width: `${part * 100}%` }} />
          </span>
          <p>
            <span>
              Start <b>{kg(look.start)}</b>
            </span>
            <span>
              Now <b>{kg(look.now)}</b>
            </span>
            <span>
              Goal <b>{kg(look.goal)}</b>
            </span>
          </p>
        </div>
        {look.reached ? (
          <p>Choose “Stay the same” as your new goal to keep it.</p>
        ) : (
          <p>
            {gone > 0.05 && (
              <>
                <b>{kg(gone)}</b> {lose ? 'lost' : 'gained'},{' '}
              </>
            )}
            <b>{kg(togo)}</b> to go.
            {look.weeks === null &&
              (right
                ? ` Eating ${calories(target)} a day, your weight levels out before your goal. Change your goal or your calories.`
                : ` ${calories(target)} a day is ${lose ? 'not less' : 'not more'} than your body uses. Change your calories.`)}
          </p>
        )}
        {!look.reached && (
          <WayChart look={look} weights={weights.filter((w) => w.date >= goal!.starts_on || w.date >= addDays(today, -56))} today={today} />
        )}
        {buttons}
      </section>
      {!look.reached && keep && (
        <section className="section" aria-labelledby="how">
          <h2 id="how">How you get there</h2>
          <dl className="ledger">
            <div>
              <dt>Your body uses each day</dt>
              <dd>{calories(Math.round(keep / 10) * 10)}</dd>
            </div>
            <div>
              <dt>You eat each day</dt>
              <dd>{calories(target)}</dd>
            </div>
            <div className="total">
              <dt>{look.plan.perDay < 0 ? 'Less each day' : 'More each day'}</dt>
              <dd>{calories(day)}</dd>
            </div>
            <div>
              <dt>{look.plan.perDay < 0 ? 'Less each week' : 'More each week'}</dt>
              <dd>{calories(day * 7)}</dd>
            </div>
            <div>
              <dt>Your weight each week</dt>
              <dd>
                {look.plan.perWeek < 0 ? '−' : '+'}
                {kg(Math.abs(look.plan.perWeek), 2)}
              </dd>
            </div>
          </dl>
          <p>
            {kg(togo)} of body weight is about <b>{calories(Math.round((togo * KCAL_PER_KG) / 100) * 100)}</b> calories in all. What counts
            is the week, not one day.
          </p>
          <h3>What your scale says</h3>
          <p>
            {look.real === null
              ? 'Weigh yourself about twice a week. After two weeks this shows your real speed, and the weeks above follow it.'
              : look.measured
                ? `You are ${lose ? 'losing' : 'gaining'} about ${kg(Math.abs(look.real), 2)} a week. The weeks above use this speed.`
                : `Your weight is ${Math.abs(look.real) <= 0.05 ? 'staying the same' : look.real > 0 ? 'going up' : 'going down'} right now, so the weeks above still come from the plan. Check that you log everything you eat.`}
          </p>
          <details>
            <summary>How this is worked out</summary>
            <p className="small">
              One kilogram of body weight holds about {calories(KCAL_PER_KG)} calories. A lighter body uses less, so the last part takes
              longer than the first, and this is counted in. These are estimates. Water alone moves your weight by a kilogram or two, so
              look at the trend and not at one day. They are not medical advice.
            </p>
          </details>
        </section>
      )}
    </>
  )
}

/** What the scale said so far as a solid line, and the way to the goal as a dashed one. */
function WayChart({ look, weights, today }: { look: Outlook; weights: WeighIn[]; today: string }) {
  const unit = useUnits().load
  const W = 340
  const H = 170
  const pad = { l: 40, r: 12, t: 22, b: 24 }
  const last = weights.at(-1) ?? { date: today, kg: look.now }
  const first = weights[0]?.date ?? today
  const ahead =
    look.measured && look.weeks !== null
      ? [
          { week: 0, kg: look.now },
          { week: look.weeks, kg: look.goal },
        ]
      : look.plan.weeks === null
        ? []
        : look.plan.points
  if (!ahead.length) return null
  const days = Math.max(7, daysBetween(first, last.date) + ahead.at(-1)!.week * 7)
  const all = [...weights.map((w) => w.kg), look.goal, look.now, look.start]
  const low = Math.min(...all)
  const high = Math.max(...all)
  const span = Math.max(0.5, high - low)
  const x = (d: number) => pad.l + (d / days) * (W - pad.l - pad.r)
  const y = (v: number) => pad.t + ((high - v) / span) * (H - pad.t - pad.b)
  const off = daysBetween(first, last.date)
  const line = weights.map((w) => `${x(daysBetween(first, w.date))},${y(w.kg)}`).join(' ')
  const dash = ahead.map((a) => `${x(off + a.week * 7)},${y(a.kg)}`).join(' ')
  const num = (v: number) => formatNumber(fromKg(v, unit), 1)
  const end = ahead.at(-1)!
  return (
    <figure className="chart waychart">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Your weight so far, ${weights.length} ${weights.length === 1 ? 'weigh-in' : 'weigh-ins'}, now ${num(look.now)} ${unit}, and the estimated way to ${num(look.goal)} ${unit}.`}
      >
        {[high, low].map((v) => (
          <g key={v}>
            <line className="grid" x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end">
              {num(v)}
            </text>
          </g>
        ))}
        <polyline className="line ahead" points={dash} />
        {weights.length > 1 && <polyline className="line" points={line} />}
        {weights.map((w) => (
          <circle key={w.date} cx={x(daysBetween(first, w.date))} cy={y(w.kg)} r={w === last ? 6 : 4} />
        ))}
        <circle className="end" cx={x(off + end.week * 7)} cy={y(end.kg)} r={6} />
        <text x={pad.l} y={H - 4}>
          {dayMonth(first)}
        </text>
        <text x={W - pad.r} y={H - 4} textAnchor="end">
          {dayMonth(addDays(today, (look.weeks ?? 0) * 7))}
        </text>
      </svg>
      <figcaption>
        <span className="key">Your weigh-ins</span>
        <span className="key ahead">Estimate</span>
      </figcaption>
    </figure>
  )
}
