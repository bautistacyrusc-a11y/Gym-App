import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import { deleteRoutine, duplicateRoutine, groupPatches, scheduleRoutine, startRoutine } from '../data/actions.ts'
import { routineLines, type RoutineLine } from '../data/queries.ts'
import { create, remove, save, type Fields } from '../data/repo.ts'
import type { Exercise, RoutineExercise } from '../data/types.ts'
import { formatDate } from '../lib/dates.ts'
import { groupLabels, loadLabel, SET_METHODS, planText } from '../lib/training.ts'
import { formatNumber, fromKg, round, toKg } from '../lib/units.ts'
import { Missing, Page } from '../shell/Page.tsx'
import { useStart, useUnits } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { DraftText, Field, NumberInput, Select } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'
import { ExercisePicker } from './ExerciseList.tsx'
import { Picture, usePictures } from './Pictures.tsx'

export function defaultsFor(e: Exercise): Partial<Fields<'routine_exercises'>> {
  if (e.tracking === 'hold') return { set_method: 'hold', duration_seconds: 30 }
  if (e.tracking === 'distance_time') return { sets: 1, distance_m: 1000 }
  if (e.tracking === 'carry') return { distance_m: 20 }
  if (e.tracking === 'attempt') return { set_method: 'attempts', reps_min: 1, reps_max: 1 }
  if (e.tracking === 'rounds') return { sets: 1, set_method: 'interval' }
  return { reps_min: 8, reps_max: 12 }
}

export function RoutinePage() {
  const { id = '' } = useParams()
  const { db, settings, today, notify } = useApp()
  const navigate = useNavigate()
  const start = useStart()
  const picture = usePictures()
  const [add, setAdd] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [date, setDate] = useState(today)
  const data = useLiveQuery(async () => {
    const routine = await db.routines.get(id)
    const program = routine?.program_id ? await db.programs.get(routine.program_id) : undefined
    return { routine: routine?.deleted_at ? undefined : routine, program, lines: await routineLines(db, id) }
  }, [db, id])
  if (!data) return null
  const { routine, program, lines } = data
  if (!routine) return <Missing what="routine" back="/train/routines" />
  const own = routine.user_id !== null
  const tags = groupLabels(lines.map((l) => l.line))
  const editing = lines.find((l) => l.line.id === open)
  return (
    <Page title={routine.name} back={program ? `/train/programs/${program.id}` : '/train/routines'}>
      <section className="section">
        {program && (
          <p>
            Part of <Link to={`/train/programs/${program.id}`}>{program.name}</Link>. Changes apply to sessions you start from now on.
          </p>
        )}
        <button type="button" className="btn primary big" disabled={!lines.length} onClick={() => start(startRoutine(db, settings, id))}>
          Start workout
        </button>
        {own && (
          <Field label="Name">
            <DraftText value={routine.name} maxLength={120} onChange={(name) => name.trim() && void save(db, 'routines', id, { name })} />
          </Field>
        )}
      </section>
      <section className="section">
        <h2>Exercises</h2>
        {lines.length === 0 && <p className="muted">No exercises yet.</p>}
        <ol className="rows">
          {lines.map(({ line, exercise }) => (
            <li key={line.id}>
              <button type="button" className="row" onClick={() => setOpen(line.id)} disabled={!own}>
                <Picture of={picture(exercise)} />
                <span className="grow">
                  {tags.get(line.id) && <span className="tag">{tags.get(line.id)}</span>}
                  {exercise.name}
                  {line.set_method !== 'straight' && <span className="muted small block">{SET_METHODS[line.set_method]?.label}</span>}
                </span>
                <span className="num end">{planText(line)}</span>
              </button>
            </li>
          ))}
        </ol>
        {own && (
          <button type="button" className="btn" onClick={() => setAdd(true)}>
            <Icon name="plus" size={18} /> Add exercise
          </button>
        )}
      </section>
      {own && (
        <>
          <section className="section">
            <h2>Schedule</h2>
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault()
                void scheduleRoutine(db, id, date, routine.program_id).then((s) =>
                  notify(`Planned for ${formatDate(date)}.`, () => remove(db, [{ table: 'scheduled_sessions', id: s.id }])),
                )
              }}
            >
              <Field label="Plan this session on">
                <input type="date" value={date} min={today} required onChange={(e) => setDate(e.target.value)} />
              </Field>
              <button className="btn">Add to schedule</button>
            </form>
          </section>
          <section className="section">
            <Field label="Notes">
              <DraftText lines value={routine.notes} maxLength={2000} onChange={(notes) => void save(db, 'routines', id, { notes })} />
            </Field>
            <div className="btns">
              <button
                type="button"
                className="btn"
                onClick={() => void duplicateRoutine(db, id).then((r) => navigate(`/train/routines/${r.id}`))}
              >
                Duplicate
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() =>
                  void deleteRoutine(db, id).then((undo) => {
                    notify(`${routine.name} deleted. Logged sessions are kept.`, undo)
                    void navigate(program ? `/train/programs/${program.id}` : '/train/routines', { replace: true })
                  })
                }
              >
                Delete routine
              </button>
            </div>
          </section>
        </>
      )}
      {add && (
        <ExercisePicker
          title="Add exercise"
          onClose={() => setAdd(false)}
          onPick={(e) => {
            setAdd(false)
            void create(db, 'routine_exercises', {
              routine_id: id,
              exercise_id: e.id,
              position: Math.max(-1, ...lines.map((l) => l.line.position)) + 1,
              ...defaultsFor(e),
            })
          }}
        />
      )}
      {editing && <LineDialog key={editing.line.id} entry={editing} lines={lines} onClose={() => setOpen(null)} />}
    </Page>
  )
}

