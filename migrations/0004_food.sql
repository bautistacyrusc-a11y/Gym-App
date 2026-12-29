-- What the daily food target is worked out from. All optional.
alter table profiles add column height_cm real check (height_cm between 100 and 250);
-- The formula differs for male and female bodies.
alter table profiles add column sex text check (sex in ('male', 'female'));
-- Only the year, because age is all that is needed.
alter table profiles add column birth_year integer check (birth_year between 1900 and 2100);
-- What eating is for.
alter table profiles add column food_goal text check (food_goal in ('gain', 'lose', 'keep'));
-- How active a usual week is.
alter table profiles add column activity text check (activity in ('low', 'light', 'medium', 'high'));
-- The daily targets. The app works them out and the person may change them.
alter table profiles add column kcal_target integer check (kcal_target between 1000 and 8000);
-- Grams a day.
alter table profiles add column protein_target integer check (protein_target between 20 and 500);
-- The day the target was set. Weight after that day shows whether it works.
alter table profiles add column food_set_on text check (food_set_on is date(food_set_on));

-- What someone could lift once, in kg, as they entered it. Logged sets are read next to it.
alter table profiles add column max_squat_kg real check (max_squat_kg between 1 and 1000);
-- The same for the bench press.
alter table profiles add column max_bench_kg real check (max_bench_kg between 1 and 1000);
-- The same for the deadlift.
alter table profiles add column max_deadlift_kg real check (max_deadlift_kg between 1 and 1000);
-- Asks for the last set of an exercise to be taken as far as it safely goes.
alter table user_settings add column all_out integer not null default 1 check (all_out in (0, 1));

-- Foods someone added. The values are for one portion, as on a package.
create table foods (
  id text primary key not null check (length(id) = 36),
  user_id text not null references users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  portion text not null default 'portion' check (length(trim(portion)) between 1 and 40),
  kcal real not null check (kcal between 0 and 20000),
  protein_g real not null default 0 check (protein_g between 0 and 5000),
  carbs_g real not null default 0 check (carbs_g between 0 and 5000),
  fat_g real not null default 0 check (fat_g between 0 and 5000),
  -- Whether other people may find it. They never see who added it.
  shared integer not null default 0 check (shared in (0, 1)),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text
) strict;
create index foods_sync_idx on foods (user_id, updated_at, id);
create index foods_shared_idx on foods (name) where shared = 1 and deleted_at is null;

-- Someone said that a shared food is wrong. A few of these hide it from everybody else.
create table food_reports (
  food_id text not null references foods (id) on delete cascade,
  user_id text not null references users (id) on delete cascade,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  primary key (food_id, user_id)
) strict;
create index food_reports_user_idx on food_reports (user_id);

-- One food in one meal. Name and values are copied, so later changes to a food never change the past.
create table food_entries (
  id text primary key not null check (length(id) = 36),
  user_id text not null references users (id) on delete cascade,
  local_date text not null check (local_date is date(local_date)),
  meal text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  food_key text not null check (length(food_key) between 1 and 80),
  name text not null check (length(trim(name)) between 1 and 80),
  picture text not null default '' check (length(picture) <= 20),
  amount real not null check (amount > 0 and amount <= 10000),
  portion text not null check (length(trim(portion)) between 1 and 40),
  grams real check (grams between 0 and 100000),
  kcal real not null check (kcal between 0 and 20000),
  protein_g real not null default 0 check (protein_g between 0 and 5000),
  carbs_g real not null default 0 check (carbs_g between 0 and 5000),
  fat_g real not null default 0 check (fat_g between 0 and 5000),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text
) strict;
create index food_entries_sync_idx on food_entries (user_id, updated_at, id);
create index food_entries_food_idx on food_entries (food_key, user_id);

-- A group of foods that is added in one tap.
create table saved_meals (
  id text primary key not null check (length(id) = 36),
  user_id text not null references users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  items text not null default '[]' check (json_valid(items) and json_type(items) = 'array' and length(items) < 32768),
  version integer not null default 1,
  last_mutation text,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  deleted_at text
) strict;
create index saved_meals_sync_idx on saved_meals (user_id, updated_at, id);

create trigger foods_owner before update of user_id on foods when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger food_entries_owner before update of user_id on food_entries when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
create trigger saved_meals_owner before update of user_id on saved_meals when new.user_id is not old.user_id
begin
  select raise(abort, 'not allowed');
end;
