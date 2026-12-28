import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Picture, usePictures } from './Pictures.tsx'
import { useApp } from '../app-context.tsx'
import { activeWorkout, extendSchedule, repeatWorkout, reschedule, startEmpty, startRoutine } from '../data/actions.ts'
import { routineLines, workoutDetail, type RoutineLine } from '../data/queries.ts'
import { alive, save } from '../data/repo.ts'
import type { Routine, ScheduledSession } from '../data/types.ts'
import { addDays, formatDate, relativeDate } from '../lib/dates.ts'
import { AIMS } from '../lib/aims.ts'
import { suggestPrograms } from '../lib/suggest.ts'
import { groupLabels, isWorking, SET_METHODS, targetText } from '../lib/training.ts'
import { Page } from '../shell/Page.tsx'
import { useLog, useStart } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Field } from '../ui/Fields.tsx'
import { Activity, Week } from './Week.tsx'

interface Planned {
  session: ScheduledSession
  routine: Routine | undefined
}

export function PlanLines({ lines }: { lines: RoutineLine[] }) {
  const picture = usePictures()
  const tags = groupLabels(lines.map((l) => l.line))
  return (
    <ol className="rows">
      {lines.map(({ line, exercise }) => (
        <li className="row" key={line.id}>
          <Link className="grow pictured" to={`/train/library/${exercise.id}`}>
            <Picture of={picture(exercise)} />
            <span>
              {tags.get(line.id) && <span className="tag">{tags.get(line.id)}</span>}
              {exercise.name}
              {line.set_method !== 'straight' && <span className="muted small block">{SET_METHODS[line.set_method]?.label}</span>}
            </span>
          </Link>
          <span className="num end">{targetText(line)}</span>
        </li>
      ))}
    </ol>
  )
}

