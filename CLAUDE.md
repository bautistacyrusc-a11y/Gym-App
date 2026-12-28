# Vigro | Claude Code build brief

The app’s display name is **Vigro**. Keep the GitHub repository name and existing storage keys stable.

Build a working, mobile-first training log and full-body 3D muscle atlas in `bautistacyrusc-a11y/Gym-App`. Implement both the frontend and backend, connect them and run the tests. A lifter should be able to start a planned session with one tap, log a set with one hand, and put the phone away between sets.

## How to work in this repository

- Inspect the current branch and files before editing. Use the session’s working branch or create a feature branch from the latest main. Edit the code directly, preserve existing work, commit the changes and push the feature branch for review when authorized. Leave main and any live databases untouched during implementation.
- If starting from the initial README, scaffold an installable React + TypeScript + Vite PWA, Supabase Auth and PostgreSQL, and a lazy-loaded Three.js viewer. Use a local Supabase stack for development. Keep any compatible stack already in use. Pin dependencies and commit the lockfile.
- Implement a complete path first. Sign in → select a plan → start today’s workout → log a set → finish → reload and confirm saved history. Then complete the atlas, all training modes, goals, settings and remaining release checks. Continue past the initial plan and first milestone.
- Keep the project runnable after each milestone. If an external service or asset is unavailable, implement and test the independent parts, record the exact missing dependency and leave the affected acceptance check open. Never use mock data to claim a working feature.

## Screen design and navigation

Use the visual language of a printed training log. Flat pages, ruled rows, aligned numbers and one prominent action per screen. Make the next set the most visible thing during a workout.

