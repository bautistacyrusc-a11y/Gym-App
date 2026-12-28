-- Gym log schema for Cloudflare D1 (SQLite).
--  * Ids are made on the device, so an offline insert can be retried safely.
--  * version, last_mutation and updated_at support conflict checks and incremental downloads.
--  * deleted_at is a tombstone, so other devices learn about deletions.
--  * Child rows reference their parent through (parent_id, user_id), so a row can never hang off
--    another account's parent even if the Worker had a mistake.
--  * Shared catalog rows have no user_id. The Worker loads them from data/ (see worker/catalog.ts).
--  * Lists and objects are JSON text, yes/no values are 0 or 1.

create table users (
  id text primary key not null,
  google_sub text not null unique,
  email text not null,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) strict;

-- Only a hash of the cookie is stored, so a copy of this table signs nobody in.
create table sessions (
  token_hash text primary key not null,
  user_id text not null references users (id) on delete cascade,
  authenticated_at integer not null,
  expires_at integer not null
) strict;
create index sessions_user_idx on sessions (user_id);

create table app_meta (
  key text primary key not null,
  value text not null
) strict;

create table muscle_groups (
  id text primary key not null,
  anatomical_name text not null,
  common_name text not null,
  region text not null,
  function text not null
) strict;

create table muscles (
  id text primary key not null,
  group_id text references muscle_groups (id),
  anatomical_name text not null,
  common_name text not null,
  region text not null,
  layer integer not null check (layer between 1 and 3),
  function text not null,
  tissue text not null default 'muscle' check (tissue in ('muscle', 'connective')),
  sides text not null check (json_valid(sides))
) strict;

create table profiles (
  id text primary key not null check (length(id) = 36),
  user_id text not null references users (id) on delete cascade,
  display_name text not null default '' check (length(display_name) <= 80),
  experience text not null default 'beginner' check (experience in ('beginner', 'intermediate', 'advanced')),
  days_per_week integer not null default 3 check (days_per_week between 1 and 7),
  session_minutes integer not null default 60 check (session_minutes between 10 and 240),
  equipment text not null default '[]' check (json_valid(equipment) and json_type(equipment) = 'array' and length(equipment) < 16384),
  disciplines text not null default '[]' check (json_valid(disciplines) and json_type(disciplines) = 'array' and length(disciplines) < 16384),
  onboarded_at text check (onboarded_at is null or (onboarded_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and julianday(onboarded_at) is not null)),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text,
  check (id = user_id)
) strict;
create index profiles_sync_idx on profiles (user_id, updated_at, id);

create table user_settings (
  id text primary key not null check (length(id) = 36),
  user_id text not null references users (id) on delete cascade,
  load_unit text not null default 'kg' check (load_unit in ('kg', 'lb')),
  distance_unit text not null default 'km' check (distance_unit in ('km', 'mi')),
  default_rest_seconds integer not null default 120 check (default_rest_seconds between 0 and 1800),
  week_start integer not null default 1 check (week_start between 0 and 6),
  timezone text not null default 'UTC' check (length(timezone) <= 64),
  theme text not null default 'dark' check (theme in ('system', 'light', 'dark')),
  text_scale real not null default 1 check (text_scale between 1 and 2),
  reduce_motion integer not null default 0 check (reduce_motion in (0, 1)),
  effort_scale text not null default 'rir' check (effort_scale in ('off', 'rpe', 'rir')),
  timer_autostart integer not null default 1 check (timer_autostart in (0, 1)),
  timer_sound integer not null default 0 check (timer_sound in (0, 1)),
  timer_vibrate integer not null default 0 check (timer_vibrate in (0, 1)),
  timer_notify integer not null default 0 check (timer_notify in (0, 1)),
  reminders_enabled integer not null default 0 check (reminders_enabled in (0, 1)),
  reminder_time text not null default '08:00' check (reminder_time glob '[0-2][0-9]:[0-5][0-9]*'),
  atlas_detail text not null default 'auto' check (atlas_detail in ('auto', 'lite', 'full')),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text,
  check (id = user_id)
) strict;
create index user_settings_sync_idx on user_settings (user_id, updated_at, id);

