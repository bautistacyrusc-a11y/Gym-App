-- Gym log core schema.
-- Conventions
--  * Client-generated uuid primary keys, so an offline insert can be retried safely.
--  * version / last_mutation / updated_at support optimistic concurrency and incremental pulls.
--  * deleted_at is a tombstone so other devices learn about deletions.
--  * Child rows carry user_id and reference their parent through (parent_id, user_id), so a row
--    can never hang off another account's parent even if a policy were wrong.
--  * Loads are stored as entered (load_value, load_unit) next to the canonical load_kg.

create table public.muscle_groups (
  id text primary key,
  anatomical_name text not null,
  common_name text not null,
  region text not null,
  function text not null
);

create table public.muscles (
  id text primary key,
  group_id text references public.muscle_groups (id),
  anatomical_name text not null,
  common_name text not null,
  region text not null,
  layer smallint not null check (layer between 1 and 3),
  function text not null,
  tissue text not null default 'muscle' check (tissue in ('muscle', 'connective')),
  sides text[] not null
);
create index muscles_group_idx on public.muscles (group_id);

create table public.profiles (
  id uuid primary key,
  user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  display_name text not null default '' check (length(display_name) <= 80),
  experience text not null default 'beginner' check (experience in ('beginner', 'intermediate', 'advanced')),
  days_per_week smallint not null default 3 check (days_per_week between 1 and 7),
  session_minutes smallint not null default 60 check (session_minutes between 10 and 240),
  equipment text[] not null default '{}',
  disciplines text[] not null default '{}',
  onboarded_at timestamptz,
  check (id = user_id)
);

create table public.user_settings (
  id uuid primary key,
  user_id uuid not null unique default auth.uid() references auth.users (id) on delete cascade,
  load_unit text not null default 'kg' check (load_unit in ('kg', 'lb')),
  distance_unit text not null default 'km' check (distance_unit in ('km', 'mi')),
  default_rest_seconds integer not null default 120 check (default_rest_seconds between 0 and 1800),
  week_start smallint not null default 1 check (week_start between 0 and 6),
  timezone text not null default 'UTC' check (length(timezone) <= 64),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  text_scale numeric(3, 2) not null default 1 check (text_scale between 1 and 2),
  reduce_motion boolean not null default false,
  effort_scale text not null default 'rir' check (effort_scale in ('off', 'rpe', 'rir')),
  timer_autostart boolean not null default true,
  timer_sound boolean not null default false,
  timer_vibrate boolean not null default false,
  timer_notify boolean not null default false,
  reminders_enabled boolean not null default false,
  reminder_time time not null default '08:00',
  atlas_detail text not null default 'auto' check (atlas_detail in ('auto', 'lite', 'full')),
  check (id = user_id)
);

-- Shared catalog rows have user_id null. Custom rows belong to one account.
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  aliases text[] not null default '{}',
  discipline text not null check (discipline in ('strongman', 'bodybuilding', 'powerlifting', 'weightlifting', 'strength', 'calisthenics', 'functional', 'endurance', 'mobility')),
  movement text not null check (length(movement) <= 40),
  equipment text[] not null default '{}',
  tracking text not null check (tracking in ('load_reps', 'bodyweight_reps', 'reps', 'hold', 'carry', 'event_load', 'attempt', 'distance_time', 'rounds', 'mobility')),
  load_basis text not null default 'total' check (load_basis in ('total', 'per_hand', 'added', 'assisted', 'none')),
  implement text not null default '' check (length(implement) <= 60),
  per_side boolean not null default false,
  competition_lift text check (competition_lift in ('squat', 'bench', 'deadlift', 'snatch', 'clean_and_jerk')),
  instructions text not null default '' check (length(instructions) <= 2000),
  unique (id, user_id)
);