function LineDialog({ entry: { line, exercise }, lines, onClose }: { entry: RoutineLine; lines: RoutineLine[]; onClose: () => void }) {
  const { db, settings, notify } = useApp()
  const units = useUnits()
  const [swap, setSwap] = useState(false)
  const [error, setError] = useState('')
  const index = lines.findIndex((l) => l.line.id === line.id)
  const next = lines[index + 1]
  const set = (patch: Partial<RoutineExercise>) => {
    const after = { ...line, ...patch }
    if (after.reps_min !== null && after.reps_max !== null && after.reps_min > after.reps_max)
      return setError('The lower rep number cannot be above the upper one.')
    setError('')
    void save(db, 'routine_exercises', line.id, patch)
  }
  const move = async (by: -1 | 1) => {
    const order = lines.map((l) => l.line)
    ;[order[index], order[index + by]] = [order[index + by]!, order[index]!]
    for (const [position, l] of order.entries()) if (l.position !== position) await save(db, 'routine_exercises', l.id, { position })
  }
  const group = async (join: boolean) => {
    for (const p of groupPatches(
      lines.map((l) => l.line),
      index,
      join,
    ))
      await save(db, 'routine_exercises', p.id, p.patch)
  }
  if (swap)
    return (
      <ExercisePicker
        title={`Replace ${exercise.name}`}
        onClose={() => setSwap(false)}
        onPick={(e) => {
          // Targets only carry over when both exercises are measured the same way.
          const blank = { reps_min: null, reps_max: null, duration_seconds: null, distance_m: null, set_method: 'straight' }
          void save(db, 'routine_exercises', line.id, {
            exercise_id: e.id,
            ...(e.tracking === exercise.tracking ? {} : { ...blank, ...defaultsFor(e) }),
          })
          setSwap(false)
        }}
      />
    )
  const time =
    exercise.tracking === 'hold' ||
    exercise.tracking === 'mobility' ||
    exercise.tracking === 'rounds' ||
    line.set_method === 'amrap' ||
    exercise.tracking === 'distance_time'
  const distance = exercise.tracking === 'carry' || exercise.tracking === 'distance_time'
  const reps = !distance && exercise.tracking !== 'hold' && exercise.tracking !== 'rounds'
  return (
    <Dialog title={exercise.name} onClose={onClose}>
      <Field label="Set method" hint={SET_METHODS[line.set_method]?.help}>
        <Select
          value={line.set_method}
          onChange={(set_method) => set({ set_method })}
          options={Object.entries(SET_METHODS).map(([k, v]): [string, string] => [k, v.label])}
        />
      </Field>
      <div className="pair">
        <Field label="Sets">
          <NumberInput mode="integer" max={50} value={line.sets} onChange={(n) => n && set({ sets: n })} />
        </Field>
        <Field label="Warm-up sets">
          <NumberInput mode="integer" max={10} value={line.warmup_sets} onChange={(n) => n !== null && set({ warmup_sets: n })} />
        </Field>
        {reps && (
          <>
            <Field label="Reps from">
              <NumberInput mode="integer" max={1000} value={line.reps_min} onChange={(reps_min) => set({ reps_min })} />
            </Field>
            <Field label="Reps to">
              <NumberInput mode="integer" max={1000} value={line.reps_max} onChange={(reps_max) => set({ reps_max })} />
            </Field>
          </>
        )}
        {distance && (
          <Field label="Distance, metres">
            <NumberInput max={1_000_000} value={line.distance_m} onChange={(distance_m) => set({ distance_m })} />
          </Field>
        )}
        {time && (
          <Field label="Time" hint="Seconds, or minutes as 1:30.">
            <NumberInput
              mode="time"
              max={86_400_000}
              value={line.duration_seconds === null ? null : line.duration_seconds * 1000}
              onChange={(v) => set({ duration_seconds: v === null ? null : Math.round(v / 1000) })}
            />
          </Field>
        )}
        {line.set_method === 'emom' && (
          <Field label="Start a set every">
            <NumberInput
              mode="time"
              max={7_200_000}
              value={line.interval_seconds === null ? null : line.interval_seconds * 1000}
              onChange={(v) => set({ interval_seconds: v === null ? null : Math.round(v / 1000) })}
            />
          </Field>
        )}
        <Field label="Rest" hint={line.rest_seconds === null ? 'Uses your default.' : undefined}>
          <NumberInput
            mode="time"
            max={1_800_000}
            value={(line.rest_seconds ?? settings.default_rest_seconds) * 1000}
            onChange={(v) => set({ rest_seconds: v === null ? null : Math.round(v / 1000) })}
          />
        </Field>
        {exercise.load_basis !== 'none' && !distance && (
          <Field
            label={`Weight, ${loadLabel(exercise.load_basis, units.load)}`}
            hint="Used the next time. After that, what you log takes over."
          >
            <NumberInput
              max={5000}
              value={line.load_kg == null ? null : round(fromKg(line.load_kg, units.load), 2)}
              onChange={(v) =>
                set({ load_kg: v === null ? null : toKg(v, units.load), load_set_at: v === null ? null : new Date().toISOString() })
              }
            />
          </Field>
        )}
        {reps && (
          <>
            <Field label="Reps to leave" hint="How many more you could still do when you stop.">
              <NumberInput max={10} value={line.target_rir} onChange={(target_rir) => set({ target_rir })} />
            </Field>
            <Field label={`Add when you reach the top, ${units.load}`}>
              <NumberInput
                max={200}
                value={line.increment_kg === null ? null : round(fromKg(line.increment_kg, units.load), 2)}
                onChange={(v) => set({ increment_kg: v === null ? null : Number(formatNumber(toKg(v, units.load), 2)) })}
              />
            </Field>
            <Field label="Tempo" hint="For example 3-1-1-0.">
              <DraftText value={line.tempo} maxLength={20} onChange={(tempo) => set({ tempo })} />
            </Field>
          </>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Field label="Notes">
        <DraftText lines value={line.notes} maxLength={1000} onChange={(notes) => set({ notes })} />
      </Field>
      <div className="btns">
        <button type="button" className="btn" disabled={index === 0} onClick={() => void move(-1)}>
          Move up
        </button>
        <button type="button" className="btn" disabled={!next} onClick={() => void move(1)}>
          Move down
        </button>
        <button type="button" className="btn" onClick={() => setSwap(true)}>
          Replace
        </button>
        {next && !(line.group_key && next.line.group_key === line.group_key) && (
          <button type="button" className="btn" onClick={() => void group(true)}>
            Superset with {next.exercise.name}
          </button>
        )}
        {line.group_key && (
          <button type="button" className="btn" onClick={() => void group(false)}>
            Take out of superset
          </button>
        )}
        <button
          type="button"
          className="btn danger"
          onClick={() => {
            void remove(db, [{ table: 'routine_exercises', id: line.id }]).then((undo) => notify(`${exercise.name} removed.`, undo))
            onClose()
          }}
        >
          Remove
        </button>
      </div>
      <button type="button" className="btn primary" onClick={onClose}>
        Done
      </button>
    </Dialog>
  )
}