create table exercises (
  id text primary key not null check (length(id) = 36),
  user_id text references users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  aliases text not null default '[]' check (json_valid(aliases) and json_type(aliases) = 'array' and length(aliases) < 16384),
  discipline text not null check (discipline in ('strongman', 'bodybuilding', 'powerlifting', 'weightlifting', 'strength', 'calisthenics', 'functional', 'endurance', 'mobility')),
  movement text not null check (length(movement) <= 40),
  equipment text not null default '[]' check (json_valid(equipment) and json_type(equipment) = 'array' and length(equipment) < 16384),
  tracking text not null check (tracking in ('load_reps', 'bodyweight_reps', 'reps', 'hold', 'carry', 'event_load', 'attempt', 'distance_time', 'rounds', 'mobility')),
  load_basis text not null default 'total' check (load_basis in ('total', 'per_hand', 'added', 'assisted', 'none')),
  implement text not null default '' check (length(implement) <= 60),
  per_side integer not null default 0 check (per_side in (0, 1)),
  competition_lift text check (competition_lift in ('squat', 'bench', 'deadlift', 'snatch', 'clean_and_jerk')),
  instructions text not null default '' check (length(instructions) <= 2000),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text,
  unique (id, user_id)
) strict;
create index exercises_sync_idx on exercises (user_id, updated_at, id);

create table exercise_muscles (
  id text primary key not null check (length(id) = 36),
  user_id text references users (id) on delete cascade,
  exercise_id text not null references exercises (id) on delete cascade,
  muscle_id text references muscles (id),
  group_id text references muscle_groups (id),
  role text not null check (role in ('primary', 'assisting')),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text,
  check ((muscle_id is null) + (group_id is null) = 1),
  foreign key (exercise_id, user_id) references exercises (id, user_id) on delete cascade
) strict;
create index exercise_muscles_sync_idx on exercise_muscles (user_id, updated_at, id);
create index exercise_muscles_exercise_id_idx on exercise_muscles (exercise_id);

create table programs (
  id text primary key not null check (length(id) = 36),
  user_id text references users (id) on delete cascade,
  source_program_id text references programs (id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 120),
  discipline text not null check (discipline in ('strongman', 'bodybuilding', 'powerlifting', 'weightlifting', 'strength', 'calisthenics', 'functional', 'endurance', 'mobility')),
  split text not null default 'custom' check (split in ('full_body', 'upper_lower', 'push_pull_legs', 'body_part', 'custom')),
  experience text not null default 'beginner' check (experience in ('beginner', 'intermediate', 'advanced')),
  days_per_week integer not null default 3 check (days_per_week between 1 and 7),
  session_minutes integer not null default 60 check (session_minutes between 5 and 240),
  equipment text not null default '[]' check (json_valid(equipment) and json_type(equipment) = 'array' and length(equipment) < 16384),
  summary text not null default '' check (length(summary) <= 1000),
  progression text not null default '' check (length(progression) <= 1000),
  deload_every_weeks integer check (deload_every_weeks between 2 and 16),
  active integer not null default 0 check (active in (0, 1)),
  weekdays text not null default '[]' check (json_valid(weekdays) and json_type(weekdays) = 'array' and length(weekdays) < 16384),
  scheduled_through text check (scheduled_through is date(scheduled_through)),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text,
  unique (id, user_id)
) strict;
create index programs_sync_idx on programs (user_id, updated_at, id);
create index programs_source_program_id_idx on programs (source_program_id);

create table routines (
  id text primary key not null check (length(id) = 36),
  user_id text references users (id) on delete cascade,
  program_id text references programs (id) on delete cascade,
  position integer not null default 0,
  name text not null check (length(trim(name)) between 1 and 120),
  notes text not null default '' check (length(notes) <= 2000),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text,
  unique (id, user_id),
  foreign key (program_id, user_id) references programs (id, user_id) on delete cascade
) strict;
create index routines_sync_idx on routines (user_id, updated_at, id);
create index routines_program_id_idx on routines (program_id);

