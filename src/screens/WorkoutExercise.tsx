import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link } from 'react-router'
import { useApp } from '../app-context.tsx'
import { duplicateExercise, groupPatches, moveExercise, removeExercise, substituteExercise } from '../data/actions.ts'
import type { RestTimer } from '../data/db.ts'
import { limits, previousPerformance, type LoadedExercise } from '../data/queries.ts'
import { save } from '../data/repo.ts'
import type { MuscleRole, SetRow, Target, Workout, WorkoutExercise } from '../data/types.ts'
import { formatDate } from '../lib/dates.ts'
import { allOutSet, nextLoad, nextSteps } from '../lib/progression.ts'
import { formatSet, isWorking, planHints, planText, SET_METHODS } from '../lib/training.ts'
import { substitutesFor } from '../lib/suggest.ts'
import { loadable } from '../lib/weights.ts'
import { enterDistance, enterLoad, formatDuration, formatNumber, fromKg, fromMetres, round, type LoadUnit } from '../lib/units.ts'
import { primeSound } from '../shell/alerts.ts'
import { useExercises, useUnits } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { DraftText, Field, NumberInput, Select } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'
import { Plates } from '../ui/Plates.tsx'
import { Demo } from './Demo.tsx'
import { ExercisePicker } from './ExerciseList.tsx'
import { RoleShot, stillOf } from './Pictures.tsx'
import { PlusRow } from './Plus.tsx'
import { AddSet, SetTable } from './SetTable.tsx'

export const targetOf = (e: WorkoutExercise) => e.target as unknown as Target

/** The countdown that suits the exercise: a hold, an AMRAP window, or one interval after another. */
function clockFor(e: WorkoutExercise, sets: SetRow[], current: SetRow | undefined): Pick<RestTimer, 'totalMs' | 'intervalMs'> | null {
  const t = targetOf(e)
  if (e.set_method === 'emom' && t.interval_seconds) {
    const intervalMs = t.interval_seconds * 1000
    return { intervalMs, totalMs: intervalMs * Math.max(1, sets.filter((s) => s.kind !== 'warmup').length) }
  }
  if (e.set_method === 'amrap' && t.duration_seconds) return { totalMs: t.duration_seconds * 1000 }
  if (e.tracking === 'rounds' && current?.work_seconds && current.rounds) {
    const intervalMs = (current.work_seconds + (current.interval_rest_seconds ?? 0)) * 1000
    return { intervalMs, totalMs: intervalMs * Math.ceil(current.rounds) }
  }
  if ((e.tracking === 'hold' || e.tracking === 'mobility') && current?.duration_ms) return { totalMs: current.duration_ms }
  return null
}