create table public.exercise_muscles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  -- Either a single muscle or a whole group, never both.
  muscle_id text references public.muscles (id),
  group_id text references public.muscle_groups (id),
  role text not null check (role in ('primary', 'assisting')),
  check (num_nonnulls(muscle_id, group_id) = 1),
  foreign key (exercise_id, user_id) references public.exercises (id, user_id) on delete cascade
);
create index exercise_muscles_exercise_idx on public.exercise_muscles (exercise_id);
create index exercise_muscles_muscle_idx on public.exercise_muscles (muscle_id);
create index exercise_muscles_group_idx on public.exercise_muscles (group_id);

create table public.programs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  source_program_id uuid references public.programs (id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 120),
  discipline text not null check (discipline in ('strongman', 'bodybuilding', 'powerlifting', 'weightlifting', 'strength', 'calisthenics', 'functional', 'endurance', 'mobility')),
  split text not null default 'custom' check (split in ('full_body', 'upper_lower', 'push_pull_legs', 'body_part', 'custom')),
  experience text not null default 'beginner' check (experience in ('beginner', 'intermediate', 'advanced')),
  days_per_week smallint not null default 3 check (days_per_week between 1 and 7),
  session_minutes smallint not null default 60 check (session_minutes between 5 and 240),
  equipment text[] not null default '{}',
  summary text not null default '' check (length(summary) <= 1000),
  progression text not null default '' check (length(progression) <= 1000),
  deload_every_weeks smallint check (deload_every_weeks between 2 and 16),
  active boolean not null default false,
  weekdays smallint[] not null default '{}',
  scheduled_through date,
  unique (id, user_id)
);

-- A routine is one planned session. program_id is null for a stand-alone routine.
create table public.routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  program_id uuid references public.programs (id) on delete cascade,
  position smallint not null default 0,
  name text not null check (length(trim(name)) between 1 and 120),
  notes text not null default '' check (length(notes) <= 2000),
  unique (id, user_id),
  foreign key (program_id, user_id) references public.programs (id, user_id) on delete cascade
);
create index routines_program_idx on public.routines (program_id);