create table routine_exercises (
  id text primary key not null check (length(id) = 36),
  user_id text references users (id) on delete cascade,
  routine_id text not null references routines (id) on delete cascade,
  exercise_id text not null references exercises (id) on delete cascade,
  position integer not null default 0,
  set_method text not null default 'straight' check (set_method in ('straight', 'pyramid', 'top_backoff', 'drop', 'superset', 'circuit', 'hold', 'amrap', 'emom', 'interval', 'attempts')),
  group_key text check (length(group_key) <= 8),
  sets integer not null default 3 check (sets between 1 and 50),
  warmup_sets integer not null default 0 check (warmup_sets between 0 and 10),
  reps_min integer check (reps_min between 0 and 1000),
  reps_max integer check (reps_max between 0 and 1000),
  duration_seconds integer check (duration_seconds between 0 and 86400),
  distance_m real check (distance_m between 0 and 1000000),
  interval_seconds integer check (interval_seconds between 0 and 7200),
  rest_seconds integer check (rest_seconds between 0 and 1800),
  target_rir real check (target_rir between 0 and 10),
  tempo text not null default '' check (length(tempo) <= 20),
  increment_kg real check (increment_kg between 0 and 100),
  notes text not null default '' check (length(notes) <= 1000),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text,
  check (reps_min is null or reps_max is null or reps_min <= reps_max),
  foreign key (routine_id, user_id) references routines (id, user_id) on delete cascade
) strict;
create index routine_exercises_sync_idx on routine_exercises (user_id, updated_at, id);
create index routine_exercises_routine_id_idx on routine_exercises (routine_id);
create index routine_exercises_exercise_id_idx on routine_exercises (exercise_id);

create table workouts (
  id text primary key not null check (length(id) = 36),
  user_id text not null references users (id) on delete cascade,
  routine_id text,
  program_id text,
  name text not null check (length(trim(name)) between 1 and 120),
  status text not null default 'active' check (status in ('active', 'finished')),
  local_date text not null check (local_date is date(local_date)),
  timezone text not null default 'UTC' check (length(timezone) <= 64),
  started_at text not null check (started_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and julianday(started_at) is not null),
  finished_at text check (finished_at is null or (finished_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and julianday(finished_at) is not null)),
  notes text not null default '' check (length(notes) <= 4000),
  -- The plan exactly as it stood when the session began.
  plan text not null default '{}' check (json_valid(plan) and json_type(plan) = 'object' and length(plan) < 65536),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text,
  unique (id, user_id),
  check (finished_at is null or julianday(finished_at) >= julianday(started_at)),
  check ((status = 'finished') = (finished_at is not null)),
  foreign key (routine_id, user_id) references routines (id, user_id),
  foreign key (program_id, user_id) references programs (id, user_id)
) strict;
create index workouts_sync_idx on workouts (user_id, updated_at, id);
create index workouts_routine_id_idx on workouts (routine_id);
create index workouts_program_id_idx on workouts (program_id);

create table scheduled_sessions (
  id text primary key not null check (length(id) = 36),
  user_id text not null references users (id) on delete cascade,
  program_id text,
  routine_id text,
  workout_id text,
  scheduled_on text not null check (scheduled_on is date(scheduled_on)),
  original_on text check (original_on is date(original_on)),
  status text not null default 'planned' check (status in ('planned', 'done', 'skipped', 'rest')),
  is_deload integer not null default 0 check (is_deload in (0, 1)),
  notes text not null default '' check (length(notes) <= 1000),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text,
  foreign key (program_id, user_id) references programs (id, user_id) on delete cascade,
  foreign key (routine_id, user_id) references routines (id, user_id) on delete cascade,
  foreign key (workout_id, user_id) references workouts (id, user_id)
) strict;
create index scheduled_sessions_sync_idx on scheduled_sessions (user_id, updated_at, id);
create index scheduled_sessions_program_id_idx on scheduled_sessions (program_id);
create index scheduled_sessions_routine_id_idx on scheduled_sessions (routine_id);
create index scheduled_sessions_workout_id_idx on scheduled_sessions (workout_id);

create table workout_exercises (
  id text primary key not null check (length(id) = 36),
  user_id text not null references users (id) on delete cascade,
  workout_id text not null,
  exercise_id text references exercises (id),
  position integer not null default 0,
  -- Snapshot of the exercise, so renames and edits never rewrite history.
  exercise_name text not null check (length(trim(exercise_name)) between 1 and 120),
  discipline text not null,
  tracking text not null check (tracking in ('load_reps', 'bodyweight_reps', 'reps', 'hold', 'carry', 'event_load', 'attempt', 'distance_time', 'rounds', 'mobility')),
  load_basis text not null check (load_basis in ('total', 'per_hand', 'added', 'assisted', 'none')),
  implement text not null default '' check (length(implement) <= 60),
  per_side integer not null default 0 check (per_side in (0, 1)),
  competition_lift text check (competition_lift in ('squat', 'bench', 'deadlift', 'snatch', 'clean_and_jerk')),
  muscles text not null default '[]' check (json_valid(muscles) and json_type(muscles) = 'array' and length(muscles) < 16384),
  target text not null default '{}' check (json_valid(target) and json_type(target) = 'object' and length(target) < 8192),
  set_method text not null default 'straight',
  group_key text check (length(group_key) <= 8),
  rest_seconds integer check (rest_seconds between 0 and 1800),
  event_rules text not null default '' check (length(event_rules) <= 1000),
  notes text not null default '' check (length(notes) <= 2000),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text,
  unique (id, user_id),
  foreign key (workout_id, user_id) references workouts (id, user_id) on delete cascade
) strict;
create index workout_exercises_sync_idx on workout_exercises (user_id, updated_at, id);
create index workout_exercises_workout_id_idx on workout_exercises (workout_id);
create index workout_exercises_exercise_id_idx on workout_exercises (exercise_id);

