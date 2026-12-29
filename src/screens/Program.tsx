import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import { activateProgram, adoptProgram, deleteProgram, setPlanWeights, stopProgram } from '../data/actions.ts'
import { programRoutines, routineLines } from '../data/queries.ts'
import { create, save } from '../data/repo.ts'
import type { Program } from '../data/types.ts'
import { formatDate, WEEKDAYS } from '../lib/dates.ts'
import { suggestWeekdays } from '../lib/schedule.ts'
import { substitutesFor, suggestPrograms } from '../lib/suggest.ts'
import { DISCIPLINES, SPLITS, type Discipline } from '../lib/training.ts'
import { Missing, Page } from '../shell/Page.tsx'
import { useExercises } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { CheckGroup, DraftText, Field, Select } from '../ui/Fields.tsx'
import { PlanPicture, Why } from './Plans.tsx'
import { PlusRow } from './Plus.tsx'
import { PlanLines } from './Today.tsx'
import { LiftFields, liftsOf, maxesOf, maxFields, problemOf, useAnswers, WeightsDialog } from './Weights.tsx'

/** Styles that progress by adding weight. */
const PLAIN = ['strength', 'bodybuilding', 'powerlifting']

export function ProgramPage() {
  const { id = '' } = useParams()
  const { db, today, notify, profile, plus } = useApp()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<'use' | 'edit' | 'weights' | null>(null)
  const data = useLiveQuery(async () => {
    const program = await db.programs.get(id)
    const routines = await programRoutines(db, id)
    return {
      program: program?.deleted_at ? undefined : program,
      sessions: await Promise.all(routines.map(async (routine) => ({ routine, lines: await routineLines(db, routine.id) }))),
    }
  }, [db, id])
  if (!data) return null
  const { program, sessions } = data
  if (!program) return <Missing what="plan" back="/train/programs" />
  const own = program.user_id !== null
  const names = sessions.flatMap((s) => s.lines.map((l) => l.exercise.name))
  const fit = suggestPrograms([program], profile)[0]
  return (
    <Page title={program.name} back="/train/programs" desk="grid">
      <section className="section">
        <div className="plan-head">
          <PlanPicture program={program} />
          <dl className="facts">
            <div>
              <dt>Days a week</dt>
              <dd>{program.days_per_week}</dd>
            </div>
            <div>
              <dt>Minutes</dt>
              <dd>{program.session_minutes}</dd>
            </div>
            <div>
              <dt>Level</dt>
              <dd className="word">{program.experience.charAt(0).toUpperCase() + program.experience.slice(1)}</dd>
            </div>
          </dl>
        </div>
        {program.summary && <p>{program.summary}</p>}
        {!own && fit!.reasons.length > 0 && <Why reasons={fit!.reasons} />}
        {!own && fit!.cautions.length > 0 && <p className="note">Keep in mind: {fit!.cautions.join('. ')}.</p>}
        {program.active && (
          <p className="note">
            This is your plan now, on{' '}
            {[...program.weekdays]
              .sort()
              .map((d) => WEEKDAYS[d])
              .join(', ')}
            .
          </p>
        )}
        {!program.active && (
          <button type="button" className="btn primary big" onClick={() => setDialog('use')} disabled={!sessions.length}>
            Use this plan
          </button>
        )}
        {own && (
          <div className="btns">
            {program.active && (
              <button type="button" className="btn" onClick={() => setDialog('use')}>
                Change days
              </button>
            )}
            {program.active && (
              <button
                type="button"
                className="btn"
                onClick={() => void stopProgram(db, id, today).then(() => notify('Plan stopped. Your history is kept.'))}
              >
                Stop plan
              </button>
            )}
            {liftsOf(names).length > 0 && (
              <button type="button" className="btn" onClick={() => setDialog('weights')}>
                My weights
              </button>
            )}
            <button type="button" className="btn" onClick={() => setDialog('edit')}>
              Edit details
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() =>
                void deleteProgram(db, id).then((undo) => {
                  notify('Plan deleted. Logged sessions are kept.', undo)
                  void navigate('/train/programs', { replace: true })
                })
              }
            >
              Delete
            </button>
          </div>
        )}
      </section>
      {(program.progression || program.deload_every_weeks) && (
        <section className="section">
          <h2>How to improve</h2>
          {program.progression && PLAIN.includes(program.discipline) && (
            <p>When you can do all the reps in every set, use a little more weight next time.</p>
          )}
          {program.progression && (
            <details>
              <summary>The full rule for this plan</summary>
              <p>{program.progression}</p>
            </details>
          )}
          {program.deload_every_weeks && (
            <p>Every {program.deload_every_weeks} weeks comes an easy week with half the sets, so your body can recover.</p>
          )}
        </section>
      )}
      {sessions.map(({ routine, lines }) => (
        <section className="section" key={routine.id}>
          <div className="split">
            <h2>{routine.name}</h2>
            {own && (
              <Link className="btn" to={`/train/routines/${routine.id}`} aria-label={`Edit ${routine.name}`}>
                Edit
              </Link>
            )}
          </div>
          {routine.notes && <p>{routine.notes}</p>}
          {lines.length ? <PlanLines lines={lines} /> : <p className="muted">No exercises yet.</p>}
        </section>
      ))}
      {own && (
        <div className="section">
          <button
            type="button"
            className="btn"
            onClick={() =>
              void create(db, 'routines', {
                name: `Session ${sessions.length + 1}`,
                program_id: id,
                position: Math.max(-1, ...sessions.map((s) => s.routine.position)) + 1,
              }).then((r) => navigate(`/train/routines/${r.id}`))
            }
          >
            Add session
          </button>
        </div>
      )}
      {dialog === 'use' && (
        <UseDialog
          program={program}
          names={names}
          exerciseIds={sessions.flatMap((s) => s.lines.map((l) => l.exercise.id))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'weights' && !plus.has && <Navigate to="/plus/plans" />}
      {dialog === 'weights' && plus.has && <WeightsDialog programId={id} names={names} onClose={() => setDialog(null)} />}
      {dialog === 'edit' && <EditDialog program={program} onClose={() => setDialog(null)} />}
    </Page>
  )
}

function UseDialog({
  program,
  names,
  exerciseIds,
  onClose,
}: {
  program: Program
  names: string[]
  exerciseIds: string[]
  onClose: () => void
}) {
  const { db, profile, settings, today, notify, updateProfile, plus } = useApp()
  const navigate = useNavigate()
  const unit = settings.load_unit as 'kg' | 'lb'
  const all = useExercises()
  const shared = program.user_id === null
  const [startOn, setStartOn] = useState(today)
  const [days, setDays] = useState<string[]>(
    (program.weekdays.length
      ? program.weekdays
      : suggestWeekdays(Math.min(program.days_per_week, shared ? Math.max(profile.days_per_week, 1) : 7))
    ).map(String),
  )
  const [swaps, setSwaps] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  // Only a shared program is copied here, so only then can exercises be exchanged on the way in.
  const missing = useMemo(() => {
    if (!shared || !all || !profile.equipment.length) return []
    const own = new Set(profile.equipment)
    return [...new Set(exerciseIds)].flatMap((id) => {
      const e = all.find((x) => x.id === id)
      return e && e.equipment.some((q) => !own.has(q)) ? [{ exercise: e, options: substitutesFor(e, all, profile.equipment) }] : []
    })
  }, [shared, all, profile.equipment, exerciseIds])
  const known = shared ? liftsOf(names) : []
  const lifts = plus.has ? known : []
  const [answers, setAnswers] = useAnswers()
  const submit = async () => {
    const wrong = answers && lifts.length ? problemOf(answers) : ''
    if (wrong) return notify(wrong)
    setBusy(true)
    const weekdays = days.map(Number).sort((a, b) => a - b)
    if (shared) {
      const swap = new Map(
        missing.flatMap((m) => {
          const to = swaps[m.exercise.id] ?? m.options[0]?.id
          return to ? [[m.exercise.id, to] as const] : []
        }),
      )
      const copy = await adoptProgram(db, program, { startOn, weekdays, swap })
      if (answers && lifts.length) {
        const maxes = maxesOf(answers, unit)
        await updateProfile(maxFields(maxes))
        await setPlanWeights(db, copy, maxes, unit)
      }
    } else await activateProgram(db, program.id, startOn, weekdays)
    notify(`${program.name} starts ${startOn === today ? 'today' : formatDate(startOn)}.`)
    void navigate('/')
  }
  const order = Array.from({ length: 7 }, (_, i) => (settings.week_start + i) % 7)
  return (
    <Dialog title={program.name} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          void submit().catch((x: Error) => {
            setBusy(false)
            notify(x.message)
          })
        }}
      >
        <Field label="Start on">
          <input type="date" value={startOn} min={today} required onChange={(e) => setStartOn(e.target.value)} />
        </Field>
        <CheckGroup
          legend="Training days"
          options={order.map((d): [string, string] => [String(d), WEEKDAYS[d]!])}
          value={days}
          onChange={setDays}
        />
        <p className="muted small">
          The first session falls on the first training day from your start date. Sessions then rotate in order, so any number of days
          works.
        </p>
        {!plus.has && known.length > 0 && <PlusRow feature="plans">Let Vigro set your weights</PlusRow>}
        {answers && lifts.length > 0 && <LiftFields lifts={lifts} value={answers} onChange={setAnswers} />}
        {missing.length > 0 && (
          <fieldset className="form">
            <legend>Substitutes for your equipment</legend>
            {missing.map((m) => (
              <Field
                key={m.exercise.id}
                label={m.exercise.name}
                hint={
                  m.options.length
                    ? `Needs ${m.exercise.equipment.join(', ')}.`
                    : 'No match with your equipment. You can change it later in the session plan.'
                }
              >
                <Select
                  value={swaps[m.exercise.id] ?? m.options[0]?.id ?? ''}
                  onChange={(v) => setSwaps({ ...swaps, [m.exercise.id]: v })}
                  options={[
                    ...m.options.map((o): [string, string] => [o.id, o.name]),
                    [m.options.length ? m.exercise.id : '', `Keep ${m.exercise.name}`],
                  ]}
                />
              </Field>
            ))}
          </fieldset>
        )}
        {shared && (
          <p className="muted small">
            You get your own copy to edit. If you already follow a plan, its future workouts are cleared and your history stays.
          </p>
        )}
        <button className="btn primary" disabled={!days.length || busy}>
          Start plan
        </button>
      </form>
    </Dialog>
  )
}

