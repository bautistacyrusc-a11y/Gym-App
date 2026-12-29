-- When a session was paused, and how long all its earlier pauses took. Both are empty for a session without a pause.
alter table workouts add column paused_at text;
alter table workouts add column paused_ms integer check (paused_ms is null or paused_ms >= 0);
