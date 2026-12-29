-- Who has Vigro Plus, and until when. Only the server writes here, so nobody can give it to themselves.
create table plus (
  user_id text primary key not null references users (id) on delete cascade,
  -- The free trial can be started once.
  trial_started_at text not null,
  until text not null check (until > trial_started_at)
) strict;