create table public.routine_exercises (
  id uuid primary key default gen_random_uuid(),
  user_id uuid default auth.uid() references auth.users (id) on delete cascade,
  routine_id uuid not null references public.routines (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  position smallint not null default 0,
  set_method text not null default 'straight' check (set_method in ('straight', 'pyramid', 'top_backoff', 'drop', 'superset', 'circuit', 'hold', 'amrap', 'emom', 'interval', 'attempts')),
  group_key text check (length(group_key) <= 8),
  sets smallint not null default 3 check (sets between 1 and 50),
  warmup_sets smallint not null default 0 check (warmup_sets between 0 and 10),
  reps_min smallint check (reps_min between 0 and 1000),
  reps_max smallint check (reps_max between 0 and 1000),
  duration_seconds integer check (duration_seconds between 0 and 86400),
  distance_m numeric(10, 2) check (distance_m between 0 and 1000000),
  interval_seconds integer check (interval_seconds between 0 and 7200),
  rest_seconds integer check (rest_seconds between 0 and 1800),
  target_rir numeric(3, 1) check (target_rir between 0 and 10),
  tempo text not null default '' check (length(tempo) <= 20),
  increment_kg numeric(6, 2) check (increment_kg between 0 and 100),
  notes text not null default '' check (length(notes) <= 1000),
  check (reps_min is null or reps_max is null or reps_min <= reps_max),
  foreign key (routine_id, user_id) references public.routines (id, user_id) on delete cascade
);
create index routine_exercises_routine_idx on public.routine_exercises (routine_id);
create index routine_exercises_exercise_idx on public.routine_exercises (exercise_id);

create table public.workouts (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  routine_id uuid,
  program_id uuid,
  name text not null check (length(trim(name)) between 1 and 120),
  status text not null default 'active' check (status in ('active', 'finished')),
  local_date date not null,
  timezone text not null default 'UTC' check (length(timezone) <= 64),
  started_at timestamptz not null,
  finished_at timestamptz,
  notes text not null default '' check (length(notes) <= 4000),
  -- The plan exactly as it stood when the session began.
  plan jsonb not null default '{}'::jsonb check (jsonb_typeof(plan) = 'object' and pg_column_size(plan) < 65536),
  unique (id, user_id),
  check (finished_at is null or finished_at >= started_at),
  check ((status = 'finished') = (finished_at is not null)),
  foreign key (routine_id, user_id) references public.routines (id, user_id) on delete set null (routine_id),
  foreign key (program_id, user_id) references public.programs (id, user_id) on delete set null (program_id)
);
create index workouts_user_date_idx on public.workouts (user_id, local_date desc);
create index workouts_routine_idx on public.workouts (routine_id);
create index workouts_program_idx on public.workouts (program_id);

create table public.scheduled_sessions (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  program_id uuid,
  routine_id uuid,
  workout_id uuid,
  scheduled_on date not null,
  original_on date,
  status text not null default 'planned' check (status in ('planned', 'done', 'skipped', 'rest')),
  is_deload boolean not null default false,
  notes text not null default '' check (length(notes) <= 1000),
  foreign key (program_id, user_id) references public.programs (id, user_id) on delete cascade,
  foreign key (routine_id, user_id) references public.routines (id, user_id) on delete cascade,
  foreign key (workout_id, user_id) references public.workouts (id, user_id) on delete set null (workout_id)
);
create index scheduled_sessions_user_date_idx on public.scheduled_sessions (user_id, scheduled_on);
create index scheduled_sessions_program_idx on public.scheduled_sessions (program_id);
create index scheduled_sessions_routine_idx on public.scheduled_sessions (routine_id);
create index scheduled_sessions_workout_idx on public.scheduled_sessions (workout_id);

create table public.workout_exercises (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_id uuid not null,
  exercise_id uuid references public.exercises (id) on delete set null,
  position smallint not null default 0,
  -- Snapshot of the exercise, so renames and edits never rewrite history.
  exercise_name text not null check (length(trim(exercise_name)) between 1 and 120),
  discipline text not null,
  tracking text not null check (tracking in ('load_reps', 'bodyweight_reps', 'reps', 'hold', 'carry', 'event_load', 'attempt', 'distance_time', 'rounds', 'mobility')),
  load_basis text not null check (load_basis in ('total', 'per_hand', 'added', 'assisted', 'none')),
  implement text not null default '' check (length(implement) <= 60),
  per_side boolean not null default false,
  competition_lift text check (competition_lift in ('squat', 'bench', 'deadlift', 'snatch', 'clean_and_jerk')),
  muscles jsonb not null default '[]'::jsonb check (jsonb_typeof(muscles) = 'array' and pg_column_size(muscles) < 16384),
  target jsonb not null default '{}'::jsonb check (jsonb_typeof(target) = 'object' and pg_column_size(target) < 8192),
  set_method text not null default 'straight',
  group_key text check (length(group_key) <= 8),
  rest_seconds integer check (rest_seconds between 0 and 1800),
  event_rules text not null default '' check (length(event_rules) <= 1000),
  notes text not null default '' check (length(notes) <= 2000),
  unique (id, user_id),
  foreign key (workout_id, user_id) references public.workouts (id, user_id) on delete cascade
);
create index workout_exercises_workout_idx on public.workout_exercises (workout_id);
create index workout_exercises_exercise_idx on public.workout_exercises (user_id, exercise_id);

create table public.sets (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  workout_exercise_id uuid not null,
  position smallint not null default 0,
  kind text not null default 'working' check (kind in ('warmup', 'working', 'drop', 'failure', 'backoff')),
  status text not null default 'planned' check (status in ('planned', 'done', 'skipped')),
  done_at timestamptz,
  load_value numeric(9, 3) check (load_value between 0 and 5000),
  load_unit text not null default 'kg' check (load_unit in ('kg', 'lb')),
  load_kg numeric(12, 6) check (load_kg between 0 and 5000),
  load_basis text not null default 'total' check (load_basis in ('total', 'per_hand', 'added', 'assisted', 'none')),
  reps integer check (reps between 0 and 10000),
  duration_ms bigint check (duration_ms between 0 and 604800000),
  distance_value numeric(12, 3) check (distance_value between 0 and 10000000),
  distance_unit text not null default 'm' check (distance_unit in ('m', 'km', 'mi', 'yd', 'ft')),
  distance_m numeric(14, 4) check (distance_m between 0 and 10000000),
  height_cm numeric(6, 2) check (height_cm between 0 and 1000),
  side text check (side in ('left', 'right', 'both')),
  implement_count smallint check (implement_count between 1 and 10),
  rounds numeric(7, 2) check (rounds between 0 and 10000),
  work_seconds integer check (work_seconds between 0 and 7200),
  interval_rest_seconds integer check (interval_rest_seconds between 0 and 7200),
  splits_ms jsonb not null default '[]'::jsonb check (jsonb_typeof(splits_ms) = 'array' and jsonb_array_length(splits_ms) <= 200),
  drops smallint check (drops between 0 and 100),
  success boolean,
  sequence text not null default '' check (length(sequence) <= 40),
  rpe numeric(3, 1) check (rpe between 1 and 10),
  rir numeric(3, 1) check (rir between 0 and 10),
  tempo text not null default '' check (length(tempo) <= 20),
  note text not null default '' check (length(note) <= 1000),
  -- A load is always stored with both its original and its canonical value.
  check ((load_value is null) = (load_kg is null)),
  check (load_value is null or abs(load_kg - case load_unit when 'lb' then load_value * 0.45359237 else load_value end) < 0.001),
  check ((distance_value is null) = (distance_m is null)),
  check ((status = 'done') = (done_at is not null)),
  foreign key (workout_exercise_id, user_id) references public.workout_exercises (id, user_id) on delete cascade
);
create index sets_workout_exercise_idx on public.sets (workout_exercise_id);

create table public.measurements (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (length(trim(kind)) between 1 and 40),
  value numeric(12, 6) not null check (value between 0 and 10000),
  canonical_unit text not null check (canonical_unit in ('kg', 'cm', '%', 'deg', 'bpm')),
  input_value numeric(9, 3) not null check (input_value between 0 and 10000),
  input_unit text not null check (input_unit in ('kg', 'lb', 'cm', 'in', '%', 'deg', 'bpm')),
  measured_at timestamptz not null,
  local_date date not null,
  note text not null default '' check (length(note) <= 1000)
);
create index measurements_user_kind_idx on public.measurements (user_id, kind, measured_at desc);

create table public.goals (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('strength', 'muscle', 'weight', 'consistency', 'event', 'endurance', 'mobility')),
  metric text not null check (metric in ('lift_load', 'event_time', 'hold_time', 'max_reps', 'distance_time', 'weekly_distance', 'weekly_sessions', 'weekly_sets', 'measurement')),
  title text not null check (length(trim(title)) between 1 and 120),
  exercise_id uuid references public.exercises (id) on delete set null,
  muscle_id text references public.muscles (id),
  group_id text references public.muscle_groups (id),
  measurement_kind text check (length(measurement_kind) <= 40),
  min_reps smallint check (min_reps between 1 and 1000),
  load_kg numeric(12, 6) check (load_kg between 0 and 5000),
  load_basis text check (load_basis in ('total', 'per_hand', 'added', 'assisted', 'none')),
  distance_m numeric(14, 4) check (distance_m between 0 and 10000000),
  baseline numeric(16, 6),
  target numeric(16, 6) not null check (target >= 0),
  tolerance numeric(16, 6) check (tolerance >= 0),
  unit text not null check (unit in ('kg', 'lb', 'ms', 'm', 'km', 'mi', 'cm', 'in', '%', 'deg', 'bpm', 'reps', 'sets', 'sessions')),
  direction text not null check (direction in ('increase', 'decrease', 'maintain')),
  source text not null check (source in ('logged', 'measurement')),
  starts_on date not null,
  due_on date,
  archived boolean not null default false,
  check (due_on is null or due_on >= starts_on)
);
create index goals_user_idx on public.goals (user_id);
create index goals_exercise_idx on public.goals (exercise_id);

