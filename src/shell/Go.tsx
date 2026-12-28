import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { useApp } from '../app-context.tsx'
import { activeWorkout, startEmpty, startRoutine } from '../data/actions.ts'
import { alive } from '../data/repo.ts'
import { Icon } from '../ui/Icon.tsx'
import { useStart } from './hooks.ts'

/** One tap to the session: the one in progress, today's plan, or an empty one. */
export function Go() {
  const { db, settings, today } = useApp()
  const start = useStart()
  const data = useLiveQuery(async () => {
    const active = await activeWorkout(db)
    const planned = alive(await db.scheduled_sessions.where('scheduled_on').equals(today).toArray()).find(
      (s) => s.status === 'planned' && !s.workout_id && s.routine_id,
    )
    return { active, planned }
  }, [db, today])
  if (!data) return null
  const { active, planned } = data
  if (active)
    return (
      <Link className="btn go" to={`/workout/${active.id}`} aria-label="Resume workout">
        <Icon name="play" />
        <span>Resume</span>
      </Link>
    )
  return (
    <button
      type="button"
      className="btn go"
      aria-label={planned ? "Start today's workout" : 'Start empty workout'}
      onClick={() => start(planned ? startRoutine(db, settings, planned.routine_id!, planned.id) : startEmpty(db, settings))}
    >
      <Icon name={planned ? 'play' : 'plus'} />
      <span>Start</span>
    </button>
  )
}
