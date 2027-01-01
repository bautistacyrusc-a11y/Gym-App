import { useState } from 'react'
import { Link } from 'react-router'
import { useApp } from '../app-context.tsx'
import type { Workout } from '../data/types.ts'
import { addDays, formatDate, startOfWeek } from '../lib/dates.ts'
import { trainedMs } from '../lib/elapsed.ts'
import { weeksInARow } from '../lib/tools.ts'
import { Icon } from '../ui/Icon.tsx'

const fmt = (date: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...o }).format(new Date(`${date}T00:00:00Z`))
const shift = (first: string, by: number) => {
  const d = new Date(`${first}T00:00:00Z`)
  d.setUTCMonth(d.getUTCMonth() + by)
  return d.toISOString().slice(0, 10)
}

/** One month of training. A day with a workout opens it. */
export function Calendar({ workouts }: { workouts: Workout[] }) {
  const { today, settings } = useApp()
  const now = `${today.slice(0, 7)}-01`
  const [first, setFirst] = useState(now)
  const start = startOfWeek(first, settings.week_start)
  const next = shift(first, 1)
  const weeks: string[][] = []
  for (let d = start; d < next; d = addDays(d, 7)) weeks.push(Array.from({ length: 7 }, (_, i) => addDays(d, i)))
  const by = new Map(workouts.map((w) => [w.local_date, w]))
  const mine = workouts.filter((w) => w.local_date >= first && w.local_date < next)
  const minutes = Math.round(mine.reduce((n, w) => n + trainedMs(w), 0) / 60_000)
  const oldest = workouts.at(-1)?.local_date ?? today
  const row = weeksInARow(by.keys(), today, settings.week_start)
  return (
    <section className="section calendar" aria-labelledby="month">
      <div className="split">
        <button
          type="button"
          className="btn icon"
          aria-label="Earlier month"
          disabled={first <= oldest}
          onClick={() => setFirst(shift(first, -1))}
        >
          <Icon name="back" />
        </button>
        <h2 id="month" aria-live="polite">
          {fmt(first, { month: 'long', year: 'numeric' })}
        </h2>
        <button type="button" className="btn icon later" aria-label="Later month" disabled={first >= now} onClick={() => setFirst(next)}>
          <Icon name="back" />
        </button>
      </div>
      <table>
        <thead>
          <tr>
            {weeks[0]!.map((d) => (
              <th scope="col" key={d} abbr={fmt(d, { weekday: 'long' })}>
                {fmt(d, { weekday: 'narrow' })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w[0]}>
              {w.map((d) => {
                const workout = by.get(d)
                const day = Number(d.slice(8))
                if (d < first || d >= next) return <td key={d} />
                return (
                  <td key={d} aria-current={d === today ? 'date' : undefined}>
                    {workout ? (
                      <Link to={`/progress/workout/${workout.id}`} aria-label={`${formatDate(d)}, ${workout.name}`}>
                        {day}
                      </Link>
                    ) : (
                      <span>{day}</span>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p>
        <b>{mine.length}</b> {mine.length === 1 ? 'workout' : 'workouts'}
        {minutes > 0 && (
          <>
            , <b>{minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`}</b> of training
          </>
        )}
      </p>
      {row > 1 && (
        <p>
          You trained <b>{row} weeks</b> in a row. <span className="muted">Rest days never break this.</span>
        </p>
      )}
    </section>
  )
}