create table sets (
  id text primary key not null check (length(id) = 36),
  user_id text not null references users (id) on delete cascade,
  workout_exercise_id text not null,
  position integer not null default 0,
  kind text not null default 'working' check (kind in ('warmup', 'working', 'drop', 'failure', 'backoff')),
  status text not null default 'planned' check (status in ('planned', 'done', 'skipped')),
  done_at text check (done_at is null or (done_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and julianday(done_at) is not null)),
  load_value real check (load_value between 0 and 5000),
  load_unit text not null default 'kg' check (load_unit in ('kg', 'lb')),
  load_kg real check (load_kg between 0 and 5000),
  load_basis text not null default 'total' check (load_basis in ('total', 'per_hand', 'added', 'assisted', 'none')),
  reps integer check (reps between 0 and 10000),
  duration_ms integer check (duration_ms between 0 and 604800000),
  distance_value real check (distance_value between 0 and 10000000),
  distance_unit text not null default 'm' check (distance_unit in ('m', 'km', 'mi', 'yd', 'ft')),
  distance_m real check (distance_m between 0 and 10000000),
  height_cm real check (height_cm between 0 and 1000),
  side text check (side in ('left', 'right', 'both')),
  implement_count integer check (implement_count between 1 and 10),
  rounds real check (rounds between 0 and 10000),
  work_seconds integer check (work_seconds between 0 and 7200),
  interval_rest_seconds integer check (interval_rest_seconds between 0 and 7200),
  splits_ms text not null default '[]' check (json_valid(splits_ms) and json_type(splits_ms) = 'array' and length(splits_ms) < 4096),
  drops integer check (drops between 0 and 100),
  success integer check (success in (0, 1)),
  sequence text not null default '' check (length(sequence) <= 40),
  rpe real check (rpe between 1 and 10),
  rir real check (rir between 0 and 10),
  tempo text not null default '' check (length(tempo) <= 20),
  note text not null default '' check (length(note) <= 1000),
  -- A load is always stored with both its original and its canonical value.
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text,
  check ((load_value is null) = (load_kg is null)),
  check (load_value is null or abs(load_kg - case load_unit when 'lb' then load_value * 0.45359237 else load_value end) < 0.001),
  check ((distance_value is null) = (distance_m is null)),
  check ((status = 'done') = (done_at is not null)),
  foreign key (workout_exercise_id, user_id) references workout_exercises (id, user_id) on delete cascade
) strict;
create index sets_sync_idx on sets (user_id, updated_at, id);
create index sets_workout_exercise_id_idx on sets (workout_exercise_id);

create table measurements (
  id text primary key not null check (length(id) = 36),
  user_id text not null references users (id) on delete cascade,
  kind text not null check (length(trim(kind)) between 1 and 40),
  value real not null check (value between 0 and 10000),
  canonical_unit text not null check (canonical_unit in ('kg', 'cm', '%', 'deg', 'bpm')),
  input_value real not null check (input_value between 0 and 10000),
  input_unit text not null check (input_unit in ('kg', 'lb', 'cm', 'in', '%', 'deg', 'bpm')),
  measured_at text not null check (measured_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and julianday(measured_at) is not null),
  local_date text not null check (local_date is date(local_date)),
  note text not null default '' check (length(note) <= 1000),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text
) strict;
create index measurements_sync_idx on measurements (user_id, updated_at, id);

