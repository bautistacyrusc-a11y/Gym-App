import { useRef, useState } from 'react'
import { useApp } from '../app-context.tsx'
import { addSet, completeSet, moveSet, reopenSet, valuesOf } from '../data/actions.ts'
import { remove, save, create, type Fields } from '../data/repo.ts'
import type { LoadBasis, SetRow, Tracking, WorkoutExercise } from '../data/types.ts'
import {
  BASIS_LABEL,
  distanceUnitFor,
  formatSet,
  loadLabel,
  missingFields,
  SET_KINDS,
  TRACKING,
  type Field as SetField,
} from '../lib/training.ts'
import { displayDistance, displayLoad, enterDistance, enterLoad, formatClock, parseDuration } from '../lib/units.ts'
import { primeSound } from '../shell/alerts.ts'
import { useUnits } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { DraftText, Field, NumberInput, Select } from '../ui/Fields.tsx'
import { Icon } from '../ui/Icon.tsx'

const MAX = { load: 5000, reps: 10000, distance: 10_000_000, rounds: 10000, seconds: 7_200_000 }

/** Previous results line up by kind: warm-up 1 with warm-up 1, working set 2 with working set 2. */
export function previousFor(sets: SetRow[], index: number, previous: SetRow[] | undefined): SetRow | undefined {
  const kind = sets[index]!.kind
  const nth = sets.slice(0, index).filter((s) => s.kind === kind).length
  return previous?.filter((s) => s.kind === kind)[nth]
}