export function Today() {
  const { db, settings, profile, today, outcome } = useApp()
  const start = useStart()
  const log = useLog()
  const [dialog, setDialog] = useState<Planned | null>(null)

  // Planning ahead waits for a sync, so it never plans over sessions another device already moved.
  useEffect(() => {
    if (outcome === 'ok' || outcome === 'offline') void extendSchedule(db, today)
  }, [db, today, outcome])

  const data = useLiveQuery(async () => {
    const active = await activeWorkout(db)
    const activeDetail = active ? await workoutDetail(db, active.id) : []
    const sessions = alive(
      await db.scheduled_sessions.where('scheduled_on').between(addDays(today, -10), addDays(today, 28), true, true).toArray(),
    ).sort((a, b) => a.scheduled_on.localeCompare(b.scheduled_on))
    const routines = await db.routines.bulkGet(sessions.map((s) => s.routine_id ?? ''))
    const planned: Planned[] = sessions
      .map((session, i) => ({ session, routine: routines[i]?.deleted_at ? undefined : routines[i] }))
      .filter((p) => p.routine)
    const open = planned.filter((p) => p.session.status === 'planned' && !p.session.workout_id)
    const now = open.find((p) => p.session.scheduled_on === today)
    const next = open.find((p) => p.session.scheduled_on > today)
    const finished = alive(await db.workouts.where('status').equals('finished').toArray()).sort((a, b) =>
      b.started_at.localeCompare(a.started_at),
    )
    const programs = alive(await db.programs.toArray())
    return {
      active,
      activeDetail,
      planned,
      now,
      next,
      missed: open.filter((p) => p.session.scheduled_on < today),
      upcoming: planned.filter((p) => p.session.scheduled_on > today && p.session.scheduled_on <= addDays(today, 7)),
      lines: now?.routine ? await routineLines(db, now.routine.id) : [],
      last: finished[0],
      week: finished.filter((w) => w.local_date > addDays(today, -7)),
      doneToday: finished.filter((w) => w.local_date === today),
      program: programs.find((p) => p.user_id && p.active),
      shared: programs.filter((p) => !p.user_id),
      isNew: !finished.length && !programs.some((p) => p.user_id),
    }
  }, [db, today])
  const ideas = useMemo(() => (data?.isNew ? suggestPrograms(data.shared, profile).slice(0, 3) : []), [data, profile])
  const aim = AIMS[profile.main_goal ?? '']
  if (!data)
    return (
      <Page title="Today" home>
        {null}
      </Page>
    )
  const { active, now, next, last } = data
  const minutes = now && data.program?.id === now.routine!.program_id && data.program?.session_minutes
  const doneSets = data.activeDetail.reduce((n, d) => n + d.sets.filter(isWorking).length, 0)
  const allSets = data.activeDetail.reduce((n, d) => n + d.sets.filter((s) => s.kind !== 'warmup').length, 0)
  const empty = (primary: boolean) => (
    <button type="button" className={`btn ${primary ? 'primary big' : ''}`} onClick={() => start(startEmpty(db, settings))}>
      Start empty workout
    </button>
  )
  return (
    <Page title="Today" home>
      <section className="hero">
        <p className="kicker">{formatDate(today, 'long')}</p>
        {active ? (
          <>
            <h2 className="lead">{active.name}</h2>
            <p>
              In progress. {doneSets} of {allSets} working sets done.
            </p>
            <Link className="btn primary big" to={`/workout/${active.id}`}>
              Resume workout
            </Link>
          </>
        ) : now ? (
          <>
            <h2 className="lead">{now.routine!.name}</h2>
            <p>
              {data.lines.length} {data.lines.length === 1 ? 'exercise' : 'exercises'}
              {minutes && ` / about ${minutes} min`}
            </p>
            {now.session.is_deload && <p className="note">Deload week. Working sets are halved so you can recover. Keep the loads easy.</p>}
            {now.routine!.notes && <p>{now.routine!.notes}</p>}
            <button
              type="button"
              className="btn primary big"
              onClick={() => start(startRoutine(db, settings, now.routine!.id, now.session.id))}
            >
              Start workout
            </button>
          </>
        ) : data.isNew ? (
          <>
            <h2 className="lead">{aim ? 'Plans that fit you' : 'Pick a first program'}</h2>
            {aim ? (
              <p>
                {profile.display_name && `${profile.display_name}, these `}
                {!profile.display_name && 'These '}
                are ordered for your goal to {aim.verb}, {profile.days_per_week} {profile.days_per_week === 1 ? 'day' : 'days'} a week and{' '}
                {profile.session_minutes} minutes a session.
              </p>
            ) : (
              <p>Each one plans your sessions, sets and rest. You can change everything later, or just log as you go.</p>
            )}
          </>
        ) : (
          <>
            <h2 className="lead">{data.doneToday.length ? 'Done for today' : 'Nothing planned today'}</h2>
            {next && (
              <p>
                Next is {next.routine!.name}, {relativeDate(next.session.scheduled_on, today)}.
              </p>
            )}
            {!data.doneToday.length && empty(true)}
          </>
        )}
      </section>
      {!active && (
        <section className="section">
          {now ? (
            <>
              <h2>Exercises</h2>
              <PlanLines lines={data.lines} />
              <div className="btns">
                <button type="button" className="btn" onClick={() => setDialog(now)}>
                  Move or skip
                </button>
                {empty(false)}
              </div>
            </>
          ) : data.isNew ? (
            <>
              <ul className="rows">
                {ideas.map((s) => (
                  <li key={s.program.id}>
                    <Link className="row" to={`/train/programs/${s.program.id}`}>
                      <span className="grow">
                        {s.program.name}
                        <span className="muted small block">
                          {s.program.days_per_week} days, about {s.program.session_minutes} minutes. {s.program.summary}
                        </span>
                        {aim && s.reasons.length > 0 && <span className="small block">Why it fits: {s.reasons.join('. ')}.</span>}
                        {aim && s.cautions.length > 0 && <span className="muted small block">Keep in mind: {s.cautions.join('. ')}.</span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <div className="btns">
                <Link className="btn" to="/train/programs">
                  See all programs
                </Link>
                {empty(false)}
              </div>
            </>
          ) : (
            <>
              {data.doneToday.map((w) => (
                <Link className="row" key={w.id} to={`/progress/workout/${w.id}`}>
                  <span className="grow">{w.name}</span>
                  <span className="muted">Open summary</span>
                </Link>
              ))}
              <div className="btns">
                {data.doneToday.length > 0 && empty(false)}
                {last && (
                  <button type="button" className="btn" onClick={() => start(repeatWorkout(db, settings, last.id))}>
                    Repeat {last.name}
                  </button>
                )}
                {next && (
                  <button type="button" className="btn" onClick={() => setDialog(next)}>
                    Reschedule {next.routine!.name}
                  </button>
                )}
                {!data.program && (
                  <Link className="btn" to="/train/programs">
                    Choose a plan
                  </Link>
                )}
              </div>
            </>
          )}
        </section>
      )}
      {!data.isNew && (
        <Week
          today={today}
          weekStart={settings.week_start}
          sessions={data.planned.map((p) => ({ session: p.session, name: p.routine!.name }))}
          workouts={data.week}
          onOpen={(id) => setDialog(data.planned.find((p) => p.session.id === id)!)}
        />
      )}
      {log && <Activity log={log} today={today} />}
      {data.missed.length > 0 && (
        <section className="section">
          <h2>Missed sessions</h2>
          <ul className="rows">
            {data.missed.map((p) => (
              <li key={p.session.id}>
                <button type="button" className="row" onClick={() => setDialog(p)}>
                  <span className="grow">{p.routine!.name}</span>
                  <span className="muted">{formatDate(p.session.scheduled_on)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.upcoming.length > 0 && (
        <section className="section">
          <h2>Next seven days</h2>
          <ul className="rows">
            {data.upcoming.map((p) => (
              <li key={p.session.id}>
                <button type="button" className="row" onClick={() => setDialog(p)}>
                  <span className="grow">
                    {p.routine!.name}
                    {p.session.is_deload && <span className="muted small block">Deload</span>}
                  </span>
                  <span className="muted">
                    {p.session.status === 'planned'
                      ? relativeDate(p.session.scheduled_on, today)
                      : `${formatDate(p.session.scheduled_on)}, ${p.session.status}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dialog && <SessionDialog planned={dialog} busy={Boolean(active)} onClose={() => setDialog(null)} />}
    </Page>
  )
}

function SessionDialog({ planned: { session, routine }, busy, onClose }: { planned: Planned; busy: boolean; onClose: () => void }) {
  const { db, settings, today, notify } = useApp()
  const start = useStart()
  const [date, setDate] = useState(session.scheduled_on < today ? today : session.scheduled_on)
  const mark = async (status: string, text: string) => {
    await save(db, 'scheduled_sessions', session.id, { status })
    notify(text, () => save(db, 'scheduled_sessions', session.id, { status: session.status }))
    onClose()
  }
  return (
    <Dialog title={routine!.name} onClose={onClose}>
      <p className="muted">Planned for {formatDate(session.scheduled_on)}</p>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          void reschedule(db, session.id, date).then(() => {
            notify(`Moved to ${formatDate(date)}.`, () =>
              save(db, 'scheduled_sessions', session.id, {
                scheduled_on: session.scheduled_on,
                original_on: session.original_on,
                status: session.status,
              }),
            )
            onClose()
          })
        }}
      >
        <Field label="Move to">
          <input type="date" value={date} min={today} required onChange={(e) => setDate(e.target.value)} />
        </Field>
        <button className="btn primary">Move session</button>
      </form>
      <div className="btns">
        {!busy && (
          <button type="button" className="btn" onClick={() => start(startRoutine(db, settings, routine!.id, session.id))}>
            Start it now
          </button>
        )}
        {session.status === 'planned' ? (
          <>
            <button type="button" className="btn" onClick={() => void mark('skipped', 'Session skipped.')}>
              Skip
            </button>
            <button type="button" className="btn" onClick={() => void mark('rest', 'Marked as a rest day.')}>
              Make it a rest day
            </button>
          </>
        ) : (
          session.status !== 'done' && (
            <button type="button" className="btn" onClick={() => void mark('planned', 'Session is planned again.')}>
              Plan it again
            </button>
          )
        )}
        <button
          type="button"
          className="btn"
          onClick={() => void save(db, 'scheduled_sessions', session.id, { is_deload: !session.is_deload }).then(onClose)}
        >
          {session.is_deload ? 'Train as normal' : 'Make it a deload'}
        </button>
        <Link className="btn" to={`/train/routines/${routine!.id}`}>
          Open plan
        </Link>
      </div>
    </Dialog>
  )
}