- Self-host IBM Plex Sans for text and IBM Plex Mono for weight, reps and timers, including offline use. Do not use Roboto or Roboto Mono. Use tabular numerals for weights, reps and times. Body and inputs at least 16 px. Use sentence case and clear labels.
- Warm white paper (#F8F8F5), near-black ink (#191B1C) and a single deep red action color (#A22520). Provide a charcoal dark theme with off-white type and an accessible lighter red accent. Verify text and control contrast in both themes.
- Use rectangular buttons and inputs with 2–4 px corners, simple line icons with text and thin dividers. No pills, chip filters, capsule navigation, floating action bubbles, repetitive dashboard cards, decorative gradients, glass panels, emoji, glowing effects, oversized hero text or invented performance scores.
- Four fixed bottom destinations on phones, a slim left rail on larger screens. Use an underline for the active item. Put a labeled Settings gear in the header, one tap away. Support back navigation and preserve scroll, filters and active workouts. Keep every touch target at least 44 × 44 CSS px, respect safe areas, and support keyboard navigation, screen readers and reduced motion.
- **Today** opens directly on the next workout, date, planned exercises and Start workout. When training, Resume workout replaces Start everywhere. On a free day offer an empty session, repeat last workout or reschedule. Give new users a quick start without a long questionnaire.
- **Train** contains Programs, Exercise library and My routines as plain tabs. Allow search by exercise, alias or muscle, filters by equipment and movement, and custom exercises. Keep routine creation, duplication, edits and scheduling here.
- **Anatomy** opens the interactive body with a synchronized searchable muscle index. Keep the last selection when returning from an exercise.
- **Progress** contains dated workout history, personal records, a selectable trend graph with a data table, measurements and goals. A chart point opens its source workout or measurement. Show useful empty states instead of fabricated history.

## The workout screen

Show elapsed time and Finish in a compact header. For each exercise, show previous performance and a ruled table. For a barbell lift the columns are Set, Previous, kg, Reps and Done. Adapt the columns to the exercise. For example, a farmer’s walk uses kg per hand, metres and time. Keep advanced fields available from the row without squeezing them onto a phone.

- Prefill previous values as editable suggestions. Tapping Done commits the row locally, advances focus and starts the configured rest timer. Support undo, edit, reorder, duplicate, substitute, add/remove exercise and notes. Distinguish warm-up, working, drop, failure and back-off sets. Link supersets and circuits. Allow optional effort as RPE or reps in reserve.
- Timer controls include add 15 seconds, skip, mute and stop. Derive the countdown from an end timestamp so it survives screen lock, backgrounding and reload. Make alerts opt-in and handle denied permissions.
- Resume mid-session after a crash or refresh. On finish, resolve incomplete rows explicitly, show a session summary and let the user correct history. Recalculate affected records and goals after edits or deletions.

## Training types, programs and goals

Model discipline, weekly split, set method and goal separately. A lifter can choose bodybuilding, upper/lower, supersets and a consistency goal together. Let people mix disciplines in one session or change programs without losing history.

| Discipline | Example movements or events | Fields and comparisons |
| --- | --- | --- |
| Strongman | Farmer’s walk, yoke, log press, sandbag or stone load, sled drag, medley | Per-hand or total load, implement, height, distance, splits, time, drops and event rules |
| Bodybuilding | Incline press, lateral raise, lat pulldown, leg curl | Reps, load, tempo, RIR, working sets by muscle and optional measurements |
| Powerlifting | Squat, bench press, deadlift | Attempts, success, variation, equipment and same-meet total |
| Olympic weightlifting | Snatch, clean and jerk, pulls, complexes | Attempts, misses, sequence, best successful lifts and same-meet total |
| General strength and powerbuilding | Press, row, squat and accessories | Top set, back-offs, reps, load, effort and lift trends |
| Calisthenics | Pull-up, dip, lever, handstand | Bodyweight, added or assisted load, hold time and progression |
| Functional and kettlebell training | Swings, get-ups, circuits, intervals | Side, implement count, rounds, work and rest time |
| Endurance and conditioning | Run, row, cycle, intervals | Distance, duration, pace and splits by activity |
| Mobility and flexibility | Ankle rocks, hip rotations, stretches | Side, repetitions, hold time and notes |

- Supply an editable starter program for each row, including sessions, exercise order, target ranges, rest and clear progression rules. Offer full body, upper/lower, push/pull/legs, body-part and custom splits. Support straight sets, pyramids, drop sets, supersets, circuits, timed holds, AMRAP and EMOM. Explain unfamiliar terms inline.
- Let users select experience, available days, session duration and equipment. Suggest suitable templates, show why they fit and offer substitutions. Allow rest days, deloads, skipped days, rescheduling and manual overrides. Changes to a template affect future sessions only.
- Goals support strength, muscle gain, weight change or maintenance, consistency, event performance, endurance and mobility. Store metric, baseline, target, direction, optional due date and source of updates. Allow multiple goals. Show progress using logged results and clearly identify user-entered measurements. Avoid inferring muscle growth or recovery from training volume.

## Interactive full-body muscle atlas

Use a real anatomical mesh with natural adult proportions, neutral posture and accurate joint alignment. Preserve the source model’s relative head, torso, pelvis, hand, foot and limb sizes. Use uniform scaling. Avoid inflated muscles, stylized physiques, primitive body parts and flat image rotation.

1. Evaluate the [Z-Anatomy source models and license](https://github.com/LluisV/Z-Anatomy/tree/PC-Version) or another documented atlas suitable for redistribution. Verify the actual asset terms and provenance before shipping. Record the source version, author, license, attribution, modifications and redistribution terms in an asset manifest and show credits in Settings. Keep applicable share-alike terms with adapted assets.
2. Provide a reproducible Blender import/export pipeline to optimized GLB with stable muscle IDs, laterality, layer, anatomical name, common name, region and source mapping. Preserve selectable boundaries after optimization. Validate the mapping and report missing or duplicate IDs. Include a coverage inventory of individual skeletal muscles, including deep layers, from head and neck through hands and feet. Identify any grouped or missing structures explicitly.
3. Provide orbit, pinch zoom, pan, front/back/side snaps, reset, superficial/deep visibility, isolate, hide and restore. Support tap selection and a keyboard-accessible list. Keep left/right labels anatomical when rotating. Use neutral matte shading, clear silhouettes and readable selection outlines.
4. Selecting a muscle reveals its common and anatomical names, function, related exercises and recent logged sets. Selecting an exercise highlights primary and assisting muscles distinctly with a labeled legend. Keep qualitative roles separate from measured activation. Never invent activation percentages. Allow structures without direct exercises to remain educational.
5. Make this flow work both ways. Select the latissimus dorsi → find a lat pulldown → add it to today’s session → return to that muscle. From a logged exercise, open the corresponding atlas view. Count working sets once per exercise per muscle role and explain how indirect work is displayed.
6. Load 3D assets only on demand. Use compressed meshes, mobile detail levels and on-demand rendering. Keep the log usable during download, offline and when WebGL fails. Supply an accessible text index and front/back reference views as fallback. A fallback alone leaves the 3D requirement open.
7. Compare front, side and back renders against source anatomy. Check landmark alignment, left/right labels, layer visibility, clipping and selection on a phone. Document source comparisons and any outstanding anatomical review.

## Settings and data

- Account, sign-in, sign-out, password reset, profile, training preferences, equipment, default rest, first day of week, timezone, kg/lb, km/mi, theme, accessibility, reminders, sync status, credits, data export and confirmed account deletion. Persist settings across devices. Show explicit success, pending and failure states.
- Use migrations and repeatable seeds. Include profiles, settings, exercise catalog, muscles, exercise-muscle roles, programs, scheduled sessions, workout snapshots, ordered workout exercises, sets or event attempts, goals and measurement entries. Support both shared read-only content and user-owned custom content. Preserve historical names and measurement conventions.
- Implement working typed reads and writes against the database. Use foreign keys, ownership checks through all parent-child relations, indexes, input validation and row-level security on every exposed table. Protect privileged account operations server-side. Never ship server credentials to the client. Provide a secret-free environment example. Keep personal workout data private and out of logs.
- Queue offline changes in IndexedDB per account with stable IDs and retry-safe writes. Prevent duplicate completion on double taps or reconnect. Retain unsynced changes through reloads. Handle conflicts explicitly and keep one account’s drafts invisible to another. Show whether changes are saved locally, synced or need attention.
- Store canonical units with original input precision and load basis. Preserve per-hand, total, assisted and bodyweight distinctions. Keep time, distance, repetitions and load separate. Compare like events only. Explain record calculations. If an estimated one-rep max is offered, display the formula and its limits separately from verified successful singles.
- Provide CSV and JSON export, reauthentication for deletion and tested cleanup of owned records and local caches. Avoid destructive actions on real user data during testing.

## Required verification and handoff

- Run formatting, lint, type checks, unit and database integration tests, browser tests and a production build. Include repeatable commands in the README plus local setup, migrations, seeding, asset preparation and deployment instructions. Use isolated test users.
- Test 360 px, 390 px, tablet and desktop widths in light and dark mode. Verify the keyboard never covers the active row or Done, controls remain usable with large text and the 3D viewer does not capture page gestures outside its bounds.
- Prove a completed 80 kg × 5 set survives an offline reload and syncs once. Switching to pounds and back must preserve the original value. A warm-up must stay out of working-set counts.
- Log a 40 kg per hand carry for 20 m in 18 s. Preserve the per-hand display. Keep it separate from total-load yoke records. Exclude missed competition attempts from best lifts.
- Verify an edited or deleted workout updates goals and records, an old session survives a template change, and user B cannot read or mutate user A’s workouts, sets, settings or exports.
- Exercise the atlas workflow above, test selection of both sides and a deep muscle, and simulate a failed asset request. Record actual model size and load time with test conditions.
- Deliver the branch and commit, summary of implemented flows, screenshots of Today, active logging, atlas and settings, test results and remaining issues. Distinguish verified behavior from anything blocked or untested. Do not merge or deploy without a separate request.
