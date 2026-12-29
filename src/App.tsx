import { Navigate, Route, Routes } from 'react-router'
import { AppProvider, useApp, useAuth } from './app-context.tsx'
import { Anatomy } from './screens/Anatomy.tsx'
import { PlusPage, WorkloadPage } from './screens/Plus.tsx'
import { SpotifyReturn } from './screens/Music.tsx'
import { AuthScreen, GoogleButton, Plain } from './screens/Auth.tsx'
import { CommunityPage } from './screens/Community.tsx'
import { ExercisePage } from './screens/Exercise.tsx'
import { Progress } from './screens/Progress.tsx'
import { FoodPage } from './screens/Food.tsx'
import { LimitsPage } from './screens/Limits.tsx'
import { ProgramPage } from './screens/Program.tsx'
import { RoutinePage } from './screens/Routine.tsx'
import { SettingsScreen } from './screens/Settings.tsx'
import { Today } from './screens/Today.tsx'
import { Train } from './screens/Train.tsx'
import { Welcome } from './screens/Welcome.tsx'
import { WorkoutPage } from './screens/Workout.tsx'
import { Shell } from './shell/Shell.tsx'
import type { ReactNode } from 'react'

/** A new account answers a few questions first. Nothing else is suggested before that. */
function AskFirst({ children }: { children: ReactNode }) {
  return useApp().profile.onboarded_at ? children : <Welcome />
}

export function App() {
  const auth = useAuth()
  if (auth.account === undefined) return null
  if (auth.account === null) return <AuthScreen />
  return (
    <AppProvider key={auth.account.id} auth={auth} account={auth.account}>
      {(state, retry) =>
        state === 'ready' ? (
          <AskFirst>
            <Shell>
              <Routes>
                <Route path="/" element={<Today />} />
                <Route path="/food" element={<FoodPage />} />
                <Route path="/clips" element={<CommunityPage />} />
                <Route path="/spotify" element={<SpotifyReturn />} />
                <Route path="/plus/:page?" element={<PlusPage />} />
                <Route path="/workload" element={<WorkloadPage />} />
                <Route path="/limits" element={<LimitsPage />} />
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
          </AskFirst>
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
                  {state === 'signed-out' ? (
                    <GoogleButton>Sign in again</GoogleButton>
                  ) : (
                    <button type="button" className="btn primary" onClick={retry}>
                      Try again
                    </button>
                  )}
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
