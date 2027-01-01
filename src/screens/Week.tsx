import { Link } from 'react-router'
import type { ScheduledSession, Workout } from '../data/types.ts'
import { addDays, formatDate, startOfWeek } from '../lib/dates.ts'
import type { LoggedExercise } from '../lib/records.ts'
import { isWorking } from '../lib/training.ts'
import { Icon } from '../ui/Icon.tsx'

const letter = (date: string) =>
  new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'narrow' }).format(new Date(`${date}T00:00:00Z`))

/** The current week, day by day, and how much of its plan is done. */
export function Week({
  today,
  weekStart,
  sessions,
  workouts,
  onOpen,
}: {
  today: string
  weekStart: number
  sessions: { session: ScheduledSession; name: string }[]
  workouts: Workout[]
  onOpen: (id: string) => void
}) {
  const first = startOfWeek(today, weekStart)
  const days = Array.from({ length: 7 }, (_, i) => addDays(first, i))
  const counted = sessions.filter(
    ({ session: s }) => s.scheduled_on >= first && s.scheduled_on <= days[6]! && (s.status === 'planned' || s.status === 'done'),
  )
  const done = counted.filter((s) => s.session.status === 'done').length
  const trained = workouts.filter((w) => w.local_date >= first && w.local_date <= days[6]!)
  return (
    <section className="section" aria-labelledby="week">
      <h2 id="week">This week</h2>
      <ul className="week">
        {days.map((d) => {
          const workout = trained.find((w) => w.local_date === d)
          const planned = counted.find((s) => s.session.scheduled_on === d && s.session.status === 'planned')
          const state = workout ? 'trained' : planned ? `${planned.name} planned` : 'nothing planned'
          const inner = (
            <>
              <span aria-hidden="true">{letter(d)}</span>
              <span aria-hidden="true">{Number(d.slice(8))}</span>
              <i className={workout ? 'full' : planned ? 'open' : ''}>
                {workout ? <Icon name="check" size={18} /> : planned && <Icon name="train" size={18} />}
              </i>
              <span className="sr-only">
                {formatDate(d)}, {state}
              </span>
            </>
          )
          const now = d === today ? ('date' as const) : undefined
          return (
            <li key={d}>
              {workout ? (
                <Link className="day" aria-current={now} to={`/progress/workout/${workout.id}`}>
                  {inner}
                </Link>
              ) : planned ? (
                <button type="button" className="day" aria-current={now} onClick={() => onOpen(planned.session.id)}>
                  {inner}
                </button>
              ) : (
                <span className="day" aria-current={now}>
                  {inner}
                </span>
              )}
            </li>
          )
        })}
      </ul>
      {counted.length ? (
        <p className="count">
          <span className="cells" aria-hidden="true">
            {counted.map((s, i) => (
              <i key={s.session.id} className={i < done ? 'on' : ''} />
            ))}
          </span>
          <span>
            <b>{done}</b> of {counted.length} {counted.length === 1 ? 'workout' : 'workouts'} done
          </span>
        </p>
      ) : (
        <p>
          <b>{trained.length}</b> {trained.length === 1 ? 'workout' : 'workouts'} done
        </p>
      )}
      <div className="btns">
        <Link className="btn" to="/train/programs">
          <Icon name="train" size={18} /> Change how many days I train
        </Link>
      </div>
    </section>
  )
}

const DAYS = 28
export function Activity({ log, today }: { log: LoggedExercise[]; today: string }) {
  const first = addDays(today, 1 - DAYS)
  const by = new Map<string, number>()
  for (const l of log) by.set(l.workout.local_date, (by.get(l.workout.local_date) ?? 0) + l.sets.filter(isWorking).length)
  const days = Array.from({ length: DAYS }, (_, i) => addDays(first, i)).map((date) => ({ date, sets: by.get(date) ?? 0 }))
  const total = days.reduce((n, d) => n + d.sets, 0)
  if (!total) return null
  const most = Math.max(...days.map((d) => d.sets))
  return (
    <section className="section" aria-labelledby="activity">
      <div className="split">
        <h2 id="activity">Last four weeks</h2>
        <Link className="btn" to="/progress/history">
          History
        </Link>
      </div>
      <p>
        <span className="figure">{total}</span> <span className="muted">sets</span>
      </p>
      <div className="bars" role="img" aria-label={`Sets per day, without warm-ups. ${total} in four weeks, at most ${most} in a day.`}>
        {days.map((d) => (
          <span key={d.date} title={`${formatDate(d.date)}: ${d.sets} sets`}>
            <i className={d.sets ? '' : 'none'} style={{ height: `${Math.max(3, (d.sets / most) * 100)}%` }} />
          </span>
        ))}
      </div>
      <div className="split muted small" aria-hidden="true">
        <span>{formatDate(first)}</span>
        <span>Today</span>
      </div>
    </section>
  )
}