function EditDialog({ program, onClose }: { program: Program; onClose: () => void }) {
  const { db } = useApp()
  const set = (patch: Partial<Program>) => void save(db, 'programs', program.id, patch)
  return (
    <Dialog title="Edit plan" onClose={onClose}>
      <Field label="Name">
        <DraftText value={program.name} maxLength={120} onChange={(name) => name.trim() && set({ name })} />
      </Field>
      <Field label="Discipline">
        <Select value={program.discipline as Discipline} onChange={(discipline) => set({ discipline })} options={DISCIPLINES} />
      </Field>
      <Field label="Split">
        <Select value={program.split as keyof typeof SPLITS} onChange={(split) => set({ split })} options={SPLITS} />
      </Field>
      <Field label="Summary">
        <DraftText lines value={program.summary} maxLength={1000} onChange={(summary) => set({ summary })} />
      </Field>
      <Field label="Progression rules">
        <DraftText lines value={program.progression} maxLength={1000} onChange={(progression) => set({ progression })} />
      </Field>
      <Field label="Easy weeks" hint="A lighter week with half the sets. Applies to sessions planned from now on.">
        <Select
          value={String(program.deload_every_weeks ?? '')}
          onChange={(v) => set({ deload_every_weeks: v ? Number(v) : null })}
          options={[['', 'Never'], ...[3, 4, 5, 6, 8, 10, 12].map((n): [string, string] => [String(n), `Every ${n} weeks`])]}
        />
      </Field>
      <button type="button" className="btn primary" onClick={onClose}>
        Done
      </button>
    </Dialog>
  )
}