-- Shared bookkeeping, triggers, row level security and grants -------------------------------

create function public.touch_row() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.version := 1;
    new.created_at := clock_timestamp();
  else
    if new.user_id is distinct from old.user_id then
      raise exception 'user_id cannot change' using errcode = '42501';
    end if;
    new.version := old.version + 1;
    new.created_at := old.created_at;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;
revoke all on function public.touch_row() from public, anon, authenticated;

do $$
declare
  t text;
  mixed text[] := array['exercises', 'exercise_muscles', 'programs', 'routines', 'routine_exercises'];
  owned text[] := array['profiles', 'user_settings', 'workouts', 'scheduled_sessions', 'workout_exercises', 'sets', 'measurements', 'goals'];
begin
  foreach t in array mixed || owned loop
    execute format('alter table public.%I
      add column version integer not null default 1,
      add column last_mutation uuid,
      add column created_at timestamptz not null default now(),
      add column updated_at timestamptz not null default now(),
      add column deleted_at timestamptz', t);
    execute format('create index %I on public.%I (user_id, updated_at, id)', t || '_sync_idx', t);
    execute format('create trigger touch before insert or update on public.%I for each row execute function public.touch_row()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy "owner deletes" on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;

  foreach t in array owned loop
    execute format('create policy "owner reads" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
  foreach t in array mixed loop
    execute format('create policy "shared or own reads" on public.%I for select to authenticated using (user_id is null or user_id = (select auth.uid()))', t);
  end loop;

  -- Tables without a reference to an exercise need only the ownership check.
  foreach t in array array['profiles', 'user_settings', 'workouts', 'scheduled_sessions', 'sets', 'measurements', 'exercises', 'exercise_muscles', 'programs', 'routines'] loop
    execute format('create policy "owner inserts" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy "owner updates" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;

  -- These also must not point at another account's custom exercise. The subquery runs under the
  -- caller's own row level security, so an invisible exercise simply does not exist here.
  foreach t in array array['routine_exercises', 'workout_exercises', 'goals'] loop
    execute format('create policy "owner inserts" on public.%I for insert to authenticated
      with check (user_id = (select auth.uid()) and (exercise_id is null or exists (select 1 from public.exercises e where e.id = exercise_id)))', t);
    execute format('create policy "owner updates" on public.%I for update to authenticated
      using (user_id = (select auth.uid()))
      with check (user_id = (select auth.uid()) and (exercise_id is null or exists (select 1 from public.exercises e where e.id = exercise_id)))', t);
  end loop;

  foreach t in array array['muscles', 'muscle_groups'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy "signed-in reads" on public.%I for select to authenticated using (true)', t);
  end loop;
end $$;

-- programs.source_program_id must be visible to the caller too. A policy cannot query its own
-- table directly, so the lookup lives in a function that runs with the caller's rights.
create function public.can_read_program(program uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from public.programs p where p.id = program)
$$;
revoke all on function public.can_read_program(uuid) from public, anon;
grant execute on function public.can_read_program(uuid) to authenticated;
drop policy "owner inserts" on public.programs;
create policy "owner inserts" on public.programs for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (source_program_id is null or public.can_read_program(source_program_id))
  );
drop policy "owner updates" on public.programs;
create policy "owner updates" on public.programs for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (source_program_id is null or public.can_read_program(source_program_id))
  );

-- New accounts -------------------------------------------------------------------------------
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, user_id) values (new.id, new.id);
  insert into public.user_settings (id, user_id) values (new.id, new.id);
  return new;
end $$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Account deletion ---------------------------------------------------------------------------
-- Runs with elevated rights, so it takes no argument and only ever touches the caller.
-- The caller must have entered their password within the last five minutes. "amr" records when
-- the person authenticated and, unlike "iat", does not move when a token is refreshed.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  authenticated_at bigint;
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '28000';
  end if;
  select max((entry ->> 'timestamp')::bigint) into authenticated_at
    from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) entry
    where jsonb_typeof(entry) = 'object' and entry ->> 'method' = 'password';
  if authenticated_at is null or authenticated_at < extract(epoch from now()) - 300 then
    raise exception 'reauthentication required' using errcode = '28000';
  end if;
  delete from auth.users where id = uid;
end $$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
