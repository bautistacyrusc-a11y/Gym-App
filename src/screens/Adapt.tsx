import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useApp } from '../app-context.tsx'
import { reschedule, startAdapted } from '../data/actions.ts'
import { routineLines } from '../data/queries.ts'
import { alive, save } from '../data/repo.ts'
import type { MuscleRole, Routine, ScheduledSession } from '../data/types.ts'
import {
  afterBreak,
  forPart,
  groupsIn,
  inMinutes,
  minutesOf,
  SORE,
  whenTaken,
  whenTired,
  withEquipment,
  without,
  type Adapted,
  type Sore,
} from '../lib/adapt.ts'
import { NO_EQUIPMENT } from '../lib/aims.ts'
import { addDays, formatDate, relativeDate } from '../lib/dates.ts'
import { groupBy } from '../lib/group.ts'
import { planText } from '../lib/training.ts'
import { useStart } from '../shell/hooks.ts'
import { Dialog } from '../ui/Dialog.tsx'
import { CheckGroup } from '../ui/Fields.tsx'
import { Icon, type IconName } from '../ui/Icon.tsx'
import { capital } from './ExerciseList.tsx'
import { PartTiles, Picture, usePictures } from './Pictures.tsx'

interface Planned {
  session: ScheduledSession
  routine: Routine | undefined
}
type Reason = 'time' | 'taken' | 'home' | 'tired' | 'missed' | 'muscle' | 'away' | 'sore'
const REASONS: { id: Reason; icon: IconName; text: string; title: string; free?: boolean; alone?: boolean }[] = [
  { id: 'time', icon: 'clock', text: 'I have less time', title: 'How much time do you have?' },
  { id: 'taken', icon: 'people', text: 'The equipment is taken', title: 'What is taken?' },
  { id: 'home', icon: 'home', text: 'I train at home today', title: 'What do you have at home?' },
  { id: 'tired', icon: 'moon', text: 'I feel exhausted', title: 'An easy workout' },
  { id: 'missed', icon: 'today', text: 'I missed a workout', title: 'You missed a workout', free: true, alone: true },
  { id: 'muscle', icon: 'body', text: 'I want to train something else', title: 'What do you want to train?', alone: true },
  { id: 'away', icon: 'move', text: 'I have not trained for a while', title: 'How long was your break?' },
  { id: 'sore', icon: 'alert', text: 'Something hurts', title: 'Where does it hurt?', free: true },
]
/** Equipment people keep at home, the most common first. */
const HOME = ['dumbbells', 'bench', 'bands', 'kettlebell', 'pull-up bar', 'barbell', 'rack', 'dip bars', 'rings', 'bike', 'rower']