export function ExerciseBlock({
  entry,
  workout,
  list,
  currentId,
  live,
  open: shown,
  onOpen,
  onDone,
}: {
  entry: LoadedExercise
  workout: Workout
  list: LoadedExercise[]
  currentId: string | null
  live: boolean
  /** The others wait as one line, so the screen shows one exercise at a time. */
  open: boolean
  onOpen?: () => void
  onDone: (setId: string) => Promise<void>
}) {
  const { db, today, setTimer, notify, plus } = useApp()
  const units = useUnits()
  const [menu, setMenu] = useState(false)
  const [how, setHow] = useState(false)
  const { exercise: e, sets } = entry
  const target = targetOf(e)
  const previous = useLiveQuery(
    async () =>
      e.exercise_id
        ? previousPerformance(
            db,
            { exerciseId: e.exercise_id, tracking: e.tracking, basis: e.load_basis, implement: e.implement, distance: target.distance_m },
            { startedAt: workout.started_at, workoutId: workout.id },
          )
        : null,
    [db, e.exercise_id, e.tracking, e.load_basis, e.implement, target.distance_m, workout.id, workout.started_at],
  )
  const current = sets.find((s) => s.id === currentId)
  const next = current ?? sets.find((s) => s.status === 'planned')
  const clock = live ? clockFor(e, sets, next) : null
  const growing = live && !(workout.plan as { deload?: boolean }).deload
  const ready = growing ? nextLoad(target, previous?.sets) : null
  const suggested = plus.has ? ready : null
  const open = sets.filter((s) => s.status === 'planned' && s.kind === 'working')
  const offer =
    suggested !== null &&
    open.some((s) => (s.load_kg ?? 0) !== suggested) &&
    open.length === sets.filter((s) => s.kind === 'working').length
  const fresh = sets.filter((s) => s.kind !== 'warmup')
  const holds = (s: SetRow, v: Partial<SetRow>) => Object.entries(v).every(([k, x]) => s[k as keyof SetRow] === x)
  const steps =
    growing && plus.has && fresh.every((s) => s.status === 'planned')
      ? nextSteps(e.tracking, e.set_method, previous?.sets, units.distance)
      : []
  const chosen = steps.some((x) => fresh.every((s) => holds(s, x.values)))
  const push = live ? allOutSet(target, sets) : undefined
  const best = useLiveQuery(
    async () => (live && ['squat', 'bench', 'deadlift'].includes(e.competition_lift ?? '') ? await limits(db, today) : null),
    [db, live, e.competition_lift, today],
  )?.[e.competition_lift as 'squat']
  const share = best && next?.load_kg ? Math.round((next.load_kg / best.kg) * 100) : 0
  const load = suggested === null ? 0 : round(fromKg(suggested, units.load), 1)
  // An exercise added on the spot has no plan, so there is no target to show.
  const planned = target.reps_min != null || target.duration_seconds != null || target.distance_m != null
  const goal = planned ? planText({ ...target, sets: target.sets ?? sets.filter((x) => x.kind !== 'warmup').length }) : ''
  const method = SET_METHODS[e.set_method]
  const partners = e.group_key ? list.filter((x) => x !== entry && x.exercise.group_key === e.group_key) : []
  const hints = [
    ...(planned ? planHints(target) : []),
    ...(partners.length ? [`Take turns with ${partners.map((x) => x.exercise.exercise_name).join(' and ')}.`] : []),
    ...(method && !['straight', 'superset', 'circuit'].includes(e.set_method) ? [method.help] : []),
  ]
  const roles = e.muscles as unknown as MuscleRole[]
  const counted = sets.filter((x) => x.kind !== 'warmup')
  const finished = sets.length > 0 && sets.every((x) => x.status !== 'planned')
  if (!shown)
    return (
      <section className={`exercise shut${finished ? ' finished' : ''}`} aria-labelledby={`ex-${e.id}`}>
        <h2 id={`ex-${e.id}`}>
          <button type="button" className="move" aria-expanded={false} onClick={onOpen}>
            <RoleShot name={e.exercise_name} roles={roles} />
            <span className="grow">
              <strong>{e.exercise_name}</strong>
              <span className="muted block">
                {finished || counted.some(isWorking)
                  ? `${counted.filter(isWorking).length} of ${counted.length} sets done`
                  : goal || `${counted.length} ${counted.length === 1 ? 'set' : 'sets'}`}
              </span>
            </span>
            <Icon name={finished ? 'check' : 'down'} />
          </button>
        </h2>
      </section>
    )
  return (
    <section className={`exercise wide-fields${current ? ' current' : ''}`} aria-labelledby={`ex-${e.id}`}>
      <header>
        {stillOf({ name: e.exercise_name }, 'man') ? (
          <button type="button" className="how" onClick={() => setHow(true)} aria-label={`How to do ${e.exercise_name}`}>
            <RoleShot name={e.exercise_name} roles={roles} play />
            <span>How to</span>
          </button>
        ) : (
          <RoleShot name={e.exercise_name} roles={roles} />
        )}
        <div>
          <h2 id={`ex-${e.id}`}>{e.exercise_name}</h2>
          {goal && <p className="goal">{goal}</p>}
          {hints.map((h) => (
            <p className="muted small" key={h}>
              {h}
            </p>
          ))}
        </div>
        <button type="button" className="btn icon" onClick={() => setMenu(true)} aria-label={`Options for ${e.exercise_name}`}>
          <Icon name="more" />
        </button>
      </header>
      {previous && (
        <p className="muted small last">
          Last time, {formatDate(previous.date)}:{' '}
          <span className="num">
            {previous.sets
              .filter((s) => s.kind !== 'warmup')
              .slice(0, 5)
              .map((s) => formatSet(s, e.tracking, units, true))
              .join(', ') || 'warm-ups only'}
          </span>
        </p>
      )}
      {!plus.has && ready !== null && fresh.every((s) => s.status === 'planned') && (
        <PlusRow feature="progression">You are ready for more weight</PlusRow>
      )}
      {offer && (
        <p className="hint-line">
          <span>
            Strong work last time. Try {formatNumber(load)} {units.load}.
          </span>
          <button
            type="button"
            className="btn"
            onClick={() =>
              void Promise.all(
                sets
                  .filter((s) => s.status === 'planned' && (s.kind === 'working' || s.kind === 'backoff'))
                  .map((s) => {
                    const kg = s.kind === 'backoff' ? loadable(suggested * 0.9, e.implement, units.load as LoadUnit) : suggested
                    return save(db, 'sets', s.id, enterLoad(round(fromKg(kg, units.load), 1), units.load))
                  }),
              ).catch((x: Error) => notify(x.message))
            }
          >
            Use {formatNumber(load)}
          </button>
        </p>
      )}
      {steps.length > 0 && !chosen && (
        <div className="hint-line steps" role="group" aria-label="A little more than last time">
          <span>A little more than last time:</span>
          {steps.map((x) => (
            <button
              type="button"
              className="btn"
              key={x.label}
              onClick={() =>
                void Promise.all(
                  fresh.map((s) =>
                    save(db, 'sets', s.id, {
                      ...x.values,
                      ...(x.values.distance_m && enterDistance(round(fromMetres(x.values.distance_m, units.distance), 4), units.distance)),
                    }),
                  ),
                ).catch((err: Error) => notify(err.message))
              }
            >
              <span>
                <strong>{x.label}</strong>
                <span className="muted small block num">{x.text}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      {share > 0 && (
        <p className="small">
          This is about <b className="num">{share}%</b> of your best {e.competition_lift === 'bench' ? 'bench press' : e.competition_lift}.
        </p>
      )}
      {e.event_rules && <p className="small">Rules: {e.event_rules}</p>}
      {live && e.implement === 'barbell' && next ? <Plates kg={next.load_kg} unit={units.load} /> : null}
      <SetTable
        exercise={e}
        sets={sets}
        previous={previous?.sets}
        currentId={currentId}
        live={live}
        allOut={push && target.all_out ? { id: push.id, how: target.all_out } : undefined}
        onDone={onDone}
      />
      {current?.kind === 'warmup' && <p className="muted small">W is a warm-up. Use a light weight.</p>}
      {e.notes && <p className="small note-line">{e.notes}</p>}
      <div className="btns after">
        <AddSet exercise={e} />
        {clock && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              primeSound()
              void setTimer(startClock(clock, e.exercise_name, workout.id))
            }}
          >
            Start clock, {formatDuration(clock.totalMs)}
          </button>
        )}
      </div>
      {how && (
        <Dialog title={e.exercise_name} onClose={() => setHow(false)} tall>
          <Demo name={e.exercise_name} roles={e.muscles as unknown as MuscleRole[]} />
        </Dialog>
      )}
      {menu && <ExerciseMenu entry={entry} workout={workout} list={list} onClose={() => setMenu(false)} />}
    </section>
  )
}

const startClock = (clock: { totalMs: number; intervalMs?: number }, label: string, workoutId: string): RestTimer => ({
  ...clock,
  endsAt: Date.now() + clock.totalMs,
  label,
  workoutId,
  muted: false,
  kind: 'work',
})

function ExerciseMenu({
  entry,
  workout,
  list,
  onClose,
}: {
  entry: LoadedExercise
  workout: Workout
  list: LoadedExercise[]
  onClose: () => void
}) {
  const { db, settings, profile, notify } = useApp()
  const all = useExercises()
  const [swap, setSwap] = useState(false)
  const e = entry.exercise
  const index = list.findIndex((x) => x.exercise.id === e.id)
  const next = list[index + 1]?.exercise
  const act = (p: Promise<unknown>) => {
    void p.catch((x: Error) => notify(x.message))
    onClose()
  }
  const group = async (join: boolean) => {
    for (const p of groupPatches(
      list.map((x) => x.exercise),
      index,
      join,
    ))
      await save(db, 'workout_exercises', p.id, p.patch)
  }
  const source = all?.find((x) => x.id === e.exercise_id)
  if (swap)
    return (
      <ExercisePicker
        title={`Substitute ${e.exercise_name}`}
        suggested={source && all ? substitutesFor(source, all, profile.equipment) : undefined}
        onClose={() => setSwap(false)}
        onPick={(x) =>
          act(substituteExercise(db, settings, e.id, x.id).then(() => notify(`Now ${x.name}. Sets you already logged were kept.`)))
        }
      />
    )
  return (
    <Dialog title={e.exercise_name} onClose={onClose}>
      <div className="btns">
        <button type="button" className="btn" disabled={index === 0} onClick={() => act(moveExercise(db, workout.id, e.id, -1))}>
          Move up
        </button>
        <button type="button" className="btn" disabled={!next} onClick={() => act(moveExercise(db, workout.id, e.id, 1))}>
          Move down
        </button>
        <button type="button" className="btn" onClick={() => setSwap(true)}>
          Substitute
        </button>
        <button type="button" className="btn" onClick={() => act(duplicateExercise(db, e.id))}>
          Duplicate
        </button>
        {next && !(e.group_key && next.group_key === e.group_key) && (
          <button type="button" className="btn" onClick={() => act(group(true))}>
            Superset with {next.exercise_name}
          </button>
        )}
        {e.group_key && (
          <button type="button" className="btn" onClick={() => act(group(false))}>
            Take out of superset
          </button>
        )}
      </div>
      {e.exercise_id && (
        <div className="btns">
          <Link className="btn" to={`/anatomy?ex=${e.exercise_id}`}>
            Show muscles
          </Link>
          <Link className="btn" to={`/train/library/${e.exercise_id}`}>
            History and instructions
          </Link>
        </div>
      )}
      <Field label="Set method" hint={SET_METHODS[e.set_method]?.help}>
        <Select
          value={e.set_method}
          onChange={(set_method) => void save(db, 'workout_exercises', e.id, { set_method })}
          options={Object.entries(SET_METHODS).map(([k, v]): [string, string] => [k, v.label])}
        />
      </Field>
      <Field label="Rest after a set" hint="In a superset or circuit, rest starts after the last exercise of the round.">
        <NumberInput
          mode="time"
          max={1_800_000}
          value={(e.rest_seconds ?? settings.default_rest_seconds) * 1000}
          onChange={(v) => void save(db, 'workout_exercises', e.id, { rest_seconds: v === null ? null : Math.round(v / 1000) })}
        />
      </Field>
      {(e.tracking === 'carry' || e.tracking === 'event_load' || e.tracking === 'attempt') && (
        <Field label="Event rules" hint="For example: no straps, one drop allowed, 60 second limit.">
          <DraftText
            lines
            value={e.event_rules}
            maxLength={1000}
            onChange={(event_rules) => void save(db, 'workout_exercises', e.id, { event_rules })}
          />
        </Field>
      )}
      <Field label="Notes">
        <DraftText lines value={e.notes} maxLength={2000} onChange={(notes) => void save(db, 'workout_exercises', e.id, { notes })} />
      </Field>
      <button
        type="button"
        className="btn danger"
        onClick={() => act(removeExercise(db, e.id).then((undo) => notify(`${e.exercise_name} removed.`, undo)))}
      >
        Remove exercise
      </button>
    </Dialog>
  )
}
