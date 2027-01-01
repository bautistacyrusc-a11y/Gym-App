import { useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { useApp } from '../app-context.tsx'
import type { MuscleRole } from '../data/types.ts'
import { addDays } from '../lib/dates.ts'
import { FREE_ROUTINES, PRICE, TRIAL_DAYS, workByPart } from '../lib/plus.ts'
import { isWorking } from '../lib/training.ts'
import { Page, useBack } from '../shell/Page.tsx'
import { useLog } from '../shell/hooks.ts'
import { Icon } from '../ui/Icon.tsx'

const FEATURES = [
  {
    id: 'atlas',
    name: 'Full 3D muscle atlas',
    icon: 'body',
    art: 'pull',
    text: 'Look under the skin. Take off layers, find the deep muscles and see one muscle alone.',
    free: 'Free includes the 3D body and every muscle on its surface.',
  },
  {
    id: 'plans',
    name: 'Adaptive training plans',
    icon: 'today',
    art: 'rest',
    text: 'Enter your best lifts. Every exercise in your plan that builds on them gets its starting weight.',
    free: 'Free includes every starter plan. You choose the weights yourself.',
  },
  {
    id: 'adapt',
    name: 'Workouts that change with your day',
    icon: 'turn',
    art: 'rest',
    text: 'Only 30 minutes? At home? Equipment taken? Tell Vigro and today’s workout changes. It shows what changed and why.',
    free: 'Free includes help with a missed workout and with pain.',
  },
  {
    id: 'progression',
    name: 'Weight progression',
    icon: 'train',
    art: 'lift',
    text: 'When you reach all your reps, Vigro tells you what to lift next time. Runs and holds grow step by step too.',
    free: 'Free always shows what you did last time.',
  },
  {
    id: 'workload',
    name: 'Muscle workload trends',
    icon: 'chart',
    art: null,
    text: 'Compare working sets across the parts of your body. See main and assisting work separately.',
    free: 'Free includes your full workout history, records and charts.',
  },
  {
    id: 'nutrition',
    name: 'Personalized nutrition targets',
    icon: 'plate',
    art: 'press',
    text: 'Get a daily target for calories and protein that fits your body and your goal. Your weight shows if it works.',
    free: 'Free includes the food log with calories and protein.',
  },
  {
    id: 'routines',
    name: 'Unlimited custom workouts',
    icon: 'layers',
    art: 'carry',
    text: 'Build as many workouts of your own as you like.',
    free: `Free includes ${FREE_ROUTINES} workouts of your own, next to your plans.`,
  },
] as const
export type PlusFeature = (typeof FEATURES)[number]['id']

const COMPARE: [string, string | true, string | true][] = [
  ['Workout logging', true, true],
  ['Exercise demos', true, true],
  ['Rest timer and history', true, true],
  ['Clips community', true, true],
  ['Own workouts', String(FREE_ROUTINES), 'Unlimited'],
  ['3D muscle atlas', 'Surface', 'Full'],
  ['Training plans', 'Starter', 'Adaptive'],
  ['Progress', 'Basic', 'Advanced'],
  ['Change today’s workout', 'By hand', 'For you'],
  ['Weight changes', 'Manual', 'Suggested'],
  ['Nutrition', 'Food log', 'Log + targets'],
  ['Monthly price', 'Php 0', PRICE],
]

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })

const Logo = () => (
  <span className="pluslogo">
    <img src="/vigro/vigro-dark.svg" alt="Vigro" width="154" height="30" />
    <strong>Plus</strong>
  </span>
)

/** The price and the one button of these pages. */
function Offer() {
  const { plus, startTrial, notify } = useApp()
  const [busy, setBusy] = useState(false)
  const leave = useBack('/')
  return (
    <section className="offer" aria-label="Price">
      <p className="cost">
        <span>
          <strong>{PRICE}</strong> / month
        </span>
        <span className="small">No ads</span>
      </p>
      {plus.until === null ? (
        <>
          <p className="muted">
            No card required. After {TRIAL_DAYS} days you return to Free unless you choose to subscribe. Your workouts stay yours.
          </p>
          <button
            type="button"
            className="btn primary big"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              void startTrial().then((problem) => {
                setBusy(false)
                notify(problem ?? 'Vigro Plus is on. Enjoy your trial.')
                if (!problem) leave()
              })
            }}
          >
            Start {TRIAL_DAYS}-day free trial
          </button>
          <button type="button" className="btn quiet" onClick={leave}>
            Continue with Free
          </button>
        </>
      ) : (
        <>
          <p role="status">
            {plus.has
              ? `Your free trial runs until ${day(plus.until)}. Then you return to Free. Nothing is charged.`
              : `Your free trial ended on ${day(plus.until)}. You are on Free, and all your workouts are still here.`}
          </p>
          <p className="muted">Subscribing is not open yet.</p>
          <button type="button" className="btn" onClick={leave}>
            {plus.has ? 'Back' : 'Continue with Free'}
          </button>
        </>
      )}
    </section>
  )
}

