import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { partArt, Picture, Shot, stillOf, useParts, usePictures, useWho } from './Pictures.tsx'
import { useApp } from '../app-context.tsx'
import { activeWorkout, extendSchedule, repeatWorkout, reschedule, startEmpty, startRoutine } from '../data/actions.ts'
import { plannedLoads, routineLines, workoutDetail, type RoutineLine } from '../data/queries.ts'
import { alive, save } from '../data/repo.ts'
import type { Routine, ScheduledSession } from '../data/types.ts'
import { addDays, formatDate, dayName, relativeDate } from '../lib/dates.ts'
import { AIMS } from '../lib/aims.ts'
import { forDays, suggestPrograms } from '../lib/suggest.ts'
import { isWorking, loadLabel, planText } from '../lib/training.ts'
import { formatNumber, fromKg } from '../lib/units.ts'
import { Bell } from './Notifications.tsx'
import { Page } from '../shell/Page.tsx'
import { useLog, useStart, useUnits, useWide } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { Field } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'
import { platesText } from '../ui/Plates.tsx'
import { AdaptDialog } from './Adapt.tsx'
import { FoodToday } from './FoodParts.tsx'
import { LimitsToday } from './Limits.tsx'
import { PlanPicture, Why } from './Plans.tsx'
import { ToolsLink } from './Tools.tsx'
import { Activity, Week } from './Week.tsx'

interface Planned {
  session: ScheduledSession
  routine: Routine | undefined
}

/** The exercises of a session as pictures. Each opens its demonstration. */
export function PlanLines({ lines }: { lines: RoutineLine[] }) {
  const { db } = useApp()
  const { load: unit } = useUnits()
  const picture = usePictures()
  const loads = useLiveQuery(() => (lines[0]?.line.user_id ? plannedLoads(db, lines) : new Map<string, number>()), [db, lines])
  const grouped = (key: string | null) => (key ? lines.filter((l) => l.line.group_key === key) : [])
  return (
    <ol className="plan">
      {lines.map(({ line, exercise }) => {
        const group = grouped(line.group_key)
        const first = group.length > 1 && group[0]!.line.id === line.id
        return (
          <li key={line.id} className={group.length > 1 ? 'joined' : undefined}>
            {first && <p className="join small">{group.length === 2 ? 'Do these two back to back' : 'Do these one after another'}</p>}
            <Link className="move" to={`/train/library/${exercise.id}`}>
              <Shot of={picture(exercise)} play={stillOf(exercise, 'man') !== null} />
              <span className="grow">
                <strong>{exercise.name}</strong>
                <span className="muted block">{planText(line)}</span>
                {loads?.has(line.id) && (
                  <span className="load">
                    <b>
                      {formatNumber(fromKg(loads.get(line.id)!, unit), 1)} {loadLabel(exercise.load_basis, unit).replace('+', 'extra ')}
                    </b>
                    {exercise.implement === 'barbell' && <span className="muted small"> {platesText(loads.get(line.id)!, unit)}</span>}
                  </span>
                )}
              </span>
            </Link>
          </li>
        )
      })}
    </ol>
  )
}

