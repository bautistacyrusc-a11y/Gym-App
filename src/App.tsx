import { Navigate, Route, Routes } from 'react-router'
import { AppProvider, useAuth } from './app-context.tsx'
import { configured } from './lib/supabase.ts'
import { Anatomy } from './screens/Anatomy.tsx'
import { AuthScreen, NewPassword, Plain } from './screens/Auth.tsx'
import { ExercisePage } from './screens/Exercise.tsx'
import { Progress } from './screens/Progress.tsx'
import { ProgramPage } from './screens/Program.tsx'
import { RoutinePage } from './screens/Routine.tsx'
import { SettingsScreen } from './screens/Settings.tsx'
import { Today } from './screens/Today.tsx'
import { Train } from './screens/Train.tsx'
import { WorkoutPage } from './screens/Workout.tsx'
import { Shell } from './shell/Shell.tsx'

export function App() {
  if (!configured)
    return (
      <Plain title="Setup needed">
        <p>
          This copy has no server address. Copy <code>.env.example</code> to <code>.env.local</code>, fill in both values and restart. The
          README has the steps.
        </p>
      </Plain>
    )
  return <Gate />
}

function Gate() {
  const auth = useAuth()
  if (auth.recovering) return <NewPassword onDone={auth.finishRecovery} />
  if (auth.account === undefined) return null
  if (auth.account === null) return <AuthScreen />
  return (
    <AppProvider key={auth.account.id} auth={auth} account={auth.account}>
      {(state, retry) =>
        state === 'ready' ? (
          <Shell>
            <Routes>
              <Route path="/" element={<Today />} />
              <Route path="/workout/:id" element={<WorkoutPage />} />
              <Route path="/train" element={<Navigate to="/train/programs" replace />} />
              <Route path="/train/programs/:id" element={<ProgramPage />} />
              <Route path="/train/library/:id" element={<ExercisePage />} />
              <Route path="/train/routines/:id" element={<RoutinePage />} />
              <Route path="/train/:tab" element={<Train />} />
              <Route path="/anatomy" element={<Anatomy />} />
              <Route path="/progress" element={<Navigate to="/progress/history" replace />} />
              <Route path="/progress/workout/:id" element={<WorkoutPage />} />
              <Route path="/progress/:tab" element={<Progress />} />
              <Route path="/settings" element={<SettingsScreen />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Shell>
        ) : (
          <Plain title={state === 'loading' ? 'Opening your log' : 'Your log could not be loaded'}>
            {state === 'loading' ? (
              <p role="status">Fetching the exercise catalog and your settings.</p>
            ) : (
              <>
                <p role="alert">
                  {state === 'offline'
                    ? 'The first visit on a device needs a connection. After that the log works offline.'
                    : state === 'signed-out'
                      ? 'Your sign-in has expired.'
                      : 'The server did not answer as expected.'}
                </p>
                <div className="btns">
                  <button type="button" className="btn primary" onClick={retry}>
                    Try again
                  </button>
                  <button type="button" className="btn" onClick={auth.forget}>
                    Sign in with another account
                  </button>
                </div>
              </>
            )}
          </Plain>
        )
      }
    </AppProvider>
  )
}