export function PlusPage() {
  const { plus } = useApp()
  const { page } = useParams()
  if (!plus.ready) return null
  if (!plus.on) return <Navigate to="/" replace />
  if (page === 'compare') return <Compare />
  const feature = FEATURES.find((f) => f.id === page)
  if (feature) return <Feature of={feature} />
  return (
    <Page title="Vigro Plus" back="/" noSettings>
      <div className="upsell">
        <div className="plushero">
          <img src="/art/plus/pull.webp" alt="" width="840" height="1050" />
          <Logo />
        </div>
        <p className="split">
          <strong className="over">What you unlock</strong>
          <Link to="/plus/compare">Compare plans</Link>
        </p>
        <ul className="rows">
          {FEATURES.map((f) => (
            <li key={f.id}>
              <Link className="row" to={`/plus/${f.id}`}>
                <Icon name={f.icon} />
                <span className="grow">
                  <strong>{f.name}</strong>
                </span>
                <Icon name="next" size={18} />
              </Link>
            </li>
          ))}
        </ul>
        <Offer />
      </div>
    </Page>
  )
}

function Compare() {
  const cell = (v: string | true) =>
    v === true ? (
      <>
        <Icon name="check" size={20} />
        <span className="sr-only">Included</span>
      </>
    ) : (
      v
    )
  return (
    <Page title="Free or Plus?" back="/plus" noSettings>
      <div className="upsell">
        <table className="plans">
          <thead>
            <tr>
              <th scope="col">Feature</th>
              <th scope="col">Free</th>
              <th scope="col">Plus</th>
            </tr>
          </thead>
          <tbody>
            {COMPARE.map(([name, free, paid]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{cell(free)}</td>
                <td>{cell(paid)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">Neither plan has ads. Your saved workouts and records stay yours on either plan.</p>
        <Offer />
      </div>
    </Page>
  )
}

function Feature({ of }: { of: (typeof FEATURES)[number] }) {
  return (
    <Page title={of.name} back="/plus" noSettings>
      <div className="upsell">
        {of.art && <img className="shot" src={`/art/plus/${of.art}.webp`} alt="" width="840" height="840" />}
        <p className="lead">{of.text}</p>
        {of.id === 'workload' && (
          <section aria-label="Sample">
            <p className="split">
              <strong className="over">Working sets</strong>
              <span className="small muted">Sample, not your data</span>
            </p>
            <Bars
              rows={[
                { id: 'back', name: 'Back', sets: 12 },
                { id: 'legs', name: 'Legs', sets: 10 },
                { id: 'chest', name: 'Chest', sets: 8 },
                { id: 'shoulders', name: 'Shoulders', sets: 6 },
              ]}
            />
          </section>
        )}
        <p className="muted">{of.free}</p>
        <Offer />
      </div>
    </Page>
  )
}

/** A quiet way into Plus from the place where a feature would be. */
export function PlusRow({ feature, children }: { feature: PlusFeature; children: string }) {
  return (
    <Link className="plusrow" to={`/plus/${feature}`}>
      <Icon name={FEATURES.find((f) => f.id === feature)!.icon} />
      <span>{children}</span>
      <strong>Plus</strong>
    </Link>
  )
}

const setsText = (n: number) => `${n} ${n === 1 ? 'set' : 'sets'}`
function Bars({ rows }: { rows: { id: string; name: string; sets: number; before?: number }[] }) {
  const most = Math.max(1, ...rows.map((r) => Math.max(r.sets, r.before ?? 0)))
  return (
    <ul className="loads">
      {rows.map((r) => (
        <li key={r.id}>
          <span className="split">
            <strong>{r.name}</strong>
            <span>
              {setsText(r.sets)}
              {r.before !== undefined && <span className="muted small"> before: {r.before}</span>}
            </span>
          </span>
          <span className="gauge" aria-hidden="true">
            <i style={{ width: `${(r.sets / most) * 100}%` }} />
            {r.before !== undefined && <b style={{ left: `${(r.before / most) * 100}%` }} />}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function WorkloadPage() {
  const { plus, today, muscleMap } = useApp()
  const log = useLog()
  const [days, setDays] = useState(7)
  const [role, setRole] = useState<'primary' | 'assisting'>('primary')
  const rows = useMemo(() => {
    if (!log) return null
    const between = (from: string, to: string) =>
      workByPart(
        log
          .filter((l) => l.workout.local_date > from && l.workout.local_date <= to)
          .map((l) => ({ roles: l.exercise.muscles as unknown as MuscleRole[], working: l.sets.filter(isWorking).length })),
        muscleMap,
      )
    const start = addDays(today, -days)
    const before = between(addDays(start, -days), start)
    return between(start, today)
      .map((p, i) => ({ id: p.id, name: p.name, sets: p[role], before: before[i]![role] }))
      .sort((a, b) => b.sets - a.sets)
  }, [log, today, days, role, muscleMap])
  if (!plus.has) return <Navigate to="/plus/workload" replace />
  return (
    <Page title="Muscle workload" back="/progress/trends">
      <section className="section">
        <div className="btns" role="group" aria-label="Time">
          {[7, 28].map((d) => (
            <button key={d} type="button" className="btn" aria-pressed={days === d} onClick={() => setDays(d)}>
              {d} days
            </button>
          ))}
        </div>
        <div className="btns" role="group" aria-label="Kind of work">
          <button type="button" className="btn" aria-pressed={role === 'primary'} onClick={() => setRole('primary')}>
            Worked most
          </button>
          <button type="button" className="btn" aria-pressed={role === 'assisting'} onClick={() => setRole('assisting')}>
            Helped
          </button>
        </div>
        {rows && (rows.some((r) => r.sets || r.before) ? <Bars rows={rows} /> : <p>Finish a workout to see your sets here.</p>)}
        <p className="muted small">
          Working sets of the last {days} days. The line and “before” show the {days} days before that. Warm-ups are left out. A set counts
          for every part it works, so the numbers do not add up. More sets do not prove more growth.
        </p>
      </section>
    </Page>
  )
}