export function Today() {
  const { db, settings, profile, today, outcome, plus } = useApp()
  const navigate = useNavigate()
  const start = useStart()
  const wide = useWide()
  const log = useLog()
  const partsOf = useParts()
  const who = useWho()
  const picture = usePictures()
  const [dialog, setDialog] = useState<Planned | null>(null)
  const [adapt, setAdapt] = useState<'all' | 'muscle' | null>(null)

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
    const upcoming = planned.filter((p) => p.session.scheduled_on > today && p.session.scheduled_on <= addDays(today, 7))
    return {
      active,
      activeDetail,
      planned,
      now,
      next,
      missed: open.filter((p) => p.session.scheduled_on < today),
      upcoming: await Promise.all(upcoming.map(async (p) => ({ ...p, first: (await routineLines(db, p.routine!.id))[0]?.exercise }))),
      lines: now?.routine ? await routineLines(db, now.routine.id) : [],
      last: finished[0],
      week: finished.filter((w) => w.local_date > addDays(today, -7)),
      doneToday: finished.filter((w) => w.local_date === today),
      program: programs.find((p) => p.user_id && p.active),
      shared: programs.filter((p) => !p.user_id),
      isNew: !finished.length && !programs.some((p) => p.user_id),
    }
  }, [db, today])
  const ideas = useMemo(
    () => (data?.isNew ? forDays(suggestPrograms(data.shared, profile), profile.days_per_week, profile).slice(0, 3) : []),
    [data, profile],
  )
  const aim = AIMS[profile.main_goal ?? '']
  if (!data)
    return (
      <Page title="Today" home bell={<Bell />}>
        {null}
      </Page>
    )
  const { active, now, next, last } = data
  const minutes = now && data.program?.id === now.routine!.program_id && data.program?.session_minutes
  const doneSets = data.activeDetail.reduce((n, d) => n + d.sets.filter(isWorking).length, 0)
  const allSets = data.activeDetail.reduce((n, d) => n + d.sets.filter((s) => s.kind !== 'warmup').length, 0)
  const parts = now ? partsOf(data.lines.map((l) => l.exercise.id)).slice(0, 4) : []
  const empty = (primary: boolean) => (
    <button type="button" className={`btn ${primary ? 'primary big' : ''}`} onClick={() => start(startEmpty(db, settings))}>
      {!primary && <Icon name="plus" size={18} />} Start empty workout
    </button>
  )
  const hero = (
    <section className="hero">
      <p className="kicker">{formatDate(today, 'long')}</p>
      {active ? (
        <>
          <h2 className="lead">{active.name}</h2>
          <p>
            {doneSets} of {allSets} sets done.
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
            {minutes && `, about ${minutes} minutes`}
          </p>
          {now.session.is_deload && <p className="note">Easy week. Half the sets and light weights, so your body can recover.</p>}
          {now.routine!.notes && <p>{now.routine!.notes}</p>}
          <button
            type="button"
            className="btn primary big"
            onClick={() => start(startRoutine(db, settings, now.routine!.id, now.session.id))}
          >
            Start workout
          </button>
          <button type="button" className="btn" onClick={() => setAdapt('all')}>
            <Icon name="turn" size={18} /> Change today’s workout
          </button>
        </>
      ) : data.isNew ? (
        <>
          <h2 className="lead">{aim ? 'Plans that fit you' : 'Pick a plan'}</h2>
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
          {!data.doneToday.length && (
            <>
              {empty(true)}
              <button type="button" className="btn" onClick={() => (plus.has ? setAdapt('muscle') : void navigate('/plus/adapt'))}>
                <Icon name="body" size={18} /> Pick a muscle to train
              </button>
            </>
          )}
        </>
      )}
    </section>
  )
  const food = <FoodToday />
  const limits = !data.isNew && (
    <>
      <LimitsToday />
      <ToolsLink />
    </>
  )
  const exercises = !active && (
    <section className="section">
      {now ? (
        <>
          {parts.length > 0 && (
            <>
              <h2>You will train</h2>
              <ul className="parts">
                {parts.map((p) => (
                  <li key={p.id}>
                    <Link to={`/anatomy?g=${p.groups[0]}`}>
                      <img src={partArt(p, who)} alt="" width="72" height="72" />
                      <span>{p.name}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
          <h2>Exercises</h2>
          <PlanLines lines={data.lines} />
          <div className="btns">
            <button type="button" className="btn" onClick={() => setDialog(now)}>
              <Icon name="move" size={18} /> Move or skip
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
                  <PlanPicture program={s.program} />
                  <span className="grow">
                    <strong>{s.program.name}</strong>
                    <span className="muted small block">
                      {s.program.days_per_week} days a week, {s.program.session_minutes} minutes
                    </span>
                    {aim && s === ideas[0] && <Why reasons={s.reasons} />}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="btns">
            <Link className="btn" to="/train/programs">
              See all plans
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
  )
  const week = (
    <>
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
    </>
  )
  const missed = data.missed.length > 0 && (
    <section className="section">
      <h2>Missed workouts</h2>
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
  )
  const upcoming = data.upcoming.length > 0 && (
    <section className="section">
      <h2>Coming up</h2>
      <ul className="rows">
        {data.upcoming.map((p) => (
          <li key={p.session.id}>
            <button type="button" className="row" onClick={() => setDialog(p)}>
              <Picture of={p.first ? picture(p.first) : null} />
              <span className="grow">
                {p.routine!.name}
                <span className="muted small block">
                  {p.session.scheduled_on === addDays(today, 1) ? 'Tomorrow' : dayName(p.session.scheduled_on)}
                  {p.session.is_deload && ', easy week'}
                  {p.session.status !== 'planned' && `, ${p.session.status}`}
                </span>
              </span>
              <Icon name="next" size={18} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
  return (
    <Page title="Today" home bell={<Bell />} desk="two">
      {wide ? (
        <>
          <div>
            {hero}
            {exercises}
            {missed}
          </div>
          <div>
            {food}
            {limits}
            {week}
            {upcoming}
          </div>
        </>
      ) : (
        <>
          {hero}
          {!data.isNew && food}
          {limits}
          {exercises}
          {data.isNew && !active && food}
          {week}
          {missed}
          {upcoming}
        </>
      )}
      {adapt && !active && (
        <AdaptDialog
          now={now}
          missed={data.missed}
          busyDays={new Set(data.planned.filter((p) => p.session.status === 'planned').map((p) => p.session.scheduled_on))}
          first={adapt === 'muscle' ? 'muscle' : undefined}
          onClose={() => setAdapt(null)}
        />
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
          {session.is_deload ? 'Train as normal' : 'Make it an easy day'}
        </button>
        <Link className="btn" to={`/train/routines/${routine!.id}`}>
          Open plan
        </Link>
      </div>
    </Dialog>
  )
}