/** Changes today's workout to fit the day. What changes is always shown first, and the plan itself stays as it is. */
export function AdaptDialog({
  now,
  missed,
  busyDays,
  first,
  onClose,
}: {
  now?: Planned
  missed: Planned[]
  /** Days that already have a workout. */
  busyDays: Set<string>
  first?: Reason
  onClose: () => void
}) {
  const { db, settings, profile, today, muscleMap, plus, notify } = useApp()
  const navigate = useNavigate()
  const start = useStart()
  const picture = usePictures()
  const [reason, setReason] = useState<Reason | null>(first ?? null)
  const [plan, setPlan] = useState<(Adapted & { name: string; linked: boolean }) | null>(null)
  const [taken, setTaken] = useState<ReadonlySet<string>>(new Set())
  const [home, setHome] = useState<string[] | null>(null)
  const [sore, setSore] = useState<Sore | null>(null)
  const data = useLiveQuery(
    async () => ({
      lines: now ? await routineLines(db, now.routine!.id) : [],
      exercises: alive(await db.exercises.toArray()),
      roles: groupBy(alive(await db.exercise_muscles.toArray()), (r) => r.exercise_id),
      home: ((await db.meta.get('home'))?.value as string[] | undefined) ?? [],
    }),
    [db, now],
  )
  if (!data) return null
  const { lines, exercises } = data
  const groups = (id: string, only?: string) =>
    groupsIn((data.roles.get(id) ?? []) as unknown as MuscleRole[], (m) => muscleMap.get(m)?.group_id ?? null, only)
  const works = (id: string) => groups(id, 'primary')
  const shown = REASONS.filter((r) => (now || r.alone) && (r.id !== 'missed' || missed.length > 0))
  const show = (a: Adapted, name = now!.routine!.name, linked = true) => setPlan({ ...a, name, linked })
  const choose = (r: (typeof REASONS)[number]) => {
    if (!plus.has && !r.free) return void navigate('/plus/adapt')
    setReason(r.id)
    if (r.id === 'tired') show(whenTired(lines))
  }
  const back = () => {
    if (plan && reason !== 'tired') setPlan(null)
    else if (sore) setSore(null)
    else {
      setPlan(null)
      setReason(null)
    }
  }
  const late = missed.at(-1)
  const title = plan
    ? 'Your workout for today'
    : sore
      ? SORE[sore].name
      : (REASONS.find((r) => r.id === reason)?.title ?? 'Change today’s workout')
  const choices = (items: [string, () => void][]) => (
    <div className="picks">
      {items.map(([text, onClick]) => (
        <button type="button" className="btn big" key={text} onClick={onClick}>
          {text}
        </button>
      ))}
    </div>
  )

  let body
  if (plan) {
    const half = (n: number) => (plan.easy || now?.session.is_deload ? Math.max(1, Math.ceil(n / 2)) : n)
    const rows = plan.lines.map((l) => ({ ...l, line: { ...l.line, sets: half(l.line.sets ?? 3) } }))
    const before = new Set(lines.map((l) => l.exercise.id))
    body = (
      <>
        <p className="lead small-lead">
          {plan.name}, about {minutesOf(rows)} minutes
        </p>
        {plan.notes.length > 0 && (
          <ul className="notes" aria-label="What changed">
            {plan.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
        <ul className="rows">
          {rows.map(({ line, exercise }) => (
            <li className="row" key={exercise.id}>
              <Picture of={picture(exercise)} />
              <span className="grow">
                <strong>{exercise.name}</strong>
                <span className="muted small block">{planText(line)}</span>
              </span>
              {plan.linked && !before.has(exercise.id) && <span className="fresh">New</span>}
            </li>
          ))}
        </ul>
        {plan.lines.length > 0 ? (
          <button
            type="button"
            className="btn primary big"
            onClick={() => start(startAdapted(db, settings, plan.name, plan, plan.linked ? now?.session : undefined))}
          >
            Start this workout
          </button>
        ) : (
          <p>Nothing is left for today. Rest, or choose something else to train.</p>
        )}
        <p className="muted small">Only today changes. Your plan stays as it is.</p>
      </>
    )
  } else if (!reason)
    body = (
      <ul className="rows">
        {shown.map((r) => (
          <li key={r.id}>
            <button type="button" className="row" onClick={() => choose(r)}>
              <Icon name={r.icon} />
              <span className="grow">{r.text}</span>
              {!plus.has && !r.free ? <strong className="fresh">Plus</strong> : <Icon name="next" size={18} />}
            </button>
          </li>
        ))}
      </ul>
    )
  else if (reason === 'time')
    body = (
      <>
        <p>Your workout takes about {minutesOf(lines)} minutes.</p>
        {choices([15, 20, 30, 45].map((m): [string, () => void] => [`${m} minutes`, () => show(inMinutes(lines, m))]))}
      </>
    )
  else if (reason === 'taken')
    body = (
      <>
        <p>Tap each exercise you cannot do right now.</p>
        <ul className="rows">
          {lines.map(({ exercise: e }) => (
            <li key={e.id}>
              <button
                type="button"
                className="row pickrow"
                aria-pressed={taken.has(e.id)}
                onClick={() => setTaken(new Set(taken.has(e.id) ? [...taken].filter((x) => x !== e.id) : [...taken, e.id]))}
              >
                <Picture of={picture(e)} />
                <span className="grow">{e.name}</span>
                <span className="mark">{taken.has(e.id) && <Icon name="check" size={18} />}</span>
              </button>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="btn primary big"
          disabled={!taken.size}
          onClick={() => show(whenTaken(lines, exercises, new Set(taken), profile.equipment, works))}
        >
          Find something else
        </button>
      </>
    )
  else if (reason === 'home') {
    const have = home ?? data.home
    body = (
      <>
        <CheckGroup
          legend="Equipment at home"
          options={HOME.map((e): [string, string] => [e, capital(e)])}
          value={have}
          onChange={setHome}
        />
        <p className="muted small">Nothing ticked means only your body weight.</p>
        <button
          type="button"
          className="btn primary big"
          onClick={() => {
            void db.meta.put({ key: 'home', value: have })
            show(withEquipment(lines, exercises, [NO_EQUIPMENT, ...have], works))
          }}
        >
          Show my home workout
        </button>
      </>
    )
  } else if (reason === 'missed' && late) {
    let free = addDays(today, 1)
    while (busyDays.has(free)) free = addDays(free, 1)
    const undo =
      (...rows: ScheduledSession[]) =>
      async () => {
        for (const s of rows)
          await save(db, 'scheduled_sessions', s.id, { scheduled_on: s.scheduled_on, original_on: s.original_on, status: s.status })
      }
    body = (
      <>
        <p>
          {late.routine!.name}, {formatDate(late.session.scheduled_on)}. One missed workout does not set you back, so do not train twice as
          hard to make up for it.
        </p>
        {choices([
          [
            now ? `Do it today, and ${now.routine!.name} ${relativeDate(free, today).replace(/^T/, 't')}` : 'Do it today',
            () =>
              void (async () => {
                if (now) await reschedule(db, now.session.id, free)
                await reschedule(db, late.session.id, today)
                notify(`${late.routine!.name} is planned for today.`, undo(late.session, ...(now ? [now.session] : [])))
                onClose()
              })(),
          ],
          [
            'Skip it and go on with the plan',
            () =>
              void save(db, 'scheduled_sessions', late.session.id, { status: 'skipped' }).then(() => {
                notify('Skipped. Your plan goes on.', undo(late.session))
                onClose()
              }),
          ],
        ])}
      </>
    )
  } else if (reason === 'muscle')
    body = (
      <PartTiles
        onPick={(p) => {
          const own = forPart(p, exercises, works, profile.equipment)
          show(
            {
              lines: own,
              notes: now ? [`${now.routine!.name} stays planned. Do it another day, or after this.`] : [],
              share: 1,
              easy: false,
            },
            p.name,
            false,
          )
        }}
      />
    )
  else if (reason === 'away')
    body = choices([
      ['Two to four weeks', () => show(afterBreak(lines, 'two'))],
      ['More than a month', () => show(afterBreak(lines, 'month'))],
    ])
  else if (reason === 'sore' && !sore)
    body = choices((Object.keys(SORE) as Sore[]).map((k): [string, () => void] => [SORE[k].name, () => setSore(k)]))
  else if (sore)
    body = (
      <>
        <div className="caution" role="note">
          <Icon name="alert" />
          <p>
            <strong>Do not train through pain.</strong> Is it sharp, swollen or numb, does it spread, or did it start with a fall or a pop?
            Then stop and see a doctor or a physiotherapist. With chest pain or trouble breathing, get emergency help now.
          </p>
        </div>
        <p>Vigro cannot tell what is wrong, so it does not choose other exercises for you.</p>
        {now && (
          <button
            type="button"
            className="btn primary big"
            onClick={() =>
              void save(db, 'scheduled_sessions', now.session.id, { status: 'rest' }).then(() => {
                notify('Today is a rest day.', () => save(db, 'scheduled_sessions', now.session.id, { status: now.session.status }))
                onClose()
              })
            }
          >
            Rest today
          </button>
        )}
        {/* What is left out counts helping muscles too. */}
        <button
          type="button"
          className="btn"
          onClick={() => {
            const a = without(lines, sore, groups)
            show({ ...a, notes: [...a.notes, 'Stop if anything hurts.'] })
          }}
        >
          Only mild? See what is left without it
        </button>
      </>
    )
  return (
    <Dialog title={title} tall onClose={onClose}>
      <div className="adapt">
        {body}
        {(reason || plan) && !(first && !plan) && (
          <button type="button" className="btn quiet" onClick={back}>
            <Icon name="back" size={18} /> Back
          </button>
        )}
      </div>
    </Dialog>
  )
}