create table goals (
  id text primary key not null check (length(id) = 36),
  user_id text not null references users (id) on delete cascade,
  kind text not null check (kind in ('strength', 'muscle', 'weight', 'consistency', 'event', 'endurance', 'mobility')),
  metric text not null check (metric in ('lift_load', 'event_time', 'hold_time', 'max_reps', 'distance_time', 'weekly_distance', 'weekly_sessions', 'weekly_sets', 'measurement')),
  title text not null check (length(trim(title)) between 1 and 120),
  exercise_id text references exercises (id),
  muscle_id text references muscles (id),
  group_id text references muscle_groups (id),
  measurement_kind text check (length(measurement_kind) <= 40),
  min_reps integer check (min_reps between 1 and 1000),
  load_kg real check (load_kg between 0 and 5000),
  load_basis text check (load_basis in ('total', 'per_hand', 'added', 'assisted', 'none')),
  distance_m real check (distance_m between 0 and 10000000),
  baseline real,
  target real not null check (target >= 0),
  tolerance real check (tolerance >= 0),
  unit text not null check (unit in ('kg', 'lb', 'ms', 'm', 'km', 'mi', 'cm', 'in', '%', 'deg', 'bpm', 'reps', 'sets', 'sessions')),
  direction text not null check (direction in ('increase', 'decrease', 'maintain')),
  source text not null check (source in ('logged', 'measurement')),
  starts_on text not null check (starts_on is date(starts_on)),
  due_on text check (due_on is date(due_on)),
  archived integer not null default 0 check (archived in (0, 1)),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text,
  check (due_on is null or due_on >= starts_on)
) strict;
create index goals_sync_idx on goals (user_id, updated_at, id);
create index goals_exercise_id_idx on goals (exercise_id);

-- A row may point at a shared exercise or program, or at one of its own account, never at another's.
create trigger routine_exercises_insert_reference before insert on routine_exercises when new.exercise_id is not null and not exists (select 1 from exercises p where p.id = new.exercise_id and (p.user_id is null or p.user_id is new.user_id))
begin
  select raise(abort, 'not allowed');
end;
create trigger routine_exercises_update_reference before update on routine_exercises when new.exercise_id is not null and not exists (select 1 from exercises p where p.id = new.exercise_id and (p.user_id is null or p.user_id is new.user_id))
begin
  select raise(abort, 'not allowed');
end;
create trigger workout_exercises_insert_reference before insert on workout_exercises when new.exercise_id is not null and not exists (select 1 from exercises p where p.id = new.exercise_id and (p.user_id is null or p.user_id is new.user_id))
begin
  select raise(abort, 'not allowed');
end;
create trigger workout_exercises_update_reference before update on workout_exercises when new.exercise_id is not null and not exists (select 1 from exercises p where p.id = new.exercise_id and (p.user_id is null or p.user_id is new.user_id))
begin
  select raise(abort, 'not allowed');
end;
create trigger goals_insert_reference before insert on goals when new.exercise_id is not null and not exists (select 1 from exercises p where p.id = new.exercise_id and (p.user_id is null or p.user_id is new.user_id))
begin
  select raise(abort, 'not allowed');
end;
create trigger goals_update_reference before update on goals when new.exercise_id is not null and not exists (select 1 from exercises p where p.id = new.exercise_id and (p.user_id is null or p.user_id is new.user_id))
begin
  select raise(abort, 'not allowed');
end;
create trigger programs_insert_reference before insert on programs when new.source_program_id is not null and not exists (select 1 from programs p where p.id = new.source_program_id and (p.user_id is null or p.user_id is new.user_id))
begin
  select raise(abort, 'not allowed');
end;
create trigger programs_update_reference before update on programs when new.source_program_id is not null and not exists (select 1 from programs p where p.id = new.source_program_id and (p.user_id is null or p.user_id is new.user_id))
begin
  select raise(abort, 'not allowed');
end;
create trigger profiles_owner before update of user_id on profiles when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger user_settings_owner before update of user_id on user_settings when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger exercises_owner before update of user_id on exercises when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger exercise_muscles_owner before update of user_id on exercise_muscles when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger programs_owner before update of user_id on programs when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger routines_owner before update of user_id on routines when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger routine_exercises_owner before update of user_id on routine_exercises when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger workouts_owner before update of user_id on workouts when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger scheduled_sessions_owner before update of user_id on scheduled_sessions when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger workout_exercises_owner before update of user_id on workout_exercises when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger sets_owner before update of user_id on sets when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger measurements_owner before update of user_id on measurements when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger goals_owner before update of user_id on goals when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
