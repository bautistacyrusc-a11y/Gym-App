import { useMemo, useState } from 'react'
import { useApp } from '../app-context.tsx'
import { AIMS, NO_EQUIPMENT } from '../lib/aims.ts'
import { DISCIPLINES } from '../lib/training.ts'
import { useExercises } from '../shell/hooks.ts'
import { CheckGroup, Field, Select } from '../ui/Fields.tsx'
import { capital } from './ExerciseList.tsx'

export function PreferencesForm({ onSaved }: { onSaved?: () => void }) {
  const { profile, updateProfile, notify } = useApp()
  const exercises = useExercises()
  const [draft, setDraft] = useState({
    main_goal: profile.main_goal ?? '',
    experience: profile.experience,
    days_per_week: String(profile.days_per_week),
    session_minutes: String(profile.session_minutes),
    equipment: profile.equipment,
    disciplines: profile.disciplines,
  })
  const set = (p: Partial<typeof draft>) => setDraft({ ...draft, ...p })
  const equipment = useMemo(
    () =>
      [...new Set([NO_EQUIPMENT, ...(exercises ?? []).filter((e) => !e.user_id).flatMap((e) => e.equipment), ...profile.equipment])]
        .sort()
        .map((e): [string, string] => [e, capital(e)]),
    [exercises, profile.equipment],
  )
  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault()
        void updateProfile({
          ...draft,
          main_goal: draft.main_goal || null,
          days_per_week: Number(draft.days_per_week),
          session_minutes: Number(draft.session_minutes),
        }).then(
          () => {
            notify('Preferences saved.')
            onSaved?.()
          },
          (x: Error) => notify(x.message),
        )
      }}
    >
      <Field label="Main goal">
        <Select
          value={draft.main_goal}
          onChange={(main_goal) => set({ main_goal })}
          options={[['', 'Not set'], ...Object.entries(AIMS).map(([k, a]): [string, string] => [k, a.label])]}
        />
      </Field>
      <div className="pair">
        <Field label="Experience">
          <Select
            value={draft.experience}
            onChange={(experience) => set({ experience })}
            options={{ beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' }}
          />
        </Field>
        <Field label="Days a week">
          <Select
            value={draft.days_per_week}
            onChange={(days_per_week) => set({ days_per_week })}
            options={[1, 2, 3, 4, 5, 6, 7].map((n): [string, string] => [String(n), String(n)])}
          />
        </Field>
        <Field label="Minutes a session">
          <Select
            value={draft.session_minutes}
            onChange={(session_minutes) => set({ session_minutes })}
            options={[...new Set([20, 30, 45, 60, 75, 90, 120, profile.session_minutes])]
              .sort((a, b) => a - b)
              .map((n): [string, string] => [String(n), String(n)])}
          />
        </Field>
      </div>
      <CheckGroup
        legend="Disciplines you like"
        options={Object.entries(DISCIPLINES)}
        value={draft.disciplines}
        onChange={(disciplines) => set({ disciplines })}
      />
      <CheckGroup legend="Equipment you have" options={equipment} value={draft.equipment} onChange={(e) => set({ equipment: e })} />
      <p className="muted small">With nothing ticked, equipment is not used to order programs or suggest substitutes.</p>
      <button className="btn primary">Save preferences</button>
    </form>
  )
}
