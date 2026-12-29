import { useState } from 'react'
import { Link } from 'react-router'
import type { Profile, Program } from '../data/types.ts'
import { AIMS, NO_EQUIPMENT } from '../lib/aims.ts'
import { signInUrl } from '../lib/api.ts'
import { suggestPrograms } from '../lib/suggest.ts'
import site from './site.json'

const GEAR: [id: string, name: string, equipment: string[]][] = [
  ['gym', 'A gym', []],
  ['home', 'Dumbbells and a bench', ['dumbbells', 'bench']],
  ['none', 'No equipment', [NO_EQUIPMENT]],
]
const GOALS = ['muscle', 'strength', 'lose', 'fitness', 'mobility']
const PROGRAMS = site.programs

/** The same matching that new users get, from three questions. */
export function PlanFinder({ known }: { known: boolean }) {
  const [goal, setGoal] = useState('muscle')
  const [days, setDays] = useState(3)
  const [gear, setGear] = useState('gym')
  const [picked, setPicked] = useState<string | null>(null)
  const found = suggestPrograms(
    PROGRAMS as unknown as Program[],
    {
      main_goal: goal,
      days_per_week: days,
      session_minutes: 60,
      experience: 'beginner',
      disciplines: [],
      equipment: GEAR.find(([k]) => k === gear)![2],
    } as unknown as Profile,
  )
    // Without the equipment there is no plan to show here. The app offers substitutes instead.
    .filter((s) => gear === 'gym' || s.program.equipment.every((e) => GEAR.find(([k]) => k === gear)![2].includes(e)))
    .slice(0, 3)
  const chosen = found.find((s) => s.program.id === picked) ?? found[0]!
  const plan = PROGRAMS.find((p) => p.id === chosen.program.id)!
  const ask = <T extends string | number>(label: string, value: T, set: (v: T) => void, options: [T, string][]) => (
    <fieldset>
      <legend>{label}</legend>
      <div>
        {options.map(([k, name]) => (
          <button
            type="button"
            key={k}
            aria-pressed={value === k}
            onClick={() => {
              set(k)
              setPicked(null)
            }}
          >
            {name}
          </button>
        ))}
      </div>
    </fieldset>
  )
  return (
    <div className="site-plans">
      <div className="site-ask">
        {ask(
          'What do you want?',
          goal,
          setGoal,
          GOALS.map((g) => [g, AIMS[g]!.label]),
        )}
        {ask(
          'How many days a week?',
          days,
          setDays,
          [2, 3, 4, 5, 6].map((d) => [d, String(d)]),
        )}
        {ask(
          'What can you use?',
          gear,
          setGear,
          GEAR.map(([k, name]) => [k, name]),
        )}
      </div>
      <div className="site-answer" aria-live="polite">
        <h3>{plan.name}</h3>
        <p>
          {plan.summary} {plan.days_per_week} days a week, about {plan.session_minutes} minutes each.
        </p>
        <ol className="site-week">
          {plan.days.map((d) => (
            <li key={d.name}>
              <h4>{d.name}</h4>
              <ul>
                {d.lines.map(([name, text], i) => (
                  <li key={i}>
                    {name} <span>{text}</span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
        <div className="btns">
          {known ? (
            <Link className="btn primary" to={`/train/programs/${plan.id}`}>
              Open this plan
            </Link>
          ) : (
            <a className="btn primary" href={signInUrl(`/train/programs/${plan.id}`)}>
              Use this plan
            </a>
          )}
          {found
            .filter((s) => s !== chosen)
            .map((s) => (
              <button type="button" className="btn" key={s.program.id} onClick={() => setPicked(s.program.id)}>
                See {s.program.name}
              </button>
            ))}
        </div>
      </div>
    </div>
  )
}