export function SetTable({
  exercise,
  sets,
  previous,
  currentId,
  live,
  allOut,
  onDone,
}: {
  exercise: WorkoutExercise
  sets: SetRow[]
  previous?: SetRow[]
  currentId: string | null
  /** False when correcting a finished session: nothing is planned and no timer starts. */
  live: boolean
  /** The set to take as far as it goes. */
  allOut?: { id: string; how: 'full' | 'safe' }
  onDone: (setId: string) => Promise<void>
}) {
  const { db, notify } = useApp()
  const units = useUnits()
  const [open, setOpen] = useState<string | null>(null)
  const busy = useRef(new Set<string>())
  const tracking = exercise.tracking as Tracking
  const spec = TRACKING[tracking]
  const fields = spec.fields.filter((f) => !(f === 'load' && exercise.load_basis === 'none'))
  const narrow = fields.length > 2 || spec.judged
  const distance = distanceUnitFor(tracking, units.distance)
  const heading: Record<SetField, string> = {
    load: loadLabel(exercise.load_basis, units.load),
    reps: 'Reps',
    distance: distance === 'm' ? 'Metres' : distance,
    duration: 'Time',
    rounds: 'Rounds',
    work: 'Work',
    rest: 'Rest',
  }

  const change = async (s: SetRow, patch: Partial<Fields<'sets'>>) => {
    const next = { ...s, ...patch }
    // A finished row that loses a needed value is no longer a result.
    const undone =
      s.status === 'done' && missingFields(next, tracking) ? { status: live ? 'planned' : 'skipped', done_at: null, success: null } : {}
    await save(db, 'sets', s.id, { ...patch, ...undone })
  }

  const finish = async (s: SetRow, success: boolean | null) => {
    primeSound()
    if (busy.current.has(s.id)) return
    busy.current.add(s.id)
    try {
      const row = (await db.sets.get(s.id))!
      const missing = missingFields(row, tracking)
      if (missing) {
        notify(missing)
        document.querySelector<HTMLElement>(`[data-set="${s.id}"] input`)?.focus()
        return
      }
      const first = row.status !== 'done'
      // Saved together, so closing the app right after a tap cannot keep the set and lose its rest timer.
      await db.transaction('rw', db.sets, db.meta, db.workouts, async () => {
        if ((await completeSet(db, s.id, success)) && first) await onDone(s.id)
      })
    } finally {
      // Long enough to swallow the second half of a double tap.
      setTimeout(() => busy.current.delete(s.id), 600)
    }
  }
  const reopen = async (s: SetRow) => {
    if (busy.current.has(s.id)) return
    await (live ? reopenSet(db, s.id) : save(db, 'sets', s.id, { status: 'skipped', done_at: null, success: null }))
  }

  const current = live ? sets.find((s) => s.id === currentId) : undefined
  const nth = current && sets.slice(0, sets.indexOf(current) + 1).filter((s) => s.kind !== 'warmup').length
  const what = current?.kind === 'warmup' ? 'warm-up' : `set ${nth}`
  const beat = current && allOut?.id === current.id ? previousFor(sets, sets.indexOf(current), previous) : undefined
  let working = 0
  const editing = sets.find((s) => s.id === open)
  return (
    <>
      <table className="sets">
        <caption className="sr-only">Sets of {exercise.exercise_name}</caption>
        <colgroup>
          <col className="c-set" />
          {!narrow && <col className="c-prev" />}
          {fields.map((f) => (
            <col key={f} />
          ))}
          <col className={spec.judged ? 'c-judge' : 'c-done'} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Set</th>
            {!narrow && (
              <th scope="col" className="prev">
                Last
              </th>
            )}
            {fields.map((f) => (
              <th scope="col" key={f}>
                {heading[f]}
              </th>
            ))}
            <th scope="col">{spec.judged ? 'Made / missed' : 'Done'}</th>
          </tr>
        </thead>
        <tbody>
          {sets.map((s, i) => {
            const kind = SET_KINDS[s.kind]!
            if (s.kind !== 'warmup') working++
            const mark =
              kind.short && s.kind !== 'backoff'
                ? ['warmup', 'drop'].includes(s.kind)
                  ? kind.short
                  : `${kind.short}${working}`
                : String(working)
            const name = `${exercise.exercise_name}, set ${i + 1}, ${kind.label.toLowerCase()}`
            const before = previousFor(sets, i, previous)
            const now = s.id === currentId
            const done = s.status === 'done'
            return (
              <tr
                key={s.id}
                data-set={s.id}
                className={[now ? 'now' : '', s.status === 'planned' ? '' : s.status].join(' ').trim() || undefined}
                aria-current={now ? 'step' : undefined}
              >
                <td>
                  <button type="button" className="btn icon kind" onClick={() => setOpen(s.id)} aria-label={`${name}. Set details`}>
                    {mark}
                    {(s.note || s.rir !== null || s.rpe !== null) && <span className="dot" aria-hidden="true" />}
                  </button>
                </td>
                {!narrow && <td className="prev">{before ? formatSet(before, tracking, units, true) : '–'}</td>}
                {fields.map((f) => (
                  <td key={f}>
                    <SetInput
                      set={s}
                      field={f}
                      label={`${name}, ${heading[f].toLowerCase()}`}
                      distance={distance}
                      onChange={(p) => void change(s, p)}
                    />
                  </td>
                ))}
                <td>
                  {spec.judged ? (
                    <div className="judge">
                      <button
                        type="button"
                        className={`btn tick ${done && s.success !== false ? 'on' : ''}`}
                        aria-label={`${name}, made`}
                        aria-pressed={done && s.success !== false}
                        data-next-set={now || undefined}
                        onClick={() => void (done && s.success !== false ? reopen(s) : finish(s, true))}
                      >
                        <Icon name="check" />
                      </button>
                      <button
                        type="button"
                        className={`btn tick ${done && s.success === false ? 'missed' : ''}`}
                        aria-label={`${name}, missed`}
                        aria-pressed={done && s.success === false}
                        onClick={() => void (done && s.success === false ? reopen(s) : finish(s, false))}
                      >
                        <Icon name="cross" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className={`btn tick ${done ? 'on' : ''}`}
                      aria-label={`${name}, done`}
                      aria-pressed={done}
                      data-next-set={now || undefined}
                      onClick={() => void (done ? reopen(s) : finish(s, null))}
                    >
                      <Icon name="check" />
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {current && allOut?.id === current.id && (
        <p className="allout">
          <strong>{allOut.how === 'full' ? 'All out' : 'Go hard'}</strong>
          <span>
            {allOut.how === 'full' ? 'Keep going until you cannot do another good rep.' : 'Stop when only one good rep is left.'}
            {beat?.reps ? ` Last time: ${formatSet(beat, tracking, units)}. Beat it.` : ''}
          </span>
        </p>
      )}
      {current &&
        (spec.judged ? (
          <div className="log">
            <button type="button" className="btn primary big" onClick={() => void finish(current, true)}>
              Made {what}
            </button>
            <button type="button" className="btn" onClick={() => void finish(current, false)}>
              Missed
            </button>
          </div>
        ) : (
          <button type="button" className="btn primary big log" onClick={() => void finish(current, null)}>
            Log {what}
          </button>
        ))}
      {editing && (
        <SetDetails set={editing} exercise={exercise} live={live} onChange={(p) => void change(editing, p)} onClose={() => setOpen(null)} />
      )}
    </>
  )
}

function SetInput({
  set,
  field,
  label,
  distance,
  onChange,
}: {
  set: SetRow
  field: SetField
  label: string
  distance: 'm' | 'km' | 'mi' | 'yd' | 'ft'
  onChange: (p: Partial<Fields<'sets'>>) => void
}) {
  const units = useUnits()
  const seconds = (v: number | null) => (v === null ? null : v * 1000)
  switch (field) {
    case 'load':
      return (
        <NumberInput
          label={label}
          max={MAX.load}
          value={displayLoad(set, units.load)}
          onChange={(v) => onChange(enterLoad(v, units.load))}
        />
      )
    case 'reps':
      return <NumberInput label={label} mode="integer" max={MAX.reps} value={set.reps} onChange={(reps) => onChange({ reps })} />
    case 'distance':
      return (
        <NumberInput
          label={label}
          max={MAX.distance}
          value={displayDistance(set, distance)}
          onChange={(v) => onChange(enterDistance(v, distance))}
        />
      )
    case 'duration':
      return <NumberInput label={label} mode="time" value={set.duration_ms} onChange={(duration_ms) => onChange({ duration_ms })} />
    case 'rounds':
      return <NumberInput label={label} max={MAX.rounds} value={set.rounds} onChange={(rounds) => onChange({ rounds })} />
    case 'work':
      return (
        <NumberInput
          label={label}
          mode="time"
          max={MAX.seconds}
          value={seconds(set.work_seconds)}
          onChange={(v) => onChange({ work_seconds: v === null ? null : Math.round(v / 1000) })}
        />
      )
    case 'rest':
      return (
        <NumberInput
          label={label}
          mode="time"
          max={MAX.seconds}
          value={seconds(set.interval_rest_seconds)}
          onChange={(v) => onChange({ interval_rest_seconds: v === null ? null : Math.round(v / 1000) })}
        />
      )
  }
}

function SetDetails({
  set: s,
  exercise,
  live,
  onChange,
  onClose,
}: {
  set: SetRow
  exercise: WorkoutExercise
  live: boolean
  onChange: (p: Partial<Fields<'sets'>>) => void
  onClose: () => void
}) {
  const { db, settings, notify } = useApp()
  const advanced = TRACKING[exercise.tracking as Tracking].advanced
  const splits = (s.splits_ms as unknown as number[]) ?? []
  const [splitText, setSplitText] = useState(splits.map(formatClock).join(', '))
  const [splitError, setSplitError] = useState(false)
  const act = (p: Promise<unknown>) => {
    void p.catch((e: Error) => notify(e.message))
    onClose()
  }
  const effort = settings.effort_scale
  return (
    <Dialog title="Set details" onClose={onClose}>
      <Field label="Kind of set" hint={SET_KINDS[s.kind]!.help}>
        <Select
          value={s.kind}
          onChange={(kind) => onChange({ kind })}
          options={Object.entries(SET_KINDS).map(([k, v]): [string, string] => [k, v.label])}
        />
      </Field>
      <div className="pair">
        {effort === 'rir' && (
          <Field label="Reps left" hint="How many more you could have done.">
            <NumberInput value={s.rir} max={10} onChange={(rir) => onChange({ rir })} />
          </Field>
        )}
        {effort === 'rpe' && (
          <Field label="RPE" hint="Effort from 1 to 10. 10 means nothing left.">
            <NumberInput value={s.rpe} max={10} onChange={(rpe) => (rpe === null || rpe >= 1) && onChange({ rpe })} />
          </Field>
        )}
        {advanced.includes('side') && (
          <Field label="Side">
            <Select
              value={s.side ?? ''}
              onChange={(side) => onChange({ side: side || null })}
              options={{ '': 'Not set', left: 'Left', right: 'Right', both: 'Both' }}
            />
          </Field>
        )}
        {advanced.includes('implements') && (
          <Field label="Implements used" hint="For example 2 for a pair of kettlebells.">
            <NumberInput mode="integer" max={10} value={s.implement_count} onChange={(n) => n !== 0 && onChange({ implement_count: n })} />
          </Field>
        )}
        {advanced.includes('height') && (
          <Field label="Height, cm" hint="Platform or bar height.">
            <NumberInput max={1000} value={s.height_cm} onChange={(height_cm) => onChange({ height_cm })} />
          </Field>
        )}
        {advanced.includes('drops') && (
          <Field label="Times dropped">
            <NumberInput mode="integer" max={100} value={s.drops} onChange={(drops) => onChange({ drops })} />
          </Field>
        )}
        {advanced.includes('tempo') && (
          <Field label="Tempo" hint="Lower, pause, lift, pause. For example 3-1-1-0.">
            <DraftText value={s.tempo} maxLength={20} onChange={(tempo) => onChange({ tempo })} />
          </Field>
        )}
        {advanced.includes('sequence') && (
          <Field label="Complex" hint="Reps of each part, for example 1+2.">
            <DraftText value={s.sequence} maxLength={40} onChange={(sequence) => onChange({ sequence })} />
          </Field>
        )}
      </div>
      {advanced.includes('basis') && (
        <Field label="What the load means">
          <Select
            value={s.load_basis as LoadBasis}
            onChange={(load_basis) => onChange({ load_basis })}
            options={(['added', 'assisted'] as const).map((b): [string, string] => [b, BASIS_LABEL[b]])}
          />
        </Field>
      )}
      {advanced.includes('splits') && (
        <Field
          label="Splits"
          hint={splitError ? 'Write times such as 9.2, 18.4 or 1:32, 3:05.' : 'Times at each mark, separated by commas.'}
        >
          <input
            value={splitText}
            aria-invalid={splitError || undefined}
            onChange={(e) => {
              setSplitText(e.target.value)
              const parts = e.target.value
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean)
                .map(parseDuration)
              const bad = parts.some((p) => p === null)
              setSplitError(bad)
              if (!bad) onChange({ splits_ms: parts as never })
            }}
          />
        </Field>
      )}
      <Field label="Note">
        <DraftText lines value={s.note} maxLength={1000} onChange={(note) => onChange({ note })} />
      </Field>
      <div className="btns">
        <button type="button" className="btn" onClick={() => act(moveSet(db, s.id, -1))}>
          Move up
        </button>
        <button type="button" className="btn" onClick={() => act(moveSet(db, s.id, 1))}>
          Move down
        </button>
        <button type="button" className="btn" onClick={() => act(duplicateSet(db, s))}>
          Duplicate
        </button>
        {live && s.status === 'planned' && (
          <button type="button" className="btn" onClick={() => act(save(db, 'sets', s.id, { status: 'skipped' }))}>
            Skip
          </button>
        )}
        {live && s.status === 'skipped' && (
          <button type="button" className="btn" onClick={() => act(save(db, 'sets', s.id, { status: 'planned' }))}>
            Bring back
          </button>
        )}
        <button
          type="button"
          className="btn danger"
          onClick={() => act(remove(db, [{ table: 'sets', id: s.id }]).then((undo) => notify('Set deleted.', undo)))}
        >
          Delete
        </button>
      </div>
      <button type="button" className="btn primary" onClick={onClose}>
        Close
      </button>
    </Dialog>
  )
}

/** Puts a planned copy right below the original. */
async function duplicateSet(db: ReturnType<typeof useApp>['db'], s: SetRow) {
  const later = (await db.sets.where('workout_exercise_id').equals(s.workout_exercise_id).toArray()).filter(
    (x) => !x.deleted_at && x.position > s.position,
  )
  for (const x of later) await save(db, 'sets', x.id, { position: x.position + 1 })
  await create(db, 'sets', {
    ...valuesOf(s),
    kind: s.kind,
    tempo: s.tempo,
    position: s.position + 1,
    workout_exercise_id: s.workout_exercise_id,
  })
}

export function AddSet({ exercise }: { exercise: WorkoutExercise }) {
  const { db, settings } = useApp()
  return (
    <button type="button" className="btn" onClick={() => void addSet(db, exercise.id, settings)}>
      <Icon name="plus" size={18} /> Set
    </button>
  )
}

/** Read-only sets of a finished session. */
export function SetLines({ exercise, sets }: { exercise: WorkoutExercise; sets: SetRow[] }) {
  const units = useUnits()
  let working = 0
  return (
    <table className="data readonly">
      <caption className="sr-only">Sets of {exercise.exercise_name}</caption>
      <tbody>
        {sets.map((s) => {
          if (s.kind !== 'warmup') working++
          return (
            <tr key={s.id} className={s.status === 'done' ? undefined : 'muted'}>
              <th scope="row">{s.kind === 'warmup' ? 'Warm-up' : s.kind === 'working' ? `Set ${working}` : SET_KINDS[s.kind]!.label}</th>
              <td className="num">
                {s.status === 'done' ? formatSet(s, exercise.tracking, units) : 'Skipped'}
                {s.note && <p className="note-line">{s.note}</p>}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
