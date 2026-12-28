-- What the person mainly trains for, asked once at the start. Empty until it is answered.
alter table profiles add column main_goal text
  check (main_goal is null or main_goal in ('muscle', 'strength', 'lose', 'gain', 'fitness', 'mobility', 'sport'));
